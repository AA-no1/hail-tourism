'use strict';
const crypto = require('crypto');

const SESSION_TTL = 8 * 60 * 60 * 1000;
const sessions = new Map();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [alg, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

const DUMMY_HASH = hashPassword('dummy-password');

function createSession(userId, kind = 'staff') {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId, kind, exp: Date.now() + SESSION_TTL });
  return token;
}

function getSession(token, kind = 'staff') {
  const s = sessions.get(token);
  if (!s || s.kind !== kind) return null;
  if (s.exp < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return s;
}

function destroySession(token) {
  sessions.delete(token);
}

function destroyUserSessions(userId, exceptToken) {
  for (const [token, s] of sessions) {
    if (s.userId === userId && token !== exceptToken) sessions.delete(token);
  }
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try {
        out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
      }
    }
  }
  return out;
}

module.exports = {
  SESSION_TTL,
  hashPassword,
  verifyPassword,
  DUMMY_HASH,
  createSession,
  getSession,
  destroySession,
  destroyUserSessions,
  parseCookies,
};
