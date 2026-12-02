-- Migration 040: Fix DaaS Market Index Currency Mixing and Executive Conversion Inflation
-- 1. Filter get_daas_market_index to COP rows so USD policies do not distort COP percentiles.
-- 2. Count executive conversions strictly by real commercial status ('SOLD', 'ACCEPTED'),
--    never inflating conversion rate from AI quality score (total_score >= 85).

CREATE OR REPLACE FUNCTION public.get_daas_market_index(
  p_domain TEXT DEFAULT 'pyme',
  p_period_months INT DEFAULT 6
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_since_period VARCHAR(7);
  v_result JSONB;
BEGIN
  v_since_period := to_char(now() - (p_period_months || ' months')::INTERVAL, 'YYYY-MM');

  SELECT jsonb_build_object(
    'domain', p_domain,
    'sampleSize', COUNT(*),
    'avgPremiumAnnual', COALESCE(ROUND(AVG(price_annual), 2), 0),
    'medianPremiumAnnual', COALESCE(ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY price_annual)::NUMERIC, 2), 0),
    'percentile25', COALESCE(ROUND(PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY price_annual)::NUMERIC, 2), 0),
    'percentile75', COALESCE(ROUND(PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY price_annual)::NUMERIC, 2), 0),
    'topInsurers', (
      SELECT COALESCE(jsonb_agg(ins), '[]'::jsonb)
      FROM (
        SELECT
          insurer_name AS "insurerName",
          COUNT(*)::INT AS "quoteCount",
          ROUND(AVG(price_annual), 2) AS "avgPrice"
        FROM public.daas_market_snapshots
        WHERE (p_domain IS NULL OR domain = p_domain)
          AND period_month >= v_since_period
          AND price_annual > 0
          AND COALESCE(UPPER(currency), 'COP') = 'COP'
        GROUP BY insurer_name
        ORDER BY "quoteCount" DESC
        LIMIT 5
      ) ins
    ),
    'calculatedAt', now()
  )
  INTO v_result
  FROM public.daas_market_snapshots
  WHERE (p_domain IS NULL OR domain = p_domain)
    AND period_month >= v_since_period
    AND price_annual > 0
    AND COALESCE(UPPER(currency), 'COP') = 'COP';

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_daas_market_index(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daas_market_index(TEXT, INT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_executive_analytics_summary(
  p_timeframe_days INT DEFAULT 90,
  p_caller_id TEXT DEFAULT NULL,
  p_caller_role TEXT DEFAULT NULL,
  p_caller_org_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_is_service_role BOOLEAN := false;
  v_caller_id TEXT;
  v_is_super BOOLEAN := false;
  v_role TEXT := NULL;
  v_org_id UUID := NULL;
  v_since_date TIMESTAMPTZ;

  v_total_comparisons INT := 0;
  v_sold_count INT := 0;
  v_conversion_rate NUMERIC := 0;
  v_total_premium NUMERIC := 0;
  v_avg_process_time INT := 12;

  v_domain_dist JSONB := '[]'::jsonb;
  v_insurer_dist JSONB := '[]'::jsonb;
  v_analyst_perf JSONB := '[]'::jsonb;
  v_daas_metrics JSONB := '{}'::jsonb;
BEGIN
  v_is_service_role :=
    (current_setting('request.jwt.claim.role', true) = 'service_role')
    OR (COALESCE(auth.role(), '') = 'service_role');

  IF v_is_service_role THEN
    v_caller_id := COALESCE(
      p_caller_id,
      auth.uid()::text,
      current_setting('app.current_user_id', true)
    );

    IF p_caller_role = 'super_admin' THEN
      v_is_super := true;
      v_role := 'super_admin';
    ELSIF p_caller_role = 'ally_admin' THEN
      v_is_super := false;
      v_role := 'ally_admin';
      v_org_id := p_caller_org_id;
    ELSIF p_caller_role = 'ally_technical' THEN
      v_is_super := false;
      v_role := 'ally_technical';
      v_org_id := p_caller_org_id;
    END IF;
  ELSE
    v_caller_id := auth.uid()::text;
    IF v_caller_id IS NULL OR v_caller_id = '' THEN
      RAISE EXCEPTION 'Authentication required';
    END IF;
    v_is_super := public.is_super_admin();
    IF v_is_super THEN
      v_role := 'super_admin';
    END IF;
  END IF;

  v_since_date := now() - make_interval(days => GREATEST(1, COALESCE(p_timeframe_days, 90)));

  IF NOT v_is_super AND v_role IS NULL THEN
    SELECT om.org_id, om.role INTO v_org_id, v_role
    FROM public.organization_members om
    WHERE om.user_id = v_caller_id
      AND om.status = 'ACTIVE'
    LIMIT 1;

    IF v_role IS NULL THEN
      v_role := 'ally_technical';
    END IF;
  ELSIF v_is_service_role AND v_org_id IS NULL AND p_caller_org_id IS NOT NULL THEN
    v_org_id := p_caller_org_id;
  END IF;

  IF v_role = 'ally_technical' AND NOT v_is_super THEN
    SELECT
      COUNT(*)::INT,
      COUNT(CASE WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED') THEN 1 END)::INT,
      COALESCE(SUM(
        CASE
          WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED')
          THEN public.extract_analysis_sold_premium(metadata, analysis_result, unified_result)
          ELSE 0
        END
      ), 0),
      COALESCE(ROUND(AVG(processing_time_ms) / 60000), 12)::INT
    INTO v_total_comparisons, v_sold_count, v_total_premium, v_avg_process_time
    FROM public.analysis_history
    WHERE user_id = v_caller_id
      AND created_at >= v_since_date;

    IF v_total_comparisons > 0 THEN
      v_conversion_rate := ROUND((v_sold_count::NUMERIC / v_total_comparisons::NUMERIC) * 100);
    END IF;

    SELECT COALESCE(jsonb_agg(d), '[]'::jsonb)
    INTO v_domain_dist
    FROM (
      SELECT
        domain AS "domainId",
        domain AS "domainName",
        COUNT(*)::INT AS "count",
        ROUND((COUNT(*)::NUMERIC / GREATEST(v_total_comparisons, 1)) * 100) AS "percentage"
      FROM public.analysis_history
      WHERE user_id = v_caller_id
        AND created_at >= v_since_date
      GROUP BY domain
      ORDER BY count DESC
    ) d;

  ELSIF v_role = 'ally_admin' AND NOT v_is_super THEN
    SELECT
      COUNT(*)::INT,
      COUNT(CASE WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED') THEN 1 END)::INT,
      COALESCE(SUM(
        CASE
          WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED')
          THEN public.extract_analysis_sold_premium(metadata, analysis_result, unified_result)
          ELSE 0
        END
      ), 0),
      COALESCE(ROUND(AVG(processing_time_ms) / 60000), 12)::INT
    INTO v_total_comparisons, v_sold_count, v_total_premium, v_avg_process_time
    FROM public.analysis_history
    WHERE org_id = v_org_id
      AND created_at >= v_since_date;

    IF v_total_comparisons > 0 THEN
      v_conversion_rate := ROUND((v_sold_count::NUMERIC / v_total_comparisons::NUMERIC) * 100);
    END IF;

    SELECT COALESCE(jsonb_agg(d), '[]'::jsonb)
    INTO v_domain_dist
    FROM (
      SELECT
        domain AS "domainId",
        domain AS "domainName",
        COUNT(*)::INT AS "count",
        ROUND((COUNT(*)::NUMERIC / GREATEST(v_total_comparisons, 1)) * 100) AS "percentage"
      FROM public.analysis_history
      WHERE org_id = v_org_id
        AND created_at >= v_since_date
      GROUP BY domain
      ORDER BY count DESC
    ) d;

    SELECT COALESCE(jsonb_agg(a), '[]'::jsonb)
    INTO v_analyst_perf
    FROM (
      SELECT
        om.user_id AS "analystId",
        COALESCE(u.raw_user_meta_data->>'name', split_part(u.email::text, '@', 1)) AS "analystName",
        COUNT(ah.id)::INT AS "totalComparisons",
        COUNT(CASE WHEN ah.metadata->>'status' IN ('SOLD', 'ACCEPTED') THEN 1 END)::INT AS "soldCount",
        CASE
          WHEN COUNT(ah.id) > 0 THEN ROUND((COUNT(CASE WHEN ah.metadata->>'status' IN ('SOLD', 'ACCEPTED') THEN 1 END)::NUMERIC / COUNT(ah.id)::NUMERIC) * 100)
          ELSE 0
        END AS "conversionRate",
        COALESCE(SUM(
          CASE
            WHEN ah.metadata->>'status' IN ('SOLD', 'ACCEPTED')
            THEN public.extract_analysis_sold_premium(ah.metadata, ah.analysis_result, ah.unified_result)
            ELSE 0
          END
        ), 0) AS "totalPremium",
        COALESCE(ROUND(AVG(ah.processing_time_ms) / 60000), 12)::INT AS "avgTimeMinutes",
        COALESCE(MODE() WITHIN GROUP (ORDER BY ah.domain), 'pyme') AS "topDomain"
      FROM public.organization_members om
      JOIN auth.users u ON om.user_id = u.id::text
      LEFT JOIN public.analysis_history ah ON ah.user_id = om.user_id AND ah.created_at >= v_since_date
      WHERE om.org_id = v_org_id
      GROUP BY om.user_id, u.raw_user_meta_data, u.email
      ORDER BY "totalComparisons" DESC
    ) a;

  ELSE
    SELECT
      COUNT(*)::INT,
      COUNT(CASE WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED') THEN 1 END)::INT,
      COALESCE(SUM(
        CASE
          WHEN metadata->>'status' IN ('SOLD', 'ACCEPTED')
          THEN public.extract_analysis_sold_premium(metadata, analysis_result, unified_result)
          ELSE 0
        END
      ), 0),
      COALESCE(ROUND(AVG(processing_time_ms) / 60000), 12)::INT
    INTO v_total_comparisons, v_sold_count, v_total_premium, v_avg_process_time
    FROM public.analysis_history
    WHERE created_at >= v_since_date;

    IF v_total_comparisons > 0 THEN
      v_conversion_rate := ROUND((v_sold_count::NUMERIC / v_total_comparisons::NUMERIC) * 100);
    END IF;

    SELECT COALESCE(jsonb_agg(d), '[]'::jsonb)
    INTO v_domain_dist
    FROM (
      SELECT
        domain AS "domainId",
        domain AS "domainName",
        COUNT(*)::INT AS "count",
        ROUND((COUNT(*)::NUMERIC / GREATEST(v_total_comparisons, 1)) * 100) AS "percentage"
      FROM public.analysis_history
      WHERE created_at >= v_since_date
      GROUP BY domain
      ORDER BY count DESC
    ) d;

    SELECT jsonb_build_object(
      'totalSnapshots', COUNT(*),
      'activeDomains', COUNT(DISTINCT domain),
      'activeInsurers', COUNT(DISTINCT insurer_name),
      'monthlyIngestionRate', COUNT(CASE WHEN anonymized_at >= now() - INTERVAL '30 days' THEN 1 END),
      'avgMarketScore', COALESCE(ROUND(AVG(score)), 0)
    )
    INTO v_daas_metrics
    FROM public.daas_market_snapshots;
  END IF;

  SELECT COALESCE(jsonb_agg(ins), '[]'::jsonb)
  INTO v_insurer_dist
  FROM (
    SELECT
      insurer_name AS "insurerName",
      COUNT(*)::INT AS "count",
      ROUND((COUNT(*)::NUMERIC / GREATEST((SELECT COUNT(*) FROM public.daas_market_snapshots), 1)) * 100) AS "percentage"
    FROM public.daas_market_snapshots
    GROUP BY insurer_name
    ORDER BY count DESC
    LIMIT 8
  ) ins;

  RETURN jsonb_build_object(
    'role', v_role,
    'totalComparisons', v_total_comparisons,
    'soldCount', v_sold_count,
    'conversionRate', v_conversion_rate,
    'totalPremium', v_total_premium,
    'avgProcessTimeMinutes', v_avg_process_time,
    'domainDistribution', v_domain_dist,
    'insurerDistribution', v_insurer_dist,
    'analystPerformance', v_analyst_perf,
    'daasMetrics', v_daas_metrics,
    'timeframeDays', p_timeframe_days,
    'generatedAt', now()
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_executive_analytics_summary(INT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_executive_analytics_summary(INT, TEXT, TEXT, UUID) TO authenticated, service_role;
