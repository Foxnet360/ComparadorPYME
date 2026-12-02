import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  FileDown,
  FileText,
  GitBranchPlus,
  Loader2,
  Plus,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '../common/ConfirmModal';
import { CumplimientoChecklistTab } from './CumplimientoChecklistTab';
import { CumplimientoValidationTab } from './CumplimientoValidationTab';
import {
  formatCop,
  formatUsd,
  getAlertSeverityLabel,
  getCaseTypeLabel,
  getStartDateSourceLabel,
  useOptionalShowToast,
} from './cumplimientoLabels';
import { fetchOfficialTrm } from '../../services/cumplimientoService';
import {
  COLOMBIA_SMMLV_2026,
  addContractTerm,
  computeCoverageValidityDates,
} from '../../utils/colombianCalendar';
import {
  exportPrepolicyToDocx,
  exportPrepolicyToPdf,
  formatPrepolicyForClipboard,
} from '../../utils/cumplimientoSlipExport';
import type {
  CumplimientoCase,
  CumplimientoCaseStatus,
  CumplimientoChecklistItem,
  CumplimientoContractType,
  CumplimientoCoveragePhase,
  CumplimientoDisplayCurrency,
  CumplimientoDurationUnit,
  CumplimientoLegalRegime,
  CumplimientoPersonType,
  CumplimientoPrepolicyData,
  CumplimientoRceAdditionalCoverage,
  CumplimientoRequiredCoverageItem,
  CumplimientoValidationTarget,
} from '../../types';

interface CumplimientoCaseDetailProps {
  caseRecord: CumplimientoCase;
  saving: boolean;
  validating: boolean;
  creatingMod: boolean;
  onBack: () => void;
  onSave: (patch: {
    title?: string;
    status?: CumplimientoCaseStatus;
    prepolicyData?: CumplimientoPrepolicyData;
    checklistData?: CumplimientoChecklistItem[];
  }) => Promise<boolean | void>;
  onValidate: (params: {
    files: File[];
    validationTarget: CumplimientoValidationTarget;
    clauseIds: string[];
  }) => Promise<boolean | void>;
  onCreateModification: (files: File[]) => Promise<void>;
}

const CONTRACT_TYPES: Array<{ id: CumplimientoContractType; label: string }> = [
  { id: 'PRESTACION_SERVICIOS', label: 'Prestación de Servicios' },
  { id: 'OBRA', label: 'Obra' },
  { id: 'SUMINISTRO', label: 'Suministro' },
  { id: 'ORDEN_DE_COMPRA', label: 'Orden de Compra' },
  { id: 'ORDEN_DE_SERVICIO', label: 'Orden de Servicio' },
  { id: 'CONVENIO', label: 'Convenio' },
  { id: 'LICITACION', label: 'Licitación' },
  { id: 'OTRO', label: 'Otro' },
];

const DEFAULT_RCE_ADDITIONALS: Array<{ code: string; label: string }> = [
  { code: 'CONTRATISTAS_SUBCONTRATISTAS', label: 'Contratistas y Subcontratistas' },
  { code: 'VEHICULOS_PROPIOS_NO_PROPIOS', label: 'Vehículos Propios y No Propios' },
  { code: 'RC_CRUZADA', label: 'RC Cruzada' },
  { code: 'RC_PATRONAL', label: 'RC Patronal' },
  { code: 'GASTOS_MEDICOS', label: 'Gastos Médicos' },
  { code: 'EXTRAPATRIMONIALES', label: 'Amparos Extrapatrimoniales' },
  { code: 'LUCRO_CESANTE', label: 'Lucro Cesante' },
];

function mergeRceAdditionals(
  existing?: CumplimientoRceAdditionalCoverage[]
): CumplimientoRceAdditionalCoverage[] {
  return DEFAULT_RCE_ADDITIONALS.map((def) => {
    const found = existing?.find((a) => a.code === def.code);
    return (
      found || {
        code: def.code,
        label: def.label,
        included: false,
      }
    );
  });
}

function buildInitialPrepolicy(
  data: CumplimientoPrepolicyData,
  fallbackTrm?: { trmValue?: number | null; trmDate?: string | null }
): CumplimientoPrepolicyData {
  return {
    ...data,
    trmValue: data.trmValue ?? fallbackTrm?.trmValue ?? null,
    trmDate: data.trmDate ?? fallbackTrm?.trmDate ?? null,
    smmlvValue: data.smmlvValue || COLOMBIA_SMMLV_2026,
    displayCurrency: data.displayCurrency || 'COP',
    rceRequirement: {
      required: Boolean(data.rceRequirement?.required),
      basicPloIncluded: data.rceRequirement?.basicPloIncluded !== false,
      amountSmmlv: data.rceRequirement?.amountSmmlv ?? null,
      amountCop: data.rceRequirement?.amountCop ?? null,
      suggestedMinSmmlv: data.rceRequirement?.suggestedMinSmmlv ?? null,
      subcoverages: data.rceRequirement?.subcoverages || [],
      additionalCoverages: mergeRceAdditionals(data.rceRequirement?.additionalCoverages),
      maxDeductibleRule: data.rceRequirement?.maxDeductibleRule ?? null,
      validityRule: data.rceRequirement?.validityRule ?? null,
      startDate: data.rceRequirement?.startDate || data.contractStartDate || null,
      endDate: data.rceRequirement?.endDate || data.contractEndDate || null,
    },
  };
}

export const CumplimientoCaseDetail: React.FC<CumplimientoCaseDetailProps> = ({
  caseRecord,
  saving,
  validating,
  creatingMod,
  onBack,
  onSave,
  onValidate,
  onCreateModification,
}) => {
  const [activeTab, setActiveTab] = useState<'PREPOLICY' | 'CHECKLIST' | 'VALIDATION'>('PREPOLICY');
  const [title, setTitle] = useState(caseRecord.title);
  const [status, setStatus] = useState<CumplimientoCaseStatus>(caseRecord.status);
  const [prepolicy, setPrepolicy] = useState<CumplimientoPrepolicyData>(() =>
    buildInitialPrepolicy(caseRecord.prepolicy_data)
  );
  const [checklist, setChecklist] = useState<CumplimientoChecklistItem[]>(
    caseRecord.checklist_data || []
  );
  const [isDirty, setIsDirty] = useState(false);
  const [confirmBackOpen, setConfirmBackOpen] = useState(false);
  const [coverageIdxToDelete, setCoverageIdxToDelete] = useState<number | null>(null);
  const [showRecalcBanner, setShowRecalcBanner] = useState(false);
  const [autoSavingForValidation, setAutoSavingForValidation] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRecordMetaRef = useRef({ id: caseRecord.id, updatedAt: caseRecord.updated_at });
  const showToast = useOptionalShowToast();

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prevMeta = prevRecordMetaRef.current;
    if (prevMeta.id === caseRecord.id && prevMeta.updatedAt === caseRecord.updated_at) {
      return;
    }
    prevRecordMetaRef.current = { id: caseRecord.id, updatedAt: caseRecord.updated_at };
    setTitle(caseRecord.title);
    setStatus(caseRecord.status);
    setPrepolicy((prev) =>
      buildInitialPrepolicy(caseRecord.prepolicy_data, {
        trmValue: prev.trmValue,
        trmDate: prev.trmDate,
      })
    );
    setChecklist(caseRecord.checklist_data || []);
    setIsDirty(false);
    setShowRecalcBanner(false);
  }, [caseRecord]);

  useEffect(() => {
    if (prepolicy.trmValue) return;
    let active = true;
    fetchOfficialTrm()
      .then((trm) => {
        if (!active) return;
        setPrepolicy((prev) =>
          prev.trmValue
            ? prev
            : {
                ...prev,
                trmValue: trm.value,
                trmDate: trm.validFrom,
                smmlvValue: trm.smmlv2026 || prev.smmlvValue || COLOMBIA_SMMLV_2026,
              }
        );
      })
      .catch(() => {
        // Keep manual TRM editable if network unavailable
      });
    return () => {
      active = false;
    };
  }, [prepolicy.trmValue]);

  const showFeedback = (text: string, tone: 'success' | 'error' = 'success') => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setActionFeedback({ text, tone });
    feedbackTimerRef.current = setTimeout(() => {
      setActionFeedback(null);
      feedbackTimerRef.current = null;
    }, 3500);
    showToast?.(text, tone);
  };

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    setIsDirty(true);
  };

  const handleStatusChange = (nextStatus: CumplimientoCaseStatus) => {
    setStatus(nextStatus);
    setIsDirty(true);
  };

  const updatePrepolicy = (
    next:
      | CumplimientoPrepolicyData
      | ((prev: CumplimientoPrepolicyData) => CumplimientoPrepolicyData)
  ) => {
    setPrepolicy(next);
    setIsDirty(true);
  };

  const handleChecklistChange = (nextItems: CumplimientoChecklistItem[]) => {
    setChecklist(nextItems);
    setIsDirty(true);
  };

  const buildCurrentRecord = (): CumplimientoCase => ({
    ...caseRecord,
    title,
    status,
    prepolicy_data: prepolicy,
    checklist_data: checklist,
  });

  const handleSavePrepolicy = async (): Promise<boolean> => {
    try {
      const result = await onSave({
        title,
        status,
        prepolicyData: prepolicy,
        checklistData: checklist,
      });
      if (result === false) {
        showFeedback('No se pudieron guardar los cambios.', 'error');
        return false;
      }
      setIsDirty(false);
      showFeedback('Cambios guardados correctamente.', 'success');
      return true;
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Error al guardar los cambios.', 'error');
      return false;
    }
  };

  const handleBackClick = () => {
    if (isDirty) {
      setConfirmBackOpen(true);
      return;
    }
    onBack();
  };

  const handleValidateWithAutoSave = async (params: {
    files: File[];
    validationTarget: CumplimientoValidationTarget;
    clauseIds: string[];
  }): Promise<boolean | void> => {
    if (isDirty) {
      setAutoSavingForValidation(true);
      try {
        const saved = await handleSavePrepolicy();
        if (!saved) {
          return false;
        }
      } finally {
        setAutoSavingForValidation(false);
      }
    }
    return onValidate(params);
  };

  const handleExportPdf = () => {
    try {
      exportPrepolicyToPdf(buildCurrentRecord());
      showFeedback('Slip PDF exportado correctamente.', 'success');
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Error exportando Slip PDF.', 'error');
    }
  };

  const handleExportDocx = async () => {
    try {
      await exportPrepolicyToDocx(buildCurrentRecord());
      showFeedback('Slip Word (.docx) exportado correctamente.', 'success');
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : 'Error exportando Slip Word (.docx).',
        'error'
      );
    }
  };

  const handleCopyClipboard = async () => {
    try {
      await navigator.clipboard.writeText(formatPrepolicyForClipboard(buildCurrentRecord()));
      setCopied(true);
      showFeedback('Resumen copiado al portapapeles.', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showFeedback('No se pudo copiar al portapapeles.', 'error');
    }
  };

  const handleRecalculateCoverageAmounts = () => {
    const val = prepolicy.contractValue;
    if (typeof val !== 'number' || val <= 0) return;
    updatePrepolicy((prev) => ({
      ...prev,
      requiredCoverages: prev.requiredCoverages.map((cov) => {
        if (typeof cov.percentageNumeric === 'number' && !Number.isNaN(cov.percentageNumeric)) {
          return {
            ...cov,
            minimumAmount: Math.round((val * cov.percentageNumeric) / 100),
          };
        }
        return cov;
      }),
    }));
    setShowRecalcBanner(false);
    showFeedback('Valores asegurados recalculados según porcentaje.', 'success');
  };

  const recalculateDates = (draft: CumplimientoPrepolicyData): CumplimientoPrepolicyData => {
    const startIso =
      draft.contractStartDate ||
      draft.contractSignatureDate ||
      new Date().toISOString().slice(0, 10);
    const endIso =
      draft.durationValue && draft.durationUnit
        ? addContractTerm(
            startIso,
            draft.durationValue,
            draft.durationUnit,
            Boolean(draft.includeSaturdays)
          )
        : draft.contractEndDate || startIso;

    const updatedCoverages = draft.requiredCoverages.map((cov) => {
      const dates = computeCoverageValidityDates(
        startIso,
        endIso,
        cov,
        Boolean(draft.includeSaturdays)
      );
      return {
        ...cov,
        estimatedStartDate: dates.startDate,
        estimatedEndDate: dates.endDate,
      };
    });

    return {
      ...draft,
      contractStartDate: startIso,
      contractEndDate: endIso,
      requiredCoverages: updatedCoverages,
      rceRequirement: draft.rceRequirement
        ? { ...draft.rceRequirement, startDate: startIso, endDate: endIso }
        : undefined,
    };
  };

  const updateCoverage = (idx: number, patch: Partial<CumplimientoRequiredCoverageItem>) => {
    const next = [...prepolicy.requiredCoverages];
    const current = next[idx];
    if (!current) return;
    const merged = { ...current, ...patch };
    if (
      patch.percentageNumeric !== undefined &&
      patch.percentageNumeric !== null &&
      typeof prepolicy.contractValue === 'number' &&
      prepolicy.contractValue > 0
    ) {
      merged.minimumAmount = Math.round((prepolicy.contractValue * patch.percentageNumeric) / 100);
      merged.percentageOfContract = `${patch.percentageNumeric}%`;
    }
    next[idx] = merged;
    updatePrepolicy({ ...prepolicy, requiredCoverages: next });
  };

  const addCoverageRow = () => {
    updatePrepolicy({
      ...prepolicy,
      requiredCoverages: [
        ...prepolicy.requiredCoverages,
        {
          id: `cov-${Date.now()}`,
          name: 'Nuevo Amparo',
          phase: 'CONTRACTUAL',
          percentageOfContract: '10%',
          percentageNumeric: 10,
          minimumAmount:
            typeof prepolicy.contractValue === 'number'
              ? Math.round(prepolicy.contractValue * 0.1)
              : null,
          estimatedStartDate: prepolicy.contractStartDate || null,
          estimatedEndDate: prepolicy.contractEndDate || null,
          validityRule: '',
          isMandatory: true,
        },
      ],
    });
  };

  const removeCoverageRow = (idx: number) => {
    updatePrepolicy({
      ...prepolicy,
      requiredCoverages: prepolicy.requiredCoverages.filter((_, i) => i !== idx),
    });
  };

  const smmlv = prepolicy.smmlvValue || COLOMBIA_SMMLV_2026;
  const showUsd = prepolicy.displayCurrency === 'USD' || prepolicy.displayCurrency === 'BOTH';
  const rce = prepolicy.rceRequirement || {
    required: false,
    basicPloIncluded: true,
    subcoverages: [],
    additionalCoverages: mergeRceAdditionals(),
  };
  const extractionWarnings = prepolicy.extractionWarnings || [];
  const missingContractValue =
    prepolicy.contractValue === null ||
    prepolicy.contractValue === undefined ||
    prepolicy.contractValue <= 0;
  const missingCoverages = prepolicy.requiredCoverages.length === 0;
  const hasExtractionIssues =
    extractionWarnings.length > 0 || missingContractValue || missingCoverages;

  return (
    <div className="space-y-5" data-testid="cumplimiento-case-detail">
      {/* Top Action Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBackClick}
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
            aria-label="Volver a casos"
          >
            <ArrowLeft className="w-4 h-4 text-slate-700" />
          </button>
          <div>
            <input
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              className="text-base font-bold text-slate-900 border-b border-transparent focus:border-indigo-500 outline-none bg-transparent w-full sm:w-96"
            />
            <p className="text-[11px] text-slate-500">
              {getCaseTypeLabel(caseRecord.case_type)} · Documentos:{' '}
              {caseRecord.governing_document_names.join(', ')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <span
              className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
              data-testid="unsaved-changes-badge"
            >
              Cambios sin guardar
            </span>
          )}
          {actionFeedback && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                actionFeedback.tone === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
              data-testid="cumplimiento-status-badge"
            >
              <CheckCircle2 className="w-3 h-3" />
              {actionFeedback.text}
            </span>
          )}

          <select
            value={status}
            onChange={(e) => handleStatusChange(e.target.value as CumplimientoCaseStatus)}
            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50"
          >
            <option value="DRAFT">Borrador</option>
            <option value="READY_TO_QUOTE">Listo para cotizar</option>
            <option value="QUOTED">Cotizado</option>
            <option value="VALIDATED">Validado</option>
            <option value="ISSUED">Emitido</option>
            <option value="MODIFICATION_PENDING">Otrosí pendiente</option>
            <option value="CLOSED">Cerrado</option>
          </select>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            PDF Slip
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Word (.docx)
          </button>

          <button
            type="button"
            onClick={handleCopyClipboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied ? 'Copiado' : 'Correo / WhatsApp'}
          </button>

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 cursor-pointer">
            {creatingMod ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <GitBranchPlus className="w-3.5 h-3.5" />
            )}
            + Otrosí
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                if (selected.length > 0) void onCreateModification(selected);
              }}
            />
          </label>

          <button
            type="button"
            disabled={saving}
            onClick={handleSavePrepolicy}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'PREPOLICY' as const, label: '1. Pre-póliza / Slip Editable' },
          { id: 'CHECKLIST' as const, label: '2. Checklist Cupo y SARLAFT' },
          { id: 'VALIDATION' as const, label: '3. Validar Cotización / Borrador' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'PREPOLICY' && (
        <div className="space-y-5">
          {/* Currency / TRM / SMMLV Bar */}
          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-700">Moneda:</span>
              {(['COP', 'USD', 'BOTH'] as CumplimientoDisplayCurrency[]).map((curr) => (
                <button
                  key={curr}
                  type="button"
                  onClick={() => updatePrepolicy({ ...prepolicy, displayCurrency: curr })}
                  className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                    (prepolicy.displayCurrency || 'COP') === curr
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {curr === 'BOTH' ? 'COP + USD' : curr}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                <span className="text-slate-600 font-medium">TRM (COP/USD):</span>
                <input
                  type="number"
                  step="0.01"
                  onWheel={(e) => e.currentTarget.blur()}
                  value={prepolicy.trmValue ?? ''}
                  onChange={(e) =>
                    updatePrepolicy({
                      ...prepolicy,
                      trmValue: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-28 px-2 py-1 border border-slate-200 rounded-lg bg-white"
                />
              </label>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-semibold border border-indigo-200">
                SMMLV 2026: {formatCop(smmlv)}
              </span>
            </div>
          </div>

          {hasExtractionIssues && (
            <div
              className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-2"
              data-testid="cumplimiento-extraction-warnings"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Advertencias de extracción y revisión manual
              </div>
              <ul className="space-y-1 text-xs text-amber-900 list-disc pl-5">
                {extractionWarnings.map((warning, idx) => (
                  <li key={`warn-${idx}`}>{warning}</li>
                ))}
                {missingContractValue && (
                  <li>
                    No se detectó el valor del contrato. Ingrese el valor manualmente antes de
                    cotizar o validar.
                  </li>
                )}
                {missingCoverages && (
                  <li>
                    No se detectaron amparos requeridos. Agregue al menos un amparo manualmente.
                  </li>
                )}
              </ul>
            </div>
          )}

          {prepolicy.decreto1082Alerts && prepolicy.decreto1082Alerts.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4" />
                Alertas Normativas de Contratación Pública (Decreto 1082 de 2015)
              </div>
              <ul className="space-y-1 text-xs text-amber-900 list-disc pl-5">
                {prepolicy.decreto1082Alerts.map((a) => (
                  <li key={a.id}>
                    <strong>[{getAlertSeverityLabel(a.severity)}]</strong> {a.message}{' '}
                    {a.recommendation ? (
                      <span className="text-amber-700">({a.recommendation})</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Tomador */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Tomador / Contratista
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-slate-500">Razón Social / Nombre</span>
                  <input
                    type="text"
                    value={prepolicy.contractor.name}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        contractor: { ...prepolicy.contractor, name: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">NIT / C.C.</span>
                  <input
                    type="text"
                    value={prepolicy.contractor.nit}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        contractor: { ...prepolicy.contractor, nit: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Tipo de Persona</span>
                  <select
                    value={prepolicy.contractor.personType}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        contractor: {
                          ...prepolicy.contractor,
                          personType: e.target.value as CumplimientoPersonType,
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="JURIDICA">Persona Jurídica</option>
                    <option value="NATURAL">Persona Natural</option>
                    <option value="CONSORCIO">Consorcio</option>
                    <option value="UNION_TEMPORAL">Unión Temporal</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Dirección Contratista</span>
                  <input
                    type="text"
                    value={prepolicy.contractor.address || ''}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        contractor: { ...prepolicy.contractor, address: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Teléfono Contratista</span>
                  <input
                    type="text"
                    value={prepolicy.contractor.phone || prepolicy.contractor.contactPhone || ''}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        contractor: { ...prepolicy.contractor, phone: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            </div>

            {/* Asegurado / Beneficiario */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Contratante — Asegurado / Beneficiario
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-slate-500">Nombre Entidad / Empresa</span>
                  <input
                    type="text"
                    value={prepolicy.beneficiary.name}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        beneficiary: { ...prepolicy.beneficiary, name: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">NIT Entidad</span>
                  <input
                    type="text"
                    value={prepolicy.beneficiary.nit}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        beneficiary: { ...prepolicy.beneficiary, nit: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Régimen Jurídico</span>
                  <select
                    value={prepolicy.legalRegime}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        legalRegime: e.target.value as CumplimientoLegalRegime,
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="ESTATAL_LEY_80">Estatal (Ley 80 / Decreto 1082)</option>
                    <option value="PARTICULAR">Particular / Privado</option>
                    <option value="REGIMEN_ESPECIAL">Régimen Especial</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Dirección Contratante</span>
                  <input
                    type="text"
                    value={prepolicy.beneficiary.address || ''}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        beneficiary: { ...prepolicy.beneficiary, address: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Teléfono Contratante</span>
                  <input
                    type="text"
                    value={prepolicy.beneficiary.phone || ''}
                    onChange={(e) =>
                      updatePrepolicy({
                        ...prepolicy,
                        beneficiary: { ...prepolicy.beneficiary, phone: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Datos del Contrato y Vigencia Exacta */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-indigo-600" />
                Información del Contrato y Vigencia Exacta (Calendario Colombia 2026)
              </h4>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(prepolicy.includeSaturdays)}
                  onChange={(e) =>
                    updatePrepolicy(
                      recalculateDates({ ...prepolicy, includeSaturdays: e.target.checked })
                    )
                  }
                  className="rounded border-slate-300"
                />
                Incluir sábados como hábiles
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Tipo de Contrato</span>
                <select
                  value={prepolicy.contractType}
                  onChange={(e) =>
                    updatePrepolicy({
                      ...prepolicy,
                      contractType: e.target.value as CumplimientoContractType,
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                >
                  {CONTRACT_TYPES.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500"># Contrato / Proceso</span>
                <input
                  type="text"
                  value={prepolicy.contractNumber}
                  onChange={(e) =>
                    updatePrepolicy({ ...prepolicy, contractNumber: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">
                  Valor del Contrato (COP){' '}
                  {showUsd ? `· ${formatUsd(prepolicy.contractValue, prepolicy.trmValue)}` : ''}
                </span>
                <input
                  type="number"
                  onWheel={(e) => e.currentTarget.blur()}
                  value={prepolicy.contractValue ?? ''}
                  onChange={(e) => {
                    const nextValue = e.target.value ? Number(e.target.value) : null;
                    updatePrepolicy({
                      ...prepolicy,
                      contractValue: nextValue,
                    });
                    const hasPctCoverages = prepolicy.requiredCoverages.some(
                      (c) =>
                        typeof c.percentageNumeric === 'number' &&
                        !Number.isNaN(c.percentageNumeric)
                    );
                    setShowRecalcBanner(
                      typeof nextValue === 'number' && nextValue > 0 && hasPctCoverages
                    );
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
                <span className="block text-[11px] text-slate-500 font-medium">
                  Equivalente: {formatCop(prepolicy.contractValue)}
                </span>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Fecha de Firma</span>
                <input
                  type="date"
                  value={prepolicy.contractSignatureDate || ''}
                  onChange={(e) =>
                    updatePrepolicy(
                      recalculateDates({
                        ...prepolicy,
                        contractSignatureDate: e.target.value || null,
                      })
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">
                  Inicio ({getStartDateSourceLabel(prepolicy.contractStartDateSource || 'CONTRATO')}
                  )
                </span>
                <input
                  type="date"
                  value={prepolicy.contractStartDate || ''}
                  onChange={(e) =>
                    updatePrepolicy(
                      recalculateDates({
                        ...prepolicy,
                        contractStartDate: e.target.value || null,
                        contractStartDateSource: 'CONTRATO',
                      })
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Plazo (Cantidad)</span>
                <input
                  type="number"
                  onWheel={(e) => e.currentTarget.blur()}
                  value={prepolicy.durationValue ?? ''}
                  onChange={(e) =>
                    updatePrepolicy(
                      recalculateDates({
                        ...prepolicy,
                        durationValue: e.target.value ? Number(e.target.value) : null,
                      })
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Unidad del Plazo</span>
                <select
                  value={prepolicy.durationUnit || 'DIAS_CALENDARIO'}
                  onChange={(e) =>
                    updatePrepolicy(
                      recalculateDates({
                        ...prepolicy,
                        durationUnit: e.target.value as CumplimientoDurationUnit,
                      })
                    )
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="DIAS_HABILES">Días Hábiles (Colombia)</option>
                  <option value="DIAS_CALENDARIO">Días Calendario</option>
                  <option value="MESES">Meses</option>
                  <option value="ANIOS">Años</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Fin Calculado</span>
                <input
                  type="date"
                  value={prepolicy.contractEndDate || ''}
                  onChange={(e) =>
                    updatePrepolicy({ ...prepolicy, contractEndDate: e.target.value || null })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-indigo-50/40 font-semibold"
                />
              </label>
              <label className="space-y-1 sm:col-span-2 lg:col-span-4">
                <span className="text-slate-500">Objeto del Contrato</span>
                <textarea
                  rows={2}
                  value={prepolicy.objectDescription}
                  onChange={(e) =>
                    updatePrepolicy({ ...prepolicy, objectDescription: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
              </label>
            </div>
          </div>

          {/* Tabla editable de Garantías de Cumplimiento */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Garantías de Cumplimiento Solicitadas (Fechas Exactas y Calidad Contractual/Post)
              </h4>
              <button
                type="button"
                onClick={addCoverageRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar Amparo
              </button>
            </div>
            {showRecalcBanner &&
              typeof prepolicy.contractValue === 'number' &&
              prepolicy.contractValue > 0 && (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900"
                  data-testid="recalculate-coverages-banner"
                >
                  <span>
                    El valor del contrato cambió a{' '}
                    <strong>{formatCop(prepolicy.contractValue)}</strong>. ¿Desea recalcular los
                    valores asegurados basados en porcentaje?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRecalculateCoverageAmounts}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 cursor-pointer"
                    >
                      Recalcular amparos (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRecalcBanner(false)}
                      className="px-2 py-1 rounded-lg text-indigo-700 hover:bg-indigo-100 font-medium cursor-pointer"
                    >
                      Omitir
                    </button>
                  </div>
                </div>
              )}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th className="p-2 text-left">Amparo</th>
                    <th className="p-2 text-left">Fase</th>
                    <th className="p-2 text-left">%</th>
                    <th className="p-2 text-left">Valor (COP)</th>
                    {showUsd && <th className="p-2 text-left">Valor (USD)</th>}
                    <th className="p-2 text-left">Inicio</th>
                    <th className="p-2 text-left">Fin</th>
                    <th className="p-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prepolicy.requiredCoverages.map((cov, idx) => (
                    <tr key={cov.id}>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={cov.name}
                          onChange={(e) => updateCoverage(idx, { name: e.target.value })}
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="p-1.5 w-36">
                        <select
                          value={cov.phase || 'CONTRACTUAL'}
                          onChange={(e) =>
                            updateCoverage(idx, {
                              phase: e.target.value as CumplimientoCoveragePhase,
                            })
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg bg-slate-50"
                        >
                          <option value="PRECONTRACTUAL">Precontractual</option>
                          <option value="CONTRACTUAL">Contractual</option>
                          <option value="POST_CONTRACTUAL">Post-contractual</option>
                        </select>
                      </td>
                      <td className="p-1.5 w-20">
                        <input
                          type="number"
                          step="0.1"
                          onWheel={(e) => e.currentTarget.blur()}
                          value={cov.percentageNumeric ?? ''}
                          onChange={(e) =>
                            updateCoverage(idx, {
                              percentageNumeric: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="p-1.5 w-40">
                        <input
                          type="number"
                          onWheel={(e) => e.currentTarget.blur()}
                          value={cov.minimumAmount ?? ''}
                          onChange={(e) =>
                            updateCoverage(idx, {
                              minimumAmount: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded-lg"
                        />
                        {typeof cov.minimumAmount === 'number' && (
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            {formatCop(cov.minimumAmount)}
                          </span>
                        )}
                      </td>
                      {showUsd && (
                        <td className="p-1.5 w-28 text-slate-600 font-medium">
                          {formatUsd(cov.minimumAmount, prepolicy.trmValue)}
                        </td>
                      )}
                      <td className="p-1.5 w-32">
                        <input
                          type="date"
                          value={cov.estimatedStartDate || ''}
                          onChange={(e) =>
                            updateCoverage(idx, { estimatedStartDate: e.target.value || null })
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="p-1.5 w-32">
                        <input
                          type="date"
                          value={cov.estimatedEndDate || ''}
                          onChange={(e) =>
                            updateCoverage(idx, { estimatedEndDate: e.target.value || null })
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded-lg"
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => setCoverageIdxToDelete(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Eliminar amparo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sección Independiente: RCE Derivada en SMMLV */}
          <div
            className="bg-white p-4 rounded-2xl border border-teal-200 space-y-3"
            data-testid="cumplimiento-rce-section"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-teal-700" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-teal-900">
                  Póliza RCE Derivada (Independiente — Cuantías en SMMLV 2026)
                </h4>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-teal-900">
                <input
                  type="checkbox"
                  checked={rce.required}
                  onChange={(e) =>
                    updatePrepolicy({
                      ...prepolicy,
                      rceRequirement: { ...rce, required: e.target.checked },
                    })
                  }
                  className="rounded border-teal-300"
                />
                Aplica RCE Derivada en este contrato
              </label>
            </div>

            {rce.required && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-500">
                      Cuantía en SMMLV{' '}
                      {rce.suggestedMinSmmlv ? `(Mín. D.1082: ${rce.suggestedMinSmmlv})` : ''}
                    </span>
                    <input
                      type="number"
                      onWheel={(e) => e.currentTarget.blur()}
                      value={rce.amountSmmlv ?? ''}
                      onChange={(e) => {
                        const sm = e.target.value ? Number(e.target.value) : null;
                        updatePrepolicy({
                          ...prepolicy,
                          rceRequirement: {
                            ...rce,
                            amountSmmlv: sm,
                            amountCop: sm !== null ? Math.round(sm * smmlv) : null,
                          },
                        });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <div className="space-y-1">
                    <span className="text-slate-500">Equivalente COP / USD</span>
                    <div className="px-2.5 py-1.5 bg-teal-50/60 border border-teal-100 rounded-lg font-semibold text-teal-900">
                      {formatCop(rce.amountCop)}
                      {showUsd ? ` (${formatUsd(rce.amountCop, prepolicy.trmValue)})` : ''}
                    </div>
                  </div>
                  <label className="space-y-1">
                    <span className="text-slate-500">Vigencia RCE Inicio</span>
                    <input
                      type="date"
                      value={rce.startDate || ''}
                      onChange={(e) =>
                        updatePrepolicy({
                          ...prepolicy,
                          rceRequirement: { ...rce, startDate: e.target.value || null },
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-500">Vigencia RCE Fin</span>
                    <input
                      type="date"
                      value={rce.endDate || ''}
                      onChange={(e) =>
                        updatePrepolicy({
                          ...prepolicy,
                          rceRequirement: { ...rce, endDate: e.target.value || null },
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-200 text-xs font-semibold text-teal-900">
                  Amparo Básico: Predios, Labores y Operaciones (PLO)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {mergeRceAdditionals(rce.additionalCoverages).map((add) => (
                    <div
                      key={add.code}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={add.included}
                          onChange={(e) => {
                            const nextAdds = mergeRceAdditionals(rce.additionalCoverages).map(
                              (item) =>
                                item.code === add.code
                                  ? { ...item, included: e.target.checked }
                                  : item
                            );
                            updatePrepolicy({
                              ...prepolicy,
                              rceRequirement: { ...rce, additionalCoverages: nextAdds },
                            });
                          }}
                          className="rounded border-slate-300"
                        />
                        {add.label}
                      </label>
                      <div className="text-right">
                        <input
                          type="number"
                          placeholder="SMMLV"
                          onWheel={(e) => e.currentTarget.blur()}
                          value={add.sublimitSmmlv ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : null;
                            const nextAdds = mergeRceAdditionals(rce.additionalCoverages).map(
                              (item) =>
                                item.code === add.code
                                  ? {
                                      ...item,
                                      sublimitSmmlv: val,
                                      sublimitCop: val !== null ? Math.round(val * smmlv) : null,
                                    }
                                  : item
                            );
                            updatePrepolicy({
                              ...prepolicy,
                              rceRequirement: { ...rce, additionalCoverages: nextAdds },
                            });
                          }}
                          className="w-20 px-2 py-1 border border-slate-200 rounded-lg bg-white text-right"
                        />
                        {typeof add.sublimitCop === 'number' && (
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            {formatCop(add.sublimitCop)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'CHECKLIST' && (
        <CumplimientoChecklistTab items={checklist} onChange={handleChecklistChange} />
      )}

      {activeTab === 'VALIDATION' && (
        <CumplimientoValidationTab
          caseRecord={buildCurrentRecord()}
          isValidating={validating || autoSavingForValidation}
          hasUnsavedChanges={isDirty}
          onValidate={handleValidateWithAutoSave}
        />
      )}

      <ConfirmModal
        isOpen={confirmBackOpen}
        title="Cambios sin guardar"
        message="Hay cambios sin guardar en este caso. Si sale ahora, se perderán las modificaciones realizadas."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        variant="danger"
        onConfirm={() => {
          setConfirmBackOpen(false);
          onBack();
        }}
        onCancel={() => setConfirmBackOpen(false)}
      />

      <ConfirmModal
        isOpen={coverageIdxToDelete !== null}
        title="Eliminar amparo requerido"
        message={
          coverageIdxToDelete !== null
            ? `¿Está seguro de eliminar el amparo "${prepolicy.requiredCoverages[coverageIdxToDelete]?.name || 'seleccionado'}"?`
            : ''
        }
        confirmLabel="Eliminar amparo"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={() => {
          if (coverageIdxToDelete !== null) {
            removeCoverageRow(coverageIdxToDelete);
            setCoverageIdxToDelete(null);
          }
        }}
        onCancel={() => setCoverageIdxToDelete(null)}
      />
    </div>
  );
};
