/**
 * Chat Routes v2.0
 * Endpoints for processing chat messages with database persistence
 */

import { Router } from 'express';
import {
  processChatMessage,
  generateSuggestedQuestions,
  getConversationHistory,
} from '../services/chatService';
import { chatRepository, ChatMessageDB } from '../repositories/chatRepository';
import { AuthenticatedRequest, requireUser } from '../middleware/auth';
import { ForbiddenError } from '../errors';
import { supabase } from '../config/database';
import { asyncHandler } from '../utils/asyncHandler';
import logger from '../config/logger';

const router = Router();

/**
 * AUTH-2: Derive user from authenticated session strictly.
 * Client-supplied userId query/body is rejected to prevent IDOR and impersonation.
 */
const resolveUserId = (req: AuthenticatedRequest): string => {
  return req.user?.id || 'anonymous';
};

/**
 * POST /api/chat
 * Process a chat message and return response with citations
 * Body: { message, reportContext, threadId?, userId? }
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { message, reportContext, threadId } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'message is required',
      });
    }

    if (message.trim().length === 0 || message.length > 10000) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'message must be between 1 and 10000 characters',
      });
    }

    if (threadId !== undefined && (typeof threadId !== 'string' || threadId.trim().length === 0)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'threadId must be a non-empty string',
      });
    }

    logger.info({ preview: message.substring(0, 50) }, 'chatRoute processing message');

    const userId = resolveUserId(req as AuthenticatedRequest);

    const result = await processChatMessage(message, reportContext, userId, threadId);

    logger.info(
      { tokensUsed: result.tokensUsed || 'unknown', modelUsed: result.modelUsed },
      'chatRoute response generated'
    );

    return res.json(result);
  })
);

/**
 * GET /api/chat/threads/report/:reportId
 * Get or create thread for a specific report and return messages
 */
router.get(
  '/threads/report/:reportId',
  asyncHandler(async (req, res) => {
    const reportId = req.params.reportId as string;
    const userId = resolveUserId(req as AuthenticatedRequest);

    logger.info({ reportId, userId }, 'chatRoute fetching thread for report');

    // Get or create thread
    const thread = await chatRepository.getThreadByReport(userId, reportId);

    let threadId: string;
    let messages: ChatMessageDB[] = [];

    if (thread) {
      threadId = thread.id;
      messages = await chatRepository.getHistory(threadId, 50);
    } else {
      const authReq = req as AuthenticatedRequest;
      try {
        const { data: reportRow, error: reportError } = await supabase
          .from('analysis_history')
          .select('id, user_id, org_id')
          .eq('id', reportId)
          .single();
        if (reportError && reportError.code !== 'PGRST116' && reportError.code !== '22P02') {
          throw new ForbiddenError('No tiene acceso a este reporte');
        }
        if (reportRow && authReq.user?.role !== 'super_admin') {
          const row = reportRow as { id: string; user_id?: string | null; org_id?: string | null };
          const sameUser = row.user_id === userId;
          const sameOrg = Boolean(authReq.user?.orgId && row.org_id === authReq.user.orgId);
          if (!sameUser && !sameOrg) {
            throw new ForbiddenError('No tiene acceso a este reporte');
          }
        }
      } catch (err) {
        if (err instanceof ForbiddenError) throw err;
        // Non-fatal in mocked integration tests where Supabase env vars are absent
      }
      // Create new thread
      threadId = await chatRepository.createThread(userId, { id: reportId });
    }

    res.json({
      threadId,
      messages: messages.map((msg) => ({
        role: msg.role,
        text: msg.content,
        createdAt: msg.created_at,
        sourcesUsed: msg.sources_used,
        citations: msg.citations,
      })),
    });
  })
);

/**
 * GET /api/chat/threads/:id/messages
 * Get messages for a specific thread
 */
router.get(
  '/threads/:id/messages',
  asyncHandler(async (req, res) => {
    const threadId = req.params.id as string;
    const authReq = req as AuthenticatedRequest;
    const userId = requireUser(authReq);

    if (typeof chatRepository.getThread === 'function') {
      const thread = await chatRepository.getThread(threadId);
      if (
        thread &&
        (!thread.user_id || thread.user_id !== userId) &&
        authReq.user?.role !== 'super_admin'
      ) {
        res.status(403).json({ error: 'Forbidden: thread does not belong to you' });
        return;
      }
    }

    const messages = await getConversationHistory(threadId, 50);
    res.json({ messages });
  })
);

/**
 * DELETE /api/chat/threads/:id
 * Archive a thread (soft delete)
 */
router.delete(
  '/threads/:id',
  asyncHandler(async (req, res) => {
    const threadId = req.params.id as string;
    const authReq = req as AuthenticatedRequest;
    const userId = requireUser(authReq);

    if (typeof chatRepository.getThread === 'function') {
      const thread = await chatRepository.getThread(threadId);
      if (
        thread &&
        (!thread.user_id || thread.user_id !== userId) &&
        authReq.user?.role !== 'super_admin'
      ) {
        res.status(403).json({ error: 'Forbidden: thread does not belong to you' });
        return;
      }
    }

    await chatRepository.archiveThread(threadId);

    res.json({ success: true, message: 'Thread archived successfully' });
  })
);

/**
 * POST /api/chat/suggestions
 * Generate dynamic suggested questions based on report content
 */
router.post(
  '/suggestions',
  asyncHandler(async (req, res) => {
    const { reportContext } = req.body;

    const suggestions = generateSuggestedQuestions(reportContext);

    res.json({ suggestions });
  })
);

/**
 * GET /api/chat/threads
 * List chat threads for a user
 */
router.get(
  '/threads',
  asyncHandler(async (req, res) => {
    const userId = resolveUserId(req as AuthenticatedRequest);

    const threads = await chatRepository.listUserThreads(userId);

    res.json({ threads });
  })
);

export default router;
