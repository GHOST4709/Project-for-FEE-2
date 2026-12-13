
import { ApiError } from './errors.js';

const COOKIE_NAME = 'bridge_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function createOpaqueToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function readSessionToken(cookieHeader = '') {
  for (const part of cookieHeader.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === COOKIE_NAME) return value.join('=') || null;
  }
  return null;
}

export async function hashSessionToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return bytesToHex(new Uint8Array(digest));
}

export async function createSession(connection, userId) {
  const token = createOpaqueToken();
  const tokenHash = await hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);

  await connection.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    [tokenHash, userId, expiresAt],
  );

  return token;
}

export function setSessionCookie(context, token) {
  context.header(
    'Set-Cookie',
    `${COOKIE_NAME}=${token}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    { append: true },
  );
}

export function clearSessionCookie(context) {
  context.header(
    'Set-Cookie',
    `${COOKIE_NAME}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; HttpOnly; Secure; SameSite=Lax`,
    { append: true },
  );
}

export async function findSessionUser(connection, token) {
  if (!token) return null;

  const tokenHash = await hashSessionToken(token);
  const [rows] = await connection.query(
    `SELECT u.id, u.name, u.email, u.college, u.role
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)
     LIMIT 1`,
    [tokenHash],
  );

  return rows[0] || null;
}

export function publicUser(row) {
  if (!row) return null;

  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    college: row.college,
    role: row.role,
  };
}

export async function requireSessionUser(context, connection) {
  const token = readSessionToken(context.req.header('cookie'));
  const user = await findSessionUser(connection, token);

  if (!user) {
    throw new ApiError(401, 'authentication_required', 'Please sign in to continue.');
  }

  return user;
}

export async function requireAdminSessionUser(context, connection) {
  const user = await requireSessionUser(context, connection);

  if (user.role !== 'admin') {
    throw new ApiError(403, 'admin_required', 'Administrator access is required.');
  }

  return user;
}

export { COOKIE_NAME };
