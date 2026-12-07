import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Pagination from '../components/ui/Pagination';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { getErrorMessage } from '../services/http';
import { communityAdminApi } from '../services/api';

const REASONS = { spam: 'Spam', harassment: 'Harassment', unsafe: 'Unsafe content', other: 'Other' };
const STATUSES = ['open', 'reviewed', 'dismissed'];

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Recently' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function CommunityAdminPage() {
  useDocumentTitle('Bridge — Community Moderation');
  const { user } = useAuth();
  const { showToast } = useToast();
  const [status, setStatus] = useState('open');
  const [reports, setReports] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busyId, setBusyId] = useState('');
  const [notes, setNotes] = useState({});
  const [history, setHistory] = useState({});
  const [historyOpen, setHistoryOpen] = useState({});

  const loadReports = useCallback(async () => {
    if (user.role !== 'admin') return;
    setLoading(true);
    setError('');
    try {
      const result = await communityAdminApi.reports({ status, page, limit: 10 });
      setReports(result.data);
      setTotalPages(result.totalPages);
    } catch (loadError) {
      setReports([]);
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [page, status, user.role]);

  useEffect(() => { loadReports(); }, [loadReports, revision]);

  const review = async (report, nextStatus) => {
    setBusyId(report.id);
    try {
      await communityAdminApi.reviewReport(report.id, { status: nextStatus, reason: notes[report.id] || '' });
      showToast(nextStatus === 'dismissed' ? 'Report dismissed.' : 'Report marked as reviewed.');
      setRevision((current) => current + 1);
    } catch (actionError) {
      showToast(getErrorMessage(actionError));
    } finally {
      setBusyId('');
    }
  };

  const moderate = async (report, action) => {
    const reason = (notes[report.id] || '').trim();
    if (reason.length < 3) {
      showToast('Add a short moderation note before changing this post.');
      return;
    }
    setBusyId(report.id);
    try {
      await communityAdminApi.moderatePost(report.postId, { action, reason, reportId: report.id });
      showToast(action === 'remove' ? 'Post removed from the public feed.' : 'Post restored to the public feed.');
      setRevision((current) => current + 1);
    } catch (actionError) {
      showToast(getErrorMessage(actionError));
    } finally {
      setBusyId('');
    }
  };

  const toggleHistory = async (report) => {
    if (historyOpen[report.id]) {
      setHistoryOpen({ ...historyOpen, [report.id]: false });
      return;
    }
    setHistoryOpen({ ...historyOpen, [report.id]: true });
    if (history[report.id]) return;
    try {
      const result = await communityAdminApi.history(report.postId);
      setHistory({ ...history, [report.id]: result.data });
    } catch (historyError) {
      showToast(getErrorMessage(historyError));
      setHistoryOpen({ ...historyOpen, [report.id]: false });
    }
  };

  if (user.role !== 'admin') {
    return <main className="community-admin-page"><section className="community-empty"><span aria-hidden="true">🔒</span><h1>Moderator access required</h1><p>This page is only available to Community moderators.</p><Link to="/community" className="btn btn-ghost">Back to Community</Link></section></main>;
  }

  return (
    <main className="community-admin-page">
      <section className="community-hero community-admin-hero">
        <div><p className="eyebrow">COMMUNITY SAFETY</p><h1>Moderation queue</h1><p>Review reports, take action on posts, and keep a record of each decision.</p></div>
        <Link to="/community" className="btn btn-ghost">View Community</Link>
      </section>

      <nav className="community-admin-tabs" aria-label="Report status">
        {STATUSES.map((item) => <button type="button" key={item} className={status === item ? 'is-selected' : ''} aria-pressed={status === item} onClick={() => { setStatus(item); setPage(1); }}>{item[0].toUpperCase() + item.slice(1)}</button>)}
      </nav>

      {error && <div className="community-error" role="alert"><span>{error}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevision((current) => current + 1)}>Try again</button></div>}

      <section className="community-report-list" aria-busy={loading}>
        {loading ? <div className="resource-state"><span className="spinner" />Loading reports…</div> : reports.length === 0 ? (
          <div className="community-empty"><span aria-hidden="true">✓</span><h2>No {status} reports</h2><p>The moderation queue is clear for this status.</p></div>
        ) : reports.map((report) => (
          <article className="community-report" key={report.id}>
            <div className="community-report-head">
              <span className={`community-report-badge community-report-badge--${report.reason}`}>{REASONS[report.reason] || report.reason}</span>
              <span>{report.reporterName} · {formatDate(report.createdAt)}</span>
              <span className="community-report-status">{report.status}</span>
            </div>
            <h2>{report.postTitle}</h2>
            <p className="community-report-post">{report.postBody}</p>
            {report.details && <p className="community-report-details"><strong>Report details:</strong> {report.details}</p>}
            <p className="community-report-post-state">Post status: <strong>{report.postStatus.replace('_', ' ')}</strong></p>
            <label className="community-review-note">Moderator note
              <textarea rows={2} maxLength={1000} value={notes[report.id] || ''} onChange={(event) => setNotes({ ...notes, [report.id]: event.target.value })} placeholder="Add a short reason for the audit record" />
            </label>
            <div className="community-report-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleHistory(report)}>{historyOpen[report.id] ? 'Hide audit history' : 'View audit history'}</button>
              {report.postStatus === 'active' && <button type="button" className="btn btn-primary btn-sm" disabled={busyId === report.id} onClick={() => moderate(report, 'remove')}>Remove post</button>}
              {report.postStatus === 'moderator_removed' && <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === report.id} onClick={() => moderate(report, 'restore')}>Restore post</button>}
              {report.status === 'open' && <>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === report.id} onClick={() => review(report, 'reviewed')}>Mark reviewed</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === report.id} onClick={() => review(report, 'dismissed')}>Dismiss report</button>
              </>}
              {busyId === report.id && <span role="status">Saving…</span>}
            </div>
            {historyOpen[report.id] && <ol className="community-audit-list">
              {(history[report.id] || []).length === 0 ? <li>No moderation actions recorded for this post.</li> : history[report.id].map((entry, index) => (
                <li key={`${entry.createdAt}-${index}`}><strong>{entry.action.replace('_', ' ')}</strong> by {entry.moderatorName} · {formatDate(entry.createdAt)}{entry.reason && <p>{entry.reason}</p>}</li>
              ))}
            </ol>}
          </article>
        ))}
      </section>
      {!loading && reports.length > 0 && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}
    </main>
  );
}
