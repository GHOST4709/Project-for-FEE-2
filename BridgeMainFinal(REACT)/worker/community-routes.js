import { Hono } from 'hono';
import { withDatabase } from './db.js';
import { ApiError, positiveId, readJsonBody, requireSameOrigin, requiredString } from './errors.js';
import {
  findSessionUser,
  readSessionToken,
  requireAdminSessionUser,
  requireSessionUser,
} from './sessions.js';

export const communityRoutes = new Hono();
export const adminRoutes = new Hono();

const REPORT_REASONS = new Set(['spam', 'harassment', 'unsafe', 'other']);
const REPORT_STATUSES = new Set(['reviewed', 'dismissed']);
const PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

communityRoutes.use('*', async (context, next) => {
  context.header('Cache-Control', 'private, no-store');
  await next();
});
adminRoutes.use('*', async (context, next) => {
  context.header('Cache-Control', 'no-store');
  await next();
});

function pagination(context) {
  const pageValue = context.req.query('page') || '1';
  const limitValue = context.req.query('limit') || String(PAGE_SIZE);
  if (!/^\d+$/.test(pageValue) || !/^\d+$/.test(limitValue)) {
    throw new ApiError(400, 'invalid_pagination', 'Page and limit must be positive whole numbers.');
  }
  const page = Math.max(1, Number(pageValue));
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(limitValue)));
  if (!Number.isSafeInteger(page) || page > 1_000_000) {
    throw new ApiError(400, 'invalid_pagination', 'Page is outside the supported range.');
  }
  return { page, limit, offset: (page - 1) * limit };
}

function paginatedResult(data, total, page, limit) {
  return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

async function viewerId(context, connection) {
  const token = readSessionToken(context.req.header('cookie'));
  const viewer = await findSessionUser(connection, token);
  return viewer ? String(viewer.id) : null;
}

const POST_SELECT = `
  SELECT p.id, p.author_id AS authorId, p.category_id AS categoryId,
         p.title, p.body, p.created_at AS createdAt, p.updated_at AS updatedAt,
         u.name AS authorName, c.name AS categoryName, c.slug AS categorySlug,
         COALESCE(vote_totals.score, 0) AS score,
         viewer_vote.vote AS userVote,
         CASE WHEN p.author_id = ? THEN 1 ELSE 0 END AS isAuthor
  FROM community_posts p
  JOIN users u ON u.id = p.author_id
  JOIN community_categories c ON c.id = p.category_id
  LEFT JOIN (
    SELECT post_id, SUM(vote) AS score FROM community_votes GROUP BY post_id
  ) vote_totals ON vote_totals.post_id = p.id
  LEFT JOIN community_votes viewer_vote ON viewer_vote.post_id = p.id AND viewer_vote.user_id = ?`;

function mapPost(row) {
  return {
    id: String(row.id),
    categoryId: String(row.categoryId),
    categoryName: row.categoryName,
    categorySlug: row.categorySlug,
    title: row.title,
    body: row.body,
    authorName: row.authorName,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
    score: Number(row.score || 0),
    userVote: row.userVote == null ? null : Number(row.userVote),
    // MySQL drivers may return CASE/TINYINT values as strings. Boolean('0')
    // is true, which incorrectly exposes owner-only controls to every viewer.
    isAuthor: Number(row.isAuthor) === 1,
  };
}

async function findPost(connection, postId, currentUserId) {
  const [rows] = await connection.query(
    `${POST_SELECT} WHERE p.id = ? AND p.status = 'active' LIMIT 1`,
    [currentUserId, currentUserId, postId],
  );
  return rows[0] ? mapPost(rows[0]) : null;
}

async function activeCategoryExists(connection, categoryId) {
  const [rows] = await connection.query(
    'SELECT id FROM community_categories WHERE id = ? AND is_active = TRUE LIMIT 1',
    [categoryId],
  );
  return rows.length > 0;
}

async function readPostFields(body, connection) {
  const categoryId = positiveId(body.categoryId);
  const title = requiredString(body.title, 'Title', { min: 3, max: 160 });
  const text = requiredString(body.body, 'Post body', { max: 10000 });
  if (!(await activeCategoryExists(connection, categoryId))) {
    throw new ApiError(422, 'invalid_category', 'Choose an active Community category.');
  }
  return { categoryId, title, body: text };
}

communityRoutes.get('/categories', async (context) =>
  withDatabase(context.env, async (connection) => {
    const [rows] = await connection.query(
      `SELECT id, name, slug, description
       FROM community_categories WHERE is_active = TRUE
       ORDER BY sort_order ASC, id ASC`,
    );
    return context.json({ data: rows.map((row) => ({ ...row, id: String(row.id) })) });
  }),
);

communityRoutes.get('/posts', async (context) =>
  withDatabase(context.env, async (connection) => {
    const currentUserId = await viewerId(context, connection);
    const search = (context.req.query('q') || '').trim().slice(0, 160);
    const category = (context.req.query('category') || '').trim().slice(0, 80);
    const sort = context.req.query('sort') || 'latest';
    if (sort !== 'latest' && sort !== 'top') {
      throw new ApiError(400, 'invalid_sort', 'Sort must be latest or top.');
    }
    const { page, limit, offset } = pagination(context);
    const conditions = ["p.status = 'active'", 'c.is_active = TRUE'];
    const values = [];
    if (category) {
      conditions.push('c.slug = ?');
      values.push(category);
    }
    if (search) {
      conditions.push('(p.title LIKE ? OR p.body LIKE ?)');
      values.push(`%${search}%`, `%${search}%`);
    }
    const where = ` WHERE ${conditions.join(' AND ')}`;
    const join = ' FROM community_posts p JOIN community_categories c ON c.id = p.category_id';
    const [countRows] = await connection.query(`SELECT COUNT(*) AS total${join}${where}`, values);
    const orderBy = sort === 'top'
      ? 'vote_totals.score DESC, p.created_at DESC, p.id DESC'
      : 'p.created_at DESC, p.id DESC';
    const [rows] = await connection.query(
      `${POST_SELECT}${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [currentUserId, currentUserId, ...values, limit, offset],
    );
    return context.json(paginatedResult(rows.map(mapPost), Number(countRows[0]?.total || 0), page, limit));
  }),
);

communityRoutes.get('/posts/:id', async (context) => {
  const postId = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    const currentUserId = await viewerId(context, connection);
    const post = await findPost(connection, postId, currentUserId);
    if (!post) throw new ApiError(404, 'post_not_found', 'That Community post is not available.');
    return context.json(post);
  });
});

communityRoutes.post('/posts', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const fields = await readPostFields(body, connection);
    const [insert] = await connection.query(
      `INSERT INTO community_posts (author_id, category_id, title, body)
       VALUES (?, ?, ?, ?)`,
      [user.id, fields.categoryId, fields.title, fields.body],
    );
    const post = await findPost(connection, String(insert.insertId), String(user.id));
    return context.json(post, 201);
  });
});

communityRoutes.patch('/posts/:id', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const fields = await readPostFields(body, connection);
    const [result] = await connection.query(
      `UPDATE community_posts
       SET category_id = ?, title = ?, body = ?
       WHERE id = ? AND author_id = ? AND status = 'active'`,
      [fields.categoryId, fields.title, fields.body, postId, user.id],
    );
    if (!result.affectedRows) throw new ApiError(404, 'post_not_found', 'That post does not exist or is not yours.');
    return context.json(await findPost(connection, postId, String(user.id)));
  });
});

communityRoutes.delete('/posts/:id', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [result] = await connection.query(
      `UPDATE community_posts
       SET status = 'author_deleted', removed_at = UTC_TIMESTAMP(3), removed_by = NULL
       WHERE id = ? AND author_id = ? AND status = 'active'`,
      [postId, user.id],
    );
    if (!result.affectedRows) throw new ApiError(404, 'post_not_found', 'That post does not exist or is not yours.');
    return context.json({ id: postId });
  });
});

communityRoutes.put('/posts/:id/vote', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const vote = Number(body.vote);
  if (vote !== 1 && vote !== -1) throw new ApiError(422, 'invalid_vote', 'Vote must be 1 or -1.');

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [rows] = await connection.query(
      "SELECT author_id AS authorId FROM community_posts WHERE id = ? AND status = 'active' LIMIT 1",
      [postId],
    );
    const post = rows[0];
    if (!post) throw new ApiError(404, 'post_not_found', 'That Community post is not available.');
    if (String(post.authorId) === String(user.id)) {
      throw new ApiError(403, 'self_vote_blocked', 'You cannot vote on your own post.');
    }
    await connection.query(
      `INSERT INTO community_votes (user_id, post_id, vote) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE vote = ?, updated_at = CURRENT_TIMESTAMP(3)`,
      [user.id, postId, vote, vote],
    );
    return context.json(await findPost(connection, postId, String(user.id)));
  });
});

communityRoutes.delete('/posts/:id/vote', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [rows] = await connection.query(
      "SELECT id FROM community_posts WHERE id = ? AND status = 'active' LIMIT 1",
      [postId],
    );
    if (!rows.length) throw new ApiError(404, 'post_not_found', 'That Community post is not available.');
    await connection.query('DELETE FROM community_votes WHERE user_id = ? AND post_id = ?', [user.id, postId]);
    return context.json(await findPost(connection, postId, String(user.id)));
  });
});

communityRoutes.post('/posts/:id/reports', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const reason = requiredString(body.reason, 'Report reason', { max: 16 });
  if (!REPORT_REASONS.has(reason)) throw new ApiError(422, 'invalid_report_reason', 'Choose a supported report reason.');
  const details = body.details == null || body.details === '' ? null : requiredString(body.details, 'Report details', { max: 1000 });

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [posts] = await connection.query(
      "SELECT id FROM community_posts WHERE id = ? AND status = 'active' LIMIT 1",
      [postId],
    );
    if (!posts.length) throw new ApiError(404, 'post_not_found', 'That Community post is not available.');
    const [existing] = await connection.query(
      "SELECT id FROM community_reports WHERE reporter_id = ? AND post_id = ? AND status = 'open' LIMIT 1",
      [user.id, postId],
    );
    if (existing.length) throw new ApiError(409, 'duplicate_report', 'You already reported this post.');
    const [insert] = await connection.query(
      'INSERT INTO community_reports (reporter_id, post_id, reason, details) VALUES (?, ?, ?, ?)',
      [user.id, postId, reason, details],
    );
    return context.json({ id: String(insert.insertId), postId, reason, status: 'open' }, 201);
  });
});

adminRoutes.get('/reports', async (context) =>
  withDatabase(context.env, async (connection) => {
    await requireAdminSessionUser(context, connection);
    const status = context.req.query('status') || 'open';
    if (!['open', 'reviewed', 'dismissed'].includes(status)) {
      throw new ApiError(400, 'invalid_report_status', 'Choose a supported report status.');
    }
    const { page, limit, offset } = pagination(context);
    const [countRows] = await connection.query('SELECT COUNT(*) AS total FROM community_reports WHERE status = ?', [status]);
    const [rows] = await connection.query(
      `SELECT r.id, r.post_id AS postId, r.reason, r.details, r.status,
              r.created_at AS createdAt, r.reviewed_at AS reviewedAt,
              reporter.name AS reporterName, post.title AS postTitle,
              post.body AS postBody, post.status AS postStatus
       FROM community_reports r
       JOIN users reporter ON reporter.id = r.reporter_id
       JOIN community_posts post ON post.id = r.post_id
       WHERE r.status = ? ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?`,
      [status, limit, offset],
    );
    return context.json(paginatedResult(rows.map((row) => ({ ...row, id: String(row.id), postId: String(row.postId) })), Number(countRows[0]?.total || 0), page, limit));
  }),
);

adminRoutes.get('/posts/:id/moderation-history', async (context) => {
  const postId = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    await requireAdminSessionUser(context, connection);
    const [rows] = await connection.query(
      `SELECT action_log.action, action_log.reason, action_log.report_id AS reportId,
              action_log.created_at AS createdAt, moderator.name AS moderatorName
       FROM moderation_actions action_log
       JOIN users moderator ON moderator.id = action_log.admin_id
       WHERE action_log.post_id = ?
       ORDER BY action_log.created_at DESC, action_log.id DESC LIMIT 50`,
      [postId],
    );
    return context.json({ data: rows.map((row) => ({
      ...row,
      reportId: row.reportId == null ? null : String(row.reportId),
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    })) });
  });
});

adminRoutes.patch('/reports/:id', async (context) => {
  requireSameOrigin(context);
  const reportId = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const status = requiredString(body.status, 'Report status', { max: 16 });
  if (!REPORT_STATUSES.has(status)) throw new ApiError(422, 'invalid_report_status', 'Choose reviewed or dismissed.');
  const reason = body.reason == null || body.reason === '' ? null : requiredString(body.reason, 'Review note', { max: 1000 });

  return withDatabase(context.env, async (connection) => {
    const admin = await requireAdminSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      const [reports] = await connection.query(
        'SELECT id, post_id AS postId FROM community_reports WHERE id = ? AND status = \'open\' LIMIT 1',
        [reportId],
      );
      const report = reports[0];
      if (!report) throw new ApiError(404, 'report_not_found', 'That open report does not exist.');
      await connection.query(
        'UPDATE community_reports SET status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(3) WHERE id = ?',
        [status, admin.id, reportId],
      );
      await connection.query(
        'INSERT INTO moderation_actions (admin_id, post_id, report_id, action, reason) VALUES (?, ?, ?, \'review_report\', ?)',
        [admin.id, report.postId, reportId, reason],
      );
      await connection.commit();
      return context.json({ id: reportId, status });
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
});

adminRoutes.patch('/posts/:id/moderation', async (context) => {
  requireSameOrigin(context);
  const postId = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const action = requiredString(body.action, 'Moderation action', { max: 16 });
  if (action !== 'remove' && action !== 'restore') {
    throw new ApiError(422, 'invalid_moderation_action', 'Choose remove or restore.');
  }
  const reason = requiredString(body.reason, 'Moderation reason', { min: 3, max: 1000 });
  const reportId = body.reportId == null ? null : positiveId(body.reportId);

  return withDatabase(context.env, async (connection) => {
    const admin = await requireAdminSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      if (reportId) {
        const [reports] = await connection.query(
          'SELECT id FROM community_reports WHERE id = ? AND post_id = ? LIMIT 1',
          [reportId, postId],
        );
        if (!reports.length) throw new ApiError(404, 'report_not_found', 'That report does not match this post.');
      }

      const fromStatus = action === 'remove' ? 'active' : 'moderator_removed';
      const toStatus = action === 'remove' ? 'moderator_removed' : 'active';
      const [result] = await connection.query(
        `UPDATE community_posts
         SET status = ?, removed_at = ${action === 'remove' ? 'UTC_TIMESTAMP(3)' : 'NULL'},
             removed_by = ${action === 'remove' ? '?' : 'NULL'}
         WHERE id = ? AND status = ?`,
        action === 'remove' ? [toStatus, admin.id, postId, fromStatus] : [toStatus, postId, fromStatus],
      );
      if (!result.affectedRows) throw new ApiError(404, 'post_not_moderatable', 'That post is not available for this action.');

      await connection.query(
        'INSERT INTO moderation_actions (admin_id, post_id, report_id, action, reason) VALUES (?, ?, ?, ?, ?)',
        [admin.id, postId, reportId, action, reason],
      );
      if (reportId) {
        await connection.query(
          `UPDATE community_reports SET status = 'reviewed', reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(3)
           WHERE id = ? AND status = 'open'`,
          [admin.id, reportId],
        );
      }
      await connection.commit();
      return context.json({ id: postId, status: toStatus });
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
});
