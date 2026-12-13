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
         r.to_location AS toLocation, r.departure_date AS departureDate,
         r.departure_time AS departureTime,
         r.arrival_time AS arrivalTime, r.available_seats AS seats,
         r.total_seats AS totalSeats,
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

function formatDateOnly(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value || '').slice(0, 10);
}

function parseDateOnly(value, field = 'Departure date') {
  const date = requiredString(value, field, { max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00.000Z`)) || new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date) {
    throw new ApiError(422, 'invalid_date', `${field} must be a valid date.`);
  }
  return date;
}

function parseTime(value, field) {
  const time = requiredString(value, field, { max: 5 });
  const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) throw new ApiError(422, 'invalid_time', `${field} must use 24-hour HH:MM format.`);
  return { value: time, minutes: Number(match[1]) * 60 + Number(match[2]) };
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
    departureDate: formatDateOnly(row.departureDate),
    departureTime: String(row.departureTime || '').slice(0, 5),
    arrivalTime: String(row.arrivalTime || '').slice(0, 5),
    depTime: formatTime(row.departureTime),
    arrTime: formatTime(row.arrivalTime),
    seats: Number(row.seats),
    totalSeats: Number(row.totalSeats),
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

function parseRideInput(body) {
  const from = requiredString(body.from, 'Pickup location', { min: 3, max: 200 });
  const to = requiredString(body.to, 'Drop location', { min: 3, max: 200 });
  if (from.toLowerCase() === to.toLowerCase()) {
    throw new ApiError(422, 'same_ride_locations', 'Pickup and drop locations must be different.');
  }
  const departureDate = parseDateOnly(body.departureDate);
  const departure = parseTime(body.departureTime, 'Departure time');
  const arrival = parseTime(body.arrivalTime, 'Arrival time');
  if (arrival.minutes <= departure.minutes) {
    throw new ApiError(422, 'invalid_ride_times', 'Arrival time must be later than departure time on the same day.');
  }
  return {
    from,
    to,
    departureDate,
    departureTime: departure.value,
    arrivalTime: arrival.value,
    seats: parseInteger(body.seats, 'Seats', { min: 1, max: 6 }),
    price: parseInteger(body.price, 'Price', { min: 0, max: 5000 }),
    vehicle: parseVehicle(body.vehicle),
  };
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
    const date = context.req.query('date') ? parseDateOnly(context.req.query('date'), 'Search date') : '';
    const time = context.req.query('time') ? parseTime(context.req.query('time'), 'Search time').value : '';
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
    if (date) {
      conditions.push('r.departure_date = ?');
      values.push(date);
    }
    if (time) {
      if (date) {
        conditions.push('r.departure_time >= ?');
      } else {
        conditions.push('(r.departure_date > CURRENT_DATE OR (r.departure_date = CURRENT_DATE AND r.departure_time >= ?))');
      }
      values.push(time);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const [countRows] = await connection.execute(`SELECT COUNT(*) AS total FROM rides r${where}`, values);
    const [rows] = await connection.execute(
      `${RIDE_SELECT}${where} ORDER BY r.departure_date ASC, r.departure_time ASC, r.id DESC LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    return context.json(paginatedResult(rows.map(mapRide), Number(countRows[0]?.total || 0), page, limit));
  }),
);

listingRoutes.get('/rides/requests', async (context) =>
  withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [rows] = await connection.execute(
      `SELECT rr.id, rr.ride_id AS rideId, 'outgoing' AS direction, rr.status,
              rr.created_at AS createdAt, r.from_location AS fromLocation,
              r.to_location AS toLocation, DATE_FORMAT(r.departure_date, '%Y-%m-%d') AS departureDate,
              TIME_FORMAT(r.departure_time, '%H:%i') AS departureTime,
              TIME_FORMAT(r.arrival_time, '%H:%i') AS arrivalTime,
              r.available_seats AS seats, driver.name AS driverName, NULL AS riderName
       FROM ride_requests rr
       JOIN rides r ON r.id = rr.ride_id
       JOIN users driver ON driver.id = r.owner_id
       WHERE rr.rider_id = ?
       UNION ALL
       SELECT rr.id, rr.ride_id AS rideId, 'incoming' AS direction, rr.status,
              rr.created_at AS createdAt, r.from_location AS fromLocation,
              r.to_location AS toLocation, DATE_FORMAT(r.departure_date, '%Y-%m-%d') AS departureDate,
              TIME_FORMAT(r.departure_time, '%H:%i') AS departureTime,
              TIME_FORMAT(r.arrival_time, '%H:%i') AS arrivalTime,
              r.available_seats AS seats, NULL AS driverName, rider.name AS riderName
       FROM ride_requests rr
       JOIN rides r ON r.id = rr.ride_id
       JOIN users rider ON rider.id = rr.rider_id
       WHERE r.owner_id = ?
       ORDER BY createdAt DESC, id DESC LIMIT 100`,
      [user.id, user.id],
    );
    return context.json({ data: rows.map((row) => ({
      ...row,
      id: String(row.id),
      rideId: String(row.rideId),
      seats: Number(row.seats),
      from: row.fromLocation,
      to: row.toLocation,
      depTime: formatTime(row.departureTime),
      arrTime: formatTime(row.arrivalTime),
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    })) });
  }),
);

listingRoutes.post('/rides/:id/requests', async (context) => {
  requireSameOrigin(context);
  const rideId = positiveId(context.req.param('id'));
  await readJsonBody(context);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      const [rides] = await connection.execute(
        'SELECT id, owner_id AS ownerId, available_seats AS seats FROM rides WHERE id = ? FOR UPDATE',
        [rideId],
      );
      const ride = rides[0];
      if (!ride) throw new ApiError(404, 'ride_not_found', 'That ride is no longer available.');
      if (String(ride.ownerId) === String(user.id)) throw new ApiError(403, 'self_request_blocked', 'You cannot request your own ride.');

      const [existingRows] = await connection.execute(
        'SELECT id, status FROM ride_requests WHERE ride_id = ? AND rider_id = ? FOR UPDATE',
        [rideId, user.id],
      );
      const existing = existingRows[0];
      if (existing && ['pending', 'accepted'].includes(existing.status)) {
        throw new ApiError(409, 'ride_request_exists', 'You already have an active request for this ride.');
      }
      if (Number(ride.seats) < 1) throw new ApiError(409, 'ride_full', 'This ride has no available seats.');

      let requestId;
      if (existing) {
        requestId = String(existing.id);
        await connection.execute(
          "UPDATE ride_requests SET status = 'pending', created_at = CURRENT_TIMESTAMP(3) WHERE id = ?",
          [requestId],
        );
      } else {
        const [insert] = await connection.execute(
          "INSERT INTO ride_requests (ride_id, rider_id, status) VALUES (?, ?, 'pending')",
          [rideId, user.id],
        );
        requestId = String(insert.insertId);
      }
      await connection.commit();
      return context.json({ id: requestId, rideId, status: 'pending' }, existing ? 200 : 201);
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
});

listingRoutes.delete('/rides/:id/requests/mine', async (context) => {
  requireSameOrigin(context);
  const rideId = positiveId(context.req.param('id'));

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      const [rows] = await connection.execute(
        'SELECT id, total_seats AS totalSeats FROM rides WHERE id = ? FOR UPDATE',
        [rideId],
      );
      if (!rows.length) throw new ApiError(404, 'ride_not_found', 'That ride is no longer available.');
      const [requestRows] = await connection.execute(
        'SELECT id, status FROM ride_requests WHERE ride_id = ? AND rider_id = ? FOR UPDATE',
        [rideId, user.id],
      );
      const request = requestRows[0];
      if (!request) throw new ApiError(404, 'ride_request_not_found', 'Your request for this ride was not found.');
      if (request.status === 'cancelled') {
        await connection.commit();
        return context.json({ id: String(request.id), rideId, status: 'cancelled' });
      }
      if (request.status === 'accepted') {
        await connection.execute(
          'UPDATE rides SET available_seats = LEAST(total_seats, available_seats + 1) WHERE id = ?',
          [rideId],
        );
      }
      await connection.execute("UPDATE ride_requests SET status = 'cancelled' WHERE id = ?", [request.id]);
      await connection.commit();
      return context.json({ id: String(request.id), rideId, status: 'cancelled' });
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
});

listingRoutes.patch('/rides/:rideId/requests/:requestId', async (context) => {
  requireSameOrigin(context);
  const rideId = positiveId(context.req.param('rideId'));
  const requestId = positiveId(context.req.param('requestId'));
  const body = await readJsonBody(context);
  const action = requiredString(body.action, 'Request action', { max: 8 });
  if (!['accept', 'decline'].includes(action)) {
    throw new ApiError(422, 'invalid_request_action', 'Choose accept or decline.');
  }

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      const [rides] = await connection.execute('SELECT owner_id AS ownerId, available_seats AS seats FROM rides WHERE id = ? FOR UPDATE', [rideId]);
      const ride = rides[0];
      if (!ride || String(ride.ownerId) !== String(user.id)) {
        throw new ApiError(404, 'ride_request_not_found', 'That request is not for one of your rides.');
      }
      const [rows] = await connection.execute('SELECT id, status FROM ride_requests WHERE id = ? AND ride_id = ? FOR UPDATE', [requestId, rideId]);
      const request = rows[0];
      if (!request) throw new ApiError(404, 'ride_request_not_found', 'That request was not found.');
      if (request.status !== 'pending') throw new ApiError(409, 'ride_request_resolved', 'That request has already been handled.');

      if (action === 'accept') {
        if (Number(ride.seats) < 1) throw new ApiError(409, 'ride_full', 'No seats remain for this ride.');
        const [seatResult] = await connection.execute(
          'UPDATE rides SET available_seats = available_seats - 1 WHERE id = ? AND available_seats > 0',
          [rideId],
        );
        if (!seatResult.affectedRows) throw new ApiError(409, 'ride_full', 'No seats remain for this ride.');
      }
      const status = action === 'accept' ? 'accepted' : 'declined';
      await connection.execute('UPDATE ride_requests SET status = ? WHERE id = ?', [status, requestId]);
      await connection.commit();
      return context.json({ id: requestId, rideId, status });
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
});

listingRoutes.post('/rides', async (context) => {
  requireSameOrigin(context);
  const body = await readJsonBody(context);
  const ride = parseRideInput(body);

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    const [insert] = await connection.execute(
      `INSERT INTO rides
         (owner_id, from_location, to_location, departure_date, departure_time, arrival_time,
          available_seats, total_seats, price_rupees, vehicle_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [user.id, ride.from, ride.to, ride.departureDate, ride.departureTime, ride.arrivalTime, ride.seats, ride.seats, ride.price, ride.vehicle],
    );
    const ride = await findRide(connection, String(insert.insertId));
    return context.json(ride, 201);
  });
});

listingRoutes.put('/rides/:id', async (context) => {
  requireSameOrigin(context);
  const id = positiveId(context.req.param('id'));
  const ride = parseRideInput(await readJsonBody(context));

  return withDatabase(context.env, async (connection) => {
    const user = await requireSessionUser(context, connection);
    await connection.beginTransaction();
    try {
      const [rides] = await connection.execute('SELECT id FROM rides WHERE id = ? AND owner_id = ? FOR UPDATE', [id, user.id]);
      if (!rides.length) throw new ApiError(404, 'ride_not_found', 'That ride does not exist or is not yours.');
      const [acceptedRows] = await connection.execute(
        "SELECT COUNT(*) AS total FROM ride_requests WHERE ride_id = ? AND status = 'accepted'",
        [id],
      );
      const acceptedCount = Number(acceptedRows[0]?.total || 0);
      if (ride.seats < acceptedCount) {
        throw new ApiError(409, 'seats_below_bookings', 'Total seats cannot be lower than the seats already reserved.');
      }
      await connection.execute(
        `UPDATE rides
         SET from_location = ?, to_location = ?, departure_date = ?, departure_time = ?, arrival_time = ?,
             total_seats = ?, available_seats = ?, price_rupees = ?, vehicle_type = ?
         WHERE id = ? AND owner_id = ?`,
        [ride.from, ride.to, ride.departureDate, ride.departureTime, ride.arrivalTime,
          ride.seats, ride.seats - acceptedCount, ride.price, ride.vehicle, id, user.id],
      );
      await connection.commit();
      return context.json(await findRide(connection, id));
    } catch (error) {
      await connection.rollback();
      throw error;
    }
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
