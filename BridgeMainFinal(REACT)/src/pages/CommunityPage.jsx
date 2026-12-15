import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Modal from '../components/ui/Modal';
import Pagination from '../components/ui/Pagination';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { getErrorMessage } from '../services/http';
import { communityApi } from '../services/api';

const REPORT_REASONS = [
  ['spam', 'Spam'],
  ['harassment', 'Harassment'],
  ['unsafe', 'Unsafe content'],
  ['other', 'Other'],
];

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Recently' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

export default function CommunityPage() {
  useDocumentTitle('Bridge — Community');

  const { isLoggedIn, loading: authLoading, user } = useAuth();
  const viewerIdentity = isLoggedIn ? String(user.id || user.email || 'signed-in') : 'anonymous';
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [posts, setPosts] = useState([]);
  const [postsViewerIdentity, setPostsViewerIdentity] = useState(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('latest');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPost, setEditingPost] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ categoryId: '', title: '', body: '' });
  const [reportPost, setReportPost] = useState(null);
  const [report, setReport] = useState({ reason: 'spam', details: '' });
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    communityApi.categories()
      .then(({ data }) => { if (!cancelled) setCategories(data); })
      .catch((loadError) => { if (!cancelled) setError(getErrorMessage(loadError)); });
    return () => { cancelled = true; };
  }, []);

  const loadPosts = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await communityApi.list({ q: debouncedQuery, category, sort, page, limit: 10 }, signal);
      if (signal?.aborted) return;
      setPosts(result.data);
      setPostsViewerIdentity(viewerIdentity);
      setTotalPages(result.totalPages);
    } catch (loadError) {
      if (signal?.aborted) return;
      setPosts([]);
      setPostsViewerIdentity(viewerIdentity);
      setError(getErrorMessage(loadError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [category, debouncedQuery, page, sort, viewerIdentity]);

  useEffect(() => {
    if (authLoading) {
      setLoading(true);
      return undefined;
    }
    const controller = new AbortController();
    loadPosts(controller.signal);
    return () => controller.abort();
  }, [authLoading, loadPosts, revision]);

  const visiblePosts = postsViewerIdentity === viewerIdentity ? posts : [];

  const openCreate = () => {
    if (!isLoggedIn) {
      navigate('/login');
      return;
    }
    setEditingPost(null);
    setForm({ categoryId: categories[0]?.id || '', title: '', body: '' });
    setFormError('');
    setEditorOpen(true);
  };

  const openEdit = (post) => {
    setEditingPost(post);
    setForm({ categoryId: post.categoryId, title: post.title, body: post.body });
    setFormError('');
    setEditorOpen(true);
  };

  const savePost = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editingPost) await communityApi.update(editingPost.id, form);
      else await communityApi.create(form);
      setEditorOpen(false);
      setEditingPost(null);
      setForm({ categoryId: categories[0]?.id || '', title: '', body: '' });
      setPage(1);
      setRevision((current) => current + 1);
      showToast(editingPost ? 'Your Community post was updated.' : 'Your post is live in Community.');
    } catch (saveError) {
      setFormError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const vote = async (post, value) => {
    if (!isLoggedIn) {
      navigate('/login');
      return;
    }
    try {
      if (post.userVote === value) await communityApi.clearVote(post.id);
      else await communityApi.vote(post.id, value);
      setRevision((current) => current + 1);
    } catch (voteError) {
      showToast(getErrorMessage(voteError));
    }
  };

  const removePost = async (post) => {
    if (!window.confirm('Remove this post from Community?')) return;
    try {
      await communityApi.remove(post.id);
      setRevision((current) => current + 1);
      showToast('Your post was removed.');
    } catch (removeError) {
      showToast(getErrorMessage(removeError));
    }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (!reportPost) return;
    setReporting(true);
    try {
      await communityApi.report(reportPost.id, report);
      setReportPost(null);
      setReport({ reason: 'spam', details: '' });
      showToast('Thanks. The report was sent to the moderation queue.');
    } catch (reportError) {
      showToast(getErrorMessage(reportError));
    } finally {
      setReporting(false);
    }
  };

  const categoryName = useMemo(() => new Map(categories.map((item) => [item.slug, item.name])), [categories]);

  return (
    <main className="community-page">
      <section className="community-hero">
        <div>
          <p className="eyebrow">YOUR CAMPUS, CONNECTED</p>
          <h1>Community</h1>
          <p>Ask questions, share what’s happening, and help make campus life easier for everyone.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>＋ Start a post</button>
      </section>

      {!isLoggedIn && (
        <aside className="community-signin-note">
          <span>Browsing is open to everyone. Sign in to post or vote.</span>
          <Link to="/login" className="btn btn-ghost btn-sm">Sign in</Link>
        </aside>
      )}

      <section className="community-tools" aria-label="Community filters">
        <label className="community-search">
          <span className="sr-only">Search Community</span>
          <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search conversations…" />
        </label>
        <label className="community-sort">
          <span className="sr-only">Sort posts</span>
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
            <option value="latest">Latest</option>
            <option value="top">Top voted</option>
          </select>
        </label>
      </section>

      <nav className="community-categories" aria-label="Community categories">
        <button type="button" className={!category ? 'is-selected' : ''} aria-pressed={!category} onClick={() => { setCategory(''); setPage(1); }}>All topics</button>
        {categories.map((item) => (
          <button key={item.id} type="button" className={category === item.slug ? 'is-selected' : ''} aria-pressed={category === item.slug} onClick={() => { setCategory(item.slug); setPage(1); }}>
            {item.name}
          </button>
        ))}
      </nav>

      {error && <div className="community-error" role="alert"><span>{error}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevision((current) => current + 1)}>Try again</button></div>}

      <section className="community-feed" aria-label="Community posts" aria-busy={loading}>
        {loading ? <div className="resource-state"><span className="spinner" />Loading Community…</div> : visiblePosts.length === 0 ? (
          <div className="community-empty"><span aria-hidden="true">✳</span><h2>No posts here yet</h2><p>Start a conversation or try another category.</p><button className="btn btn-ghost" type="button" onClick={openCreate}>Write the first post</button></div>
        ) : visiblePosts.map((post) => (
          <article className="community-post" key={post.id}>
            <div className="community-votes" aria-label={`Score ${post.score}`}>
              <button type="button" aria-label="Upvote" aria-pressed={post.userVote === 1} disabled={isLoggedIn && post.isAuthor} onClick={() => vote(post, 1)}>▲</button>
              <strong>{post.score}</strong>
              <button type="button" aria-label="Downvote" aria-pressed={post.userVote === -1} disabled={isLoggedIn && post.isAuthor} onClick={() => vote(post, -1)}>▼</button>
            </div>
            <div className="community-post-content">
              <div className="community-post-meta"><span>{categoryName.get(post.categorySlug) || post.categoryName}</span><span>·</span><span>{post.authorName}</span><span>·</span><time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time></div>
              <h2>{post.title}</h2>
              <p className="community-post-body">{post.body}</p>
              <div className="community-post-actions">
                {isLoggedIn && post.isAuthor ? <>
                  <button type="button" onClick={() => openEdit(post)}>Edit</button>
                  <button type="button" onClick={() => removePost(post)}>Remove</button>
                </> : <button type="button" onClick={() => {
                  if (!isLoggedIn) navigate('/login');
                  else { setReportPost(post); setReport({ reason: 'spam', details: '' }); }
                }}>Report</button>}
              </div>
            </div>
          </article>
        ))}
      </section>

      {!loading && visiblePosts.length > 0 && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}

      <Modal open={editorOpen} onClose={() => setEditorOpen(false)} title={editingPost ? 'Edit your post' : 'Start a conversation'}>
        <form className="community-form" onSubmit={savePost}>
          <label>Category<select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
            <option value="" disabled>Select a category</option>
            {categories.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select></label>
          <label>Title<input required minLength={3} maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="What would you like to talk about?" /></label>
          <label>Post<textarea required maxLength={10000} rows={6} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder="Add the details that will help other students join in." /></label>
          {formError && <p className="community-form-error" role="alert">{formError}</p>}
          <div className="modal-actions"><button type="button" className="btn btn-ghost" onClick={() => setEditorOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : editingPost ? 'Save changes' : 'Publish post'}</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(reportPost)} onClose={() => setReportPost(null)} title="Report this post">
        <form className="community-form" onSubmit={submitReport}>
          <p className="community-modal-copy">Choose the reason that best describes the concern. Reports are visible to moderators.</p>
          <label>Reason<select value={report.reason} onChange={(event) => setReport({ ...report, reason: event.target.value })}>
            {REPORT_REASONS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
          <label>Additional details <span>(optional)</span><textarea rows={4} maxLength={1000} value={report.details} onChange={(event) => setReport({ ...report, details: event.target.value })} /></label>
          <div className="modal-actions"><button type="button" className="btn btn-ghost" onClick={() => setReportPost(null)}>Cancel</button><button className="btn btn-primary" disabled={reporting}>{reporting ? 'Sending…' : 'Send report'}</button></div>
        </form>
      </Modal>
    </main>
  );
}
