import { Router } from 'express';
import {
  getLatestRecovery,
  getRecoveryHistory,
  resumeRecovery,
} from '../controllers/recoveryController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/latest', getLatestRecovery);
router.post('/resume', resumeRecovery);
router.get('/history', getRecoveryHistory);

export default router;
