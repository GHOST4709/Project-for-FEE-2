import { Hono } from 'hono';
import { withDatabase } from './db.js';
import { ApiError, readJsonBody, requireSameOrigin, requiredString } from './errors.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './passwords.js';
import {
  clearSessionCookie,
  createSession,
  createEmailVerificationToken,
  consumeEmailVerificationToken,
  findSessionUser,
  hashSessionToken,
  publicUser,
  readSessionToken,
  requireSessionUser,
  setSessionCookie,
} from './sessions.js';

export const authRoutes = new Hono();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 6 || value.length > 256) {
    throw new ApiError(422, 'invalid_password', 'Password must be between 6 and 256 characters.');
  }
  return value;
}

function validateEmail(value) {
  const email = requiredString(value, 'Email', { max: 254 }).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new ApiError(422, 'invalid_email', 'Enter a valid email address.');
  return email;
}

async function sendVerificationEmail(env, email, verificationUrl) {
  const sender = env?.EMAIL_SENDER;
  if (!sender || typeof sender.fetch !== 'function') return false;

  try {
    const response = await sender.fetch(
      new Request('https://email-sender/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, verificationUrl }),
      }),
    );
    return response.ok;
  } catch {
    return false;
  }
}

authRoutes.get('/me', async (context) => {
  const token = readSessionToken(context.req.header('cookie'));
  if (!token) return context.json({ user: null });

  return withDatabase(context.env, async (connection) => {
    const user = await findSessionUser(connection, token);
    return context.json({ user: publicUser(user) });
  });
});

authRoutes.post('/register', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const name = requiredString(body.name, 'Name', { min: 2, max: 120 });
  const email = validateEmail(body.email);
  const college = requiredString(body.college, 'College', { min: 2, max: 160 });
  const password = validatePassword(body.password);
  const passwordHash = await hashPassword(password);

  try {
    const created = await withDatabase(context.env, async (connection) => {
      await connection.beginTransaction();
      try {
        const [insert] = await connection.execute(
          'INSERT INTO users (name, email, password_hash, college) VALUES (?, ?, ?, ?)',
          [name, email, passwordHash, college],
        );
        const userId = String(insert.insertId);
        const token = await createSession(connection, userId);
        const verificationToken = await createEmailVerificationToken(connection, userId);
        const [rows] = await connection.execute(
          `SELECT id, name, email, college, role, email_verified_at AS emailVerifiedAt
           FROM users WHERE id = ? LIMIT 1`,
          [userId],
        );
        await connection.commit();
        setSessionCookie(context, token);
        return { user: publicUser(rows[0]), verificationToken };
      } catch (error) {
        await connection.rollback();
        throw error;
      }
    });

    const verificationUrl = new URL('/verify-email', context.req.url);
    verificationUrl.searchParams.set('token', created.verificationToken);
    const verificationSent = await sendVerificationEmail(context.env, email, verificationUrl.toString());
    return context.json({ user: created.user, verificationRequired: true, verificationSent }, 201);
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return context.json({ code: 'email_exists', message: 'An account already exists for that email.' }, 409);
    }
    throw error;
  }
});

authRoutes.post('/verify-email', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const token = requiredString(body.token, 'Verification token', { max: 128 });
  return withDatabase(context.env, async (connection) => {
    const user = await consumeEmailVerificationToken(connection, token);
    if (!user) throw new ApiError(400, 'verification_expired', 'This verification link is invalid or has expired.');
    return context.json({ user: publicUser(user) });
  });
});

authRoutes.post('/verification/resend', async (context) => {
  requireSameOrigin(context);
  const pending = await withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    if (user.emailVerifiedAt) return { alreadyVerified: true };

    const token = await createEmailVerificationToken(connection, String(user.id));
    return { email: user.email, token };
  });

  if (pending.alreadyVerified) return context.json({ verificationRequired: false, verificationSent: false });
  const verificationUrl = new URL('/verify-email', context.req.url);
  verificationUrl.searchParams.set('token', pending.token);
  const verificationSent = await sendVerificationEmail(context.env, pending.email, verificationUrl.toString());
  return context.json({ verificationRequired: true, verificationSent }, 202);
});

authRoutes.post('/login', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const email = validateEmail(body.email);
  const password = validatePassword(body.password);

  return withDatabase(context.env, async (connection) => {
    const [rows] = await connection.execute(
      `SELECT id, name, email, college, role, password_hash, email_verified_at AS emailVerifiedAt
       FROM users WHERE email = ? LIMIT 1`,
      [email],
    );
    const row = rows[0];
    const passwordMatches = await verifyPassword(password, row?.password_hash || DUMMY_HASH);
    if (!row || !passwordMatches) {
      return context.json({ code: 'invalid_credentials', message: 'Email or password is incorrect.' }, 401);
    }

    const token = await createSession(connection, String(row.id));
    setSessionCookie(context, token);
    return context.json({ user: publicUser(row) });
  });
});

authRoutes.post('/logout', async (context) => {
  requireSameOrigin(context);
  const token = readSessionToken(context.req.header('cookie'));
  clearSessionCookie(context);
  if (!token) {
    return context.json({ ok: true });
  }

  return withDatabase(context.env, async (connection) => {
    await connection.execute('DELETE FROM sessions WHERE token_hash = ?', [await hashSessionToken(token)]);
    return context.json({ ok: true });
  });
});

// Exported for the protected resource routes; identity always comes from the
// validated server-side cookie, never from a browser-supplied user ID.
export { requireSessionUser };
