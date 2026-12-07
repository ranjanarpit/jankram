import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import User from '../models/User.js';
import Counter from '../models/Counter.js';
import Token from '../models/Token.js';
import { auth, signToken } from '../middleware/auth.js';
import { HttpError, asyncHandler } from '../utils/errors.js';
import { afterQueueChange } from '../services/queueService.js';
import { todayStr } from '../utils/time.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Please try again in a few minutes.' },
});

const publicUser = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  office: u.office ? String(u.office) : null,
  counter: u.counter ? String(u.counter) : null,
});

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) throw new HttpError(400, 'Enter your email and password.');

    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = user && user.active && (await user.verifyPassword(password));
    if (!ok) throw new HttpError(401, 'Incorrect email or password.');

    // Signing in to a counter opens it, so citizens' wait estimates immediately reflect real capacity.
    if (user.role === 'staff' && user.counter) {
      const counter = await Counter.findOneAndUpdate(
        { _id: user.counter, status: 'closed', active: true },
        { $set: { status: 'open' } }
      );
      if (counter) await afterQueueChange(counter.office, todayStr());
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  })
);

router.get(
  '/me',
  auth(),
  asyncHandler(async (req, res) => {
    res.json({ user: publicUser(req.user) });
  })
);

router.post(
  '/logout',
  auth(),
  asyncHandler(async (req, res) => {
    const { user } = req;
    if (user.role === 'staff' && user.counter) {
      const counter = await Counter.findById(user.counter);
      if (counter?.currentToken) {
        const t = await Token.findById(counter.currentToken).select('status').lean();
        if (t && ['called', 'in_progress'].includes(t.status)) {
          throw new HttpError(409, 'Complete or skip the current token before signing out.');
        }
      }
      // Signing out does not change the counter's status: it stays Open (or Paused) until the staff
      // member presses Close or Pause on the console, so every screen keeps showing the real status.
      console.log(`[logout v2] ${user.email} signed out - "${counter?.name}" stays ${counter?.status}`);
    }
    res.json({ ok: true });
  })
);

router.post(
  '/change-password',
  auth(),
  asyncHandler(async (req, res) => {
    const current = String(req.body?.currentPassword ?? '');
    const next = String(req.body?.newPassword ?? '');
    if (next.length < 8) throw new HttpError(400, 'The new password must be at least 8 characters long.');
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await user.verifyPassword(current))) throw new HttpError(401, 'Your current password is incorrect.');
    user.passwordHash = await User.hashPassword(next);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.credentialsChangedAt = new Date();
    await user.save();
    res.json({ ok: true, token: signToken(user) });
  })
);

export default router;