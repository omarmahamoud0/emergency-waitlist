// Staff sign-in: one shared password, exchanged for a random session token.
const crypto = require('crypto');
const { HttpError } = require('./http');

const SESSION_HOURS = 8;
const sessions = new Map(); // token -> expiry time (cleared when the server restarts)

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();

function login(password) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) throw new HttpError(500, 'ADMIN_PASSWORD is not set. See the README.');
  if (!crypto.timingSafeEqual(hash(password), hash(expected))) {
    throw new HttpError(401, 'Incorrect password.');
  }
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, Date.now() + SESSION_HOURS * 3600000);
  return token;
}

const tokenFrom = (req) => (req.get('authorization') || '').replace(/^Bearer /, '');

function requireStaff(req, res, next) {
  const expires = sessions.get(tokenFrom(req));
  if (!expires || expires < Date.now()) return next(new HttpError(401, 'Please sign in again.'));
  next();
}

const logout = (req) => sessions.delete(tokenFrom(req));

// Blocks an address after too many FAILED attempts, to stop people guessing codes.
function failureLimiter(maxFailures = 10, windowMinutes = 5) {
  const failures = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let entry = failures.get(req.ip);
    if (!entry || entry.resetAt < now) entry = { count: 0, resetAt: now + windowMinutes * 60000 };
    if (entry.count >= maxFailures) {
      return next(new HttpError(429, 'Too many attempts. Please wait a few minutes or ask at the desk.'));
    }
    res.on('finish', () => {
      if (res.statusCode === 401 || res.statusCode === 404) {
        entry.count += 1;
        failures.set(req.ip, entry);
      }
    });
    next();
  };
}

module.exports = { login, logout, requireStaff, failureLimiter };
