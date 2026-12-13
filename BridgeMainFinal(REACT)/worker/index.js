import { Hono } from 'hono';
import { authRoutes } from './auth-routes.js';
import { DatabaseUnavailableError } from './db.js';
import { directoryRoutes } from './directory-routes.js';
import { ApiError } from './errors.js';
import { adminRoutes, communityRoutes } from './community-routes.js';
import { listingRoutes } from './listing-routes.js';

const app = new Hono();

app.get('/api/health', (context) => context.json({ status: 'ok', service: 'bridge-api' }));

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
  console.error('Unhandled Worker request failure', error?.name || 'Error');
  return context.json({ code: 'internal_error', message: 'Internal server error.' }, 500);
});

export default app;
