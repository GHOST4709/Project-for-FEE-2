import { Hono } from 'hono';
import { withDatabase } from './db.js';
import { ApiError, positiveId, readJsonBody, requireSameOrigin, requiredString } from './errors.js';
import { requireSessionUser } from './sessions.js';

export const listingRoutes = new Hono();

const RIDE_VEHICLES = new Set(['Hatchback', 'Sedan', 'Scooter']);
const THRIFT_CATEGORIES = new Set(['Textbooks', 'Electronics', 'Lab & Supplies', 'Dorm Essentials']);
const THRIFT_CONDITIONS = new Set(['Like New', 'Good', 'Fair']);
const DEFAULT_THRIFT_IMAGE =
  'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=600&q=80';
const PAGE_SIZE = 6;
const MAX_PAGE_SIZE = 50;

const RIDE_SELECT = `
  SELECT r.id, r.owner_id AS ownerId, r.from_location AS fromLocation,
         r.to_location AS toLocation, r.departure_time AS departureTime,
         r.arrival_time AS arrivalTime, r.available_seats AS seats,
         r.price_rupees AS priceRupees, r.vehicle_type AS vehicleType,
         r.rating, u.name AS driverName, u.college AS driverDept
  FROM rides r JOIN users u ON u.id = r.owner_id`;

const THRIFT_SELECT = `
  SELECT t.id, t.owner_id AS ownerId, t.title, t.category,
         t.condition_label AS conditionLabel, t.price_rupees AS price,
         t.image_url AS image, u.name AS seller
  FROM thrift_listings t JOIN users u ON u.id = t.owner_id`;

function parseInteger(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const normalized = typeof value === 'string' ? value.replace(/[₹,\s]/g, '') : value;
  const number = Number(normalized);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw new ApiError(422, 'invalid_field', `${field} must be a whole number between ${min} and ${max}.`);
  }
  return number;
}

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

function formatTime(value) {
  const match = String(value || '').match(/^(\d{2}):(\d{2})/);
  if (!match) return String(value || '');
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${match[2]} ${suffix}`;
}

function initials(name) {
  const parts = String(name || 'Student').trim().split(/\s+/);
  return `${parts[0]?.[0] || 'S'}${parts.length > 1 ? parts.at(-1)?.[0] || '' : ''}`.toUpperCase();
}

function mapRide(row) {
  const vehicleEmoji = row.vehicleType === 'Scooter' ? '🛵' : row.vehicleType === 'Sedan' ? '🚘' : '🚗';
  return {
    id: String(row.id),
    ownerId: String(row.ownerId),
    driverName: row.driverName,
    driverDept: row.driverDept,
    rating: String(row.rating),
    avatar: initials(row.driverName),
    vehicle: `${vehicleEmoji} ${row.vehicleType}`,
    from: row.fromLocation,
    to: row.toLocation,
    depTime: formatTime(row.departureTime),
    arrTime: formatTime(row.arrivalTime),
    seats: Number(row.seats),
    price: `₹${Number(row.priceRupees)}`,
  };
}

function mapThrift(row) {
  return {
    id: String(row.id),
    ownerId: String(row.ownerId),
    title: row.title,
    category: row.category,
    condition: row.conditionLabel,
    price: Number(row.price),
    image: row.image,
    seller: row.seller,
    dept: 'Student',
    avatar: initials(row.seller),
  };
}

function parseVehicle(value) {
  const raw = requiredString(value, 'Vehicle type', { max: 40 });
  const normalized = raw.replace(/^[^\s]+\s+/, '');
  if (!RIDE_VEHICLES.has(normalized)) throw new ApiError(422, 'invalid_vehicle', 'Choose a supported vehicle type.');
  return normalized;
}

function parseImageUrl(value) {
  if (value == null || value === '') return DEFAULT_THRIFT_IMAGE;
  const image = requiredString(value, 'Image URL', { max: 2048 });
  try {
    const url = new URL(image);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported image URL protocol');
  } catch {
    throw new ApiError(422, 'invalid_image_url', 'Image URL must be a valid HTTP or HTTPS URL.');
  }
  return image;
}

async function findRide(connection, id) {
  const [rows] = await connection.execute(`${RIDE_SELECT} WHERE r.id = ? LIMIT 1`, [id]);
  return rows[0] ? mapRide(rows[0]) : null;
}

async function findThriftItem(connection, id) {
  const [rows] = await connection.execute(`${THRIFT_SELECT} WHERE t.id = ? LIMIT 1`, [id]);
  return rows[0] ? mapThrift(rows[0]) : null;
}

listingRoutes.get('/rides', async (context) =>
  withDatabase(context.env, async (connection) => {
    const from = (context.req.query('from') || '').trim().slice(0, 200);
    const to = (context.req.query('to') || '').trim().slice(0, 200);
    const { page, limit, offset } = pagination(context);
    const conditions = [];
    const values = [];
    if (from) {
      conditions.push('r.from_location LIKE ?');
      values.push(`%${from}%`);
    }
    if (to) {
      conditions.push('r.to_location LIKE ?');
      values.push(`%${to}%`);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const [countRows] = await connection.execute(`SELECT COUNT(*) AS total FROM rides r${where}`, values);
    const [rows] = await connection.execute(
      `${RIDE_SELECT}${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    return context.json(paginatedResult(rows.map(mapRide), Number(countRows[0]?.total || 0), page, limit));
  }),
);

listingRoutes.post('/rides', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const from = requiredString(body.from, 'Pickup location', { min: 3, max: 200 });
  const to = requiredString(body.to, 'Drop location', { min: 3, max: 200 });
  if (from.toLowerCase() === to.toLowerCase()) {
    throw new ApiError(422, 'same_ride_locations', 'Pickup and drop locations must be different.');
  }
  const seats = parseInteger(body.seats, 'Seats', { min: 1, max: 6 });
  const price = parseInteger(body.price, 'Price', { min: 0, max: 5000 });
  const vehicle = parseVehicle(body.vehicle);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [insert] = await connection.execute(
      `INSERT INTO rides (owner_id, from_location, to_location, available_seats, price_rupees, vehicle_type)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, from, to, seats, price, vehicle],
    );
    const ride = await findRide(connection, String(insert.insertId));
    return context.json(ride, 201);
  });
});

listingRoutes.put('/rides/:id', async (context) => {
  requireSameOrigin(context);
  const id = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const from = requiredString(body.from, 'Pickup location', { min: 3, max: 200 });
  const to = requiredString(body.to, 'Drop location', { min: 3, max: 200 });
  if (from.toLowerCase() === to.toLowerCase()) {
    throw new ApiError(422, 'same_ride_locations', 'Pickup and drop locations must be different.');
  }
  const seats = parseInteger(body.seats, 'Seats', { min: 1, max: 6 });
  const price = parseInteger(body.price, 'Price', { min: 0, max: 5000 });
  const vehicle = parseVehicle(body.vehicle);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [result] = await connection.execute(
      `UPDATE rides
       SET from_location = ?, to_location = ?, available_seats = ?, price_rupees = ?, vehicle_type = ?
       WHERE id = ? AND owner_id = ?`,
      [from, to, seats, price, vehicle, id, user.id],
    );
    if (!result.affectedRows) throw new ApiError(404, 'ride_not_found', 'That ride does not exist or is not yours.');
    return context.json(await findRide(connection, id));
  });
});

listingRoutes.delete('/rides/:id', async (context) => {
  requireSameOrigin(context);
  const id = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [result] = await connection.execute('DELETE FROM rides WHERE id = ? AND owner_id = ?', [id, user.id]);
    if (!result.affectedRows) throw new ApiError(404, 'ride_not_found', 'That ride does not exist or is not yours.');
    return context.json({ id });
  });
});

listingRoutes.get('/thrift', async (context) =>
  withDatabase(context.env, async (connection) => {
    const query = (context.req.query('q') || '').trim().slice(0, 160);
    const category = context.req.query('category') || 'all';
    const condition = context.req.query('condition') || 'all';
    const sort = context.req.query('sort') || 'default';
    const { page, limit, offset } = pagination(context);
    const conditions = [];
    const values = [];
    if (query) {
      conditions.push('(t.title LIKE ? OR t.category LIKE ?)');
      values.push(`%${query}%`, `%${query}%`);
    }
    if (category !== 'all') {
      if (!THRIFT_CATEGORIES.has(category)) throw new ApiError(400, 'invalid_category', 'Choose a supported category.');
      conditions.push('t.category = ?');
      values.push(category);
    }
    if (condition !== 'all') {
      if (!THRIFT_CONDITIONS.has(condition)) throw new ApiError(400, 'invalid_condition', 'Choose a supported condition.');
      conditions.push('t.condition_label = ?');
      values.push(condition);
    }
    const orderBy = sort === 'price-asc' ? 't.price_rupees ASC, t.id DESC' :
      sort === 'price-desc' ? 't.price_rupees DESC, t.id DESC' : 't.created_at DESC, t.id DESC';
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const [countRows] = await connection.execute(`SELECT COUNT(*) AS total FROM thrift_listings t${where}`, values);
    const [rows] = await connection.execute(
      `${THRIFT_SELECT}${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    return context.json(paginatedResult(rows.map(mapThrift), Number(countRows[0]?.total || 0), page, limit));
  }),
);

listingRoutes.post('/thrift', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const title = requiredString(body.title, 'Item title', { min: 3, max: 160 });
  const category = requiredString(body.category, 'Category', { max: 60 });
  const condition = requiredString(body.condition, 'Condition', { max: 32 });
  if (!THRIFT_CATEGORIES.has(category)) throw new ApiError(422, 'invalid_category', 'Choose a supported category.');
  if (!THRIFT_CONDITIONS.has(condition)) throw new ApiError(422, 'invalid_condition', 'Choose a supported condition.');
  const price = parseInteger(body.price, 'Price', { min: 0, max: 1_000_000 });
  const image = parseImageUrl(body.image);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [insert] = await connection.execute(
      `INSERT INTO thrift_listings (owner_id, title, category, condition_label, price_rupees, image_url)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, title, category, condition, price, image],
    );
    return context.json(await findThriftItem(connection, String(insert.insertId)), 201);
  });
});

listingRoutes.put('/thrift/:id', async (context) => {
  requireSameOrigin(context);
  const id = positiveId(context.req.param('id'));
  const body = await readJsonBody(context);
  const title = requiredString(body.title, 'Item title', { min: 3, max: 160 });
  const category = requiredString(body.category, 'Category', { max: 60 });
  const condition = requiredString(body.condition, 'Condition', { max: 32 });
  if (!THRIFT_CATEGORIES.has(category)) throw new ApiError(422, 'invalid_category', 'Choose a supported category.');
  if (!THRIFT_CONDITIONS.has(condition)) throw new ApiError(422, 'invalid_condition', 'Choose a supported condition.');
  const price = parseInteger(body.price, 'Price', { min: 0, max: 1_000_000 });
  const image = parseImageUrl(body.image);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [result] = await connection.execute(
      `UPDATE thrift_listings
       SET title = ?, category = ?, condition_label = ?, price_rupees = ?, image_url = ?
       WHERE id = ? AND owner_id = ?`,
      [title, category, condition, price, image, id, user.id],
    );
    if (!result.affectedRows) throw new ApiError(404, 'listing_not_found', 'That listing does not exist or is not yours.');
    return context.json(await findThriftItem(connection, id));
  });
});

listingRoutes.delete('/thrift/:id', async (context) => {
  requireSameOrigin(context);
  const id = positiveId(context.req.param('id'));
  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [result] = await connection.execute('DELETE FROM thrift_listings WHERE id = ? AND owner_id = ?', [id, user.id]);
    if (!result.affectedRows) throw new ApiError(404, 'listing_not_found', 'That listing does not exist or is not yours.');
    return context.json({ id });
  });
});
