import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { HttpError, asyncHandler, isObjectId } from '../utils/errors.js';
import Counter from '../models/Counter.js';
import {
  callNext,
  completeToken,
  getStaffDashboard,
  recallToken,
  requeueToken,
  setCounterStatus,
  skipToken,
  startToken,
} from '../services/counterService.js';

const router = Router();
router.use(auth('staff'));

const tokenId = (req) => {
  if (!isObjectId(req.params.id)) throw new HttpError(400, 'Invalid token.');
  return req.params.id;
};

router.get('/dashboard', asyncHandler(async (req, res) => res.json(await getStaffDashboard(req.user))));

router.post(
  '/counter/:action',
  asyncHandler(async (req, res) => res.json(await setCounterStatus(req.user, req.params.action)))
);

router.post('/call-next', asyncHandler(async (req, res) => res.json(await callNext(req.user))));
router.post('/tokens/:id/start', asyncHandler(async (req, res) => res.json(await startToken(req.user, tokenId(req)))));
router.post('/tokens/:id/complete', asyncHandler(async (req, res) => res.json(await completeToken(req.user, tokenId(req)))));
router.post('/tokens/:id/skip', asyncHandler(async (req, res) => res.json(await skipToken(req.user, tokenId(req)))));
router.post('/tokens/:id/recall', asyncHandler(async (req, res) => res.json(await recallToken(req.user, tokenId(req)))));

router.post(
  '/tokens/:id/requeue',
  asyncHandler(async (req, res) => {
    const counter = await Counter.findById(req.user.counter).select('office').lean();
    if (!counter) throw new HttpError(400, 'No counter is assigned to your account.');
    await requeueToken(tokenId(req), { officeId: counter.office });
    res.json(await getStaffDashboard(req.user));
  })
);

export default router;
