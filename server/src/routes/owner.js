import { Router } from 'express';
import User from '../models/User.js';
import { auth } from '../middleware/auth.js';
import { HttpError, asyncHandler, isObjectId } from '../utils/errors.js';

/**
 * Owner area: a recovery account that can ONLY reset other people's sign-in credentials
 * (email and password). It cannot touch offices, services, counters, tokens, reports or roles,
 * and it is never listed in the admin panel. Every credential change ends that user's active sessions.
 */
const router = Router();
router.use(auth('owner'));

const EMAIL_RE = /^[a-z0-9._%+-]+@jankram\.gov\.in$/;
const MIN_PASSWORD = 8;

const view = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  active: u.active,
  credentialsChangedAt: u.credentialsChangedAt,
});

/** Everyone whose credentials the owner can reset: admins first, then staff. The owner is not listed. */
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const users = await User.find({ role: { $in: ['admin', 'staff'] } }).sort({ name: 1 }).lean();
    users.sort((a, b) => (a.role === b.role ? 0 : a.role === 'admin' ? -1 : 1));
    res.json(users.map(view));
  })
);

/** Change a user's email and/or password. Their existing sessions stop working straight away. */
router.patch(
  '/users/:id/credentials',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new HttpError(400, 'Invalid user.');
    const target = await User.findOne({ _id: req.params.id, role: { $in: ['admin', 'staff'] } });
    if (!target) throw new HttpError(404, 'User not found.');

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email && !password) throw new HttpError(400, 'Enter a new email or a new password.');

    if (email && email !== target.email) {
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Email must be in the format name@jankram.gov.in');
      if (await User.exists({ email, _id: { $ne: target._id } })) throw new HttpError(409, 'That email is already in use.');
      target.email = email;
    }
    if (password) {
      if (password.length < MIN_PASSWORD) throw new HttpError(400, `The password must be at least ${MIN_PASSWORD} characters long.`);
      target.passwordHash = await User.hashPassword(password);
    }

    target.tokenVersion = (target.tokenVersion || 0) + 1;
    target.credentialsChangedAt = new Date();
    await target.save();
    console.log(`[owner] ${req.user.email} changed credentials of ${target.email} (${target.role})`);
    res.json(view(target));
  })
);

export default router;