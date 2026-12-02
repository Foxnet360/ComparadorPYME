import { useRef } from 'react';
import { useAnalysis } from '../contexts/AnalysisContext';
import { useUI } from '../contexts/UIContext';
import { AnalysisCancelledError, analyzeQuotesWithGemini } from '../services/geminiService';
import { storageService } from '../services/storageService';
import { AppStatus, InsuranceDomain } from '../types';
import type { ComparisonReport as ReportType } from '../types';

export type AppView =
  | 'LANDING'
  | 'LOGIN'
  | 'REGISTER'
  | 'RESET_PASSWORD'
  | 'LEGAL'
  | 'DASHBOARD'
  | 'ANALYZER'
  | 'REPORT'
  | 'CLIENTS'
  | 'INSURERS'
  | 'CLAUSES'
  | 'ANALYTICS'
  | 'USERS'
  | 'PORTFOLIO'
  | 'RENEWAL_DETAIL';

/** Encapsulates the analyzer flow (analyze/reset/retry/view) on top of
 * AnalysisContext so pages and the app shell share one source of truth. */
export const useAnalysisFlow = () => {
  const {
    state,
    dispatch,
    addQuoteFiles,
    removeQuoteFile,
    addClauseFiles,
    removeClauseFile,
    addGoverningFiles,
    removeGoverningFile,
    setCumplimientoStage,
    setMode,
    setRenewalContext,
    reset,
  } = useAnalysis();
  const { setChatOpen } = useUI();
  const abortControllerRef = useRef<AbortController | null>(null);

  /** Cancels an active async/sync analysis cleanly and returns UI to IDLE. */
  const cancelAnalysis = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    dispatch({ type: 'SET_PROGRESS', payload: 0 });
    dispatch({ type: 'SET_STATUS_MESSAGE', payload: '' });
    dispatch({ type: 'SET_ERROR_MESSAGE', payload: '' });
    dispatch({ type: 'SET_STATUS', payload: AppStatus.IDLE });
  };

  /** Runs the comparison pipeline. Resolves to the view the router should
   * navigate to ('REPORT' on success), or null when the view must not change. */
  const analyze = async (): Promise<AppView | null> => {
    if (state.quoteFiles.length === 0) return null;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    dispatch({ type: 'SET_PROGRESS', payload: 5 });
    dispatch({ type: 'SET_STATUS', payload: AppStatus.ANALYZING });

    try {
      const clientName = state.selectedClient?.name || 'Prospecto General';
      // Pass clauseIds whenever selected (supports hybrid: library + supplemental uploads)
      const clauseIdsToUse =
        state.selectedClauseIds.length > 0 ? state.selectedClauseIds : undefined;
      const result = await analyzeQuotesWithGemini(
        state.quoteFiles,
        state.clauseFiles,
        clientName,
        (msg) => dispatch({ type: 'SET_STATUS_MESSAGE', payload: msg }),
        clauseIdsToUse,
        state.domain,
        state.mode,
        state.renewalContext,
        state.selectedClient,
        {
          signal: controller.signal,
          ...(state.domain === InsuranceDomain.CUMPLIMIENTO
            ? {
                governingFiles: state.governingFiles,
                cumplimientoStage: state.cumplimientoStage,
              }
            : {}),
          onStageProgress: ({ progress, message }) => {
            if (typeof progress === 'number') {
              dispatch({ type: 'SET_PROGRESS', payload: progress });
            }
            if (message) {
              dispatch({ type: 'SET_STATUS_MESSAGE', payload: message });
            }
          },
        }
      );
      // Save to history unconditionally and capture generated ID
      const savedId = await storageService.saveAnalysis(
        clientName,
        result,
        state.selectedClient?.id
      );

      if (savedId) {
        result.id = savedId;
        dispatch({ type: 'SET_REPORT', payload: { ...result, id: savedId } });
      } else {
        dispatch({ type: 'SET_REPORT', payload: result });
      }

      dispatch({ type: 'SET_PROGRESS', payload: 100 });
      dispatch({ type: 'SET_STATUS', payload: AppStatus.COMPLETED });
      return 'REPORT';
    } catch (error: unknown) {
      if (error instanceof AnalysisCancelledError || controller.signal.aborted) {
        if (abortControllerRef.current === controller) {
          cancelAnalysis();
        }
        return null;
      }
      console.error(error);
      dispatch({ type: 'SET_PROGRESS', payload: 0 });
      dispatch({ type: 'SET_STATUS_MESSAGE', payload: '' }); // Clear status
      dispatch({ type: 'SET_STATUS', payload: AppStatus.ERROR });
      // Extract clean message
      const msg = error instanceof Error ? error.message : 'Hubo un problema desconocido.';
      dispatch({ type: 'SET_ERROR_MESSAGE', payload: msg });
      return null;
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  /** Resets the analyzer state and closes the chat (view transitions stay
   * with the router). */
  const resetFlow = () => {
    reset();
    setChatOpen(false);
  };

  const retry = () => {
    dispatch({ type: 'SET_ERROR_MESSAGE', payload: '' });
    dispatch({ type: 'SET_STATUS_MESSAGE', payload: '' });
    dispatch({ type: 'SET_STATUS', payload: AppStatus.IDLE });
  };

  const viewReport = (existingReport: ReportType) => {
    dispatch({ type: 'SET_REPORT', payload: existingReport });
    dispatch({ type: 'SET_STATUS', payload: AppStatus.COMPLETED });
  };

  return {
    state,
    dispatch,
    addQuoteFiles,
    removeQuoteFile,
    addClauseFiles,
    removeClauseFile,
    addGoverningFiles,
    removeGoverningFile,
    setCumplimientoStage,
    setMode,
    setRenewalContext,
    analyze,
    cancelAnalysis,
    resetFlow,
    retry,
    viewReport,
  };
};
