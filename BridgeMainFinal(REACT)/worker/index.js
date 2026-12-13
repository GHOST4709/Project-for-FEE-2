import { Hono } from 'hono';
import { authRoutes } from './auth-routes.js';
import { directoryRoutes } from './directory-routes.js';
import { ApiError } from './errors.js';
import { adminRoutes, communityRoutes } from './community-routes.js';
import { listingRoutes } from './listing-routes.js';

import { DatabaseUnavailableError, withDatabase } from './db.js';

const app = new Hono();
app.get('/api/health', (context) =>
  context.json({ status: 'ok', service: 'bridge-api' })
);
// app.get('/api/health', (context) => context.json({ status: 'ok', service: 'bridge-api' }));
app.get('/api/health/db', async (context) => {
  try {
    const result = await withDatabase(context.env, async (connection) => {
      const [rows] = await connection.query(
        'SELECT VERSION() AS version, DATABASE() AS database_name'
      );

      return rows[0];
    });

    return context.json({
      success: true,
      database: 'connected',
      version: result.version,
      databaseName: result.database_name,
    });
  } catch (error) {
    console.error('Database health check failed:', {
  name: error?.name,
  message: error?.message,
  code: error?.code,
  cause: error?.cause?.message,
});

    return context.json({
      success: false,
      database: 'disconnected',
      message: 'Database connection failed.',
    }, 503);
  }
});



app.route('/api/auth', authRoutes);
app.route('/api', listingRoutes);
app.route('/api', directoryRoutes);
app.route('/api/community', communityRoutes);
app.route('/api/admin', adminRoutes);

app.notFound((context) => context.json({ code: 'not_found', message: 'API route not found.' }, 404));

app.onError((error, context) => {
  if (error instanceof ApiError) {
    return context.json({ code: error.code, message: error.message }, error.status);
  }
  if (error instanceof DatabaseUnavailableError) {
    return context.json(
      { code: 'database_unavailable', message: 'Database access is not configured for this environment yet.' },
      503,
    );
  }
  
  console.error('Unhandled Worker request failure:', {
  name: error?.name,
  message: error?.message,
  stack: error?.stack,
});
  
  return context.json({ code: 'internal_error', message: 'Internal server error.' }, 500);
});

export default app;
