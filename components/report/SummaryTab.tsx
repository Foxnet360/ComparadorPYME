import React from 'react';
import { Check, ShieldAlert, Scale, Calculator, FileSearch } from 'lucide-react';
import { ExecutiveSummary } from '../ExecutiveSummary';
import { QuoteScoreCard, type QuoteCorrection } from './QuoteScoreCard';
import { ReportCharts } from './ReportCharts';
import { ClaimSimulatorPanel } from './ClaimSimulatorPanel';
import { RegulatoryBackingPanel } from './RegulatoryBackingPanel';
import type { QuoteAnalysis, RegulatoryCheckResult } from '../../types';

interface SummaryTabProps {
  quotes: QuoteAnalysis[];
  bestQuote: QuoteAnalysis;
  recommendation: string;
  viewMode: 'technical' | 'client';
  domain?: string;
  perQuoteCompliance?: Record<string, RegulatoryCheckResult[]>;
  hasAdvancedAnalysis?: boolean;
  onCorrection: (quote: QuoteAnalysis, correction: QuoteCorrection) => void;
  onNavigate: (
    tab: 'resumen' | 'coberturas' | 'deducibles' | 'auditoria' | 'analisis-avanzado'
  ) => void;
  onPromoteQuote?: (quote: QuoteAnalysis) => void;
}

/**
 * ARCH-1: "Dashboard Resumen" tab — executive summary, quote scoring cards,
 * qualitative/price charts and the auditor recommendation. Extracted from
 * the ComparisonReport shell.
 */
export const SummaryTab: React.FC<SummaryTabProps> = ({
  quotes,
  bestQuote,
  recommendation,
  viewMode,
  domain,
  perQuoteCompliance,
  hasAdvancedAnalysis = false,
  onCorrection,
  onNavigate,
  onPromoteQuote,
}) => {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Executive Summary */}
      <ExecutiveSummary
        quotes={quotes}
        recommendation={recommendation}
        onNavigate={onNavigate}
        viewMode={viewMode}
        domain={domain}
        onPromoteBestQuote={onPromoteQuote ? () => onPromoteQuote(bestQuote) : undefined}
      />

      {/* Scoring Cards - Dynamic Responsive Grid */}
      <div
        className={`grid gap-6 ${
          quotes.length === 1
            ? 'grid-cols-1 max-w-md'
            : quotes.length === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : quotes.length === 3
                ? 'grid-cols-1 md:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        }`}
      >
        {quotes.map((q, idx) => {
          const isBest = q === bestQuote;
          return (
            <QuoteScoreCard
              key={`${q.insurerName}-${q.policyName || idx}-${idx}`}
              quote={q}
              isBest={isBest}
              viewMode={viewMode}
              onCorrection={onCorrection}
              onPromote={onPromoteQuote}
            />
          );
        })}
      </div>

      <ReportCharts quotes={quotes} />

      {/* Quick-access Technical Audit Tools bar */}
      <section
        aria-label="Herramientas de Auditoría Técnica"
        className="bg-white border border-indigo-200/80 rounded-xl p-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-bold text-slate-800">Herramientas de Auditoría Técnica</h3>
          <span className="text-xs text-slate-500">
            Acceso directo a módulos de análisis técnico y contractual
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('coberturas')}
            className="flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors"
          >
            <FileSearch size={16} className="text-indigo-600 shrink-0" />
            <div>
              <span className="block text-xs font-bold text-slate-800">Matriz Bidireccional</span>
              <span className="block text-[11px] text-slate-500">Amparos y sublímites</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('deducibles')}
            className="flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors"
          >
            <Calculator size={16} className="text-indigo-600 shrink-0" />
            <div>
              <span className="block text-xs font-bold text-slate-800">
                Deducibles y Siniestros
              </span>
              <span className="block text-[11px] text-slate-500">Simulador e impacto real</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('auditoria')}
            className="flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition-colors"
          >
            <ShieldAlert size={16} className="text-amber-600 shrink-0" />
            <div>
              <span className="block text-xs font-bold text-slate-800">
                Auditoría y Letra Chica
              </span>
              <span className="block text-[11px] text-slate-500">Brechas, riesgos y alertas</span>
            </div>
          </button>
          {hasAdvancedAnalysis && (
            <button
              type="button"
              onClick={() => onNavigate('analisis-avanzado')}
              className="flex items-center gap-2.5 text-left px-3 py-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 hover:border-indigo-400 hover:bg-indigo-50 transition-colors"
            >
              <Scale size={16} className="text-indigo-700 shrink-0" />
              <div>
                <span className="block text-xs font-bold text-indigo-900">Auditoría Avanzada</span>
                <span className="block text-[11px] text-indigo-700">
                  Exclusiones, garantías y RAG
                </span>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* Interactive Deductible Impact Widget */}
      <ClaimSimulatorPanel quotes={quotes} compact={true} onNavigate={onNavigate} />

      {/* Respaldo Normativo y Regulatorio por Ramo con Verificación de Reglas Legales */}
      <RegulatoryBackingPanel
        domain={domain}
        quotes={quotes}
        perQuoteCompliance={perQuoteCompliance}
      />

      {/* Recommendation Text */}
      <div className="bg-slate-800 text-white p-6 rounded-xl shadow-lg">
        <h3 className="text-lg font-bold mb-3 flex items-center">
          <Check className="mr-2 text-green-400" /> Dictamen del Auditor
        </h3>
        <p className="leading-relaxed text-slate-200 font-light">{recommendation}</p>
      </div>
    </div>
  );
};

export default SummaryTab;
