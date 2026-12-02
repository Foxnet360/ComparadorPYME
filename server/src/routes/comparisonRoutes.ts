/**
 * Unified Comparison API Routes
 * Endpoints for the unified multimodal comparison engine
 */

import express from 'express';
import { AuthenticatedRequest, requireUser } from '../middleware/auth';
import { supabase } from '../config/database';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { comparisonEngineAdapter } from '../services/unifiedComparison/comparisonEngineAdapter';
import { validatePdfMagicBytes } from '../middleware/upload';

function cleanupUploadedFiles(files?: Express.Multer.File[]): void {
  if (!files || files.length === 0) return;
  for (const f of files) {
    try {
      if (f.path && fs.existsSync(f.path)) {
        fs.unlinkSync(f.path);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
import { featureFlags } from '../config/featureFlags';
import logger from '../config/logger';

const router = express.Router();

// Configure multer for file uploads
const upload = multer({
  dest: path.join(process.cwd(), 'uploads', 'temp'),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max per file
    files: 20, // Max 20 files
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
});

/**
 * POST /api/comparison/:id/deep-mode
 * Validate comparison with clause PDFs
 */
router.post('/:id/deep-mode', upload.array('clauses', 5), async (req, res) => {
  const correlationId = `api-deep-${Date.now()}`;
  const { id } = req.params;

  try {
    logger.info({ correlationId, comparisonId: id }, 'POST /api/comparison/:id/deep-mode received');

    // Deep clause validation is disabled by default until fully implemented
    if (!featureFlags.isEnabled('deepClauseValidation')) {
      cleanupUploadedFiles(req.files as Express.Multer.File[] | undefined);
      return res.status(400).json({
        error: 'Deep mode validation is not enabled',
        message:
          'The deep clause validation feature is experimental and disabled. Set ENABLE_DEEP_CLAUSE_VALIDATION=true to enable it once the implementation is complete.',
      });
    }

    // Validate request
    if (!req.files || (req.files as Express.Multer.File[]).length === 0) {
      return res.status(400).json({
        error: 'No clause files provided',
        message: 'Please upload at least one clause PDF for validation',
      });
    }

    const files = req.files as Express.Multer.File[];
    for (const f of files) {
      if (f.path && fs.existsSync(f.path) && !validatePdfMagicBytes(f.path)) {
        cleanupUploadedFiles(files);
        return res.status(400).json({
          error: 'Invalid PDF file',
          message: `The uploaded file "${f.originalname}" is not a valid PDF document`,
        });
      }
    }
    const filePaths = files.map((f) => f.path);

    logger.info(
      { correlationId, clauseCount: files.length },
      'Validating deep mode with clause files'
    );

    // Validate with clauses
    const comparisonId = (Array.isArray(id) ? id[0] : id) as string;
    const authReq = req as AuthenticatedRequest;
    const callerId = requireUser(authReq);
    if (authReq.user?.role !== 'super_admin') {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          comparisonId
        );
      let historyQuery = supabase.from('analysis_history').select('id, user_id, org_id');
      historyQuery = isUuid
        ? historyQuery.eq('id', comparisonId)
        : historyQuery.eq('correlation_id' as never, comparisonId);
      const { data: historyRow, error: historyError } = await historyQuery.limit(1).single();
      if (historyError && historyError.code !== 'PGRST116') {
        cleanupUploadedFiles(files);
        return res.status(403).json({
          error: 'Forbidden',
          message: 'No se pudo verificar la propiedad de la comparación',
        });
      }
      if (historyRow) {
        const row = historyRow as { user_id?: string | null; org_id?: string | null };
        const sameOrg = Boolean(authReq.user?.orgId && row.org_id === authReq.user.orgId);
        const sameUser = row.user_id === callerId;
        if (!sameOrg && !sameUser) {
          cleanupUploadedFiles(files);
          return res.status(403).json({
            error: 'Forbidden',
            message: 'No tiene acceso a esta comparación',
          });
        }
      }
    }

    const result = await comparisonEngineAdapter.validateWithClauses(comparisonId, filePaths);

    // Clean up temporary files
    files.forEach((f) => {
      try {
        fs.unlinkSync(f.path);
      } catch (_e) {
        logger.warn({ filePath: f.path, correlationId }, 'Failed to clean up temp file');
      }
    });

    return res.json({
      success: true,
      correlationId,
      comparisonId: id,
      data: result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Deep mode validation failed';
    logger.error(
      { correlationId, comparisonId: id, message },
      'POST /api/comparison/:id/deep-mode failed'
    );

    // Clean up temp files on error
    if (req.files) {
      (req.files as Express.Multer.File[]).forEach((f) => {
        try {
          fs.unlinkSync(f.path);
        } catch (_e) {
          // Ignore cleanup errors
        }
      });
    }

    return res.status(500).json({
      error: 'Deep mode validation failed',
      message,
      correlationId,
    });
  }
});

export default router;
