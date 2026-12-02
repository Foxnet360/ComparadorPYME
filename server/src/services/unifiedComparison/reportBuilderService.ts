import { ParsedQuote } from '../quoteParser';
import { quoteScorer } from '../quoteScorer';
import { checkClauseDocumentExists } from '../clauseCoverageValidator';
import {
  FINANCIAL_SECTION_ID,
  DEDUCTIBLE_SECTION_ID,
  isFinancialRowLabel,
  alignMatrixRowsToQuotes,
  extractMatrixInsurers,
  alignInsurerIndices,
} from './matrixTransformer';
import { extractCanonicalInsurerName, isKnownCanonicalInsurer } from './insurerSanitizer';
import { semanticMatcher } from '../semanticMatcher';
import { formatCOP } from '../../utils/formatCurrency';
import { parseColombianCurrency } from '../../utils/currencyParser';
import { getDomainIvaRate } from '../../shared/domainTaxRates';
import quoteBasedAuditor from '../quoteBasedAuditor';
import { contextualRiskAnalyzer } from '../contextualRiskAnalyzer';
import { warrantyComplianceAnalyzer } from '../warrantyComplianceAnalyzer';

import { FinancialBreakdown, MatrixRow, QuoteAnalysis, QuoteMetadata } from '../../types';
import { InsuranceDomain } from '../../types/domain';
import { buildRegulatoryBackingPayload } from '../regulatoryAuditService';
import type { RegulatoryCheckResult } from '../../types';
import { AnalysisType } from './comparisonSchema';

export interface UnifiedQuote {
  insurerName: string;
  policyName: string;
  priceMonthly: number;
  priceAnnual: number;
  currency: string;
  deductibles: string;
  expenses?: number;
  fees?: number;
  financialBreakdown?: FinancialBreakdown;
  coverages: Array<{
    name: string;
    value: string;
    deductible: string;
    isPositive: boolean;
    valueSource: 'extracted';
    confidence?: number;
    section?: string;
    categoryId?: number | string | null;
    canonicalName?: string;
    matchConfidence?: number;
    matchMethod?: 'thesaurus' | 'fuzzy' | 'embedding' | 'llm' | null;
  }>;
  alerts: Array<{
    level: string;
    title: string;
    description: string;
  }>;
  scoringBreakdown: Record<string, number>;
  clientAnalysis: string;
  technicalAnalysis: string;
  score: number;
  extractionConfidence: number;
  needsReview: boolean;
  isCritical: boolean;
  validationFlags: unknown[];
  validationSummary: string;
}

export interface UnifiedComparisonReport {
  quotes: UnifiedQuote[];
  recommendation: string;
  marketAnalysis: string;
  deductibleComparison: { insurer: string; deductibleText: string }[];
  timestamp: string;
  analysisVersion: string;
  id?: string;
  matrix?: MatrixRow[];
  quoteMetadata?: QuoteMetadata[];
  schemaVersion?: 1 | 2 | 3;
  analysisType?: AnalysisType;
  policyId?: string;
  renewalId?: string;
  domain?: string;
  regulatoryBacking?: {
    domain: string;
    displayName: string;
    tagline: string;
    primaryLaws: Array<{ code: string; title: string; summary: string }>;
    thesaurusHighlights: string[];
    advisoryIntroForClient?: string;
    perQuoteCompliance?: Record<string, RegulatoryCheckResult[]>;
  };
}

/**
 * Convert MatrixRow[] from unified engine to ComparisonReport format
 */
export async function matrixRowsToComparisonReport(
  matrixRows: MatrixRow[],
  quoteFiles: Express.Multer.File[],
  options?: {
    graphEnabled?: boolean;
    templateHintsEnabled?: boolean;
    domain?: InsuranceDomain;
    referenceQuote?: ParsedQuote;
  }
): Promise<UnifiedComparisonReport> {
  const domain = options?.domain ?? 'pyme';
  const rawFileInsurers = quoteFiles.map((f) => extractCanonicalInsurerName(f.originalname));

  const matrixInsurers = extractMatrixInsurers(matrixRows);
  const hasGoverningRefCol =
    matrixRows.some((r) => r.isGoverningReference || r.id === 'governing_document_column') ||
    (matrixInsurers[0]?.includes('(Referencia)') ?? false);
  const hasBaselineCol =
    matrixRows.some(
      (r) =>
        r.isBaseline ||
        r.id === 'baseline_column' ||
        (Array.isArray(r.cells) && r.cells[0]?.isBaseline === true)
    ) ||
    (matrixInsurers[0]?.includes('(Póliza Actual)') ?? false);
  const leadingRefOffset = hasGoverningRefCol || hasBaselineCol ? 1 : 0;
  const candidateMatrixInsurers =
    leadingRefOffset > 0 ? matrixInsurers.slice(leadingRefOffset) : matrixInsurers;

  const rawIndexMap =
    candidateMatrixInsurers.length > 0
      ? alignInsurerIndices(rawFileInsurers, candidateMatrixInsurers)
      : rawFileInsurers.map((_, idx) => idx);
  const indexMap = rawIndexMap.map((mIdx) => (mIdx >= 0 ? mIdx + leadingRefOffset : -1));

  const rawNamesWithMatrix = rawFileInsurers.map((fileInsurer, idx) => {
    const rawCandidateIdx = rawIndexMap[idx] ?? -1;
    const matrixInsurer =
      rawCandidateIdx >= 0 ? candidateMatrixInsurers[rawCandidateIdx] : undefined;
    if (matrixInsurer) {
      // Preserve product-qualified matrix label (e.g. "SURA - Plan Global")
      // when multiple quotes come from the same canonical insurer.
      const canonicalFromMatrix = extractCanonicalInsurerName(matrixInsurer);
      if (
        !isKnownCanonicalInsurer(fileInsurer) ||
        (canonicalFromMatrix === fileInsurer &&
          matrixInsurer.toLowerCase() !== fileInsurer.toLowerCase())
      ) {
        return matrixInsurer;
      }
    }
    return fileInsurer;
  });

  // Guarantee unique column labels even when filenames and matrix labels collapse
  const nameCounts = new Map<string, number>();
  const insurerNames = rawNamesWithMatrix.map((name) => {
    const key = name.toLowerCase();
    const count = (nameCounts.get(key) || 0) + 1;
    nameCounts.set(key, count);
    return count === 1 ? name : `${name} (Opción ${count})`;
  });

  const matchCoverageCache = new Map<string, ReturnType<typeof semanticMatcher.matchCoverage>>();

  if (typeof semanticMatcher.matchCoveragesBatch === 'function') {
    const graphEnabled = options?.graphEnabled ?? false;
    const uniqueLabelsToMatch = Array.from(
      new Set(
        matrixRows
          .filter(
            (row) =>
              row.type === 'data' &&
              row.sectionId !== FINANCIAL_SECTION_ID &&
              !row.id?.startsWith('warning_')
          )
          .map((row) =>
            graphEnabled && row.canonicalName ? row.canonicalName : row.label || 'Cobertura'
          )
      )
    );

    if (uniqueLabelsToMatch.length > 0) {
      const batchResults = await semanticMatcher.matchCoveragesBatch(uniqueLabelsToMatch, domain);
      if (batchResults instanceof Map) {
        for (const [label, matchResult] of batchResults.entries()) {
          if (matchResult) {
            matchCoverageCache.set(`${domain}:${label}`, Promise.resolve(matchResult));
          }
        }
      }
    }
  }

  const getCachedCoverageMatch = (coverageLabel: string) => {
    const cacheKey = `${domain}:${coverageLabel}`;
    let pending = matchCoverageCache.get(cacheKey);
    if (!pending) {
      pending = semanticMatcher.matchCoverage(coverageLabel, domain);
      matchCoverageCache.set(cacheKey, pending);
    }
    return pending;
  };

  const intermediateQuotes = await Promise.all(
    insurerNames.map(async (insurerName, idx) => {
      const coverages: UnifiedQuote['coverages'] = [];
      const alerts: UnifiedQuote['alerts'] = [];
      let priceAnnual = 0;
      const cellIdx = indexMap[idx] ?? -1;
      const cellConfidences: number[] = [];

      let currentSection: string | undefined;
      const rowsToProcess: Array<{
        rowId?: string;
        sectionId?: number;
        label: string;
        value: string;
        deductible: string;
        isExcluded: boolean;
        confidence?: number;
        section?: string;
      }> = [];

      matrixRows.forEach((row) => {
        if (row.type === 'header') {
          currentSection = row.label;
        } else if (row.type === 'data' && row.cells && cellIdx >= 0 && row.cells[cellIdx]) {
          if (row.sectionId === FINANCIAL_SECTION_ID) {
            return;
          }

          const cell = row.cells[cellIdx];
          const value = cell.value || '';

          if (typeof cell.confidence === 'number') {
            cellConfidences.push(cell.confidence);
          }

          if (row.id?.startsWith('warning_')) {
            if (value && value !== 'No informado') {
              alerts.push({
                level: 'WARNING',
                title: 'Alerta del Motor Unificado',
                description: value,
              });
            }
            return;
          }

          // If the row belongs to DEDUCIBLES section, cell.value is the deductible text itself
          const isDeductibleRow =
            row.sectionId === DEDUCTIBLE_SECTION_ID ||
            (currentSection && currentSection.toUpperCase().includes('DEDUCIBLE')) ||
            (row.label && row.label.toUpperCase().includes('DEDUCIBLE'));

          const deductibleVal = isDeductibleRow
            ? cell.notes ||
              (cell.value && cell.value !== 'No informado' ? cell.value : undefined) ||
              'No especificado'
            : cell.notes || 'No especificado';

          rowsToProcess.push({
            rowId: row.id,
            sectionId: row.sectionId,
            label: row.label || 'Cobertura',
            value: value === 'No informado' || value === 'N.C.' ? 'No incluido' : value,
            deductible: deductibleVal,
            isExcluded: cell.isExcluded,
            confidence: cell.confidence,
            section: currentSection,
          });
        }
      });

      for (const r of rowsToProcess) {
        const row = matrixRows.find(
          (matrixRow) =>
            matrixRow.type === 'data' &&
            ((r.rowId && matrixRow.id === r.rowId) ||
              (matrixRow.label === r.label &&
                (r.sectionId === undefined || matrixRow.sectionId === r.sectionId)))
        );
        const graphEnabled = options?.graphEnabled ?? false;
        let graphMapping:
          | {
              canonicalName: string;
              matchConfidence: number;
              matchMethod: string | null;
            }
          | undefined =
          graphEnabled && row?.canonicalName
            ? {
                canonicalName: row.canonicalName,
                matchConfidence: row.matchConfidence ?? 0,
                matchMethod: row.matchMethod ?? 'graph',
              }
            : undefined;

        let categoryId: number | string | null = null;
        if (graphMapping) {
          const categoryMatch = await getCachedCoverageMatch(graphMapping.canonicalName);
          categoryId = categoryMatch?.categoryId ?? null;
        } else {
          const matchResult = await getCachedCoverageMatch(r.label);
          categoryId = matchResult?.categoryId ?? null;
          graphMapping ??= {
            canonicalName: matchResult?.canonicalName ?? r.label,
            matchConfidence: matchResult?.confidence ?? 0,
            matchMethod: (matchResult?.method || null) as
              | 'thesaurus'
              | 'fuzzy'
              | 'embedding'
              | 'llm'
              | null,
          };
        }

        const isUnmapped = categoryId === null;
        if (isUnmapped) {
          const normalizedLabel = r.label
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          const billingKeywords = [
            'prima',
            'forma de pago',
            'bienes asegurados',
            'vigencia',
            'tomador',
            'asegurado',
            'poliza',
            'cotizacion',
            'gastos de expedicion',
            'iva',
            'tasa',
            'comision',
            'pago',
            'expedicion',
            'cuotas',
            'total a pagar',
          ];
          const shouldIgnore = billingKeywords.some((kw) => normalizedLabel.includes(kw));
          if (shouldIgnore) {
            continue;
          }
        }

        coverages.push({
          name: r.label,
          value: r.value,
          deductible: r.deductible,
          isPositive: !r.isExcluded,
          valueSource: 'extracted' as const,
          confidence: r.confidence,
          section: r.section,
          categoryId,
          canonicalName: graphMapping.canonicalName,
          matchConfidence: graphMapping.matchConfidence,
          matchMethod: graphMapping.matchMethod as
            | 'thesaurus'
            | 'fuzzy'
            | 'embedding'
            | 'llm'
            | null,
        });
      }

      const realConfidences = coverages.map((c) => {
        const extractionCertainty =
          typeof c.confidence === 'number'
            ? c.confidence > 1
              ? c.confidence / 100
              : c.confidence
            : 0.88;

        const matchConf = typeof c.matchConfidence === 'number' ? c.matchConfidence : 0.85;
        let methodMultiplier = 0.9;
        if (c.matchMethod === 'thesaurus' || (c.matchMethod as string) === 'graph') {
          methodMultiplier = 1.0;
        } else if (c.matchMethod === 'fuzzy') {
          methodMultiplier = 0.95;
        } else if (c.matchMethod === 'embedding') {
          methodMultiplier = 0.9;
        } else if (c.matchMethod === 'llm') {
          methodMultiplier = 0.85;
        }

        const semanticScore = matchConf * methodMultiplier;

        const hasValidValue =
          c.value !== undefined &&
          c.value !== null &&
          String(c.value).trim().length > 0 &&
          !['No informado', 'N.C.', 'NO ESPECIFICADO', 'No incluido'].includes(
            String(c.value).trim()
          );
        const hasValidDeductible =
          c.deductible &&
          c.deductible.trim().length > 0 &&
          !['No especificado', 'NO ESPECIFICADO', 'N/A'].includes(c.deductible.trim());

        const evidenceScore = (hasValidValue ? 0.75 : 0.5) + (hasValidDeductible ? 0.25 : 0.0);

        const weightedScore =
          extractionCertainty * 0.45 + semanticScore * 0.4 + evidenceScore * 0.15;
        return Math.round(Math.min(99, Math.max(65, weightedScore * 100)));
      });

      const validQuotedConfidences = realConfidences.filter((_, idx) => {
        const val = String(coverages[idx]?.value || '').trim();
        return !['No informado', 'N.C.', 'NO ESPECIFICADO', 'No incluido'].includes(val);
      });

      const avgCellConfidence =
        validQuotedConfidences.length > 0
          ? Math.round(
              validQuotedConfidences.reduce((sum, val) => sum + val, 0) /
                validQuotedConfidences.length
            )
          : realConfidences.length > 0
            ? Math.round(
                realConfidences.reduce((sum, val) => sum + val, 0) / realConfidences.length
              )
            : 88;

      coverages.forEach((c, idx) => {
        if (typeof c.confidence !== 'number') {
          const confScore = realConfidences[idx] ?? avgCellConfidence;
          c.confidence = confScore > 1 ? confScore / 100 : confScore;
        }
      });

      matrixRows.forEach((row) => {
        if (row.type === 'data' && row.cells && cellIdx >= 0 && row.cells[cellIdx]) {
          const matchingCoverageIdx = coverages.findIndex((cov) => cov.name === row.label);
          if (matchingCoverageIdx >= 0) {
            const conf = realConfidences[matchingCoverageIdx]!;
            row.cells[cellIdx]!.confidence = conf > 1 ? conf / 100 : conf;
          }
        }
      });

      // Cross-populate deductibles from deductible rows if coverage deductible is not specified
      coverages.forEach((cov) => {
        if (!cov.deductible || cov.deductible === 'No especificado') {
          const normCovName = (cov.canonicalName || cov.name || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

          // Find a deductible row matching coverage concepts
          const matchingDedRow = matrixRows.find((mr) => {
            if (mr.type !== 'data' || !mr.cells || cellIdx < 0 || !mr.cells[cellIdx]) return false;
            if (
              mr.sectionId !== DEDUCTIBLE_SECTION_ID &&
              !mr.label.toLowerCase().includes('deducible')
            ) {
              return false;
            }
            const normDedLabel = mr.label
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            const keyTokens = normCovName.split(/\s+/).filter((t) => t.length > 3);
            return keyTokens.some((tok) => normDedLabel.includes(tok));
          });

          if (matchingDedRow && matchingDedRow.cells[cellIdx]?.value) {
            const val = matchingDedRow.cells[cellIdx]!.value;
            if (val && val !== 'No informado' && val !== 'No especificado') {
              cov.deductible = val;
            }
          }
        }
      });

      const defaultPolicyName =
        domain === 'pyme'
          ? 'Cotización PYME'
          : `Cotización ${domain.charAt(0).toUpperCase() + domain.slice(1).replace('_', ' ')}`;

      const parsedQuote: ParsedQuote & {
        priceMonthly?: number;
        expenses?: number;
        fees?: number;
        financialBreakdown?: FinancialBreakdown;
      } = {
        insurerName,
        policyName: defaultPolicyName,
        priceAnnual,
        currency: 'COP',
        coverages: coverages.map((c, idx) => ({
          name: c.name,
          canonicalName: c.canonicalName || c.name,
          value: c.value,
          deductible: c.deductible,
          confidence: realConfidences[idx] ?? avgCellConfidence,
          categoryId: typeof c.categoryId === 'number' ? c.categoryId : null,
          matchConfidence: c.matchConfidence,
          matchMethod: c.matchMethod,
          valueSource: 'extracted' as const,
        })),
        specialConditions: alerts.map((a) => a.description),
        rawText: '',
        parseConfidence: avgCellConfidence,
      };

      return {
        insurerName,
        policyName: defaultPolicyName,
        priceAnnual,
        priceMonthly: Math.round(priceAnnual / 12),
        currency: 'COP',
        deductibles: coverages.map((c) => c.deductible).join('; '),
        coverages,
        alerts,
        avgCellConfidence,
        parsedQuote,
        expenses: undefined as number | undefined,
        fees: undefined as number | undefined,
        financialBreakdown: undefined as FinancialBreakdown | undefined,
      };
    })
  );

  const allParsedQuotes = intermediateQuotes.map((iq) => iq.parsedQuote);

  const isHighPriorityPremiumLabel = (label: string): boolean => {
    const norm = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (
      norm.includes('suma asegurada') ||
      norm.includes('valor asegurable') ||
      norm.includes('limite') ||
      norm.includes('deducible')
    ) {
      return false;
    }

    const highPriorityKeywords = [
      'total a pagar',
      'valor a pagar',
      'total liquidacion',
      'total liquidación',
      'total poliza',
      'total póliza',
      'prima con iva',
      'total prima',
      'prima total',
      'prima total anual',
      'prima minima',
      'prima mínima',
      'prima minima anual',
      'prima mínima anual',
      'costo total de la poliza',
      'costo total poliza',
      'total anual',
      'total propuesta',
      'valor de la poliza',
    ];

    const hasHighPriority = highPriorityKeywords.some((kw) => norm.includes(kw));
    if (hasHighPriority) return true;

    // Disqualify non-financial coverage rows that mention physical assets without an explicit total
    if (
      norm.includes('asegurad') ||
      norm.includes('asegurable') ||
      norm.includes('edificio') ||
      norm.includes('contenido') ||
      norm.includes('bienes') ||
      norm.includes('mercancia')
    ) {
      return false;
    }

    return false;
  };

  const isFallbackPremiumLabel = (label: string): boolean => {
    const norm = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (
      norm.includes('iva') ||
      norm.includes('gasto') ||
      norm.includes('expedicion') ||
      norm.includes('forma de pago') ||
      norm.includes('suma asegurada') ||
      norm.includes('valor asegurable') ||
      norm.includes('limite') ||
      norm.includes('deducible')
    ) {
      return false;
    }

    // Explicit net premium keywords (including Copropiedades e.g. "Prima Neta Bienes Comunes")
    if (
      norm.includes('prima neta') ||
      norm.includes('prima basica') ||
      norm.includes('prima básica') ||
      norm.includes('prima anual')
    ) {
      return true;
    }

    if (
      norm.includes('asegurad') ||
      norm.includes('asegurable') ||
      norm.includes('edificio') ||
      norm.includes('contenido') ||
      norm.includes('bienes')
    ) {
      return false;
    }
    return norm.includes('prima') || norm === 'total' || norm === 'total anual';
  };

  // Extract Financial Breakdown for each insurer
  const ivaRate = getDomainIvaRate(domain);
  const ivaDivisor = 1 + ivaRate;
  const isTaxExempt = ivaRate === 0;

  const normalizeFinLabel = (lbl: string) =>
    lbl
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const isNetRowLabel = (norm: string): boolean => {
    if (norm.includes('con iva') || norm.includes('iva incluido') || norm.includes('inc iva')) {
      return false;
    }
    return (
      norm.includes('prima neta') ||
      norm.includes('prima comercial') ||
      norm.includes('prima antes de iva') ||
      norm.includes('prima sin iva') ||
      norm.includes('prima basica') ||
      norm.includes('prima básica') ||
      norm === 'neto'
    );
  };

  const isExpRowLabel = (norm: string): boolean =>
    norm.includes('gasto') || norm.includes('expedici');

  const isIvaRowLabel = (norm: string): boolean =>
    norm.includes('iva') &&
    !norm.includes('con iva') &&
    !norm.includes('iva incluido') &&
    !norm.includes('inc. iva') &&
    !norm.includes('inc iva') &&
    !norm.includes('sin iva') &&
    !norm.includes('antes de iva');

  const financialRows = matrixRows.filter(
    (r) =>
      r.type === 'data' && (r.sectionId === FINANCIAL_SECTION_ID || isFinancialRowLabel(r.label))
  );

  for (let i = 0; i < insurerNames.length; i++) {
    const cellIdx = indexMap[i] ?? -1;
    if (cellIdx < 0) continue;

    let rawNet = 0;
    let rawExp = 0;
    let rawIva = 0;
    let rawTotal = 0;
    let fallbackPremium = 0;
    let detectedCurrency: 'COP' | 'USD' = 'COP';

    for (const row of financialRows) {
      const cell = row.cells[cellIdx];
      if (!cell || !cell.value) continue;
      if (/\bUSD\b|US\$/i.test(cell.value)) {
        detectedCurrency = 'USD';
      }
      const num = parseColombianCurrency(cell.value);
      if (num === null || num <= 0) continue;
      if (domain === 'hogar' && num > 100_000_000) continue;

      const norm = normalizeFinLabel(row.label);
      if (isNetRowLabel(norm)) {
        rawNet = num;
      } else if (isExpRowLabel(norm)) {
        rawExp = num;
      } else if (isIvaRowLabel(norm)) {
        rawIva = num;
      } else if (isHighPriorityPremiumLabel(row.label)) {
        rawTotal = num;
      } else if (fallbackPremium === 0 && isFallbackPremiumLabel(row.label)) {
        fallbackPremium = num;
      }
    }

    if (rawTotal === 0 && fallbackPremium > 0) {
      rawTotal = fallbackPremium;
    }

    // Reconciliación canónica
    let net = rawNet;
    let exp = rawExp;
    let iva = rawIva;
    let total = rawTotal;

    if (total > 0 && net === 0) {
      if (isTaxExempt) {
        iva = 0;
        exp = 0;
        net = total;
      } else {
        if (iva > 0 && iva < total) {
          const subtotal = total - iva;
          exp = Math.min(exp, subtotal);
          net = Math.max(0, subtotal - exp);
        } else {
          const subtotal = Math.round(total / ivaDivisor);
          iva = total - subtotal;
          exp = Math.min(exp, subtotal);
          net = Math.max(0, subtotal - exp);
        }
      }
    } else if (net > 0 && total === 0) {
      const subtotal = net + exp;
      iva = isTaxExempt ? 0 : iva > 0 ? iva : Math.round(subtotal * ivaRate);
      total = subtotal + iva;
    } else if (net > 0 && total > 0) {
      if (total > net) {
        const subtotal = net + exp;
        iva = isTaxExempt ? 0 : iva > 0 ? iva : Math.max(0, total - subtotal);
        if (!isTaxExempt && Math.abs(net + exp + iva - total) > 2) {
          iva = Math.max(0, total - (net + exp));
        }
      } else {
        const subtotal = net + exp;
        iva = isTaxExempt ? 0 : Math.round(subtotal * ivaRate);
        total = subtotal + iva;
      }
    } else if (fallbackPremium > 0) {
      if (isTaxExempt) {
        net = fallbackPremium;
        exp = 0;
        iva = 0;
        total = fallbackPremium;
      } else {
        const subtotal = Math.round(fallbackPremium / ivaDivisor);
        iva = fallbackPremium - subtotal;
        net = subtotal;
        exp = 0;
        total = fallbackPremium;
      }
    }

    const subtotal = net + exp;
    const breakdown: FinancialBreakdown = {
      netPremium: net,
      expenses: exp,
      subtotal,
      iva,
      totalPayable: total,
      periodicity: 'ANUAL',
      currency: detectedCurrency,
    };

    intermediateQuotes[i]!.priceAnnual = total;
    intermediateQuotes[i]!.priceMonthly = Math.round(total / 12);
    intermediateQuotes[i]!.currency = detectedCurrency;
    intermediateQuotes[i]!.expenses = exp;
    intermediateQuotes[i]!.fees = exp;
    intermediateQuotes[i]!.financialBreakdown = breakdown;

    intermediateQuotes[i]!.parsedQuote.priceAnnual = total;
    intermediateQuotes[i]!.parsedQuote.priceMonthly = Math.round(total / 12);
    intermediateQuotes[i]!.parsedQuote.currency = detectedCurrency;
    intermediateQuotes[i]!.parsedQuote.priceMonthly = Math.round(total / 12);
    intermediateQuotes[i]!.parsedQuote.expenses = exp;
    intermediateQuotes[i]!.parsedQuote.fees = exp;
    intermediateQuotes[i]!.parsedQuote.financialBreakdown = breakdown;
  }

  let baselineQuote: ParsedQuote | undefined = options?.referenceQuote;
  if (!baselineQuote && hasBaselineCol) {
    let baselinePriceAnnual = 0;
    const baselineCoverages: ParsedQuote['coverages'] = [];
    for (const row of matrixRows) {
      if (row.type !== 'data' || row.id?.startsWith('warning_')) continue;
      const cell = row.cells?.[0];
      if (!cell) continue;
      if (row.sectionId === FINANCIAL_SECTION_ID) {
        if (
          row.id === 'premium_total' ||
          /total\s*a\s*pagar|prima\s*total|total\s*anual/i.test(row.label || '')
        ) {
          const parsed = parseColombianCurrency(cell.value || '');
          if (parsed && parsed > 0) baselinePriceAnnual = parsed;
        }
        continue;
      }
      if (cell.value && !cell.isExcluded && cell.value !== 'No informado') {
        baselineCoverages.push({
          name: row.label || 'Cobertura',
          canonicalName: row.canonicalName || row.label || 'Cobertura',
          value: cell.value,
          deductible: cell.notes || 'No especificado',
          confidence: cell.confidence ?? 100,
        });
      }
    }
    if (baselinePriceAnnual > 0 || baselineCoverages.length > 0) {
      baselineQuote = {
        insurerName: matrixInsurers[0] || 'Póliza Actual',
        policyName: 'Póliza Actual',
        priceAnnual: baselinePriceAnnual,
        currency: 'COP',
        coverages: baselineCoverages,
        specialConditions: [],
        parseConfidence: 100,
        rawText: '',
      };
    }
  }
  const renewalContext = baselineQuote ? { baseline: baselineQuote } : undefined;

  const quotes: UnifiedQuote[] = await Promise.all(
    intermediateQuotes.map(async (iq) => {
      const scoringResult = await quoteScorer.calculateScore(
        iq.parsedQuote,
        [],
        allParsedQuotes,
        undefined,
        undefined,
        domain,
        renewalContext
      );

      const audit = quoteBasedAuditor.auditQuote(
        {
          insurerName: iq.insurerName,
          policyName: iq.policyName,
          priceAnnual: iq.priceAnnual,
          currency: iq.currency,
          coverages: iq.coverages,
          alerts: [],
          scoringBreakdown: { ...scoringResult.breakdown },
          clientAnalysis: `Análisis generado por el Motor Unificado para ${iq.insurerName}`,
          technicalAnalysis: '',
          score: scoringResult.totalScore,
          deductibles: iq.deductibles,
          rawText: '',
        } as unknown as QuoteAnalysis,
        intermediateQuotes as unknown as QuoteAnalysis[],
        domain
      );

      const combinedAlerts = [...iq.alerts];
      if (audit.alerts) {
        audit.alerts.forEach((alert) => {
          const exists = combinedAlerts.some(
            (existing) => existing.description === alert.description
          );
          if (!exists) {
            combinedAlerts.push({
              level: alert.level,
              title: alert.title,
              description: alert.description,
            });
          }
        });
      }

      const hasExtractedCoverage = iq.coverages.some(
        (c) => c.value && c.value !== 'No incluido' && c.value !== 'No informado'
      );
      const isFailed = iq.priceAnnual <= 0 && !hasExtractedCoverage;
      if (isFailed) {
        combinedAlerts.unshift({
          level: 'CRITICAL',
          title: 'Error de extracción en cotización',
          description: `No se pudieron extraer primas ni coberturas válidas para ${iq.insurerName}.`,
        });
      }

      const hasClauseDocument = await checkClauseDocumentExists(iq.insurerName);

      return {
        insurerName: iq.insurerName,
        policyName: iq.policyName,
        priceMonthly: iq.priceMonthly,
        priceAnnual: iq.priceAnnual,
        currency: iq.currency,
        deductibles: iq.deductibles,
        expenses: iq.expenses,
        fees: iq.fees,
        financialBreakdown: iq.financialBreakdown,
        coverages: iq.coverages,
        alerts: combinedAlerts,
        scoringBreakdown: scoringResult.breakdown as unknown as Record<string, number>,
        clientAnalysis: isFailed
          ? `Error de extracción: no se obtuvieron datos válidos para ${iq.insurerName}.`
          : audit.summary || `Análisis para ${iq.insurerName}`,
        technicalAnalysis: isFailed
          ? 'Extracción fallida (sin prima ni coberturas válidas).'
          : `Puntaje de cobertura: ${scoringResult.breakdown.coverage}/100. Deducibles: ${scoringResult.breakdown.deductibles}/100.`,
        score: isFailed ? 0 : scoringResult.totalScore,
        isFailed,
        extractionConfidence: iq.avgCellConfidence,
        needsReview: isFailed || iq.avgCellConfidence < 70,
        isCritical: isFailed || iq.avgCellConfidence < 50,
        isRagAvailable: hasClauseDocument,
        validationFlags: [],
        validationSummary: `Confianza de extracción: ${iq.avgCellConfidence}%. ${iq.coverages.length} coberturas procesadas.`,
        crossReferenceSummary: {
          verified: hasClauseDocument ? 1 : 0,
          phantom: 0,
          unverified: 0,
          mandatoryMissing: 0,
          optionalMissing: 0,
          criticalAlerts: combinedAlerts.filter(
            (a) => a.level === 'CRITICAL' || a.level === 'critical'
          ).length,
          warnings: combinedAlerts.filter((a) => a.level === 'WARNING' || a.level === 'warning')
            .length,
        },
        clauseValidation: {
          hasClauseDocument,
          verifiedCount: 0,
          phantomCount: 0,
          mandatoryMissingCount: 0,
          optionalMissingCount: 0,
          scoreImpact: 0,
        },
        deductibleAnalysis: null,
        contextualRisk: (() => {
          const exclusionTexts = [
            ...(iq.coverages || []).filter((c) => !c.isPositive && c.name).map((c) => c.name),
            ...(audit.missingCoverages || [])
              .map((m) => `${m.categoryName}: ${m.reason}`)
              .filter(Boolean),
          ];
          return exclusionTexts.length > 0
            ? contextualRiskAnalyzer.contextualizeExclusions(exclusionTexts)
            : null;
        })(),
        warrantyCompliance: (() => {
          const conditionTexts =
            iq.parsedQuote.specialConditions && iq.parsedQuote.specialConditions.length > 0
              ? iq.parsedQuote.specialConditions
              : (audit.specialConditions || []).map((c) => c.text).filter(Boolean);
          return conditionTexts.length > 0
            ? warrantyComplianceAnalyzer.analyzeConditions(conditionTexts)
            : null;
        })(),
        legalOpinion: null,
        quoteAudit: {
          deductibleRisks: audit.deductibleRisks,
          missingCoverages: audit.missingCoverages,
          specialConditions: audit.specialConditions,
          negotiationPoints: audit.negotiationPoints,
          competitiveAdvantages: audit.competitiveAdvantages,
          overallRiskScore: audit.overallRiskScore,
          summary: audit.summary,
        },
      };
    })
  );

  quotes.sort((a, b) => {
    const aFailed = (a as UnifiedQuote & { isFailed?: boolean }).isFailed ? 1 : 0;
    const bFailed = (b as UnifiedQuote & { isFailed?: boolean }).isFailed ? 1 : 0;
    if (aFailed !== bFailed) return aFailed - bFailed;
    return b.score - a.score;
  });
  const bestQuote =
    quotes.find(
      (q) => !(q as UnifiedQuote & { isFailed?: boolean }).isFailed && q.priceAnnual > 0
    ) ||
    quotes.find((q) => !(q as UnifiedQuote & { isFailed?: boolean }).isFailed) ||
    quotes[0];

  const alignedMatrixRows = alignMatrixRowsToQuotes(matrixRows, quotes, domain);
  const regulatoryBacking = buildRegulatoryBackingPayload(quotes, domain);

  return {
    quotes,
    matrix: alignedMatrixRows,
    domain,
    regulatoryBacking,
    recommendation: bestQuote
      ? `Mejor opción: ${bestQuote.insurerName} con score de ${bestQuote.score}/100. Análisis generado por el Motor Unificado de Comparación.`
      : 'No se pudieron analizar las cotizaciones',
    marketAnalysis: `Se analizaron ${quotes.length} cotizaciones de seguros ${domain.toUpperCase()} usando el Motor Unificado. ${
      bestQuote ? `Prima anual: ${formatCOP(bestQuote.priceAnnual)} COP` : ''
    }`,
    deductibleComparison: quotes.map((q) => ({
      insurer: q.insurerName,
      deductibleText: q.deductibles || 'No especificado',
    })),
    timestamp: new Date().toISOString(),
    analysisVersion: '3.0-unified',
  };
}
