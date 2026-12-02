import { ParsedQuote } from './quoteParser';
import { auditReportCompliance, type RegulatoryAuditableQuote } from './regulatoryAuditService';
import { sanitizeForPostgres } from '../utils/stringUtils';
import {
  COLOMBIA_SMMLV_2026,
  computeCoverageValidityDates,
  formatIsoDate,
  parseIsoDate,
  type ContractDurationUnit,
} from '../utils/colombianCalendar';
import { calculateDecreto1082RceMinSmmlv } from './cumplimientoAuditService';
import type {
  CumplimientoGoverningGap,
  CumplimientoProcessStage,
  GoverningDocumentAudit,
  RegulatoryCheckResult,
} from '../types';
import type {
  CumplimientoCaseType,
  CumplimientoContractType,
  CumplimientoCoveragePhase,
  CumplimientoLegalRegime,
  CumplimientoPersonType,
  CumplimientoRceAdditionalCoverage,
  CumplimientoRequiredCoverageItem,
} from '../types/cumplimientoCase';

export interface GoverningRequiredCoverage {
  name: string;
  canonicalName?: string | null;
  percentageOfContract?: string | null;
  minimumAmount?: number | null;
  validityRule?: string | null;
  isMandatory?: boolean;
  notes?: string | null;
  rawTextSnippet?: string | null;
  pageNumber?: number | null;
}

export interface GoverningDocumentSpec {
  documentName: string;
  stage: CumplimientoProcessStage;
  legalRegime?: string | null;
  processOrContractNumber?: string | null;
  entityName?: string | null;
  contractorName?: string | null;
  contractOrBudgetValue?: number | null;
  contractDuration?: string | null;
  requiredCoverages: GoverningRequiredCoverage[];
}

export const MAX_PREPOLICY_TEXT_CHARS = 220000;

export const DEFAULT_RCE_ADDITIONAL_COVERAGES: ReadonlyArray<{
  code: string;
  label: string;
}> = [
  { code: 'CONTRATISTAS_SUBCONTRATISTAS', label: 'Contratistas y Subcontratistas' },
  { code: 'VEHICULOS_PROPIOS_NO_PROPIOS', label: 'Vehículos Propios y No Propios' },
  { code: 'RC_CRUZADA', label: 'RC Cruzada' },
  { code: 'RC_PATRONAL', label: 'RC Patronal' },
  { code: 'GASTOS_MEDICOS', label: 'Gastos Médicos' },
  {
    code: 'EXTRAPATRIMONIALES',
    label: 'Amparos Extrapatrimoniales (Daño Moral / Fisiológico)',
  },
  { code: 'LUCRO_CESANTE', label: 'Lucro Cesante (Perjuicios Patrimoniales)' },
];

export function normalizeStage(
  rawStage?: string | null,
  fallback: CumplimientoProcessStage = 'AUTO'
): CumplimientoProcessStage {
  const s = (rawStage || '').toUpperCase();
  if (s.includes('LICIT') || s.includes('PRECONTRACT') || s.includes('PLIEGO')) return 'LICITACION';
  if (s.includes('OTROSI') || s.includes('MODIFIC') || s.includes('ADICION')) return 'OTROSI';
  if (s.includes('CONTRAT') || s.includes('MINUTA') || s.includes('EJECUC')) return 'CONTRATO';
  return fallback;
}

export function normalizeLabel(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function extractNumericPercentage(raw?: string | null): number | null {
  if (!raw) return null;
  const match = raw.replace(',', '.').match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? parseFloat(match[1]!) : null;
}

export function extractNumericCOP(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      // Colombian/European format: 1.500.000,50
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,500,000.50
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    // Keep decimal dot only when it's a single dot followed by 1-2 decimal digits (e.g. 1500000.50)
    normalized = /^\d+\.\d{1,2}$/.test(cleaned) ? cleaned : cleaned.replace(/\./g, '');
  } else if (hasComma) {
    normalized = /^\d+,\d{1,2}$/.test(cleaned)
      ? cleaned.replace(',', '.')
      : cleaned.replace(/,/g, '');
  }

  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

export function parseValidityYears(raw?: string | null): number | null {
  if (!raw) return null;
  const years = raw.match(/(\d+)\s*a[ñn]o/i);
  if (years) return parseInt(years[1]!, 10);
  const months = raw.match(/(\d+)\s*mes/i);
  if (months) return parseInt(months[1]!, 10) / 12;
  return null;
}

/**
 * Convert a GoverningDocumentSpec into a synthetic ParsedQuote so it can be
 * prepended as the leading reference column ("Exigido en Pliego / Contrato")
 * in the unified comparison matrix.
 */
export function buildGoverningReferenceQuote(spec: GoverningDocumentSpec): ParsedQuote {
  return {
    insurerName:
      spec.stage === 'LICITACION'
        ? 'Pliego de Licitación'
        : spec.stage === 'OTROSI'
          ? 'Otrosí Modificatorio'
          : 'Contrato / Pliego Rector',
    policyName: spec.processOrContractNumber || spec.documentName,
    priceAnnual: spec.contractOrBudgetValue ?? 0,
    currency: 'COP',
    coverages: spec.requiredCoverages.map((req) => ({
      name: req.name,
      canonicalName: req.canonicalName || req.name,
      value:
        req.minimumAmount && req.minimumAmount > 0
          ? String(req.minimumAmount)
          : req.percentageOfContract || 'Exigido',
      deductible: req.validityRule ? `Vigencia exigida: ${req.validityRule}` : 'Sin deducible',
      percentageOfContract: req.percentageOfContract ?? null,
      coverageValidity: req.validityRule ?? null,
      confidence: 100,
      rawTextSnippet: req.rawTextSnippet ?? undefined,
      calculatedPage: req.pageNumber ?? undefined,
    })),
    specialConditions: [],
    rawText: '',
    parseConfidence: 100,
    cumplimientoDetails: {
      contractStage: spec.stage,
      legalRegime: spec.legalRegime ?? null,
      processOrContractNumber: spec.processOrContractNumber ?? null,
      afianzadoName: spec.contractorName ?? null,
      beneficiaryName: spec.entityName ?? null,
      contractOrBudgetValue: spec.contractOrBudgetValue ?? null,
      contractDuration: spec.contractDuration ?? null,
    },
  };
}

/**
 * Deterministic gap analysis comparing each insurer quote against the extracted
 * requirements of the Governing Document (Pliego / Minuta del Contrato / Otrosí).
 */
export function auditQuotesAgainstGoverningSpec(
  quotes: Array<{
    insurerName: string;
    coverages?: Array<{
      name: string;
      canonicalName?: string;
      value?: string;
      percentageOfContract?: string | null;
      coverageValidity?: string | null;
      isPositive?: boolean;
    }>;
  }>,
  spec: GoverningDocumentSpec
): GoverningDocumentAudit {
  const perInsurerStatus: GoverningDocumentAudit['perInsurerStatus'] = {};
  const required = spec.requiredCoverages;

  for (const quote of quotes) {
    const gaps: CumplimientoGoverningGap[] = [];
    let compliantCount = 0;

    for (const req of required) {
      const reqNorm = normalizeLabel(req.canonicalName || req.name);
      const reqTokens = reqNorm.split(/\s+/).filter((t) => t.length >= 4);

      const matched = (quote.coverages || []).find((cov) => {
        const covNorm = normalizeLabel(`${cov.canonicalName || ''} ${cov.name || ''}`);
        const valNorm = normalizeLabel(cov.value || '');
        const isIncluded =
          cov.isPositive !== false &&
          valNorm.length > 0 &&
          !['no incluido', 'no incluida', 'no informado', 'excluido', 'no cubre'].includes(valNorm);
        if (!isIncluded) return false;
        if (covNorm.includes(reqNorm) || reqNorm.includes(covNorm)) return true;
        return reqTokens.some((tok) => covNorm.includes(tok));
      });

      const reqAmountStr =
        req.minimumAmount && req.minimumAmount > 0
          ? `$${req.minimumAmount.toLocaleString('es-CO')}`
          : null;

      if (!matched) {
        gaps.push({
          coverageName: req.name,
          requiredPercentage: req.percentageOfContract ?? null,
          requiredAmount: reqAmountStr,
          requiredValidity: req.validityRule ?? null,
          status: 'MISSING',
          quotedValue: null,
          notes: `Amparo exigido en ${spec.documentName} pero no detectado en la cotización de ${quote.insurerName}.`,
        });
        continue;
      }

      const reasons: string[] = [];
      const reqPct = extractNumericPercentage(req.percentageOfContract);
      const covPct =
        extractNumericPercentage(matched.percentageOfContract) ??
        extractNumericPercentage(matched.value);

      if (reqPct !== null && covPct !== null && covPct + 0.01 < reqPct) {
        reasons.push(`% cotizado (${covPct}%) inferior al exigido (${reqPct}%)`);
      }

      const covAmount = extractNumericCOP(matched.value);
      if (
        req.minimumAmount &&
        req.minimumAmount > 0 &&
        covAmount !== null &&
        covAmount + 1 < req.minimumAmount
      ) {
        reasons.push(
          `Suma cotizada ($${covAmount.toLocaleString('es-CO')}) menor a la mínima exigida (${reqAmountStr})`
        );
      }

      const reqYears = parseValidityYears(req.validityRule);
      const covYears = parseValidityYears(matched.coverageValidity);
      if (reqYears !== null && covYears !== null && covYears + 0.05 < reqYears) {
        reasons.push(
          `Vigencia cotizada (${matched.coverageValidity}) inferior a ${req.validityRule}`
        );
      }

      if (reasons.length > 0) {
        gaps.push({
          coverageName: req.name,
          requiredPercentage: req.percentageOfContract ?? null,
          requiredAmount: reqAmountStr,
          requiredValidity: req.validityRule ?? null,
          status: 'PARTIAL_GAP',
          quotedValue: matched.value ?? null,
          notes: reasons.join('; '),
        });
      } else {
        compliantCount++;
        gaps.push({
          coverageName: req.name,
          requiredPercentage: req.percentageOfContract ?? null,
          requiredAmount: reqAmountStr,
          requiredValidity: req.validityRule ?? null,
          status: 'COMPLIANT',
          quotedValue: matched.value ?? null,
          notes: 'Cumple con los parámetros exigidos en el Documento Rector.',
        });
      }
    }

    perInsurerStatus[quote.insurerName] = {
      compliantCount,
      totalRequired: required.length,
      gaps,
    };
  }

  return {
    documentName: spec.documentName,
    stage: spec.stage,
    legalRegime: spec.legalRegime ?? null,
    processOrContractNumber: spec.processOrContractNumber ?? null,
    entityName: spec.entityName ?? null,
    contractorName: spec.contractorName ?? null,
    contractOrBudgetValue: spec.contractOrBudgetValue ?? null,
    contractDuration: spec.contractDuration ?? null,
    requiredCoverages: required.map((r) => ({
      name: r.name,
      percentageOfContract: r.percentageOfContract ?? null,
      minimumAmount: r.minimumAmount ?? null,
      validityRule: r.validityRule ?? null,
    })),
    perInsurerStatus,
  };
}

export function resolveCumplimientoStage(rawStage: unknown): CumplimientoProcessStage {
  const s = String(rawStage || 'AUTO').toUpperCase();
  if (s === 'LICITACION' || s === 'CONTRATO' || s === 'OTROSI') {
    return s;
  }
  return 'AUTO';
}

export function applyCumplimientoPostProcessing(
  comparisonResult: {
    cumplimientoStage?: CumplimientoProcessStage;
    governingAudit?: GoverningDocumentAudit;
    quotes?: Array<RegulatoryAuditableQuote>;
    regulatoryBacking?: { perQuoteCompliance: Record<string, RegulatoryCheckResult[]> };
  },
  requestedStage: CumplimientoProcessStage,
  governingSpec?: GoverningDocumentSpec
): void {
  comparisonResult.cumplimientoStage = governingSpec?.stage ?? requestedStage;
  if (governingSpec && comparisonResult.quotes) {
    comparisonResult.governingAudit = auditQuotesAgainstGoverningSpec(
      comparisonResult.quotes,
      governingSpec
    );
  }
  const resolvedStage = comparisonResult.cumplimientoStage || requestedStage;
  if (resolvedStage !== 'AUTO' && comparisonResult.quotes && comparisonResult.regulatoryBacking) {
    const stageHint =
      resolvedStage === 'LICITACION' ? 'PRECONTRACTUAL_LICITACION' : 'CONTRACTUAL_EJECUCION';
    const stageQuotes = comparisonResult.quotes.map((q) => ({
      ...q,
      cumplimientoDetails: {
        ...q.cumplimientoDetails,
        contractStage: stageHint,
      },
    }));
    comparisonResult.regulatoryBacking.perQuoteCompliance = auditReportCompliance(
      stageQuotes,
      'cumplimiento'
    );
  }
}

export function normalizeCaseType(
  raw?: string | null,
  fallback: CumplimientoCaseType = 'CONTRATO'
): CumplimientoCaseType {
  const s = (raw || '').toUpperCase();
  if (s.includes('LICIT') || s.includes('PLIEGO')) return 'LICITACION';
  if (s.includes('OTROSI') || s.includes('MODIFIC') || s.includes('ADICION')) return 'OTROSI';
  if (s.includes('CONTRAT') || s.includes('ORDEN') || s.includes('MINUTA')) return 'CONTRATO';
  return fallback;
}

export function normalizeLegalRegime(raw?: string | null): CumplimientoLegalRegime {
  const s = (raw || '').toUpperCase();
  if (s.includes('80') || s.includes('1082') || s.includes('ESTATAL') || s.includes('PUBLIC')) {
    return 'ESTATAL_LEY_80';
  }
  if (s.includes('ESPECIAL')) return 'REGIMEN_ESPECIAL';
  return 'PARTICULAR';
}

export function normalizeContractType(raw?: string | null): CumplimientoContractType {
  const s = (raw || '').toUpperCase();
  if (s.includes('OBRA')) return 'OBRA';
  if (s.includes('SUMINIST')) return 'SUMINISTRO';
  if (s.includes('COMPRA')) return 'ORDEN_DE_COMPRA';
  if (s.includes('ORDEN') && s.includes('SERVIC')) return 'ORDEN_DE_SERVICIO';
  if (s.includes('CONVEN')) return 'CONVENIO';
  if (s.includes('LICIT')) return 'LICITACION';
  if (s.includes('SERVIC') || s.includes('PRESTAC')) return 'PRESTACION_SERVICIOS';
  return 'OTRO';
}

export function normalizePersonType(
  raw?: string | null,
  nameHint?: string | null
): CumplimientoPersonType {
  const s = `${raw || ''} ${nameHint || ''}`.toUpperCase();
  if (s.includes('CONSORC')) return 'CONSORCIO';
  if (s.includes('UNION TEMPORAL') || s.includes('UNIÓN TEMPORAL') || /\bU\.?T\.?\b/.test(s)) {
    return 'UNION_TEMPORAL';
  }
  if (s.includes('NATURAL')) return 'NATURAL';
  return 'JURIDICA';
}

export function normalizeDurationUnit(
  raw?: unknown,
  textHint?: string
): ContractDurationUnit | null {
  const s = String(raw || textHint || '').toUpperCase();
  if (!s) return null;
  if (s.includes('HABIL') || s.includes('HÁBIL')) return 'DIAS_HABILES';
  if (s.includes('CALEND') || s.includes('CORRID') || s.includes('DIA') || s.includes('DÍA')) {
    return 'DIAS_CALENDARIO';
  }
  if (s.includes('MES')) return 'MESES';
  if (s.includes('ANO') || s.includes('AÑO') || s.includes('ANIO')) return 'ANIOS';
  return null;
}

export function inferCoveragePhase(name: string, rawPhase?: unknown): CumplimientoCoveragePhase {
  const explicit = String(rawPhase || '').toUpperCase();
  if (explicit === 'PRECONTRACTUAL') return 'PRECONTRACTUAL';
  if (explicit === 'POST_CONTRACTUAL') return 'POST_CONTRACTUAL';
  if (explicit === 'CONTRACTUAL') return 'CONTRACTUAL';
  const norm = normalizeLabel(name);
  if (norm.includes('seriedad')) return 'PRECONTRACTUAL';
  if (norm.includes('estabilidad') || norm.includes('post')) return 'POST_CONTRACTUAL';
  return 'CONTRACTUAL';
}

export function ensureQualityContractualAndPostSplit(
  coverages: CumplimientoRequiredCoverageItem[],
  contractStartIso: string,
  contractEndIso: string,
  includeSaturdays: boolean
): CumplimientoRequiredCoverageItem[] {
  const hasContractualQuality = coverages.some((c) => {
    const n = normalizeLabel(c.name);
    return n.includes('calidad') && c.phase === 'CONTRACTUAL';
  });
  const hasPostQuality = coverages.some((c) => {
    const n = normalizeLabel(c.name);
    return n.includes('calidad') && c.phase === 'POST_CONTRACTUAL';
  });

  const hasBothQualityPhases = hasContractualQuality && hasPostQuality;

  const out: CumplimientoRequiredCoverageItem[] = [];
  for (const cov of coverages) {
    const norm = normalizeLabel(cov.name);
    const isQuality =
      norm.includes('calidad del bien') ||
      norm.includes('calidad del servicio') ||
      norm.includes('calidad y correcto funcionamiento');

    if (isQuality && !hasBothQualityPhases) {
      const contractualDates = computeCoverageValidityDates(
        contractStartIso,
        contractEndIso,
        { phase: 'CONTRACTUAL' },
        includeSaturdays
      );
      const postDates = computeCoverageValidityDates(
        contractStartIso,
        contractEndIso,
        {
          phase: 'POST_CONTRACTUAL',
          additionalTermValue: cov.additionalTermValue,
          additionalTermUnit: cov.additionalTermUnit,
          validityRule: cov.validityRule,
        },
        includeSaturdays
      );
      out.push({
        ...cov,
        id: `${cov.id}-contractual`,
        name: `${cov.name} (Contractual)`,
        phase: 'CONTRACTUAL',
        estimatedStartDate: contractualDates.startDate,
        estimatedEndDate: contractualDates.endDate,
      });
      out.push({
        ...cov,
        id: `${cov.id}-post`,
        name: `${cov.name} (Post-contractual)`,
        phase: 'POST_CONTRACTUAL',
        estimatedStartDate: postDates.startDate,
        estimatedEndDate: postDates.endDate,
      });
      continue;
    }

    const dates = computeCoverageValidityDates(
      contractStartIso,
      contractEndIso,
      cov,
      includeSaturdays
    );
    out.push({
      ...cov,
      estimatedStartDate: cov.estimatedStartDate || dates.startDate,
      estimatedEndDate: cov.estimatedEndDate || dates.endDate,
    });
  }
  return out;
}

export function buildNormalizedRce(
  rawRce: Record<string, unknown> | undefined,
  contractValueCop: number | null,
  contractStartIso: string,
  contractEndIso: string
) {
  const smmlv = COLOMBIA_SMMLV_2026;
  const suggestedMinSmmlv = calculateDecreto1082RceMinSmmlv(contractValueCop, smmlv);
  if (!rawRce) {
    return {
      required: false,
      basicPloIncluded: false,
      suggestedMinSmmlv,
      subcoverages: [],
      additionalCoverages: DEFAULT_RCE_ADDITIONAL_COVERAGES.map((d) => ({
        code: d.code,
        label: d.label,
        included: false,
      })),
    };
  }

  const rawAdds = Array.isArray(rawRce.additionalCoverages)
    ? (rawRce.additionalCoverages as Array<Record<string, unknown>>)
    : [];
  const rawSubStrings = Array.isArray(rawRce.subcoverages)
    ? (rawRce.subcoverages as unknown[]).map((s) => sanitizeForPostgres(String(s)))
    : [];

  const additionalCoverages: CumplimientoRceAdditionalCoverage[] =
    DEFAULT_RCE_ADDITIONAL_COVERAGES.map((def) => {
      const found = rawAdds.find(
        (a) =>
          String(a.code || '').toUpperCase() === def.code ||
          normalizeLabel(String(a.label || '')).includes(normalizeLabel(def.label.split(' ')[0]!))
      );
      const matchedText = rawSubStrings.some((s) =>
        normalizeLabel(s).includes(normalizeLabel(def.label.split(' ')[0]!))
      );
      const sublimitSmmlv = typeof found?.sublimitSmmlv === 'number' ? found.sublimitSmmlv : null;
      return {
        code: def.code,
        label: def.label,
        included: Boolean(found?.included ?? matchedText),
        sublimitSmmlv,
        sublimitCop: sublimitSmmlv !== null ? Math.round(sublimitSmmlv * smmlv) : null,
        notes: typeof found?.notes === 'string' ? sanitizeForPostgres(found.notes) : null,
      };
    });

  let amountSmmlv =
    typeof rawRce.amountSmmlv === 'number' && rawRce.amountSmmlv > 0 ? rawRce.amountSmmlv : null;
  let amountCop = parsePositiveCopField(rawRce.amountCop);
  if (amountSmmlv === null && amountCop !== null && amountCop > 0) {
    amountSmmlv = Math.round((amountCop / smmlv) * 100) / 100;
  } else if (amountCop === null && amountSmmlv !== null && amountSmmlv > 0) {
    amountCop = Math.round(amountSmmlv * smmlv);
  }

  return {
    required: Boolean(rawRce.required),
    basicPloIncluded: rawRce.basicPloIncluded !== false,
    amountDescription:
      typeof rawRce.amountDescription === 'string'
        ? sanitizeForPostgres(rawRce.amountDescription)
        : null,
    amountCop,
    amountSmmlv,
    suggestedMinSmmlv,
    subcoverages: rawSubStrings,
    additionalCoverages,
    maxDeductibleRule:
      typeof rawRce.maxDeductibleRule === 'string'
        ? sanitizeForPostgres(rawRce.maxDeductibleRule)
        : null,
    validityRule:
      typeof rawRce.validityRule === 'string' ? sanitizeForPostgres(rawRce.validityRule) : null,
    startDate: contractStartIso,
    endDate: contractEndIso,
  };
}

export function boundDocumentText(fullText: string, maxChars = MAX_PREPOLICY_TEXT_CHARS): string {
  if (fullText.length <= maxChars) return fullText;
  const headChars = Math.floor(maxChars * 0.6);
  const tailChars = maxChars - headChars;
  return `${fullText.slice(0, headChars)}\n\n[... SECCIÓN INTERMEDIA OMITIDA POR LONGITUD ...]\n\n${fullText.slice(-tailChars)}`;
}

export function parseCopField(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') return extractNumericCOP(raw);
  return null;
}

export function parsePositiveCopField(raw: unknown): number | null {
  const val = parseCopField(raw);
  return val !== null && val > 0 ? val : null;
}

export function normalizeIsoDateString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = sanitizeForPostgres(raw).trim();
  if (!trimmed) return null;
  const isoParsed = parseIsoDate(trimmed);
  if (isoParsed) return formatIsoDate(isoParsed);
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1]!.padStart(2, '0');
    const month = dmyMatch[2]!.padStart(2, '0');
    const year = dmyMatch[3]!;
    const converted = parseIsoDate(`${year}-${month}-${day}`);
    if (converted) return formatIsoDate(converted);
  }
  return null;
}

export function extractDurationValueFromText(text?: string | null): number | null {
  if (!text) return null;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:d[ií]as?|mes(?:es)?|a[ñn]os?)/i);
  if (!match) return null;
  const num = parseFloat(match[1]!.replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function extractCopFromSnippet(snippet?: string | null): number | null {
  if (!snippet) return null;
  const match = snippet.match(/(?:\$|COP)\s*([\d.,]{4,})/i);
  return match ? extractNumericCOP(match[1]) : null;
}
