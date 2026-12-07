import { ApiError } from './errors.js';

const COOKIE_NAME = 'bridge_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const VERIFICATION_SECONDS = 24 * 60 * 60;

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
  await connection.execute('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [
    tokenHash,
    userId,
    expiresAt,
  ]);
  return token;
}

export async function createEmailVerificationToken(connection, userId) {
  const token = createOpaqueToken();
  const tokenHash = await hashSessionToken(token);
  const expiresAt = new Date(Date.now() + VERIFICATION_SECONDS * 1000);
  await connection.execute('DELETE FROM email_verification_tokens WHERE user_id = ?', [userId]);
  await connection.execute(
    'INSERT INTO email_verification_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    [tokenHash, userId, expiresAt],
  );
  return token;
}

export async function consumeEmailVerificationToken(connection, token) {
  const tokenHash = await hashSessionToken(token);
  const [rows] = await connection.execute(
    `SELECT user_id FROM email_verification_tokens
     WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(3) LIMIT 1`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;

  await connection.beginTransaction();
  try {
    await connection.execute('UPDATE users SET email_verified_at = UTC_TIMESTAMP(3) WHERE id = ?', [row.user_id]);
    await connection.execute('DELETE FROM email_verification_tokens WHERE token_hash = ?', [tokenHash]);
    const [users] = await connection.execute(
      `SELECT id, name, email, college, role, email_verified_at AS emailVerifiedAt
       FROM users WHERE id = ? LIMIT 1`,
      [row.user_id],
    );
    await connection.commit();
    return users[0] || null;
  } catch (error) {
    await connection.rollback();
    throw error;
  }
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
  const [rows] = await connection.execute(
    `SELECT u.id, u.name, u.email, u.college, u.role, u.email_verified_at AS emailVerifiedAt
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
    emailVerified: Boolean(row.emailVerifiedAt ?? row.email_verified_at),
  };
}

export async function requireSessionUser(context, connection) {
  const token = readSessionToken(context.req.header('cookie'));
  const user = await findSessionUser(connection, token);
  if (!user) throw new ApiError(401, 'authentication_required', 'Please sign in to continue.');
  return user;
}

export async function requireVerifiedSessionUser(context, connection) {
  const user = await requireSessionUser(context, connection);
  if (!user.emailVerifiedAt) {
    throw new ApiError(403, 'email_verification_required', 'Verify your email before posting or voting in Community.');
  }
  return user;
}

export async function requireAdminSessionUser(context, connection) {
  const user = await requireSessionUser(context, connection);
  if (user.role !== 'admin') throw new ApiError(403, 'admin_required', 'Administrator access is required.');
  return user;
}

export { COOKIE_NAME };
