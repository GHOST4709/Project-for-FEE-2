import { Hono } from 'hono';
import { withDatabase } from './db.js';
import { ApiError } from './errors.js';

export const directoryRoutes = new Hono();

const PAGE_SIZE = 6;
const MAX_PAGE_SIZE = 50;
const ROOM_GENDERS = new Set(['Boys Only', 'Girls Only', 'Co-ed']);
const ROOM_AMENITIES = new Set(['Wi-Fi', 'AC', 'Meals', 'Gym', 'Laundry']);
const SHOP_CATEGORIES = new Set(['Laptop Repair', 'Phone Repair', 'Accessories', 'Software & Recovery']);

function pagination(context) {
  const pageValue = context.req.query('page') || '1';
  const limitValue = context.req.query('limit') || String(PAGE_SIZE);
  if (!/^\d+$/.test(pageValue) || !/^\d+$/.test(limitValue)) {
    throw new ApiError(400, 'invalid_pagination', 'Page and limit must be positive whole numbers.');
  }

  const page = Number(pageValue);
  const limit = Math.min(MAX_PAGE_SIZE, Number(limitValue));
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 || limit < 1) {
    throw new ApiError(400, 'invalid_pagination', 'Page and limit are outside the supported range.');
  }
  return { page, limit, offset: (page - 1) * limit };
}

function parseList(value, allowed, field) {
  if (!value) return [];
  const values = [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))];
  if (values.length > allowed.size || values.some((item) => !allowed.has(item))) {
    throw new ApiError(400, `invalid_${field}`, `Choose supported ${field} values.`);
  }
  return values;
}

function makePage(data, total, page, limit) {
  return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

function jsonArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRoom(row) {
  return {
    id: String(row.id),
    mapId: row.mapId,
    title: row.title,
    image: row.image,
    rating: Number(row.rating),
    price: Number(row.price),
    distance: row.distance,
    gender: row.gender,
    sharingTag: row.sharingTag,
    amenities: jsonArray(row.amenities),
  };
}

function mapShop(row) {
  return {
    id: String(row.id),
    mapId: row.mapId,
    name: row.name,
    rating: Number(row.rating).toFixed(1),
    openNow: Boolean(row.openNow),
    location: row.location,
    category: jsonArray(row.category),
    tags: jsonArray(row.tags),
    image: row.image,
  };
}

const ROOM_FIELDS = `
  SELECT id, map_id AS mapId, title, image_url AS image, rating,
         price_rupees AS price, distance_label AS distance, gender,
         sharing_tag AS sharingTag, amenities
  FROM room_listings`;

const SHOP_FIELDS = `
  SELECT id, map_id AS mapId, name, rating, open_now AS openNow,
         location_label AS location, categories AS category, tags, image_url AS image
  FROM repair_shops`;

directoryRoutes.get('/rooms', async (context) => {
  const query = (context.req.query('q') || '').trim().slice(0, 160);
  const price = context.req.query('price') || 'all';
  const gender = context.req.query('gender') || 'all';
  const sort = context.req.query('sort') || 'default';
  const amenities = parseList(context.req.query('amenities'), ROOM_AMENITIES, 'amenities');
  if (!['all', 'low', 'mid', 'high'].includes(price)) {
    throw new ApiError(400, 'invalid_price', 'Choose a supported room price range.');
  }
  if (gender !== 'all' && !ROOM_GENDERS.has(gender)) {
    throw new ApiError(400, 'invalid_gender', 'Choose a supported room type.');
  }
  const orderBy = {
    default: 'id ASC',
    'price-asc': 'price_rupees ASC, id ASC',
    'price-desc': 'price_rupees DESC, id ASC',
    'rating-desc': 'rating DESC, id ASC',
  }[sort];
  if (!orderBy) throw new ApiError(400, 'invalid_sort', 'Choose a supported sort order.');

  const { page, limit, offset } = pagination(context);
  const conditions = [];
  const values = [];
  if (query) {
    conditions.push('(title LIKE ? OR distance_label LIKE ?)');
    values.push(`%${query}%`, `%${query}%`);
  }
  if (gender !== 'all') {
    conditions.push('gender = ?');
    values.push(gender);
  }
  if (price === 'low') conditions.push('price_rupees < 8000');
  if (price === 'mid') conditions.push('price_rupees BETWEEN 8000 AND 12000');
  if (price === 'high') conditions.push('price_rupees > 12000');
  for (const amenity of amenities) {
    conditions.push("JSON_CONTAINS(amenities, JSON_QUOTE(?), '$')");
    values.push(amenity);
  }

  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  return withDatabase(context.env, async (connection) => {
    const [countRows] = await connection.execute(`SELECT COUNT(*) AS total FROM room_listings${where}`, values);
    const [rows] = await connection.execute(
      `${ROOM_FIELDS}${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    return context.json(makePage(rows.map(mapRoom), Number(countRows[0]?.total || 0), page, limit));
  });
});

directoryRoutes.get('/shops', async (context) => {
  const query = (context.req.query('q') || '').trim().slice(0, 160);
  const category = context.req.query('category') || 'all';
  if (category !== 'all' && !SHOP_CATEGORIES.has(category)) {
    throw new ApiError(400, 'invalid_category', 'Choose a supported repair category.');
  }
  const { page, limit, offset } = pagination(context);
  const conditions = [];
  const values = [];
  if (query) {
    conditions.push('(name LIKE ? OR location_label LIKE ? OR CAST(tags AS CHAR) LIKE ?)');
    values.push(`%${query}%`, `%${query}%`, `%${query}%`);
  }
  if (category !== 'all') {
    conditions.push("JSON_CONTAINS(categories, JSON_QUOTE(?), '$')");
    values.push(category);
  }

  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  return withDatabase(context.env, async (connection) => {
    const [countRows] = await connection.execute(`SELECT COUNT(*) AS total FROM repair_shops${where}`, values);
    const [rows] = await connection.execute(
      `${SHOP_FIELDS}${where} ORDER BY id ASC LIMIT ? OFFSET ?`,
      [...values, limit, offset],
    );
    return context.json(makePage(rows.map(mapShop), Number(countRows[0]?.total || 0), page, limit));
  });
});
