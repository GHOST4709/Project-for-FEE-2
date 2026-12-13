import { http } from './http';
import { apiClientFor } from './runtimeMode';

/**
 * Thin, promise-based wrappers around the REST endpoints. Components never
 * call axios directly: they dispatch Redux thunks, and the thunks call these.
 */
const data = (response) => response.data;

const makeCrudApi = (resource) => {
  const client = apiClientFor(resource);
  return {
    list: (params, signal) => client.get(`/${resource}`, { params, signal }).then(data),
    create: (body) => client.post(`/${resource}`, body).then(data),
    update: (id, body) => client.put(`/${resource}/${id}`, body).then(data),
    remove: (id) => client.delete(`/${resource}/${id}`).then(data),
  };
};

export const ridesApi = {
  ...makeCrudApi('rides'),
  requests: (params) => apiClientFor('rides').get('/rides/requests', { params }).then(data),
  request: (rideId) => apiClientFor('rides').post(`/rides/${rideId}/requests`, {}).then(data),
  cancelRequest: (rideId) => apiClientFor('rides').delete(`/rides/${rideId}/requests/mine`).then(data),
  respondToRequest: (rideId, requestId, action) =>
    apiClientFor('rides').patch(`/rides/${rideId}/requests/${requestId}`, { action }).then(data),
};
export const thriftApi = makeCrudApi('thrift');

// Read-only resources.
export const roomsApi = {
  list: (params, signal) => apiClientFor('rooms').get('/rooms', { params, signal }).then(data),
};
export const shopsApi = {
  list: (params, signal) => apiClientFor('shops').get('/shops', { params, signal }).then(data),
};

export const communityApi = {
  categories: () => apiClientFor('community').get('/community/categories').then(data),
  list: (params, signal) => apiClientFor('community').get('/community/posts', { params, signal }).then(data),
  get: (id) => apiClientFor('community').get(`/community/posts/${id}`).then(data),
  create: (body) => apiClientFor('community').post('/community/posts', body).then(data),
  update: (id, body) => apiClientFor('community').patch(`/community/posts/${id}`, body).then(data),
  remove: (id) => apiClientFor('community').delete(`/community/posts/${id}`).then(data),
  vote: (id, vote) => apiClientFor('community').put(`/community/posts/${id}/vote`, { vote }).then(data),
  clearVote: (id) => apiClientFor('community').delete(`/community/posts/${id}/vote`).then(data),
  report: (id, body) => apiClientFor('community').post(`/community/posts/${id}/reports`, body).then(data),
};

export const communityAdminApi = {
  reports: (params) => apiClientFor('community').get('/admin/reports', { params }).then(data),
  reviewReport: (id, body) => apiClientFor('community').patch(`/admin/reports/${id}`, body).then(data),
  moderatePost: (id, body) => apiClientFor('community').patch(`/admin/posts/${id}/moderation`, body).then(data),
  history: (postId) => apiClientFor('community').get(`/admin/posts/${postId}/moderation-history`).then(data),
};

export const authApi = {
  me: () => http.get('/auth/me', { withCredentials: true }).then(data),
  register: (body) => http.post('/auth/register', body, { withCredentials: true }).then(data),
  login: (body) => http.post('/auth/login', body, { withCredentials: true }).then(data),
  logout: () => http.post('/auth/logout', {}, { withCredentials: true }).then(data),
  verifyEmail: (body) => http.post('/auth/verify-email', body, { withCredentials: true }).then(data),
  resendVerification: () => http.post('/auth/verification/resend', {}, { withCredentials: true }).then(data),
};
