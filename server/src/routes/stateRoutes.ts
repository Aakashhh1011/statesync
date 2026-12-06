import { Router } from 'express';
import {
  createSnapshot,
  getLatestState,
  getStateHistory,
  getSyncStatus,
  syncState,
} from '../controllers/stateController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.post('/snapshot', createSnapshot);
router.post('/sync', syncState);
router.get('/sync-status', getSyncStatus);
router.get('/latest/:workspaceId', getLatestState);
router.get('/history/:workspaceId', getStateHistory);

export default router;
