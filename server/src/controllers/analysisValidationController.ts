/**
 * Analysis Validation Controller
 * Business logic for analysis validation endpoints
 * Extracted from routes/analysis.ts to separate routing from business logic
 */

import { Request, Response } from 'express';
import { AuthenticatedRequest, requireUser } from '../middleware/auth';
import { ForbiddenError } from '../errors';
import { z } from 'zod';
import { clauseCoverageValidator } from '../services/clauseCoverageValidator';
import { deductibleAnalyzer } from '../services/deductibleAnalyzer';
import { inverseCoverageChecker } from '../services/inverseCoverageChecker';
import { clauseVersionComparator } from '../services/clauseVersionComparator';
import { contextualRiskAnalyzer, ClientProfile } from '../services/contextualRiskAnalyzer';
import { warrantyComplianceAnalyzer } from '../services/warrantyComplianceAnalyzer';
import { virtualLawyerService } from '../services/virtualLawyerService';
import { structuredClauseExtractor } from '../services/structuredClauseExtractor';
import { variableComparator } from '../services/variableComparator';
import { learningEngine } from '../services/learningEngine';
import { supabase } from '../config/database';
import { parseColombianCurrency } from '../utils/currencyParser';
import logger from '../config/logger';

interface ExportAnalysisResultPayload {
  domain?: string;
  quotes?: unknown[];
  clientInfo?: Record<string, unknown>;
  matrix?: unknown;
  rows?: unknown;
}

interface ExportAnalysisRecordView {
  id?: string;
  user_id?: string | null;
  org_id?: string | null;
  domain?: string;
  client_name?: string;
  analysis_result?: ExportAnalysisResultPayload | null;
  metadata?: { domain?: string } | null;
}

export const validateCoverages = async (req: Request, res: Response): Promise<void> => {
  const { quote, insurerName } = req.body;

  if (!quote || !insurerName) {
    res.status(400).json({
      error: 'Missing required fields: quote, insurerName',
    });
    return;
  }

  const validation = await clauseCoverageValidator.validate(quote, insurerName);

  res.json(validation);
};

export const analyzeDeductibleRisk = async (req: Request, res: Response): Promise<void> => {
  const { coverageName, quoteDeductible, clauseDeductible, insuredAmount } = req.body;

  if (!coverageName || !quoteDeductible || !insuredAmount) {
    res.status(400).json({
      error: 'Missing required fields: coverageName, quoteDeductible, insuredAmount',
    });
    return;
  }

  const parsedInsuredAmount =
    typeof insuredAmount === 'number'
      ? insuredAmount
      : (parseColombianCurrency(String(insuredAmount)) ?? parseFloat(String(insuredAmount)));

  if (!Number.isFinite(parsedInsuredAmount) || parsedInsuredAmount <= 0) {
    res.status(400).json({
      error: 'Invalid insuredAmount: must be a positive number',
    });
    return;
  }

  const analysis = await deductibleAnalyzer.analyze(
    coverageName,
    quoteDeductible,
    clauseDeductible || quoteDeductible,
    parsedInsuredAmount
  );

  res.json(analysis);
};

export const checkInverseCoverages = async (req: Request, res: Response): Promise<void> => {
  const { quote, insurerName } = req.body;

  if (!quote || !insurerName) {
    res.status(400).json({
      error: 'Missing required fields: quote, insurerName',
    });
    return;
  }

  const result = await inverseCoverageChecker.checkMissingCoverages(quote, insurerName);
  res.json(result);
};

export const contextualizeExclusions = async (req: Request, res: Response): Promise<void> => {
  const { exclusions, clientProfile } = req.body;

  if (!exclusions || !Array.isArray(exclusions)) {
    res.status(400).json({
      error: 'Missing required field: exclusions (array)',
    });
    return;
  }

  const result = contextualRiskAnalyzer.contextualizeExclusions(
    exclusions,
    clientProfile as ClientProfile
  );

  res.json(result);
};

export const analyzeWarrantyCompliance = async (req: Request, res: Response): Promise<void> => {
  const { conditions, clientProfile } = req.body;

  if (!conditions || !Array.isArray(conditions)) {
    res.status(400).json({
      error: 'Missing required field: conditions (array)',
    });
    return;
  }

  const result = warrantyComplianceAnalyzer.analyzeConditions(conditions, clientProfile);

  res.json(result);
};

export const generateLegalOpinion = async (req: Request, res: Response): Promise<void> => {
  const { quote, clientProfile, insurerName } = req.body;

  if (!quote || !insurerName) {
    res.status(400).json({
      error: 'Missing required fields: quote, insurerName',
    });
    return;
  }

  const opinion = await virtualLawyerService.generateLegalOpinion(
    quote,
    clientProfile as ClientProfile,
    insurerName
  );

  res.json(opinion);
};

export const compareVersions = async (req: Request, res: Response): Promise<void> => {
  const { oldDocumentId, newDocumentId } = req.body;

  if (!oldDocumentId || !newDocumentId) {
    res.status(400).json({
      error: 'Missing required fields: oldDocumentId, newDocumentId',
    });
    return;
  }

  const authReq = req as AuthenticatedRequest;
  const userId = requireUser(authReq);
  if (authReq.user?.role !== 'super_admin' && authReq.user?.role !== 'ally_admin') {
    const { data: docs, error: docsError } = await supabase
      .from('documents')
      .select('id, uploaded_by')
      .in('id', [String(oldDocumentId), String(newDocumentId)]);
    if (docsError) {
      throw new ForbiddenError('No se pudo verificar el acceso a los documentos');
    }
    for (const doc of (docs || []) as Array<{
      id: string;
      uploaded_by?: string | null;
    }>) {
      if (doc.uploaded_by && doc.uploaded_by !== userId) {
        throw new ForbiddenError('No tiene acceso a uno o más documentos solicitados');
      }
    }
  }

  const result = await clauseVersionComparator.compareVersions(oldDocumentId, newDocumentId);
  res.json(result);
};

export const extractStructuredClause = async (req: Request, res: Response): Promise<void> => {
  const { clauseText, insurerName, productName, documentType } = req.body;

  if (!clauseText || !insurerName) {
    res.status(400).json({
      error: 'Missing required fields: clauseText, insurerName',
    });
    return;
  }

  const structured = await structuredClauseExtractor.extractFromText(
    clauseText,
    insurerName,
    productName,
    documentType || 'CLAUSULADO_GENERAL'
  );

  // Validate against raw text
  const validation = structuredClauseExtractor.validateExtraction(structured, clauseText);

  res.json({
    structured,
    validation,
  });
};

export const storeStructuredClause = async (req: Request, res: Response): Promise<void> => {
  const { structured, documentId } = req.body;

  if (!structured || !structured.insurer) {
    res.status(400).json({
      error: 'Missing required field: structured clause data',
    });
    return;
  }

  const id = await structuredClauseExtractor.storeStructuredClause(structured, documentId);

  res.json({ id, success: true });
};

export const compareVariables = async (req: Request, res: Response): Promise<void> => {
  const { quotes, weights } = req.body;

  if (!quotes || !Array.isArray(quotes) || quotes.length < 2) {
    res.status(400).json({
      error: 'Missing required field: quotes (array of at least 2 quotes)',
    });
    return;
  }

  const comparisons = await variableComparator.compareQuotes(quotes, weights);
  const matrix = variableComparator.generateComparisonMatrix(comparisons);

  res.json({
    comparisons,
    matrix,
    quoteCount: quotes.length,
  });
};

// Schema Zod para validación de correcciones
const CorrectionSchema = z.object({
  correctionId: z.string().optional(), // Para idempotencia
  rawName: z.string().min(1, 'rawName is required'),
  insurerName: z.string().min(1, 'insurerName is required'),
  systemMapping: z.string().min(1, 'systemMapping is required'),
  userCorrection: z.string().min(1, 'userCorrection is required'),
  correctionType: z
    .enum(['coverage_mapping', 'deductible', 'exclusion', 'value'])
    .default('coverage_mapping'),
  quoteId: z.string().optional(),
  rawTextSnippet: z.string().max(2000).optional(),
  aiJustification: z.string().max(2000).optional(),
  pageNumber: z.number().int().positive().optional(),
});

type CorrectionInput = z.infer<typeof CorrectionSchema>;

export const saveCorrection = async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. Validación con Zod
    const parseResult = CorrectionSchema.safeParse(req.body);

    if (!parseResult.success) {
      res.status(400).json({
        error: 'Validation failed',
        details: parseResult.error.issues.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        })),
      });
      return;
    }

    const correction: CorrectionInput = parseResult.data;

    // 2. Idempotencia: verificar si ya existe una corrección con el mismo correctionId
    if (correction.correctionId) {
      const { data: existingCorrection, error: lookupError } = await supabase
        .from('coverage_mappings')
        .select('id')
        .eq('id', correction.correctionId)
        .single();

      if (!lookupError && existingCorrection) {
        res.json({
          id: (existingCorrection as Record<string, unknown>).id,
          success: true,
          cached: true,
        });
        return;
      }
    }

    // 3. Guardar corrección con campos extendidos
    const id = await learningEngine.saveCorrection({
      rawName: correction.rawName,
      insurerName: correction.insurerName,
      systemMapping: correction.systemMapping,
      userCorrection: correction.userCorrection,
      correctionType: correction.correctionType,
      quoteId: correction.quoteId,
      rawTextSnippet: correction.rawTextSnippet,
      aiJustification: correction.aiJustification,
      pageNumber: correction.pageNumber,
    });

    res.json({ id, success: true });
  } catch (error) {
    logger.error({ err: error }, 'Error saving correction');
    res.status(500).json({
      error: 'Internal server error while saving correction',
      details: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

/**
 * 1-Click disambiguation endpoint for uncertain coverage mappings (Phase 2)
 */
export const disambiguateCoverage = async (req: Request, res: Response): Promise<void> => {
  try {
    const { rawName, insurerName, canonicalGroupId, action, domain } = req.body;

    if (!rawName || !action) {
      res.status(400).json({ error: 'rawName and action are required' });
      return;
    }

    if (action === 'confirm' || action === 'reassign') {
      const targetCanonical = canonicalGroupId;
      if (!targetCanonical) {
        res
          .status(400)
          .json({ error: 'canonicalGroupId is required when action is confirm or reassign' });
        return;
      }

      // Save to learningEngine to update embeddings, thesaurus, and cache
      const correctionId = await learningEngine.saveCorrection({
        rawName,
        insurerName,
        systemMapping: 'AMBIGUOUS',
        userCorrection: targetCanonical,
        correctionType: 'coverage_mapping',
        domain: domain || 'pyme',
      });

      // Update coverage_mappings in Supabase to mark human review as satisfied
      try {
        await supabase.from('coverage_mappings' as never).upsert(
          {
            raw_name: rawName,
            insurer_name: insurerName || '',
            canonical_name: targetCanonical,
            confidence: 0.98,
            needs_human_review: false,
            user_corrected: true,
          } as never,
          { onConflict: 'raw_name,insurer_name' }
        );
      } catch (dbErr) {
        logger.warn({ err: dbErr }, 'disambiguateCoverage DB upsert warning');
      }

      res.json({
        success: true,
        action,
        rawName,
        resolvedGroupId: targetCanonical,
        correctionId,
      });
      return;
    }

    if (action === 'keep_autonomous') {
      try {
        await supabase.from('coverage_mappings' as never).upsert(
          {
            raw_name: rawName,
            insurer_name: insurerName || '',
            canonical_name: 'EXCLUSIVE',
            confidence: 0.2,
            needs_human_review: false,
            user_corrected: true,
          } as never,
          { onConflict: 'raw_name,insurer_name' }
        );
      } catch (dbErr) {
        logger.warn({ err: dbErr }, 'disambiguateCoverage DB upsert warning');
      }

      res.json({
        success: true,
        action: 'keep_autonomous',
        rawName,
        resolvedGroupId: 'EXCLUSIVE',
      });
      return;
    }

    res.status(400).json({ error: `Invalid action: ${action}` });
  } catch (error) {
    logger.error({ err: error }, 'Error disambiguating coverage');
    res.status(500).json({
      error: 'Internal server error while disambiguating coverage',
      details: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

export const getLearningMetrics = async (req: Request, res: Response): Promise<void> => {
  const metrics = await learningEngine.getMetrics();
  res.json(metrics);
};

export const getMonthlyReport = async (req: Request, res: Response): Promise<void> => {
  const report = await learningEngine.generateMonthlyReport();
  res.json(report);
};

export const batchRetrain = async (req: Request, res: Response): Promise<void> => {
  const result = await learningEngine.batchRetrainEmbeddings();
  res.json(result);
};

// NEW: Export dynamic Excel report unmapped horizontally
import { getAnalysisById } from '../repositories/analysisRepository';
import { generateExcelBuffer } from '../services/excelGenerator';

export const exportAnalysisExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  const id = req.params.id as string;

  if (!id) {
    res.status(400).json({ error: 'Missing required parameter: id' });
    return;
  }

  try {
    const analysis = (await getAnalysisById(id)) as ExportAnalysisRecordView | null;

    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Authentication required to export analysis' });
      return;
    }

    if (!analysis) {
      res.status(404).json({ error: `Analysis with id ${id} not found` });
      return;
    }

    const isSuper = user.role === 'super_admin';
    const isOwner = Boolean(analysis && analysis.user_id === user.id);
    const isSameOrg = Boolean(user.orgId && analysis && analysis.org_id === user.orgId);

    if (!isSuper && !isOwner && !isSameOrg) {
      res
        .status(403)
        .json({ error: 'Forbidden: analysis does not belong to your organization or user' });
      return;
    }

    const quotes =
      Array.isArray(req.body?.quotes) && req.body.quotes.length > 0
        ? req.body.quotes
        : analysis?.analysis_result?.quotes || [];
    if (!quotes || quotes.length === 0) {
      res.status(404).json({ error: `Analysis with id ${id} not found and no quotes provided` });
      return;
    }

    const domain = String(
      (req.query?.domain as string) ||
        req.body?.domain ||
        analysis?.domain ||
        analysis?.analysis_result?.domain ||
        analysis?.metadata?.domain ||
        'pyme'
    )
      .toLowerCase()
      .trim();

    const rawClientInfo = (req.body?.clientInfo ||
      analysis?.analysis_result?.clientInfo ||
      {}) as Record<string, unknown>;

    const rawClientName =
      (req.query?.clientName as string) ||
      req.body?.clientName ||
      rawClientInfo.name ||
      analysis?.client_name ||
      'Cliente';

    const defaultActivity =
      domain === 'copropiedades'
        ? 'Edificio Residencial / Comercial (Copropiedad)'
        : domain === 'autos'
          ? 'Vehículo Particular / Flotas'
          : domain === 'hogar'
            ? 'Vivienda Residencial / Hogar'
            : 'Comercial / PYME';

    const clientInfo = {
      name:
        rawClientName !== 'Edificio Alicante' || domain === 'copropiedades'
          ? rawClientName
          : 'Cliente',
      nit: req.body?.clientNit || rawClientInfo.nit,
      activity:
        (req.query?.clientActivity as string) ||
        req.body?.clientActivity ||
        rawClientInfo.activity ||
        defaultActivity,
      location:
        (req.query?.clientLocation as string) ||
        req.body?.clientLocation ||
        rawClientInfo.location ||
        'Colombia',
      address: rawClientInfo.address,
      city: rawClientInfo.city,
      department: rawClientInfo.department,
      contactPerson: rawClientInfo.contactPerson,
      email: rawClientInfo.email,
      phone: rawClientInfo.phone,
      vigencia: rawClientInfo.vigencia,
      tipoSeguro: rawClientInfo.tipoSeguro,
      anoConstruccion: rawClientInfo.anoConstruccion,
      pisos: rawClientInfo.pisos,
    };

    // Get cell notes and brokerInfo from request body or user session
    const cellNotes = req.body?.cellNotes as Record<string, string> | undefined;
    const brokerInfo = req.body?.brokerInfo || {
      name: req.user?.name,
      intermediaryName: req.user?.intermediaryName,
      registrationNumber: req.user?.registrationNumber,
      phone: req.user?.agentDetails?.phone,
      email: req.user?.email,
      address: req.user?.address || req.user?.agentDetails?.address,
      city: req.user?.city || req.user?.agentDetails?.city,
    };

    const reportData = {
      ...(typeof analysis?.analysis_result === 'object' && analysis?.analysis_result
        ? analysis.analysis_result
        : {}),
      ...(typeof req.body?.report === 'object' && req.body?.report ? req.body.report : {}),
      matrix:
        req.body?.matrix || analysis?.analysis_result?.matrix || analysis?.analysis_result?.rows,
    };
    const exportMode =
      (req.query?.mode as string) ||
      (req.body?.mode as string) ||
      (req.body?.exportMode as string) ||
      'technical';

    const buffer = await generateExcelBuffer(
      quotes as never,
      clientInfo as never,
      cellNotes,
      brokerInfo,
      domain,
      reportData as never,
      exportMode as 'technical' | 'client'
    );

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    const filenamePrefix = exportMode === 'client' ? 'informe_cliente' : 'comparativa_seguros';
    res.setHeader('Content-Disposition', `attachment; filename=${filenamePrefix}_${id}.xlsx`);
    res.send(buffer);
  } catch (err: unknown) {
    logger.error({ err }, 'Error exporting analysis to Excel');
    res.status(500).json({
      error: 'Internal server error while exporting to Excel',
      details: err instanceof Error ? err.message : 'Unknown error',
    });
  }
};
