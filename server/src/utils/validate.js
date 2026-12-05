import { HttpError } from './errors.js';

export const MOBILE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Accepts "98765 43210", "+91-9876543210", "09876543210" and returns the 10-digit number. */
export const normalizeMobile = (m) =>
  String(m ?? '')
    .replace(/[\s\-()]/g, '')
    .replace(/^(\+91|91|0)(?=\d{10}$)/, '');

/** Validates the citizen details shared by online booking and admin-issued tokens. */
export function validateCitizen({ name, mobile, email }) {
  const errors = [];
  const cleanName = String(name ?? '').trim().replace(/\s+/g, ' ');
  const cleanMobile = normalizeMobile(mobile);
  const cleanEmail = String(email ?? '').trim().toLowerCase();

  if (cleanName.length < 2 || cleanName.length > 80) errors.push('Enter the full name (2-80 characters).');
  if (!MOBILE_RE.test(cleanMobile)) errors.push('Enter a valid 10-digit Indian mobile number.');
  if (cleanEmail && !EMAIL_RE.test(cleanEmail)) errors.push('Enter a valid email address or leave it blank.');

  if (errors.length) throw new HttpError(400, errors[0], errors);
  return { name: cleanName, mobile: cleanMobile, email: cleanEmail };
}

export const maskMobile = (m) => (m ? `${'*'.repeat(Math.max(0, m.length - 4))}${m.slice(-4)}` : '');
export const maskEmail = (e) => {
  if (!e) return '';
  const [user, domain] = e.split('@');
  return `${user.slice(0, 1)}***@${domain}`;
};
