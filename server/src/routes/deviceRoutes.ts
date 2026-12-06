import { Router } from 'express';
import {
  listDevices,
  registerDevice,
  revokeDevice,
} from '../controllers/deviceController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);
router.post('/register', registerDevice);
router.get('/', listDevices);
router.delete('/:id', revokeDevice);

export default router;
