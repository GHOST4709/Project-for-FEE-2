import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export default function EmailVerificationNotice() {
  const { allowGuest, requestEmailVerification, user } = useAuth();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  if (allowGuest || user.emailVerified) return null;

  const resend = async () => {
    setSending(true);
    setMessage('');
    const result = await requestEmailVerification();
    setSending(false);
    setMessage(
      result.ok && result.verificationSent
        ? 'Verification email sent. Check your inbox.'
        : result.ok
          ? 'Email delivery is not configured yet. Community posting and voting remain locked until your email is verified.'
          : 'Could not request a verification email. Please try again later.',
    );
  };

  return (
    <aside className="email-verification-notice" aria-live="polite">
      <div>
        <h2>Email verification needed</h2>
        <p>Verify your email before publishing or voting in Community.</p>
        {message && <p className="email-verification-notice__message">{message}</p>}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={resend} disabled={sending}>
        {sending ? 'Sending…' : 'Resend verification email'}
      </button>
    </aside>
  );
}
