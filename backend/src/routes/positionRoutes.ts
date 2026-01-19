import { Router } from 'express';
import { getCandidatesByPosition } from '../presentation/controllers/positionController';

const router = Router();

/**
 * GET /positions/:id/candidates
 * Get all candidates for a specific position with pagination
 * Only includes candidates that have at least one interview
 */
router.get('/:id/candidates', getCandidatesByPosition);

export default router;
