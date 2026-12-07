import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import User from '../models/User.js';
import { HttpError, asyncHandler } from '../utils/errors.js';

export const signToken = (user) =>
  jwt.sign({ id: String(user._id), role: user.role, tv: user.tokenVersion || 0 }, env.jwtSecret, { expiresIn: env.jwtExpires });

/** Role-based access control. `auth()` = any signed-in user; `auth('admin')` = admins only. */
export const auth = (...roles) =>
  asyncHandler(async (req, res, next) => {
    const header = req.headers.authorization || '';
    const raw = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!raw) throw new HttpError(401, 'Please sign in to continue.');

    const payload = jwt.verify(raw, env.jwtSecret);
    const user = await User.findById(payload.id);
    if (!user || !user.active) throw new HttpError(401, 'This account is not active. Please sign in again.');
    // Credentials were changed after this sign-in: the old session is no longer valid.
    if ((payload.tv ?? 0) !== (user.tokenVersion || 0)) throw new HttpError(401, 'Your credentials were changed. Please sign in again.');
    if (roles.length && !roles.includes(user.role)) {
      throw new HttpError(403, 'You do not have access to this section.');
    }
    req.user = user;
    next();
  });