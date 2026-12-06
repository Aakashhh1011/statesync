import { Router } from 'express';
import { listConflicts, resolveConflict } from '../controllers/conflictController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.get('/', listConflicts);
router.post('/resolve', resolveConflict);

export default router;
