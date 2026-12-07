import { http, mockHttp } from './http';

// Mocks are a local-development aid. Production bundles always use the Worker.
export const MOCK_API_ENABLED = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK_API !== 'false';

const liveResources = new Set(
  (import.meta.env.VITE_LIVE_RESOURCES || '')
    .split(',')
    .map((resource) => resource.trim().toLowerCase())
    .filter(Boolean),
);

// Live write-enabled resources need the Worker's authenticated session. Keep
// local mock auth only when all session-protected data still uses the mock.
const liveResourcesRequireSession = ['rides', 'thrift', 'community'].some((resource) => liveResources.has(resource));
export const MOCK_AUTH_ENABLED =
  MOCK_API_ENABLED && import.meta.env.VITE_USE_MOCK_AUTH !== 'false' && !liveResourcesRequireSession;

export function apiClientFor(resource) {
  return MOCK_API_ENABLED && !liveResources.has(resource) ? mockHttp : http;
}
