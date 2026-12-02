/**
 * Comparison Engine Adapter
 * Provides safe coexistence between unified and legacy comparison engines.
 * Routes requests based on feature flags with automatic fallback to the
 * proven per-quote V2 pipeline when the unified engine fails.
 */

import { randomUUID } from 'crypto';
import { MatrixRow } from '../../types';
import { InsuranceDomain } from '../../types/domain';
import {
  unifiedComparisonEngine,
  UnifiedComparisonError,
  CompareOptions,
} from './unifiedComparisonEngine';
import { unifiedComparisonFlag, hashUserId } from './featureFlagService';
import {
  featureFlags,
  getUnifiedSliceRolloutPercentage,
  UnifiedSliceRolloutKey,
  FeatureFlags,
} from '../../config/featureFlags';
import { processQuotesBatch } from '../quoteProcessingService';
import {
  applyBaselineColumnToMatrix,
  applyGoverningDocumentColumnToMatrix,
  flatResultToMatrixRows,
  flatResultToMatrixRowsV2,
  flatResultToMatrixRowsV3,
  quotesToMatrixRows,
  unifiedResultToMatrixRows,
} from './matrixTransformer';
import { deepClauseValidator } from './deepClauseValidator';
import { UnifiedComparisonResult } from '../../types/unifiedComparison';
import { getCachedUnifiedResult, setCachedUnifiedResult } from '../cache/redisCache';
import {
  resolveComparisonSchemaVersion,
  FlatComparisonResultV2,
  AnalysisType,
} from './comparisonSchema';
import { ParsedQuote } from '../quoteParser';

export interface ComparisonAdapterResult {
  matrix: MatrixRow[];
  engine: 'unified' | 'fallback';
  schemaVersion: 1 | 2 | 3;
  fallbackReason?: string;
  correlationId: string;
  quoteMetadata?: any[];
  /** Slice decisions applied to this result; always false on V1/fallback paths. */
  graphEnabled?: boolean;
  templateHintsEnabled?: boolean;
  /** Domain used to produce this comparison; always present for callers. */
  domain?: InsuranceDomain;
}

export interface ComparisonAdapterOptions {
  userId?: string;
  domain?: InsuranceDomain;
  granularComparisonSchema?: boolean;
  /**
   * Analysis discriminator (R5.1). NULL/omitted means 'new' (R5.4); only
   * 'renewal' can promote the granular result to schemaVersion 3.
   */
  analysisType?: AnalysisType | null;
  /**
   * Incumbent reference quote for renewal analyses (R2.1). Never sent to the
   * engine as a candidate; only used to prepend the baseline column.
   */
  referenceQuote?: ParsedQuote | null;
  /**
   * Governing document reference quote for Cumplimiento (Pliego / Contrato / Otrosí).
   * Prepended as a dedicated reference column without mutating schemaVersion 3 renewal flags.
   */
  governingReferenceQuote?: ParsedQuote | null;
  policyId?: string | null;
  renewalId?: string | null;
}

export class ComparisonEngineAdapter {
  /**
   * Generate comparison using unified engine first; fall back to the legacy
   * per-quote batch service on failure. Returns a typed envelope with routing
   * metadata so callers can log engine type and fallback reasons consistently.
   */
  async generateComparison(
    pdfPaths: string[],
    options?: string | ComparisonAdapterOptions
  ): Promise<ComparisonAdapterResult> {
    const opts = typeof options === 'string' ? { userId: options } : options || {};
    const userId = opts.userId;
    const domain: InsuranceDomain = opts.domain ?? 'pyme';
    const granularOverride = opts.granularComparisonSchema;
    const correlationId = `adapter-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const flagEnabled = unifiedComparisonFlag.isEnabled(userId);

    // V1 schema guard: slice flags only apply to the V2 granular path, so
    // resolve the effective schema first and force both slices off on V1.
    const v2Schema = granularOverride ?? unifiedComparisonFlag.isGranularComparisonSchemaEnabled();
    const graphEnabled =
      v2Schema &&
      this.isSliceEnabled('useUnifiedGraphCanonicalization', 'graphCanonicalization', userId);
    const templateHintsEnabled =
      v2Schema && this.isSliceEnabled('useUnifiedTemplateHints', 'templateHints', userId);

    console.log(
      `🚩 [Adapter] Unified engine ${flagEnabled ? 'ENABLED' : 'DISABLED'} for user ${userId || 'anonymous'} domain=${domain} [${correlationId}]`
    );

    const baselineRef =
      v2Schema && opts.analysisType === 'renewal' ? opts.referenceQuote : undefined;
    const preferTwoStage = featureFlags.isEnabled('preferTwoStagePipeline');
    const isLargeMultiProductBatch = pdfPaths.length > 3;
    if (preferTwoStage || isLargeMultiProductBatch) {
      const routeReason = preferTwoStage
        ? 'primary_two_stage_pipeline'
        : 'multi_quote_batch_isolation';
      console.log(
        `🚀 [Adapter] Prioritizing Two-Stage per-quote extraction pipeline (${routeReason}, files=${pdfPaths.length}) [${correlationId}] domain=${domain}`
      );
      try {
        const rawMatrix = await this.runPerQuoteBatch(
          pdfPaths,
          routeReason,
          correlationId,
          domain,
          baselineRef
        );
        const matrix = !baselineRef
          ? this.maybePrependGoverningColumn(rawMatrix, opts.governingReferenceQuote)
          : rawMatrix;
        return {
          matrix,
          engine: 'unified',
          schemaVersion: opts.analysisType === 'renewal' && v2Schema ? 3 : v2Schema ? 2 : 1,
          correlationId,
          graphEnabled: false,
          templateHintsEnabled: false,
          domain,
        };
      } catch (twoStageError) {
        const reason =
          twoStageError instanceof Error ? twoStageError.message : String(twoStageError);
        console.warn(
          `⚠️ [Adapter] Primary two-stage pipeline failed [${correlationId}]: ${reason}. Falling back to single-shot unified comparison engine.`
        );
      }
    }

    if (!flagEnabled) {
      console.log(
        `📦 [Adapter] Routing to legacy batch service (flag disabled) [${correlationId}]`
      );
      const rawMatrix = await this.runLegacyBatch(
        pdfPaths,
        'unified_disabled_by_flag',
        correlationId,
        domain,
        baselineRef
      );
      const matrix = !baselineRef
        ? this.maybePrependGoverningColumn(rawMatrix, opts.governingReferenceQuote)
        : rawMatrix;
      return {
        matrix,
        engine: 'fallback',
        schemaVersion: v2Schema && opts.analysisType === 'renewal' ? 3 : 1,
        fallbackReason: 'unified_disabled_by_flag',
        correlationId,
        graphEnabled: false,
        templateHintsEnabled: false,
        domain,
      };
    }

    try {
      console.log(
        `🚀 [Adapter] Using unified comparison engine — routing=unified, graphEnabled=${graphEnabled}, templateHintsEnabled=${templateHintsEnabled} [${correlationId}]`
      );
      const compareOptions: CompareOptions = {
        graphEnabled,
        templateHintsEnabled,
        domain,
        renewalMode: opts.analysisType === 'renewal',
        ...(granularOverride !== undefined ? { granularComparisonSchema: granularOverride } : {}),
      };
      const result = await unifiedComparisonEngine.compare(pdfPaths, compareOptions);
      const schemaVersion = resolveComparisonSchemaVersion(
        result,
        granularOverride ?? unifiedComparisonFlag.isGranularComparisonSchemaEnabled(),
        opts.analysisType
      );
      const rawMatrix =
        schemaVersion === 3
          ? flatResultToMatrixRowsV3(result as FlatComparisonResultV2, domain, opts.referenceQuote)
          : schemaVersion === 2
            ? flatResultToMatrixRowsV2(result, domain)
            : flatResultToMatrixRows(result, domain);
      const matrix =
        schemaVersion !== 3
          ? this.maybePrependGoverningColumn(
              rawMatrix,
              opts.governingReferenceQuote,
              result.insurers
            )
          : rawMatrix;

      console.log(
        `✅ [Adapter] Unified engine succeeded [${correlationId}] schemaVersion=${schemaVersion}`
      );
      return {
        matrix,
        engine: 'unified',
        schemaVersion,
        correlationId,
        quoteMetadata:
          schemaVersion >= 2 ? (result as FlatComparisonResultV2).quoteMetadata : undefined,
        graphEnabled: schemaVersion >= 2 ? graphEnabled : false,
        templateHintsEnabled: schemaVersion >= 2 ? templateHintsEnabled : false,
        domain,
      };
    } catch (error) {
      const reason =
        error instanceof UnifiedComparisonError
          ? error.reason
          : error instanceof Error
            ? error.message
            : String(error);
      const fallbackCorrelationId =
        error instanceof UnifiedComparisonError ? error.correlationId : correlationId;

      console.error(`❌ [Adapter] Unified engine failed [${fallbackCorrelationId}]: ${reason}`);
      console.error(
        `🔄 [Adapter] routing=fallback, reason=${reason}, correlationId=${fallbackCorrelationId}`
      );

      const rawMatrix = await this.runLegacyBatch(
        pdfPaths,
        reason,
        fallbackCorrelationId,
        domain,
        baselineRef
      );
      const matrix = !baselineRef
        ? this.maybePrependGoverningColumn(rawMatrix, opts.governingReferenceQuote)
        : rawMatrix;

      return {
        matrix,
        engine: 'fallback',
        schemaVersion: v2Schema && opts.analysisType === 'renewal' ? 3 : 1,
        fallbackReason: reason,
        correlationId: fallbackCorrelationId,
        graphEnabled: false,
        templateHintsEnabled: false,
        domain,
      };
    }
  }

  /**
   * Enabled when the master boolean flag is on, or when the shared
   * `hashUserId` bucket (same strategy as `UnifiedComparisonFeatureFlag`)
   * falls inside the request-time rollout percentage. Anonymous users only
   * enter fully rolled-out slices.
   */
  private maybePrependGoverningColumn(
    matrix: MatrixRow[],
    governingQuote?: ParsedQuote | null,
    explicitInsurers?: string[]
  ): MatrixRow[] {
    if (!governingQuote) return matrix;
    const insurerNames =
      explicitInsurers && explicitInsurers.length > 0
        ? explicitInsurers
        : matrix
            .find((r) => r.id === 'client_info')
            ?.label.split(' - ')
            .slice(1)
            .join(' - ')
            .split(', ')
            .filter(Boolean) || [];
    return applyGoverningDocumentColumnToMatrix(matrix, insurerNames, governingQuote);
  }

  private isSliceEnabled(
    flag: keyof FeatureFlags,
    rollout: UnifiedSliceRolloutKey,
    userId?: string
  ): boolean {
    if (featureFlags.isEnabled(flag)) {
      return true;
    }
    const percentage = getUnifiedSliceRolloutPercentage(rollout);
    if (percentage >= 100) {
      return true;
    }
    if (percentage <= 0) {
      return false;
    }
    if (!userId) {
      return false;
    }
    return hashUserId(userId) < percentage;
  }

  /**
   * Validate comparison with clauses (deep mode)
   */
  async validateWithClauses(
    comparisonId: string,
    clausePaths: string[],
    domain: InsuranceDomain = 'pyme'
  ): Promise<MatrixRow[]> {
    console.log(`🔍 [Adapter] Deep mode validation for comparison ${comparisonId}`);

    if (!clausePaths || clausePaths.length === 0) {
      throw new Error('No clause files provided for deep mode validation');
    }

    try {
      const cached = await getCachedUnifiedResult<UnifiedComparisonResult>(comparisonId);
      if (!cached) {
        throw new Error(
          `Comparison "${comparisonId}" not found in cache. Deep mode requires an active comparison session.`
        );
      }

      const validatedResult = await deepClauseValidator.validateWithClauses(cached, clausePaths);
      if (validatedResult?.validatedComparison) {
        await setCachedUnifiedResult(comparisonId, validatedResult.validatedComparison);
        return unifiedResultToMatrixRows(validatedResult.validatedComparison, domain);
      }

      return unifiedResultToMatrixRows(cached, domain);
    } catch (error) {
      console.error(
        `❌ [Adapter] Deep mode failed:`,
        error instanceof Error ? error.message : String(error)
      );
      throw error;
    }
  }

  /**
   * Run the per-quote extraction pipeline (with Two-Stage Multimodal Extraction)
   * and convert the results to the shared MatrixRow[] shape.
   */
  public async runPerQuoteBatch(
    pdfPaths: string[],
    reason: string,
    correlationId: string,
    domain: InsuranceDomain = 'pyme',
    referenceQuote?: ParsedQuote | null
  ): Promise<MatrixRow[]> {
    console.log(
      `🔄 [Adapter] Executing per-quote Two-Stage extraction pipeline [${correlationId}], reason=${reason}, domain=${domain}`
    );
    const quotes = await processQuotesBatch(pdfPaths, { concurrencyLimit: 2, domain });
    const matrix = quotesToMatrixRows(quotes, domain);
    return referenceQuote
      ? applyBaselineColumnToMatrix(
          matrix,
          quotes.map((q) => q.insurerName),
          referenceQuote
        )
      : matrix;
  }

  /**
   * Run the legacy per-quote batch service and convert the results to the
   * shared MatrixRow[] shape. Backwards compatible alias for existing tests and callers.
   */
  private async runLegacyBatch(
    pdfPaths: string[],
    reason: string,
    correlationId: string,
    domain: InsuranceDomain = 'pyme',
    referenceQuote?: ParsedQuote | null
  ): Promise<MatrixRow[]> {
    return this.runPerQuoteBatch(pdfPaths, reason, correlationId, domain, referenceQuote);
  }
}

export const comparisonEngineAdapter = new ComparisonEngineAdapter();
export default comparisonEngineAdapter;
