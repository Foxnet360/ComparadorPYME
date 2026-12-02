import { useUI } from '../../contexts/UIContext';

export type ToastType = 'success' | 'error' | 'info';
export type ShowToastFn = (message: string, type?: ToastType) => void;

const CASE_TYPE_LABELS: Record<string, string> = {
  CONTRATO: 'Contrato',
  LICITACION: 'Licitación',
  OTROSI: 'Otrosí',
};

const CASE_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Borrador',
  READY_TO_QUOTE: 'Listo para cotizar',
  QUOTED: 'Cotizado',
  VALIDATED: 'Validado',
  ISSUED: 'Emitido',
  MODIFICATION_PENDING: 'Otrosí pendiente',
  CLOSED: 'Cerrado',
};

const VALIDATION_OVERALL_STATUS_LABELS: Record<string, string> = {
  COMPLIANT: 'Cumple',
  PARTIAL_GAP: 'Brechas parciales',
  CRITICAL_GAP: 'Brecha crítica',
  REJECTED_RISK: 'Riesgo de rechazo',
  NO_COTIZADO: 'No cotizado',
  INSUFFICIENT: 'Insuficiente',
};

const VALIDATION_TARGET_LABELS: Record<string, string> = {
  COTIZACION: 'Cotización de aseguradora',
  BORRADOR_POLIZA: 'Borrador de póliza',
  ANEXO_MODIFICACION: 'Anexo modificatorio / Otrosí',
};

const FIELD_CHECK_STATUS_LABELS: Record<string, string> = {
  MATCH: 'Coincide',
  MISMATCH: 'No coincide',
  MISSING: 'Faltante',
  REVIEW: 'Por revisar',
  NO_COTIZADO: 'No cotizado',
  INSUFFICIENT: 'Insuficiente',
  CRITICAL_GAP: 'Brecha crítica',
  PARTIAL_GAP: 'Brechas parciales',
};

const START_DATE_SOURCE_LABELS: Record<string, string> = {
  CONTRATO: 'Contrato',
  FIRMA: 'Fecha de firma',
  HOY: 'Fecha actual',
};

const ALERT_SEVERITY_LABELS: Record<string, string> = {
  INFO: 'Informativo',
  WARNING: 'Advertencia',
  CRITICAL: 'Crítico',
};

/**
 * Formats a numeric COP amount with Colombian locale currency formatting.
 */
export function formatCop(value: number | null | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Formats a COP amount converted to USD using the supplied TRM.
 */
export function formatUsd(cop: number | null | undefined, trm: number | null | undefined): string {
  if (typeof cop !== 'number' || typeof trm !== 'number' || trm <= 0) return 'USD —';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(cop / trm);
}

export function getCaseTypeLabel(caseType: string): string {
  return CASE_TYPE_LABELS[caseType] || caseType;
}

export function getCaseStatusLabel(status: string): string {
  return CASE_STATUS_LABELS[status] || status;
}

export function getValidationOverallStatusLabel(status: string): string {
  return VALIDATION_OVERALL_STATUS_LABELS[status] || status;
}

export function getValidationTargetLabel(target: string): string {
  return VALIDATION_TARGET_LABELS[target] || target;
}

export function getFieldCheckStatusLabel(status: string): string {
  return FIELD_CHECK_STATUS_LABELS[status] || status;
}

export function getStartDateSourceLabel(source: string): string {
  return START_DATE_SOURCE_LABELS[source] || source;
}

export function getAlertSeverityLabel(severity: string): string {
  return ALERT_SEVERITY_LABELS[severity] || severity;
}

/**
 * Reads UI toast dispatcher when rendered inside UIProvider, returning null otherwise.
 */
export function useOptionalShowToast(): ShowToastFn | null {
  try {
    return useUI().showToast;
  } catch {
    return null;
  }
}
