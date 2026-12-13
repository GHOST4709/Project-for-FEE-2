import MockAdapter from 'axios-mock-adapter';
import { seedRides } from '../data/rides';
import { seedRooms } from '../data/rooms';
import { seedThrift } from '../data/thrift';
import { seedShops } from '../data/shops';

/**
 * A tiny in-browser REST API, so the app has real "network" behaviour
 * (latency, query params, pagination, 404s, optional random failures)
 * without needing a backend.
 *
 * It plugs into the shared axios instance as an *adapter*, so interceptors,
 * retries, timeouts and cancellation all behave exactly as they would against
 * a real server. State lives in memory only, so a page reload resets it, just
 * like the original prototype.
 *
 * Endpoints
 *   GET    /rides   ?from&to&page&limit
 *   POST   /rides
 *   PUT    /rides/:id
 *   DELETE /rides/:id
 *   GET    /rooms   ?q&price&gender&amenities&sort&page&limit
 *   GET    /thrift  ?q&category&condition&sort&page&limit
 *   POST/PUT/DELETE /thrift[/:id]
 *   GET    /shops   ?q&category
 */

export const PAGE_SIZE = 6;
const LATENCY_MS = 350;
const COMMUNITY_CATEGORIES = [
  { id: '1', name: 'Academics', slug: 'academics', description: 'Classes, study groups, and campus learning.' },
  { id: '2', name: 'Campus Life', slug: 'campus-life', description: 'Student activities and everyday campus life.' },
  { id: '3', name: 'Housing', slug: 'housing', description: 'Rooms, roommates, and places to stay.' },
  { id: '4', name: 'Marketplace', slug: 'marketplace', description: 'Buy, sell, and exchange student items.' },
  { id: '5', name: 'Events', slug: 'events', description: 'Campus events, clubs, and meetups.' },
  { id: '6', name: 'General', slug: 'general', description: 'Topics that do not fit another category.' },
];

const clone = (list) => JSON.parse(JSON.stringify(list));
const norm = (value) => String(value ?? '').toLowerCase().trim();

function as24Hour(value) {
  const text = String(value || '');
  const twentyFour = text.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (twentyFour) return text;
  const twelveHour = text.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!twelveHour) return '09:00';
  let hour = Number(twelveHour[1]) % 12;
  if (twelveHour[3].toUpperCase() === 'PM') hour += 12;
  return `${String(hour).padStart(2, '0')}:${twelveHour[2]}`;
}

function asDisplayTime(value) {
  const [hourValue, minute] = as24Hour(value).split(':').map(Number);
  const suffix = hourValue >= 12 ? 'PM' : 'AM';
  return `${hourValue % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function paginate(list, page, limit) {
  const size = Math.max(1, Number(limit) || PAGE_SIZE);
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (current - 1) * size;
  return { data: list.slice(start, start + size), total, page: current, limit: size, totalPages };
}

function sortBy(list, sort) {
  const sorted = [...list];
  if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
  else if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
  else if (sort === 'rating-desc') sorted.sort((a, b) => b.rating - a.rating);
  return sorted;
}

export function setupMockApi(http) {
  const db = {
    rides: clone(seedRides),
    rooms: clone(seedRooms),
    thrift: clone(seedThrift),
    shops: clone(seedShops),
    communityPosts: [
      { id: 1001, categoryId: '1', categoryName: 'Academics', categorySlug: 'academics', title: 'Anyone forming a study group for calculus?', body: 'I’m hoping to review limits and derivatives together this week. A few people from any section are welcome.', authorName: 'Mira Shah', authorEmail: 'mira@bridge.app', createdAt: '2026-10-18T09:30:00.000Z', votes: {}, status: 'active' },
      { id: 1002, categoryId: '5', categoryName: 'Events', categorySlug: 'events', title: 'Board-game evening in the student lounge', body: 'We’ll bring a few games on Friday at 6. Add a comment if you have a favourite to bring along.', authorName: 'Jordan Lee', authorEmail: 'jordan@bridge.app', createdAt: '2026-10-17T14:10:00.000Z', votes: {}, status: 'active' },
      { id: 1003, categoryId: '3', categoryName: 'Housing', categorySlug: 'housing', title: 'Advice for finding a flat near campus?', body: 'I’m looking for a place for next semester. Which areas have worked well for students commuting by bus?', authorName: 'Sam Patel', authorEmail: 'sam@bridge.app', createdAt: '2026-10-16T11:45:00.000Z', votes: {}, status: 'active' },
      { id: 1004, categoryId: '2', categoryName: 'Campus Life', categorySlug: 'campus-life', title: 'What are your favourite quiet spots on campus?', body: 'I’m looking for a calm place to read between classes. The library gets busy around lunch, so I’d love a few recommendations.', authorName: 'Avery Kim', authorEmail: 'avery@bridge.app', createdAt: new Date(Date.now() - 3_600_000).toISOString(), votes: {}, status: 'active' },
      { id: 1005, categoryId: '6', categoryName: 'General', categorySlug: 'general', title: 'Any tips for making the most of finals week?', body: 'Share your favourite study routines, low-cost coffee stops, or ways you take a proper break during a busy week.', authorName: 'Noah Williams', authorEmail: 'noah@bridge.app', createdAt: new Date(Date.now() - 7_200_000).toISOString(), votes: {}, status: 'active' },
      { id: 1006, categoryId: '5', categoryName: 'Events', categorySlug: 'events', title: 'Anyone interested in a weekend photo walk?', body: 'Thinking of a relaxed walk around campus to take photos and explore. Beginners welcome, and phone cameras count too.', authorName: 'Leila Morgan', authorEmail: 'leila@bridge.app', createdAt: new Date(Date.now() - 10_800_000).toISOString(), votes: {}, status: 'active' },
    ],
    communityReports: [],
    moderationActions: [],
    rideRequests: [],
  };

  const failureRate = Number(import.meta.env.VITE_MOCK_FAILURE_RATE) || 0;
  const mock = new MockAdapter(http, { delayResponse: LATENCY_MS });

  // Wrap every handler so we can inject random 503s for demos/testing.
  const handle = (fn) => (config) => {
    if (failureRate > 0 && Math.random() < failureRate) {
      return [503, { message: 'Service temporarily unavailable. Please try again.' }];
    }
    return fn(config);
  };

  const idFromUrl = (url) => Number(url.split('/').pop());
  const body = (config) => (typeof config.data === 'string' ? JSON.parse(config.data) : config.data) || {};
  const mockUser = () => {
    if (localStorage.getItem('bridge_logged_in') !== 'true') return null;
    const email = localStorage.getItem('bridge_user_email') || '';
    let profile = {};
    try {
      profile = JSON.parse(localStorage.getItem('bridge_users') || '[]').find((user) => user.email === email) || {};
    } catch {
      profile = {};
    }
    return { email, name: localStorage.getItem('bridge_user_name') || 'Student', role: profile.role || 'student' };
  };
  const mapCommunityPost = (post) => {
    const user = mockUser();
    const ownVote = user ? post.votes[user.email] || null : null;
    const score = Object.values(post.votes).reduce((total, vote) => total + vote, 0);
    return {
      id: String(post.id),
      categoryId: String(post.categoryId),
      categoryName: post.categoryName,
      categorySlug: post.categorySlug,
      title: post.title,
      body: post.body,
      authorName: post.authorName,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt || post.createdAt,
      score,
      userVote: ownVote,
      isAuthor: Boolean(user && user.email === post.authorEmail),
    };
  };
  const activeCommunityPost = (id) => db.communityPosts.find((post) => post.id === Number(id) && post.status === 'active');
  const mockAdmin = () => mockUser()?.role === 'admin';
  const forbidden = () => [403, { code: 'admin_required', message: 'Moderator access is required.' }];

  // ---------- Rides ----------
  mock.onGet('/rides').reply(
    handle(({ params = {} }) => {
      const from = norm(params.from);
      const to = norm(params.to);
      const today = localToday();
      const time24 = params.time ? as24Hour(params.time) : '';
      const filtered = db.rides.filter(
        (ride) => (!from || norm(ride.from).includes(from)) && (!to || norm(ride.to).includes(to)) &&
          (!params.date || ride.departureDate === params.date) &&
          (!time24 || (params.date ? as24Hour(ride.departureTime || ride.depTime) >= time24 :
            ride.departureDate > today || (ride.departureDate === today && as24Hour(ride.departureTime || ride.depTime) >= time24))),
      );
      filtered.sort((a, b) => String(a.departureDate).localeCompare(String(b.departureDate)) ||
        as24Hour(a.departureTime || a.depTime).localeCompare(as24Hour(b.departureTime || b.depTime)));
      return [200, paginate(filtered, params.page, params.limit)];
    }),
  );

  mock.onGet('/rides/requests').reply(handle(() => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to view ride requests.' }];
    const data = db.rideRequests.flatMap((request) => {
      const ride = db.rides.find((item) => item.id === request.rideId);
      if (!ride) return [];
      const shared = {
        id: String(request.id),
        rideId: String(request.rideId),
        status: request.status,
        createdAt: request.createdAt,
        from: ride.from,
        to: ride.to,
        departureDate: ride.departureDate,
        depTime: asDisplayTime(ride.departureTime || ride.depTime),
        seats: ride.seats,
      };
      const items = [];
      if (request.riderEmail === user.email) items.push({ ...shared, direction: 'outgoing', driverName: ride.driverName });
      if (ride.ownerEmail && ride.ownerEmail === user.email) items.push({ ...shared, direction: 'incoming', riderName: request.riderName });
      return items;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
    return [200, { data }];
  }));

  mock.onPost(/\/rides\/\d+\/requests$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to request a ride.' }];
    const rideId = Number(config.url.split('/').at(-2));
    const ride = db.rides.find((item) => item.id === rideId);
    if (!ride) return [404, { code: 'ride_not_found', message: 'That ride is no longer available.' }];
    if (ride.ownerEmail === user.email) return [403, { code: 'self_request_blocked', message: 'You cannot request your own ride.' }];
    let request = db.rideRequests.find((item) => item.rideId === rideId && item.riderEmail === user.email);
    if (request && ['pending', 'accepted'].includes(request.status)) return [409, { code: 'ride_request_exists', message: 'You already have an active request for this ride.' }];
    if (ride.seats < 1) return [409, { code: 'ride_full', message: 'This ride has no available seats.' }];
    if (request) {
      request.status = 'pending';
      request.createdAt = new Date().toISOString();
    } else {
      request = { id: Date.now(), rideId, riderEmail: user.email, riderName: user.name, status: 'pending', createdAt: new Date().toISOString() };
      db.rideRequests.push(request);
    }
    return [201, { id: String(request.id), rideId: String(rideId), status: request.status }];
  }));

  mock.onDelete(/\/rides\/\d+\/requests\/mine$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to cancel your request.' }];
    const rideId = Number(config.url.split('/').at(-3));
    const request = db.rideRequests.find((item) => item.rideId === rideId && item.riderEmail === user.email);
    if (!request) return [404, { code: 'ride_request_not_found', message: 'Your request for this ride was not found.' }];
    if (request.status === 'accepted') {
      const ride = db.rides.find((item) => item.id === rideId);
      if (ride) ride.seats = Math.min(ride.totalSeats || ride.seats + 1, ride.seats + 1);
    }
    request.status = 'cancelled';
    return [200, { id: String(request.id), rideId: String(rideId), status: request.status }];
  }));

  mock.onPatch(/\/rides\/\d+\/requests\/\d+$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to manage ride requests.' }];
    const pathParts = config.url.split('/');
    const rideId = Number(pathParts.at(-3));
    const requestId = Number(pathParts.at(-1));
    const ride = db.rides.find((item) => item.id === rideId && item.ownerEmail === user.email);
    const request = db.rideRequests.find((item) => item.id === requestId && item.rideId === rideId);
    if (!ride || !request) return [404, { code: 'ride_request_not_found', message: 'That request is not for one of your rides.' }];
    if (request.status !== 'pending') return [409, { code: 'ride_request_resolved', message: 'That request has already been handled.' }];
    const action = body(config).action;
    if (!['accept', 'decline'].includes(action)) return [422, { code: 'invalid_request_action', message: 'Choose accept or decline.' }];
    if (action === 'accept') {
      if (ride.seats < 1) return [409, { code: 'ride_full', message: 'No seats remain for this ride.' }];
      ride.seats -= 1;
      request.status = 'accepted';
    } else request.status = 'declined';
    return [200, { id: String(request.id), rideId: String(rideId), status: request.status }];
  }));

  mock.onPost('/rides').reply(
    handle((config) => {
      const payload = body(config);
      if (!payload.from || !payload.to) {
        return [422, { message: 'Pickup and drop locations are required.' }];
      }
      const departureTime = as24Hour(payload.departureTime);
      const arrivalTime = as24Hour(payload.arrivalTime);
      if (arrivalTime <= departureTime) return [422, { code: 'invalid_ride_times', message: 'Arrival time must be later than departure time.' }];
      const totalSeats = Number(payload.seats);
      const ride = {
        ...payload,
        id: Date.now(),
        departureTime,
        arrivalTime,
        depTime: asDisplayTime(departureTime),
        arrTime: asDisplayTime(arrivalTime),
        totalSeats,
        seats: totalSeats,
      };
      db.rides.unshift(ride);
      return [201, ride];
    }),
  );

  mock.onPut(/\/rides\/\d+$/).reply(
    handle((config) => {
      const index = db.rides.findIndex((r) => r.id === idFromUrl(config.url));
      if (index === -1) return [404, { message: 'That ride no longer exists.' }];
      const acceptedCount = db.rideRequests.filter((request) => request.rideId === db.rides[index].id && request.status === 'accepted').length;
      const payload = body(config);
      const totalSeats = Number(payload.seats);
      if (totalSeats < acceptedCount) return [409, { code: 'seats_below_bookings', message: 'Total seats cannot be lower than the seats already reserved.' }];
      const departureTime = as24Hour(payload.departureTime);
      const arrivalTime = as24Hour(payload.arrivalTime);
      if (arrivalTime <= departureTime) return [422, { code: 'invalid_ride_times', message: 'Arrival time must be later than departure time.' }];
      db.rides[index] = {
        ...db.rides[index], ...payload, id: db.rides[index].id,
        departureTime, arrivalTime, depTime: asDisplayTime(departureTime), arrTime: asDisplayTime(arrivalTime),
        totalSeats, seats: totalSeats - acceptedCount,
      };
      return [200, db.rides[index]];
    }),
  );

  mock.onDelete(/\/rides\/\d+$/).reply(
    handle((config) => {
      const id = idFromUrl(config.url);
      if (!db.rides.some((r) => r.id === id)) return [404, { message: 'That ride no longer exists.' }];
      db.rides = db.rides.filter((r) => r.id !== id);
      db.rideRequests = db.rideRequests.filter((request) => request.rideId !== id);
      return [200, { id }];
    }),
  );

  // ---------- Rooms (read-only) ----------
  mock.onGet('/rooms').reply(
    handle(({ params = {} }) => {
      const query = norm(params.q);
      const wanted = params.amenities ? String(params.amenities).split(',').filter(Boolean) : [];

      const filtered = db.rooms.filter((room) => {
        const matchesQuery = !query || norm(room.title).includes(query) || norm(room.distance).includes(query);
        const matchesGender = !params.gender || params.gender === 'all' || room.gender === params.gender;

        let matchesPrice = true;
        if (params.price === 'low') matchesPrice = room.price < 8000;
        else if (params.price === 'mid') matchesPrice = room.price >= 8000 && room.price <= 12000;
        else if (params.price === 'high') matchesPrice = room.price > 12000;

        const matchesAmenities = wanted.every((a) => room.amenities.includes(a));
        return matchesQuery && matchesGender && matchesPrice && matchesAmenities;
      });

      return [200, paginate(sortBy(filtered, params.sort), params.page, params.limit)];
    }),
  );

  // ---------- Thrift ----------
  mock.onGet('/thrift').reply(
    handle(({ params = {} }) => {
      const query = norm(params.q);
      const filtered = db.thrift.filter((item) => {
        const matchesQuery = !query || norm(item.title).includes(query) || norm(item.category).includes(query);
        const matchesCat = !params.category || params.category === 'all' || item.category === params.category;
        const matchesCond = !params.condition || params.condition === 'all' || item.condition === params.condition;
        return matchesQuery && matchesCat && matchesCond;
      });
      return [200, paginate(sortBy(filtered, params.sort), params.page, params.limit)];
    }),
  );

  mock.onPost('/thrift').reply(
    handle((config) => {
      const payload = body(config);
      if (!payload.title) return [422, { message: 'An item title is required.' }];
      const item = { ...payload, id: Date.now() };
      db.thrift.unshift(item);
      return [201, item];
    }),
  );

  mock.onPut(/\/thrift\/\d+$/).reply(
    handle((config) => {
      const index = db.thrift.findIndex((i) => i.id === idFromUrl(config.url));
      if (index === -1) return [404, { message: 'That listing no longer exists.' }];
      db.thrift[index] = { ...db.thrift[index], ...body(config), id: db.thrift[index].id };
      return [200, db.thrift[index]];
    }),
  );

  mock.onDelete(/\/thrift\/\d+$/).reply(
    handle((config) => {
      const id = idFromUrl(config.url);
      if (!db.thrift.some((i) => i.id === id)) return [404, { message: 'That listing no longer exists.' }];
      db.thrift = db.thrift.filter((i) => i.id !== id);
      return [200, { id }];
    }),
  );

  // ---------- Tech Fix shops (read-only) ----------
  mock.onGet('/shops').reply(
    handle(({ params = {} }) => {
      const query = norm(params.q);
      const filtered = db.shops.filter((shop) => {
        const matchesQuery =
          !query ||
          norm(shop.name).includes(query) ||
          shop.tags.some((t) => norm(t).includes(query)) ||
          norm(shop.location).includes(query);
        const matchesCat = !params.category || params.category === 'all' || shop.category.includes(params.category);
        return matchesQuery && matchesCat;
      });
      return [200, paginate(filtered, params.page, params.limit)];
    }),
  );

  // ---------- Community ----------
  mock.onGet('/community/categories').reply(handle(() => [200, { data: clone(COMMUNITY_CATEGORIES) }]));

  mock.onGet('/community/posts').reply(handle(({ params = {} }) => {
    const query = norm(params.q);
    const category = norm(params.category);
    const filtered = db.communityPosts.filter((post) => post.status === 'active' &&
      (!category || post.categorySlug === category) &&
      (!query || norm(post.title).includes(query) || norm(post.body).includes(query)));
    const sorted = filtered.map((post) => ({ post, view: mapCommunityPost(post) }));
    if (params.sort === 'top') sorted.sort((a, b) => b.view.score - a.view.score || b.post.createdAt.localeCompare(a.post.createdAt));
    else sorted.sort((a, b) => b.post.createdAt.localeCompare(a.post.createdAt));
    return [200, paginate(sorted.map(({ view }) => view), params.page, params.limit || 20)];
  }));

  mock.onGet(/\/community\/posts\/\d+$/).reply(handle((config) => {
    const post = activeCommunityPost(idFromUrl(config.url));
    return post ? [200, mapCommunityPost(post)] : [404, { code: 'post_not_found', message: 'That Community post is not available.' }];
  }));

  mock.onPost('/community/posts').reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to publish a Community post.' }];
    const payload = body(config);
    const category = COMMUNITY_CATEGORIES.find((item) => item.id === String(payload.categoryId));
    if (!category) return [422, { code: 'invalid_category', message: 'Choose a Community category.' }];
    const title = String(payload.title || '').trim();
    const text = String(payload.body || '').trim();
    if (title.length < 3 || title.length > 160 || !text || text.length > 10000) {
      return [422, { code: 'invalid_post', message: 'Add a title and a post under 10,000 characters.' }];
    }
    const post = {
      id: Date.now(), categoryId: category.id, categoryName: category.name, categorySlug: category.slug,
      title, body: text, authorName: user.name, authorEmail: user.email,
      createdAt: new Date().toISOString(), votes: {}, status: 'active',
    };
    db.communityPosts.unshift(post);
    return [201, mapCommunityPost(post)];
  }));

  mock.onPatch(/\/community\/posts\/\d+$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to edit your post.' }];
    const post = activeCommunityPost(idFromUrl(config.url));
    if (!post || post.authorEmail !== user.email) return [404, { code: 'post_not_found', message: 'That post does not exist or is not yours.' }];
    const payload = body(config);
    const category = COMMUNITY_CATEGORIES.find((item) => item.id === String(payload.categoryId));
    const title = String(payload.title || '').trim();
    const text = String(payload.body || '').trim();
    if (!category || title.length < 3 || title.length > 160 || !text || text.length > 10000) {
      return [422, { code: 'invalid_post', message: 'Check the category, title, and post body.' }];
    }
    Object.assign(post, { categoryId: category.id, categoryName: category.name, categorySlug: category.slug, title, body: text, updatedAt: new Date().toISOString() });
    return [200, mapCommunityPost(post)];
  }));

  mock.onDelete(/\/community\/posts\/\d+$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to remove your post.' }];
    const post = activeCommunityPost(idFromUrl(config.url));
    if (!post || post.authorEmail !== user.email) return [404, { code: 'post_not_found', message: 'That post does not exist or is not yours.' }];
    post.status = 'author_deleted';
    return [200, { id: String(post.id) }];
  }));

  mock.onPut(/\/community\/posts\/\d+\/vote$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to vote.' }];
    const post = activeCommunityPost(config.url.split('/').at(-2));
    if (!post) return [404, { code: 'post_not_found', message: 'That Community post is not available.' }];
    if (post.authorEmail === user.email) return [403, { code: 'self_vote_blocked', message: 'You cannot vote on your own post.' }];
    const vote = Number(body(config).vote);
    if (vote !== 1 && vote !== -1) return [422, { code: 'invalid_vote', message: 'Vote must be 1 or -1.' }];
    post.votes[user.email] = vote;
    return [200, mapCommunityPost(post)];
  }));

  mock.onDelete(/\/community\/posts\/\d+\/vote$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to change your vote.' }];
    const post = activeCommunityPost(config.url.split('/').at(-2));
    if (!post) return [404, { code: 'post_not_found', message: 'That Community post is not available.' }];
    delete post.votes[user.email];
    return [200, mapCommunityPost(post)];
  }));

  mock.onPost(/\/community\/posts\/\d+\/reports$/).reply(handle((config) => {
    const user = mockUser();
    if (!user) return [401, { code: 'authentication_required', message: 'Sign in to report a post.' }];
    const post = activeCommunityPost(config.url.split('/').at(-2));
    if (!post) return [404, { code: 'post_not_found', message: 'That Community post is not available.' }];
    if (db.communityReports.some((report) => report.postId === post.id && report.reporterEmail === user.email && report.status === 'open')) {
      return [409, { code: 'duplicate_report', message: 'You already reported this post.' }];
    }
    const payload = body(config);
    if (!['spam', 'harassment', 'unsafe', 'other'].includes(payload.reason)) return [422, { code: 'invalid_report_reason', message: 'Choose a report reason.' }];
    const report = { id: Date.now(), postId: post.id, postTitle: post.title, postBody: post.body, postStatus: post.status, reporterName: user.name, reporterEmail: user.email, reason: payload.reason, details: String(payload.details || '').trim(), status: 'open', createdAt: new Date().toISOString() };
    db.communityReports.unshift(report);
    return [201, { id: String(report.id), postId: String(post.id), reason: report.reason, status: report.status }];
  }));

  mock.onGet('/admin/reports').reply(handle(({ params = {} }) => {
    if (!mockAdmin()) return forbidden();
    const status = params.status || 'open';
    const reports = db.communityReports.filter((report) => report.status === status).map((report) => {
      const post = db.communityPosts.find((item) => item.id === report.postId);
      return {
        ...report,
        postTitle: post?.title || report.postTitle,
        postBody: post?.body || report.postBody,
        postStatus: post?.status || report.postStatus,
        id: String(report.id),
        postId: String(report.postId),
      };
    });
    return [200, paginate(reports, params.page, params.limit || 20)];
  }));

  mock.onPatch(/\/admin\/reports\/\d+$/).reply(handle((config) => {
    if (!mockAdmin()) return forbidden();
    const report = db.communityReports.find((item) => item.id === idFromUrl(config.url) && item.status === 'open');
    if (!report) return [404, { code: 'report_not_found', message: 'That open report does not exist.' }];
    const status = body(config).status;
    if (!['reviewed', 'dismissed'].includes(status)) return [422, { code: 'invalid_report_status', message: 'Choose reviewed or dismissed.' }];
    report.status = status;
    db.moderationActions.push({ adminEmail: mockUser().email, postId: report.postId, reportId: report.id, action: 'review_report', reason: String(body(config).reason || ''), createdAt: new Date().toISOString() });
    return [200, { id: String(report.id), status }];
  }));

  mock.onGet(/\/admin\/posts\/\d+\/moderation-history$/).reply(handle((config) => {
    if (!mockAdmin()) return forbidden();
    const postId = Number(config.url.split('/').at(-2));
    const data = db.moderationActions
      .filter((action) => action.postId === postId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((action) => ({ action: action.action, reason: action.reason, reportId: action.reportId ? String(action.reportId) : null, createdAt: action.createdAt, moderatorName: action.adminEmail }));
    return [200, { data }];
  }));

  mock.onPatch(/\/admin\/posts\/\d+\/moderation$/).reply(handle((config) => {
    if (!mockAdmin()) return forbidden();
    const payload = body(config);
    const postId = Number(config.url.split('/').at(-2));
    const post = db.communityPosts.find((item) => item.id === postId && item.status !== 'author_deleted');
    if (!post || !['remove', 'restore'].includes(payload.action)) return [404, { code: 'post_not_moderatable', message: 'That post is not available for this action.' }];
    post.status = payload.action === 'remove' ? 'moderator_removed' : 'active';
    if (payload.reportId) {
      const report = db.communityReports.find((item) => item.id === Number(payload.reportId) && item.status === 'open');
      if (report) report.status = 'reviewed';
    }
    db.moderationActions.push({ adminEmail: mockUser().email, postId, action: payload.action, reason: String(payload.reason || ''), createdAt: new Date().toISOString() });
    return [200, { id: String(postId), status: post.status }];
  }));

  return mock;
}
