export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function readJsonBody(context) {
  const contentType = context.req.header('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiError(415, 'json_required', 'Send a JSON request body.');
  }

  const contentLength = Number(context.req.header('content-length') || 0);
  if (contentLength > 16 * 1024) throw new ApiError(413, 'body_too_large', 'The request body is too large.');

  let raw;
  try {
    raw = await context.req.text();
  } catch {
    throw new ApiError(400, 'invalid_body', 'The request body could not be read.');
  }
  if (new TextEncoder().encode(raw).byteLength > 16 * 1024) {
    throw new ApiError(413, 'body_too_large', 'The request body is too large.');
  }

  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'invalid_json', 'The request body is not valid JSON.');
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, 'invalid_body', 'The request body must be a JSON object.');
  }
  return value;
}

export function requireSameOrigin(context) {
  const origin = context.req.header('origin');
  if (!origin || origin !== new URL(context.req.url).origin) {
    throw new ApiError(403, 'origin_rejected', 'This request origin is not allowed.');
  }
}

export function requiredString(value, field, { min = 1, max = 255 } = {}) {
  if (typeof value !== 'string') throw new ApiError(422, 'invalid_field', `${field} is required.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(422, 'invalid_field', `${field} must be between ${min} and ${max} characters.`);
  }
  return trimmed;
}

export function positiveId(value) {
  const id = String(value ?? '');
  if (!/^\d{1,20}$/.test(id) || /^0+$/.test(id)) throw new ApiError(400, 'invalid_id', 'The requested ID is invalid.');
  return id;
}
