-- 039: Fix chat_messages.sources_used column type (INT -> JSONB) and add missing composite indexes

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'chat_messages'
      AND column_name = 'sources_used'
      AND data_type IN ('integer', 'bigint', 'smallint')
  ) THEN
    ALTER TABLE public.chat_messages
      ALTER COLUMN sources_used TYPE JSONB
      USING CASE
        WHEN sources_used IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('count', sources_used))
      END;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_subscription_id
  ON public.webhook_deliveries(subscription_id);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status_created
  ON public.webhook_deliveries(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analysis_history_org_created
  ON public.analysis_history(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analysis_history_user_created
  ON public.analysis_history(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_policies_org_end_date
  ON public.policies(org_id, end_date);
