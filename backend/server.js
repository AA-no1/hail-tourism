'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const auth = require('./lib/auth');
const seedPlaces = require('./data/seed-places.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const COOKIE_SAMESITE = ['Strict', 'Lax', 'None'].includes(process.env.COOKIE_SAMESITE) ? process.env.COOKIE_SAMESITE : 'Strict';
const COOKIE_SECURE_FINAL = COOKIE_SECURE || COOKIE_SAMESITE === 'None';

const CORS_ORIGINS = (process.env.CORS_ORIGINS || '').split(',').map((x) => x.trim().replace(/\/$/, '')).filter(Boolean);
const IS_PROD = process.env.NODE_ENV === 'production';
const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// SERVE_FRONTEND=1: الباك يقدّم صفحات الواجهة بنفسه (خدمة واحدة)، فالطلبات من نفس العنوان مسموحة
const SERVE_FRONTEND = process.env.SERVE_FRONTEND === '1';
const FRONTEND_DIR = path.resolve(process.env.FRONTEND_DIR || path.join(__dirname, '..', 'frontend'));
const sameHost = (origin, req) => {
  try { return SERVE_FRONTEND && new URL(origin).host === String(req.headers.host || ''); } catch { return false; }
};
const isAllowedOrigin = (origin, req) => CORS_ORIGINS.includes(origin) || (!IS_PROD && DEV_ORIGIN.test(origin)) || sameHost(origin, req);
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Hail@2026';

const TYPES = ['جبل', 'منتزه', 'معلم تاريخي', 'موقع أثري', 'موقع طبيعي', 'متحف', 'وجهة ترفيهية'];
const LEGACY_SEED_IDS = [
  'aja-mountain', 'salma-mountain', 'ayrif-fort', 'barzan-palace',
  'qishla-palace', 'jubbah-umm-sinman', 'nafud-dunes',
];
const ROADS = ['مسفلت', 'مختلط', 'ترابي', 'وعر'];
const STATUSES = { open: 'متاح', caution: 'يُنصح بالحذر', closed: 'مغلق' };
const CROWDS = { quiet: 'هادئ', moderate: 'متوسط', crowded: 'مزدحم' };
const ROLES = { admin: 'مدير', staff: 'موظف' };

const httpError = (status, message) => Object.assign(new Error(message), { status });

const dayKey = (t = Date.now()) => new Date(t + 3 * 3600 * 1000).toISOString().slice(0, 10);

function makeLimiter(max, windowMs) {
  const hits = new Map();
  const recent = (key) => {
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    hits.set(key, arr);
    return arr;
  };
  return {
    count: (key) => recent(key).length,
    hit(key) {
      const arr = recent(key);
      if (arr.length >= max) return false;
      arr.push(Date.now());
      return true;
    },
    reset: (key) => hits.delete(key),
    sweep() {
      for (const k of hits.keys()) if (!recent(k).length) hits.delete(k);
    },
  };
}
const loginLimiter = makeLimiter(5, 15 * 60 * 1000);
const reviewLimiter = makeLimiter(3, 60 * 60 * 1000);
const registerLimiter = makeLimiter(10, 60 * 60 * 1000);
const visitorLoginLimiter = makeLimiter(8, 15 * 60 * 1000);
const translateLimiter = makeLimiter(40, 60 * 60 * 1000);
const trackLimiter = makeLimiter(300, 60 * 60 * 1000);
setInterval(() => {
  loginLimiter.sweep();
  reviewLimiter.sweep();
  registerLimiter.sweep();
  visitorLoginLimiter.sweep();
  translateLimiter.sweep();
  trackLimiter.sweep();
}, 60 * 60 * 1000).unref();

let seenDay = dayKey();
let seen = new Set();
function seenOnce(key) {
  const d = dayKey();
  if (d !== seenDay || seen.size > 200000) {
    seenDay = d;
    seen = new Set();
  }
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) ||
  req.socket.remoteAddress ||
  'unknown';

const places = () => store.load('places', seedPlaces);
const reviews = () => store.load('reviews', []);
const visits = () => store.load('visits', { days: {} });
const users = () => store.load('users', []);
const visitors = () => store.load('visitors', []);
const activity = () => store.load('activity', []);

function syncSeed(hadPlacesFile) {
  const meta = store.load('meta', { seeded: null });
  if (!Array.isArray(meta.seeded)) {
    meta.seeded = hadPlacesFile ? [...LEGACY_SEED_IDS] : seedPlaces.map((s) => s.id);
  }
  const list = places();
  const byId = new Map(list.map((p) => [p.id, p]));
  let changed = false;

  for (const s of seedPlaces) {
    const p = byId.get(s.id);
    if (p) {
      if (!p.en && s.en) {
        p.en = structuredClone(s.en);
        if (p.note === s.note) p.noteEn = s.noteEn || '';
        changed = true;
      }
      if (p.noteEn === undefined) {
        p.noteEn = '';
        changed = true;
      }
      if (p.sample && p.approx === undefined) {
        p.approx = true;
        if (s.mapsQuery && !p.mapsQuery) p.mapsQuery = s.mapsQuery;
        changed = true;
      }
    } else if (!meta.seeded.includes(s.id)) {
      list.push(structuredClone(s));
      meta.seeded.push(s.id);
      changed = true;
    }
  }
  if (changed) store.save('places');
  store.save('meta');
}

function init() {
  const hadPlacesFile = fs.existsSync(path.join(store.DATA_DIR, 'places.json'));
  syncSeed(hadPlacesFile);
  const now = new Date().toISOString();
  let changed = false;
  for (const p of places()) {
    if (!p.statusUpdatedAt) {
      p.statusUpdatedAt = now;
      p.statusUpdatedBy = 'بيانات أولية';
      changed = true;
    }
  }
  if (changed) store.save('places');
  reviews();
  visits();
  activity();
  if (!users().length) {
    users().push({
      id: 'u_' + crypto.randomBytes(4).toString('hex'),
      username: 'admin',
      name: 'مدير النظام',
      role: 'admin',
      passwordHash: auth.hashPassword(DEFAULT_ADMIN_PASSWORD),
      mustChange: !process.env.ADMIN_PASSWORD,
      createdAt: now,
    });
    store.save('users');
  }
}

function log(user, place, text) {
  const list = activity();
  list.unshift({ at: new Date().toISOString(), by: user.name, placeId: place.id, placeName: place.name, text });
  list.length = Math.min(list.length, 100);
  store.save('activity');
}

function bump(placeId, kind) {
  const v = visits();
  const d = dayKey();
  const day = v.days[d] || (v.days[d] = {});
  const p = day[placeId] || (day[placeId] = { views: 0, going: 0 });
  p[kind] += 1;
  const keys = Object.keys(v.days).sort();
  while (keys.length > 90) delete v.days[keys.shift()];
  store.saveSoon('visits');
  return p;
}

function decorate(p) {
  const rv = reviews().filter((r) => r.placeId === p.id);
  const count = rv.length;
  const avg = count ? Math.round((rv.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10 : null;
  const today = visits().days[dayKey()]?.[p.id] || {};
  return {
    ...p,
    rating: { avg, count },
    goingToday: today.going || 0,
    suitable: p.status === 'open' && p.crowd !== 'crowded',
  };
}

function cleanPlace(b) {
  const s = (v, max) => String(v ?? '').trim().slice(0, max);
  const lines = (v, maxN, maxLen) =>
    (Array.isArray(v) ? v : String(v ?? '').split('\n'))
      .map((x) => String(x).trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxN);
  const num = (v) => (v === '' || v == null ? NaN : Number(v));

  const out = {
    name: s(b.name, 80),
    type: s(b.type, 30),
    area: s(b.area, 80),
    description: s(b.description, 1500),
    lat: num(b.lat),
    lng: num(b.lng),
    road: s(b.road, 20),
    hours: s(b.hours, 60),
    bestSeason: s(b.bestSeason, 60),
    camping: !!b.camping,
    needs4x4: !!b.needs4x4,
    familyFriendly: !!b.familyFriendly,
    freeEntry: !!b.freeEntry,
    directions: lines(b.directions, 12, 300),
    facilities: lines(b.facilities, 15, 60),
    tips: lines(b.tips, 10, 200),
  };
  const e = b.en && typeof b.en === 'object' ? b.en : {};
  out.en = {
    name: s(e.name, 80),
    area: s(e.area, 80),
    description: s(e.description, 1500),
    hours: s(e.hours, 60),
    bestSeason: s(e.bestSeason, 60),
    directions: lines(e.directions, 12, 300),
    facilities: lines(e.facilities, 15, 60),
    tips: lines(e.tips, 10, 200),
  };
  const errors = [];
  if (!out.name) errors.push('اسم المكان مطلوب');
  if (!TYPES.includes(out.type)) errors.push('نوع المكان غير صحيح');
  if (!out.description) errors.push('الوصف مطلوب');
  if (!(out.lat >= -90 && out.lat <= 90) || !(out.lng >= -180 && out.lng <= 180)) {
    errors.push('الإحداثيات غير صحيحة');
  }
  if (!ROADS.includes(out.road)) out.road = 'مسفلت';
  if (errors.length) throw httpError(400, errors.join('، '));
  return out;
}

const routes = [];
function route(method, pattern, opts, handler) {
  if (typeof opts === 'function') {
    handler = opts;
    opts = {};
  }
  const keys = [];
  const re = new RegExp(
    '^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$'
  );
  routes.push({ method, re, keys, opts, handler });
}

route('GET', '/api/health', () => ({ ok: true, name: 'hail-tourism-backend', time: new Date().toISOString() }));

route('GET', '/api/meta', () => ({ types: TYPES, roads: ROADS, statuses: STATUSES, crowds: CROWDS, roles: ROLES }));

route('GET', '/api/places', () => places().map(decorate));

route('GET', '/api/places/:id', (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const rv = reviews()
    .filter((r) => r.placeId === p.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50)
    .map(({ id, name, rating, comment, createdAt }) => ({ id, name, rating, comment, createdAt }));
  return { place: decorate(p), reviews: rv };
});

route('POST', '/api/places/:id/view', (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const cid = String(ctx.body.cid || ctx.ip).slice(0, 64);
  if (!seenOnce(`view:${p.id}:${cid}`)) bump(p.id, 'views');
  return { ok: true };
});

route('POST', '/api/places/:id/going', { visitor: true }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const v = ctx.visitor;
  const today = dayKey();
  if (v.goingDay !== today) {
    v.goingDay = today;
    v.goingToday = [];
  }
  if (!v.goingToday.includes(p.id)) {
    v.goingToday.push(p.id);
    store.save('visitors');
    bump(p.id, 'going');
  }
  return { goingToday: visits().days[today]?.[p.id]?.going || 0 };
});

route('POST', '/api/places/:id/reviews', { visitor: true }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const v = ctx.visitor;
  const rating = Number(ctx.body.rating);
  const comment = String(ctx.body.comment || '').trim().slice(0, 500);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw httpError(400, 'اختر تقييماً من 1 إلى 5');
  if (comment.length < 3) throw httpError(400, 'اكتب تعليقاً قصيراً (3 أحرف على الأقل)');
  if (reviews().some((r) => r.placeId === p.id && r.visitorId === v.id)) throw httpError(409, 'قيّمت هذا المكان من قبل');
  if (!reviewLimiter.hit(v.id)) throw httpError(429, 'وصلت للحد الأقصى من التقييمات، حاول لاحقاً');
  const review = {
    id: 'r_' + crypto.randomBytes(5).toString('hex'),
    placeId: p.id,
    visitorId: v.id,
    name: v.name,
    rating,
    comment,
    createdAt: new Date().toISOString(),
  };
  reviews().push(review);
  store.save('reviews');
  ctx.status = 201;
  return { review: { id: review.id, name: review.name, rating, comment, createdAt: review.createdAt } };
});

const TRANSLATE_API = process.env.TRANSLATE_API || 'https://api.mymemory.translated.net/get';
const TRANSLATE_EMAIL = process.env.TRANSLATE_EMAIL || '';

function textLang(text) {
  const ar = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const en = (text.match(/[A-Za-z]/g) || []).length;
  return ar >= en ? 'ar' : 'en';
}

function chunkText(text, max = 200) {
  const out = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + ' ' + word).length > max) {
      out.push(cur);
      cur = word;
    } else {
      cur = cur ? cur + ' ' + word : word;
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function translateChunk(chunk, from, to, email) {
  const u = new URL(TRANSLATE_API);
  u.searchParams.set('q', chunk);
  u.searchParams.set('langpair', `${from}|${to}`);
  if (email) u.searchParams.set('de', email);
  const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
  const data = await res.json();
  const out = data && data.responseData && data.responseData.translatedText;
  if (Number(data && data.responseStatus) !== 200 || typeof out !== 'string' || !out) {
    throw new Error('translate service answered ' + (data && data.responseStatus) + ': ' + String((data && (data.responseDetails || out)) || '').slice(0, 120));
  }
  return out;
}

async function translateText(text, from, to) {
  const parts = [];
  for (const chunk of chunkText(text)) {
    let out;
    try {
      try {
        out = await translateChunk(chunk, from, to, TRANSLATE_EMAIL);
      } catch (e) {
        // البريد قد يكون غير صالح عند الخدمة، فنحاول مرة بدونه
        if (!TRANSLATE_EMAIL) throw e;
        console.error('[translate] with email failed:', e.message);
        out = await translateChunk(chunk, from, to, '');
      }
    } catch (e) {
      console.error('[translate] failed:', e.message);
      throw httpError(502, 'تعذّرت الترجمة الآن، حاول لاحقاً');
    }
    parts.push(out);
  }
  return parts.join(' ').trim();
}

route('POST', '/api/reviews/:id/translate', async (ctx) => {
  const r = reviews().find((x) => x.id === ctx.params.id);
  if (!r) throw httpError(404, 'التقييم غير موجود');
  const from = textLang(r.comment);
  const to = from === 'ar' ? 'en' : 'ar';
  r.tr = r.tr || {};
  if (!r.tr[to]) {
    if (!translateLimiter.hit(ctx.ip)) throw httpError(429, 'وصلت للحد الأقصى من الترجمات، حاول لاحقاً');
    r.tr[to] = await translateText(r.comment, from, to);
    store.save('reviews');
  }
  return { id: r.id, from, to, text: r.tr[to] };
});

route('POST', '/api/track', (ctx) => {
  if (!trackLimiter.hit(ctx.ip)) return { ok: true };
  const cid = String(ctx.body.cid || ctx.ip).slice(0, 64);
  const v = visits();
  const site = v.site || (v.site = {});
  const d = dayKey();
  const day = site[d] || (site[d] = { visitors: 0, pageviews: 0 });
  day.pageviews += 1;
  if (!seenOnce(`site:${cid}`)) day.visitors += 1;
  const keys = Object.keys(site).sort();
  while (keys.length > 90) delete site[keys.shift()];
  store.saveSoon('visits');
  return { ok: true };
});

const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, mustChange: !!u.mustChange });

route('POST', '/api/auth/login', (ctx) => {
  if (loginLimiter.count(ctx.ip) >= 5) throw httpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
  const username = String(ctx.body.username || '').trim().toLowerCase();
  const password = String(ctx.body.password || '');
  const user = users().find((u) => u.username === username);
  const ok = auth.verifyPassword(password, user ? user.passwordHash : auth.DUMMY_HASH) && !!user;
  if (!ok) {
    loginLimiter.hit(ctx.ip);
    throw httpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  loginLimiter.reset(ctx.ip);
  const token = auth.createSession(user.id);
  ctx.setCookie = `sid=${token}; HttpOnly; SameSite=${COOKIE_SAMESITE}; Path=/; Max-Age=${auth.SESSION_TTL / 1000}${COOKIE_SECURE_FINAL ? '; Secure' : ''}`;
  return { user: publicUser(user) };
});

route('POST', '/api/auth/logout', (ctx) => {
  if (ctx.token) auth.destroySession(ctx.token);
  ctx.setCookie = `sid=; HttpOnly; SameSite=${COOKIE_SAMESITE}; Path=/; Max-Age=0${COOKIE_SECURE_FINAL ? '; Secure' : ''}`;
  return { ok: true };
});

route('GET', '/api/auth/me', (ctx) => ({ user: ctx.user ? publicUser(ctx.user) : null }));

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const publicVisitor = (v) => ({
  id: v.id,
  name: v.name,
  email: v.email,
  favorites: v.favorites || [],
  goingToday: v.goingDay === dayKey() ? v.goingToday || [] : [],
});
const VCOOKIE = (token, maxAge) =>
  `vsid=${token}; HttpOnly; SameSite=${COOKIE_SAMESITE}; Path=/; Max-Age=${maxAge}${COOKIE_SECURE_FINAL ? '; Secure' : ''}`;

route('POST', '/api/visitor/register', (ctx) => {
  if (!registerLimiter.hit(ctx.ip)) throw httpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
  const name = String(ctx.body.name || '').trim().slice(0, 40);
  const email = String(ctx.body.email || '').trim().toLowerCase().slice(0, 120);
  const password = String(ctx.body.password || '');
  if (name.length < 2) throw httpError(400, 'الاسم مطلوب (حرفان على الأقل)');
  if (!EMAIL_RE.test(email)) throw httpError(400, 'البريد الإلكتروني غير صحيح');
  if (password.length < 8) throw httpError(400, 'كلمة المرور يجب ألا تقل عن 8 أحرف');
  if (visitors().some((v) => v.email === email)) throw httpError(409, 'هذا البريد مسجّل مسبقاً');
  const v = {
    id: 'v_' + crypto.randomBytes(5).toString('hex'),
    name,
    email,
    passwordHash: auth.hashPassword(password),
    favorites: [],
    goingDay: '',
    goingToday: [],
    createdAt: new Date().toISOString(),
  };
  visitors().push(v);
  store.save('visitors');
  ctx.setCookie = VCOOKIE(auth.createSession(v.id, 'visitor'), auth.SESSION_TTL / 1000);
  ctx.status = 201;
  return { visitor: publicVisitor(v) };
});

route('POST', '/api/visitor/login', (ctx) => {
  if (visitorLoginLimiter.count(ctx.ip) >= 8) throw httpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
  const email = String(ctx.body.email || '').trim().toLowerCase();
  const password = String(ctx.body.password || '');
  const v = visitors().find((x) => x.email === email);
  const ok = auth.verifyPassword(password, v ? v.passwordHash : auth.DUMMY_HASH) && !!v;
  if (!ok) {
    visitorLoginLimiter.hit(ctx.ip);
    throw httpError(401, 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
  }
  visitorLoginLimiter.reset(ctx.ip);
  ctx.setCookie = VCOOKIE(auth.createSession(v.id, 'visitor'), auth.SESSION_TTL / 1000);
  return { visitor: publicVisitor(v) };
});

route('POST', '/api/visitor/logout', (ctx) => {
  if (ctx.vtoken) auth.destroySession(ctx.vtoken);
  ctx.setCookie = VCOOKIE('', 0);
  return { ok: true };
});

route('GET', '/api/visitor/me', (ctx) => ({ visitor: ctx.visitor ? publicVisitor(ctx.visitor) : null }));

route('POST', '/api/visitor/favorites/:id', { visitor: true }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const v = ctx.visitor;
  v.favorites = v.favorites || [];
  const i = v.favorites.indexOf(p.id);
  if (i >= 0) v.favorites.splice(i, 1);
  else v.favorites.push(p.id);
  store.save('visitors');
  return { favorites: v.favorites };
});

route('POST', '/api/auth/password', { auth: true }, (ctx) => {
  const current = String(ctx.body.current || '');
  const next = String(ctx.body.next || '');
  if (!auth.verifyPassword(current, ctx.user.passwordHash)) throw httpError(400, 'كلمة المرور الحالية غير صحيحة');
  if (next.length < 8) throw httpError(400, 'كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف');
  if (next === current) throw httpError(400, 'كلمة المرور الجديدة يجب أن تختلف عن الحالية');
  ctx.user.passwordHash = auth.hashPassword(next);
  ctx.user.mustChange = false;
  store.save('users');
  auth.destroyUserSessions(ctx.user.id, ctx.token);
  return { user: publicUser(ctx.user) };
});

route('GET', '/api/admin/stats', { auth: true }, () => {
  const v = visits();
  const list = places();
  const today = dayKey();
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(dayKey(Date.now() - i * 86400000));

  const series = days.map((d) => {
    const day = v.days[d] || {};
    let views = 0;
    let going = 0;
    for (const id of Object.keys(day)) {
      views += day[id].views;
      going += day[id].going;
    }
    const st = (v.site || {})[d] || {};
    return { date: d, views, going, visitors: st.visitors || 0, pageviews: st.pageviews || 0 };
  });

  const perPlace = list.map((p) => {
    let views7 = 0;
    let going7 = 0;
    for (const d of days) {
      const x = v.days[d]?.[p.id];
      if (x) {
        views7 += x.views;
        going7 += x.going;
      }
    }
    const t = v.days[today]?.[p.id] || {};
    const d = decorate(p);
    return {
      id: p.id,
      name: p.name,
      nameEn: p.en?.name || '',
      status: p.status,
      crowd: p.crowd,
      views7,
      going7,
      viewsToday: t.views || 0,
      goingToday: t.going || 0,
      rating: d.rating,
    };
  });

  const rv = reviews();
  const avg = rv.length ? Math.round((rv.reduce((s, r) => s + r.rating, 0) / rv.length) * 10) / 10 : null;
  const todayRow = series[series.length - 1];

  return {
    kpis: {
      places: list.length,
      open: list.filter((p) => p.status === 'open' && p.crowd !== 'crowded').length,
      crowded: list.filter((p) => p.crowd === 'crowded').length,
      closed: list.filter((p) => p.status === 'closed').length,
      visitorsToday: todayRow.visitors,
      visitors7: series.reduce((s, x) => s + x.visitors, 0),
      pageviewsToday: todayRow.pageviews,
      viewsToday: todayRow.views,
      goingToday: todayRow.going,
      views7: series.reduce((s, x) => s + x.views, 0),
      reviews: rv.length,
      avgRating: avg,
    },
    series,
    perPlace,
    activity: activity().slice(0, 15).map((a) => ({ ...a, placeNameEn: places().find((x) => x.id === a.placeId)?.en?.name || '' })),
  };
});

route('PATCH', '/api/admin/places/:id/status', { auth: true }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const { status, crowd } = ctx.body;
  const note = String(ctx.body.note ?? '').trim().slice(0, 300);
  const noteEn = String(ctx.body.noteEn ?? '').trim().slice(0, 300);
  if (!STATUSES[status]) throw httpError(400, 'الحالة غير صحيحة');
  if (!CROWDS[crowd]) throw httpError(400, 'مستوى الازدحام غير صحيح');
  const changed = p.status !== status || p.crowd !== crowd || p.note !== note || (p.noteEn || '') !== noteEn;
  p.status = status;
  p.crowd = crowd;
  p.note = note;
  p.noteEn = noteEn;
  p.statusUpdatedAt = new Date().toISOString();
  p.statusUpdatedBy = ctx.user.name;
  store.save('places');
  if (changed) log(ctx.user, p, `${STATUSES[status]} · ${CROWDS[crowd]}${note ? ' · ' + note : ''}`);
  return { place: decorate(p) };
});

route('POST', '/api/admin/places', { auth: true, role: 'admin' }, (ctx) => {
  const data = cleanPlace(ctx.body);
  const place = {
    id: 'p' + crypto.randomBytes(4).toString('hex'),
    ...data,
    status: 'open',
    crowd: 'quiet',
    note: '',
    noteEn: '',
    approx: false,
    sample: false,
    statusUpdatedAt: new Date().toISOString(),
    statusUpdatedBy: ctx.user.name,
  };
  places().push(place);
  store.save('places');
  log(ctx.user, place, 'تمت إضافة المكان');
  ctx.status = 201;
  return { place: decorate(place) };
});

route('PUT', '/api/admin/places/:id', { auth: true, role: 'admin' }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const data = cleanPlace(ctx.body);
  const moved = data.lat !== p.lat || data.lng !== p.lng;
  Object.assign(p, data, { sample: false });
  if (moved) p.approx = false;
  store.save('places');
  log(ctx.user, p, 'تم تعديل بيانات المكان');
  return { place: decorate(p) };
});

const UPLOAD_DIR = path.join(store.DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const MAX_IMAGE = 5 * 1024 * 1024;
const IMAGE_MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
function sniffImage(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
const removeImageFile = (name) => {
  if (name && /^[a-z0-9_-]+\.(jpg|png|webp)$/.test(name)) fs.rm(path.join(UPLOAD_DIR, name), { force: true }, () => {});
};

route('POST', '/api/admin/places/:id/image', { auth: true, role: 'admin', bodyLimit: 8 * 1024 * 1024 }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  const raw = String(ctx.body.data || '').replace(/^data:[^,]*,/, '');
  const buf = Buffer.from(raw, 'base64');
  if (!buf.length) throw httpError(400, 'لم تصل صورة');
  if (buf.length > MAX_IMAGE) throw httpError(413, 'حجم الصورة أكبر من 5 ميغا');
  const ext = sniffImage(buf);
  if (!ext) throw httpError(400, 'الصورة يجب أن تكون JPG أو PNG أو WebP');
  const name = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  removeImageFile(p.image);
  p.image = name;
  store.save('places');
  log(ctx.user, p, 'تم تغيير صورة المكان');
  return { place: decorate(p) };
});

route('DELETE', '/api/admin/places/:id/image', { auth: true, role: 'admin' }, (ctx) => {
  const p = places().find((x) => x.id === ctx.params.id);
  if (!p) throw httpError(404, 'المكان غير موجود');
  removeImageFile(p.image);
  delete p.image;
  store.save('places');
  log(ctx.user, p, 'تم حذف صورة المكان');
  return { place: decorate(p) };
});

route('DELETE', '/api/admin/places/:id', { auth: true, role: 'admin' }, (ctx) => {
  const list = places();
  const i = list.findIndex((x) => x.id === ctx.params.id);
  if (i < 0) throw httpError(404, 'المكان غير موجود');
  const [removed] = list.splice(i, 1);
  removeImageFile(removed.image);
  store.save('places');
  const rv = reviews();
  for (let j = rv.length - 1; j >= 0; j--) if (rv[j].placeId === removed.id) rv.splice(j, 1);
  store.save('reviews');
  log(ctx.user, removed, 'تم حذف المكان');
  return { ok: true };
});

const RAW = { places, reviews, visits, activity };
const csvCell = (v) => {
  let t = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
};
const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

route('GET', '/api/admin/data', { auth: true, role: 'admin' }, () => {
  const v = visits();
  const sizeOf = (n) => {
    try {
      return fs.statSync(path.join(store.DATA_DIR, n + '.json')).size;
    } catch {
      return 0;
    }
  };
  const files = [
    ['places', places().length],
    ['reviews', reviews().length],
    ['visits', Object.keys(v.days).length],
    ['users', users().length],
    ['activity', activity().length],
  ].map(([name, records]) => ({ name: name + '.json', records, size: sizeOf(name) }));

  const names = Object.fromEntries(places().map((p) => [p.id, p.name]));
  const namesEn = Object.fromEntries(places().map((p) => [p.id, p.en?.name || '']));
  const site = Object.entries(v.site || {})
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 30)
    .map(([date, x]) => ({ date, visitors: x.visitors, pageviews: x.pageviews }));
  const perPlace = [];
  for (const date of Object.keys(v.days).sort().reverse().slice(0, 14)) {
    for (const [id, x] of Object.entries(v.days[date])) {
      perPlace.push({ date, name: names[id] || id, nameEn: namesEn[id] || '', views: x.views, going: x.going });
    }
  }
  return { files, site, perPlace };
});

route('GET', '/api/admin/raw/:name', { auth: true, role: 'admin' }, (ctx) => {
  const get = RAW[ctx.params.name.replace(/\.json$/, '')];
  if (!get) throw httpError(404, 'غير موجود');
  return get();
});

route('GET', '/api/admin/export/:name', { auth: true, role: 'admin' }, (ctx) => {
  const what = ctx.params.name.replace(/\.csv$/, '');
  const v = visits();
  const pl = Object.fromEntries(places().map((p) => [p.id, p]));
  let rows;
  if (what === 'visits') {
    rows = [['date', 'place_id', 'place_ar', 'place_en', 'views', 'going']];
    for (const date of Object.keys(v.days).sort()) {
      for (const [id, x] of Object.entries(v.days[date])) {
        rows.push([date, id, pl[id]?.name || '', pl[id]?.en?.name || '', x.views, x.going]);
      }
    }
  } else if (what === 'site') {
    rows = [['date', 'visitors', 'pageviews']];
    for (const date of Object.keys(v.site || {}).sort()) rows.push([date, v.site[date].visitors, v.site[date].pageviews]);
  } else if (what === 'reviews') {
    rows = [['created_at', 'place_ar', 'rating', 'name', 'comment']];
    for (const r of reviews()) rows.push([r.createdAt, pl[r.placeId]?.name || '', r.rating, r.name, r.comment]);
  } else if (what === 'places') {
    rows = [['id', 'name_ar', 'name_en', 'type', 'status', 'crowd', 'lat', 'lng', 'coords_confirmed', 'updated_at', 'updated_by']];
    for (const p of places()) {
      rows.push([p.id, p.name, p.en?.name || '', p.type, p.status, p.crowd, p.lat, p.lng, p.approx ? 'no' : 'yes', p.statusUpdatedAt, p.statusUpdatedBy]);
    }
  } else {
    throw httpError(404, 'غير موجود');
  }
  ctx.csv = { name: `hail-${what}-${dayKey()}.csv`, text: toCsv(rows) };
  return null;
});

route('GET', '/api/admin/reviews', { auth: true }, () => {
  const names = Object.fromEntries(places().map((p) => [p.id, p.name]));
  const namesEn = Object.fromEntries(places().map((p) => [p.id, p.en?.name || '']));
  return reviews()
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200)
    .map((r) => ({ ...r, placeName: names[r.placeId] || '—', placeNameEn: namesEn[r.placeId] || '' }));
});

route('DELETE', '/api/admin/reviews/:id', { auth: true }, (ctx) => {
  const list = reviews();
  const i = list.findIndex((r) => r.id === ctx.params.id);
  if (i < 0) throw httpError(404, 'التقييم غير موجود');
  list.splice(i, 1);
  store.save('reviews');
  return { ok: true };
});

route('GET', '/api/admin/users', { auth: true, role: 'admin' }, () => users().map(publicUser));

route('POST', '/api/admin/users', { auth: true, role: 'admin' }, (ctx) => {
  const username = String(ctx.body.username || '').trim().toLowerCase();
  const name = String(ctx.body.name || '').trim().slice(0, 60);
  const password = String(ctx.body.password || '');
  const role = ROLES[ctx.body.role] ? ctx.body.role : 'staff';
  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) throw httpError(400, 'اسم المستخدم: 3-30 حرفاً إنجليزياً أو أرقاماً');
  if (!name) throw httpError(400, 'اسم الموظف مطلوب');
  if (password.length < 8) throw httpError(400, 'كلمة المرور يجب ألا تقل عن 8 أحرف');
  if (users().some((u) => u.username === username)) throw httpError(409, 'اسم المستخدم مستخدم مسبقاً');
  const user = {
    id: 'u_' + crypto.randomBytes(4).toString('hex'),
    username,
    name,
    role,
    passwordHash: auth.hashPassword(password),
    mustChange: true,
    createdAt: new Date().toISOString(),
  };
  users().push(user);
  store.save('users');
  ctx.status = 201;
  return { user: publicUser(user) };
});

route('DELETE', '/api/admin/users/:id', { auth: true, role: 'admin' }, (ctx) => {
  const list = users();
  const i = list.findIndex((u) => u.id === ctx.params.id);
  if (i < 0) throw httpError(404, 'المستخدم غير موجود');
  if (list[i].id === ctx.user.id) throw httpError(400, 'لا يمكنك حذف حسابك الحالي');
  const [removed] = list.splice(i, 1);
  store.save('users');
  auth.destroyUserSessions(removed.id);
  return { ok: true };
});

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  res.setHeader('Vary', 'Origin');
  if (!isAllowedOrigin(origin, req)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  return true;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req, limit = 100 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooBig = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) tooBig = true;
      else chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return reject(httpError(413, 'حجم الطلب كبير جداً'));
      if (!size) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(httpError(400, 'صيغة الطلب غير صحيحة'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  const method = req.method;
  let matched = null;
  let methodMismatch = false;
  for (const r of routes) {
    const m = r.re.exec(url.pathname);
    if (!m) continue;
    if (r.method !== method) {
      methodMismatch = true;
      continue;
    }
    matched = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    break;
  }
  if (!matched) return sendJson(res, methodMismatch ? 405 : 404, { error: 'غير موجود' });

  try {
    const cookies = auth.parseCookies(req.headers.cookie);
    const token = cookies.sid || null;
    const session = token ? auth.getSession(token, 'staff') : null;
    const user = session ? users().find((u) => u.id === session.userId) || null : null;

    const vtoken = cookies.vsid || null;
    const vsession = vtoken ? auth.getSession(vtoken, 'visitor') : null;
    const visitor = vsession ? visitors().find((x) => x.id === vsession.userId) || null : null;

    const ctx = { req, res, url, params: matched.params, ip: clientIp(req), token, user, vtoken, visitor, body: {}, status: 200 };

    if (method !== 'GET' && method !== 'HEAD') {
      const origin = req.headers.origin;
      if (origin && !isAllowedOrigin(origin, req)) {
        let host = '';
        try {
          host = new URL(origin).host;
        } catch {
        }
        if (host !== req.headers.host) throw httpError(403, 'طلب غير مسموح');
      }
      const ct = String(req.headers['content-type'] || '');
      if (Number(req.headers['content-length'] || 0) > 0 && !ct.includes('application/json')) {
        throw httpError(415, 'نوع المحتوى غير مدعوم');
      }
      ctx.body = await readBody(req, matched.r.opts.bodyLimit);
    }

    if (matched.r.opts.visitor && !visitor) throw httpError(401, 'سجّل دخولك أولاً');
    if (matched.r.opts.auth) {
      if (!user) throw httpError(401, 'يجب تسجيل الدخول');
      if (matched.r.opts.role && user.role !== matched.r.opts.role) throw httpError(403, 'لا تملك صلاحية لهذا الإجراء');
    }

    const result = await matched.r.handler(ctx);
    if (ctx.csv) {
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${ctx.csv.name}"`,
        'Cache-Control': 'no-store',
      });
      return res.end(ctx.csv.text);
    }
    sendJson(res, ctx.status, result ?? { ok: true }, ctx.setCookie ? { 'Set-Cookie': ctx.setCookie } : {});
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    sendJson(res, status, { error: status === 500 ? 'حدث خطأ في الخادم' : err.message });
  }
}

const server = http.createServer((req, res) => {
  setSecurityHeaders(res);
  const corsOk = setCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(corsOk ? 204 : 403);
    return res.end();
  }
  let url;
  let pathname;
  try {
    url = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendJson(res, 400, { error: 'طلب غير صحيح' });
  }
  if (pathname.startsWith('/api/')) {
    url.pathname = pathname;
    return handleApi(req, res, url);
  }
  const um = /^\/uploads\/([a-z0-9_-]+\.(jpg|png|webp))$/.exec(pathname);
  if (um && (req.method === 'GET' || req.method === 'HEAD')) {
    return fs.readFile(path.join(UPLOAD_DIR, um[1]), (err, buf) => {
      if (err) return sendJson(res, 404, { error: 'غير موجود' });
      res.writeHead(200, {
        'Content-Type': IMAGE_MIME[um[2]],
        'Content-Length': buf.length,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  }
  if (SERVE_FRONTEND && (req.method === 'GET' || req.method === 'HEAD')) {
    const rel = { '/': '/index.html', '/place': '/place.html', '/admin': '/admin.html' }[pathname] || pathname;
    const file = path.normalize(path.join(FRONTEND_DIR, rel));
    if (file.startsWith(FRONTEND_DIR + path.sep) && !['/serve.js', '/package.json'].includes(rel)) {
      const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' }[path.extname(file).toLowerCase()];
      if (mime) {
        return fs.readFile(file, (err, buf) => {
          if (err) return sendJson(res, 404, { error: 'غير موجود' });
          res.writeHead(200, {
            'Content-Type': mime,
            'Content-Length': buf.length,
            'Cache-Control': 'no-cache',
            'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          });
          res.end(req.method === 'HEAD' ? undefined : buf);
        });
      }
    }
  }
  if (pathname === '/') return sendJson(res, 200, { name: 'hail-tourism-backend', status: 'ok', docs: '/api/health' });
  sendJson(res, 404, { error: 'غير موجود — هذا الخادم يقدّم واجهة API فقط (/api/...)' });
});

init();

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log('\n  وجهتك في حائل — الباك (API) يعمل ✅');
    console.log(`  العنوان:       http://localhost:${PORT}`);
    console.log(`  فحص سريع:      http://localhost:${PORT}/api/health`);
    console.log(`  البيانات في:   ${store.DATA_DIR}`);
    console.log('  الواجهة مشروع منفصل: شغّلها من مجلد frontend (npm start) ثم افتح http://localhost:8080');
    if (users().some((u) => u.mustChange && u.username === 'admin')) {
      console.log(`  الدخول الأول:  admin / ${DEFAULT_ADMIN_PASSWORD}   (غيّر كلمة المرور فوراً من اللوحة)`);
    }
    console.log('  للإيقاف: Ctrl + C\n');
  });
  const shutdown = () => {
    store.flushAll();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
process.on('exit', () => store.flushAll());

module.exports = { server };
