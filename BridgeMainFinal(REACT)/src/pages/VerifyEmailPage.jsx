import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { authApi } from '../services/api';

export default function VerifyEmailPage() {
  useDocumentTitle('Bridge — Verify Email');

  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { refreshSession } = useAuth();
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      return undefined;
    }

    let cancelled = false;
    authApi
      .verifyEmail({ token })
      .then(async () => {
        await refreshSession();
        if (!cancelled) setStatus('verified');
      })
      .catch(() => {
        if (!cancelled) setStatus('invalid');
      });

    return () => {
      cancelled = true;
    };
  }, [token, refreshSession]);

  return (
    <main className="auth-shell">
      <section className="ticket auth-card" aria-live="polite">
        <p className="section-eyebrow">CAMPUS PASS</p>
        <h1>{status === 'verified' ? 'Email verified' : status === 'loading' ? 'Verifying your email…' : 'Link unavailable'}</h1>
        <p className="ticket-sub">
          {status === 'verified'
            ? 'Your email is verified. You can now publish and vote in Community.'
            : status === 'loading'
              ? 'Please wait while Bridge checks your verification link.'
              : 'This link is missing, invalid, or expired. Sign in and request a new verification email.'}
        </p>
        {status !== 'loading' && (
          <Link to={status === 'verified' ? '/dashboard' : '/login'} className="btn btn-primary btn-full">
            {status === 'verified' ? 'Continue to Bridge' : 'Go to log in'}
          </Link>
        )}
      </section>
    </main>
  );
}
