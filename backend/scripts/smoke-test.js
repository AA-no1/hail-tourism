'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hail-test-'));
let cookie = '';
let vcookie = '';
let lastSetCookie = '';
let passed = 0;
let failed = 0;

function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log('  ✔', name);
  } else {
    failed++;
    console.log('  ✘', name, extra);
  }
}

async function req(method, url, body, { auth = true, visitor = false, headers = {} } = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth && cookie ? { Cookie: cookie } : {}),
      ...(visitor && vcookie ? { Cookie: vcookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  lastSetCookie = set || lastSetCookie;
  if (set && set.startsWith('sid=') && !set.startsWith('sid=;')) cookie = set.split(';')[0];
  if (set && set.startsWith('vsid=')) vcookie = set.startsWith('vsid=;') ? '' : set.split(';')[0];
  let data = null;
  try {
    data = await res.json();
  } catch {
  }
  return { status: res.status, data, res };
}

async function migrationTest() {
  console.log('\nالترحيل من النسخة القديمة');
  const seed = require('../data/seed-places.json');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hail-mig-'));
  const legacyIds = ['aja-mountain', 'salma-mountain', 'ayrif-fort', 'barzan-palace', 'qishla-palace', 'jubbah-umm-sinman', 'nafud-dunes'];
  const old = seed
    .filter((p) => legacyIds.includes(p.id) && p.id !== 'nafud-dunes')
    .map((p) => {
      const { en, noteEn, approx, mapsQuery, ...v1 } = structuredClone(p);
      if (v1.id === 'aja-mountain') v1.name = 'جبل أجا (عدّله الموظف)';
      return { ...v1, statusUpdatedAt: '2026-11-01T00:00:00.000Z', statusUpdatedBy: 'موظف' };
    });
  fs.writeFileSync(path.join(dir, 'places.json'), JSON.stringify(old));
  const port = 3998;
  const get = async () => (await (await fetch(`http://127.0.0.1:${port}/api/places`)).json());
  const run = async (fn) => {
    const c = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir }, stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 1000));
    try { return await fn(); } finally { c.kill(); await new Promise((r) => setTimeout(r, 300)); }
  };
  try {
    let list = await run(get);
    const aja = list.find((p) => p.id === 'aja-mountain');
    check('تعديل الموظف بالعربية يبقى كما هو', aja.name === 'جبل أجا (عدّله الموظف)');
    check('تُضاف الإنجليزية للأماكن القديمة', !!(aja.en && aja.en.name === 'Mount Aja'));
    check('المكان المحذوف لا يعود', !list.some((p) => p.id === 'nafud-dunes'));
    check('تُضاف الأماكن الجديدة (6 قديمة + 7 جديدة)', list.length === 13 && list.some((p) => p.id === 'mashar-park'));
    check('الأماكن القديمة تُعلَّم approx', aja.approx === true);
    check('تاريخ آخر تحديث للمكان القديم لا يتغير', aja.statusUpdatedBy === 'موظف');
    list = await run(get);
    check('إعادة التشغيل لا تكرر شيئاً', list.length === 13);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  await migrationTest();
  const http = require('http');
  let mockCalls = 0;
  const mock = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const q = u.searchParams.get('q');
    mockCalls++;
    const fail = q.includes('FAILME');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(fail ? { responseStatus: 429, responseData: { translatedText: 'QUOTA' } } : { responseStatus: 200, responseData: { translatedText: `[${u.searchParams.get('langpair')}] ${q}` } }));
  });
  await new Promise((r) => mock.listen(3997, '127.0.0.1', r));
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, TRANSLATE_API: 'http://127.0.0.1:3997/get' },
    stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 1000));

  try {
    console.log('\nالزوار');
    let r = await req('GET', '/api/places', null, { auth: false });
    check('قائمة الأماكن (14 مكاناً)', r.status === 200 && r.data.length === 14);
    check('كل الأماكن لها ترجمة إنجليزية كاملة', r.data.every((p) => p.en && p.en.name && p.en.description && p.en.directions.length));
    check('الإحداثيات غير المعتمدة تُعلَّم approx', r.data.every((p) => p.approx === true));
    const id = r.data[0].id;
    r = await req('GET', `/api/places/${id}`, null, { auth: false });
    check('تفاصيل مكان', r.status === 200 && r.data.place.id === id);
    r = await req('GET', '/api/places/nope', null, { auth: false });
    check('مكان غير موجود = 404', r.status === 404);
    await req('POST', '/api/track', { cid: 'v1' }, { auth: false });
    await req('POST', '/api/track', { cid: 'v1' }, { auth: false });
    r = await req('POST', '/api/track', { cid: 'v2' }, { auth: false });
    check('تتبع زوار الموقع', r.status === 200);
    r = await req('POST', `/api/places/${id}/view`, { cid: 'a' }, { auth: false });
    check('تسجيل زيارة', r.status === 200);
    await req('POST', `/api/places/${id}/view`, { cid: 'a' }, { auth: false });
    r = await req('POST', `/api/places/${id}/going`, {}, { auth: false });
    check('أنوي الزيارة تتطلب حساب زائر', r.status === 401);
    r = await req('POST', `/api/places/${id}/reviews`, { rating: 5, comment: 'ممتاز جداً' }, { auth: false });
    check('التقييم يتطلب حساب زائر', r.status === 401);

    console.log('\nحسابات الزوار');
    r = await req('POST', '/api/visitor/register', { name: 'ا', email: 'a@b.co', password: '12345678' }, { auth: false });
    check('رفض اسم قصير', r.status === 400);
    r = await req('POST', '/api/visitor/register', { name: 'سارة', email: 'not-an-email', password: '12345678' }, { auth: false });
    check('رفض بريد غير صحيح', r.status === 400);
    r = await req('POST', '/api/visitor/register', { name: 'سارة', email: 'sara@example.com', password: '123' }, { auth: false });
    check('رفض كلمة مرور قصيرة', r.status === 400);
    r = await req('POST', '/api/visitor/register', { name: '<b>سارة</b>', email: 'Sara@Example.com', password: 'Visitor#2026' }, { auth: false });
    check('تسجيل زائر جديد', r.status === 201 && r.data.visitor.email === 'sara@example.com' && !('passwordHash' in r.data.visitor));
    check('كوكي الزائر HttpOnly', /^vsid=/.test(lastSetCookie) && /HttpOnly/.test(lastSetCookie));
    r = await req('POST', '/api/visitor/register', { name: 'سارة', email: 'sara@example.com', password: 'Visitor#2026' }, { auth: false });
    check('رفض بريد مكرر', r.status === 409);
    r = await req('GET', '/api/visitor/me', null, { auth: false, visitor: true });
    check('بيانات الزائر الحالي', r.data.visitor && r.data.visitor.name.includes('سارة'));
    r = await req('GET', '/api/admin/stats', null, { auth: false, visitor: true });
    check('حساب الزائر لا يفتح لوحة الموظفين', r.status === 401);
    r = await req('POST', `/api/places/${id}/going`, {}, { auth: false, visitor: true });
    check('أنوي الزيارة', r.status === 200 && r.data.goingToday === 1);
    r = await req('POST', `/api/places/${id}/going`, {}, { auth: false, visitor: true });
    check('عدم تكرار نفس الزائر', r.data.goingToday === 1);
    r = await req('GET', '/api/visitor/me', null, { auth: false, visitor: true });
    check('الخطة تظهر في حساب الزائر', r.data.visitor.goingToday.includes(id));
    r = await req('POST', `/api/visitor/favorites/${id}`, {}, { auth: false, visitor: true });
    check('إضافة للمفضلة', r.status === 200 && r.data.favorites.includes(id));
    r = await req('POST', `/api/visitor/favorites/${id}`, {}, { auth: false, visitor: true });
    check('إزالة من المفضلة', r.status === 200 && !r.data.favorites.includes(id));
    r = await req('POST', '/api/visitor/favorites/nope', {}, { auth: false, visitor: true });
    check('مفضلة مكان غير موجود = 404', r.status === 404);
    r = await req('POST', `/api/places/${id}/reviews`, { name: 'مزيّف', rating: 5, comment: 'ممتاز جداً' }, { auth: false, visitor: true });
    check('إضافة تقييم باسم الزائر', r.status === 201 && r.data.review.name.includes('سارة') && r.data.review.name !== 'مزيّف');
    r = await req('POST', `/api/places/${id}/reviews`, { rating: 4, comment: 'تقييم ثاني' }, { auth: false, visitor: true });
    check('رفض تقييم ثانٍ لنفس المكان', r.status === 409);
    r = await req('POST', `/api/places/${id}/reviews`, { rating: 9, comment: 'ممتاز' }, { auth: false, visitor: true });
    check('رفض تقييم غير صالح', r.status === 400);
    r = await req('POST', `/api/places/${id}/reviews`, { rating: 5, comment: 'x' }, { auth: false, visitor: true, headers: { Origin: 'http://evil.example' } });
    check('رفض طلب من أصل آخر (CSRF)', r.status === 403);
    r = await req('POST', '/api/visitor/login', { email: 'sara@example.com', password: 'wrong-pass' }, { auth: false });
    check('رفض كلمة مرور زائر خاطئة', r.status === 401);
    console.log('\nترجمة التعليقات');
    const arId = (await req('GET', `/api/places/${id}`, null, { auth: false })).data.reviews[0].id;
    r = await req('POST', `/api/reviews/${arId}/translate`, {}, { auth: false });
    check('ترجمة تعليق عربي إلى الإنجليزية', r.status === 200 && r.data.from === 'ar' && r.data.to === 'en' && r.data.text.startsWith('[ar|en]'));
    const callsBefore = mockCalls;
    r = await req('POST', `/api/reviews/${arId}/translate`, {}, { auth: false });
    check('الترجمة تُحفظ ولا تُطلب مرتين', r.status === 200 && mockCalls === callsBefore);
    await req('POST', '/api/visitor/register', { name: 'John', email: 'john@example.com', password: 'Visitor#2026' }, { auth: false });
    r = await req('POST', `/api/places/${id}/reviews`, { rating: 4, comment: 'Great views and an easy road' }, { auth: false, visitor: true });
    const enId = r.data.review.id;
    r = await req('POST', `/api/reviews/${enId}/translate`, {}, { auth: false });
    check('ترجمة تعليق إنجليزي إلى العربية', r.status === 200 && r.data.from === 'en' && r.data.to === 'ar' && r.data.text.startsWith('[en|ar]'));
    r = await req('POST', '/api/reviews/nope/translate', {}, { auth: false });
    check('ترجمة تعليق غير موجود = 404', r.status === 404);
    r = await req('GET', `/api/places/${id}`, null, { auth: false });
    check('الترجمة لا تُسرَّب في قائمة التقييمات', r.data.reviews.every((x) => !('tr' in x)));
    r = await req('POST', '/api/places/salma-mountain/reviews', { rating: 3, comment: 'FAILME please' }, { auth: false, visitor: true });
    r = await req('POST', `/api/reviews/${r.data.review.id}/translate`, {}, { auth: false });
    check('فشل مزوّد الترجمة = 502', r.status === 502);
    r = await req('POST', '/api/visitor/logout', {}, { auth: false, visitor: true });
    r = await req('GET', '/api/visitor/me', null, { auth: false, visitor: true });
    check('بعد الخروج لا يوجد زائر', r.data.visitor === null);
    r = await req('POST', '/api/visitor/login', { email: 'SARA@example.com', password: 'Visitor#2026' }, { auth: false });
    check('تسجيل دخول زائر', r.status === 200 && r.data.visitor.favorites.length === 0);

    console.log('\nالأمان');
    r = await req('GET', '/api/admin/stats', null, { auth: false });
    check('الإحصائيات تتطلب دخولاً', r.status === 401);
    r = await req('PATCH', `/api/admin/places/${id}/status`, { status: 'open', crowd: 'quiet' }, { auth: false });
    check('تعديل الحالة يتطلب دخولاً', r.status === 401);
    r = await req('POST', '/api/auth/login', { username: 'admin', password: 'wrong' }, { auth: false });
    check('رفض كلمة مرور خاطئة', r.status === 401);

    console.log('\nالموظفون');
    r = await req('POST', '/api/auth/login', { username: 'admin', password: 'Hail@2026' });
    check('تسجيل الدخول', r.status === 200 && r.data.user.mustChange === true);
    check('الكوكي HttpOnly و SameSite=Strict', /HttpOnly/.test(lastSetCookie) && /SameSite=Strict/.test(lastSetCookie));
    r = await req('PATCH', `/api/admin/places/${id}/status`, { status: 'closed', crowd: 'crowded', note: 'اختبار', noteEn: 'Test note' });
    check('تحديث حالة مكان', r.status === 200 && r.data.place.status === 'closed' && !r.data.place.suitable);
    check('الملاحظة الإنجليزية تُحفظ', r.data.place.noteEn === 'Test note');
    r = await req('GET', `/api/places/${id}`, null, { auth: false });
    check('الزائر يرى الحالة الجديدة فوراً', r.data.place.status === 'closed' && r.data.place.note === 'اختبار');
    r = await req('PATCH', `/api/admin/places/${id}/status`, { status: 'bogus', crowd: 'quiet' });
    check('رفض حالة غير صالحة', r.status === 400);
    r = await req('GET', '/api/admin/stats');
    check('إحصائيات الإقبال', r.status === 200 && r.data.kpis.viewsToday === 1 && r.data.kpis.goingToday === 1 && r.data.series.length === 7);
    check('زوار الموقع: زائران فريدان وثلاث مشاهدات', r.data.kpis.visitorsToday === 2 && r.data.kpis.pageviewsToday === 3 && r.data.kpis.visitors7 === 2);

    console.log('\nالبيانات والتصدير');
    r = await req('GET', '/api/admin/data');
    check('ملخص الملفات', r.status === 200 && r.data.files.length === 5 && r.data.site.length === 1 && r.data.perPlace.length >= 1);
    r = await req('GET', '/api/admin/raw/users');
    check('ملف المستخدمين لا يُعرض', r.status === 404);
    r = await req('GET', '/api/admin/raw/visits');
    check('عرض الملف الخام visits', r.status === 200 && r.data.site);
    for (const name of ['visits', 'site', 'reviews', 'places']) {
      const res = await fetch(BASE + `/api/admin/export/${name}.csv`, { headers: { Cookie: cookie } });
      const buf = Buffer.from(await res.arrayBuffer());
      const hasBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
      check(`تصدير ${name}.csv`, res.status === 200 && (res.headers.get('content-type') || '').startsWith('text/csv') && hasBom && buf.toString('utf8').split('\r\n').length > 2);
    }
    r = await fetch(BASE + '/api/admin/export/site.csv');
    check('التصدير يتطلب دخولاً', r.status === 401);

    r = await req('POST', '/api/admin/places', {
      name: 'منتزه اختبار', type: 'منتزه', description: 'وصف', lat: '27.5', lng: '41.7', directions: 'خطوة 1\nخطوة 2', camping: true,
    });
    check('إضافة مكان', r.status === 201 && r.data.place.directions.length === 2);
    const newId = r.data.place.id;
    check('المكان الجديد approx=false', r.data.place.approx === false);
    r = await req('POST', '/api/admin/places', { name: 'x', type: 'خطأ', description: 'y', lat: 'abc', lng: 1 });
    check('رفض مكان ببيانات خاطئة', r.status === 400);
    r = await req('PUT', `/api/admin/places/${newId}`, { name: 'منتزه معدّل', type: 'منتزه', description: 'وصف', lat: 27.5, lng: 41.7 });
    check('تعديل مكان', r.status === 200 && r.data.place.name === 'منتزه معدّل');
    r = await req('PUT', `/api/admin/places/${newId}`, {
      name: 'منتزه معدّل', type: 'منتزه', description: 'وصف', lat: 27.5, lng: 41.7,
      en: { name: 'Edited park', description: 'Desc', directions: 'Step 1\nStep 2', tips: 'Tip' },
    });
    check('حفظ النسخة الإنجليزية للمكان', r.status === 200 && r.data.place.en.name === 'Edited park' && r.data.place.en.directions.length === 2);
    r = await req('GET', `/api/places/${newId}`, null, { auth: false });
    check('الزائر يستلم الحقول الإنجليزية', r.data.place.en.description === 'Desc');
    const aja = (await req('GET', '/api/places/aja-mountain', null, { auth: false })).data.place;
    r = await req('PUT', '/api/admin/places/aja-mountain', {
      name: aja.name, type: aja.type, description: aja.description, lat: aja.lat, lng: aja.lng, en: { name: 'Aja X', description: 'D' },
    });
    check('تعديل النص بدون تغيير الإحداثيات يُبقي البحث بالاسم (approx)', r.data.place.approx === true && r.data.place.sample === false);
    r = await req('PUT', '/api/admin/places/aja-mountain', {
      name: aja.name, type: aja.type, description: aja.description, lat: 27.44, lng: 41.58, en: { name: 'Aja X', description: 'D' },
    });
    check('تغيير الإحداثيات يعتمدها (approx=false)', r.data.place.approx === false);
    r = await req('GET', '/api/admin/reviews');
    check('قائمة التقييمات للإدارة', r.status === 200 && r.data.length >= 2);
    const rid = r.data[0].id;
    r = await req('DELETE', `/api/admin/reviews/${rid}`);
    check('حذف تقييم', r.status === 200);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
    r = await req('POST', `/api/admin/places/${newId}/image`, { data: 'data:image/png;base64,' + png.toString('base64') });
    check('رفع صورة PNG', r.status === 200 && /^[0-9a-f]{16}\.png$/.test(r.data.place.image));
    const img1 = r.data.place.image;
    let ir = await fetch(`${BASE}/uploads/${img1}`);
    check('الصورة تُقدَّم بنوعها الصحيح وCORP', ir.status === 200 && ir.headers.get('content-type') === 'image/png' && ir.headers.get('cross-origin-resource-policy') === 'cross-origin');
    r = await req('POST', `/api/admin/places/${newId}/image`, { data: Buffer.from('<script>alert(1)</script>').toString('base64') });
    check('يرفض ملفاً ليس صورة (400)', r.status === 400);
    r = await req('POST', `/api/admin/places/${newId}/image`, { data: Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]).toString('base64') });
    check('يرفض صورة أكبر من 5MB (413)', r.status === 413);
    r = await req('POST', `/api/admin/places/${newId}/image`, { data: 'data:image/png;base64,' + png.toString('base64') });
    ir = await fetch(`${BASE}/uploads/${img1}`);
    check('استبدال الصورة يحذف القديمة', r.status === 200 && r.data.place.image !== img1 && (await new Promise((z) => setTimeout(z, 200)), (await fetch(`${BASE}/uploads/${img1}`)).status === 404));
    ir = await fetch(`${BASE}/uploads/..%2Fplaces.json`);
    check('لا يمكن قراءة ملفات خارج uploads', ir.status === 404);
    r = await req('PUT', `/api/admin/places/${newId}`, { ...(await req('GET', `/api/places/${newId}`)).data.place, name: 'اسم جديد للصورة' });
    check('تعديل المكان لا يمسح الصورة', r.status === 200 && !!r.data.place.image);
    r = await req('DELETE', `/api/admin/places/${newId}/image`);
    check('حذف الصورة', r.status === 200 && !r.data.place.image);
    await req('POST', `/api/admin/places/${newId}/image`, { data: png.toString('base64') });
    r = await req('POST', '/api/admin/places/nope/image', { data: png.toString('base64') });
    check('مكان غير موجود (404)', r.status === 404);
    r = await req('DELETE', `/api/admin/places/${newId}`);
    check('حذف مكان', r.status === 200);

    r = await req('POST', '/api/admin/users', { username: 'staff1', name: 'موظف', password: 'password123', role: 'staff' });
    check('إضافة موظف', r.status === 201);
    const staffId = r.data.user.id;
    r = await req('POST', '/api/auth/password', { current: 'Hail@2026', next: 'NewPass#2026' });
    check('تغيير كلمة المرور', r.status === 200 && r.data.user.mustChange === false);

    cookie = '';
    r = await req('POST', '/api/auth/login', { username: 'staff1', password: 'password123' });
    check('دخول الموظف', r.status === 200);
    r = await req('POST', '/api/admin/places', { name: 'x', type: 'منتزه', description: 'y', lat: 1, lng: 1 });
    check('الموظف لا يضيف أماكن (403)', r.status === 403);
    r = await req('GET', '/api/admin/users');
    check('الموظف لا يرى المستخدمين (403)', r.status === 403);
    r = await req('GET', '/api/admin/export/places.csv');
    check('الموظف لا يصدّر البيانات (403)', r.status === 403);
    r = await req('PATCH', `/api/admin/places/${id}/status`, { status: 'open', crowd: 'quiet', note: '' });
    check('الموظف يحدّث الحالة', r.status === 200);
    await req('POST', '/api/auth/logout');
    r = await req('GET', '/api/auth/me');
    check('تسجيل الخروج', r.status === 200 && r.data.user === null);

    cookie = '';
    await req('POST', '/api/auth/login', { username: 'admin', password: 'NewPass#2026' });
    r = await req('DELETE', `/api/admin/users/${staffId}`);
    check('حذف موظف', r.status === 200);

    console.log('\nتقييد المحاولات');
    cookie = '';
    let last = 0;
    for (let i = 0; i < 6; i++) last = (await req('POST', '/api/auth/login', { username: 'admin', password: 'bad' }, { auth: false })).status;
    check('حظر مؤقت بعد محاولات فاشلة (429)', last === 429);

    console.log('\nالباك مستقل + CORS');
    r = await fetch(BASE + '/api/health');
    check('فحص الصحة /api/health', r.status === 200 && (await r.json()).ok === true);
    r = await fetch(BASE + '/');
    check('الجذر يرجع JSON وليس صفحة', r.status === 200 && (r.headers.get('content-type') || '').includes('json'));
    r = await fetch(BASE + '/index.html');
    check('الباك لا يقدّم ملفات الواجهة', r.status === 404);
    for (const origin of ['http://localhost:8080', 'http://127.0.0.1:5500']) {
      r = await fetch(BASE + '/api/places/x/reviews', { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
      check(`preflight مسموح من ${origin}`, r.status === 204 && r.headers.get('access-control-allow-origin') === origin && r.headers.get('access-control-allow-credentials') === 'true');
    }
    r = await fetch(BASE + '/api/places/x/reviews', { method: 'OPTIONS', headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' } });
    check('preflight مرفوض من أصل غريب', r.status === 403 && !r.headers.get('access-control-allow-origin'));
    r = await fetch(BASE + '/api/places', { headers: { Origin: 'http://localhost:8080' } });
    check('GET من الواجهة يحمل ترويسة CORS', r.headers.get('access-control-allow-origin') === 'http://localhost:8080');
    r = await fetch(BASE + '/api/places', { headers: { Origin: 'http://evil.example' } });
    check('أصل غريب لا يحصل على ترويسة CORS', !r.headers.get('access-control-allow-origin'));
  } finally {
    mock.close();
    child.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  console.log(`\nالنتيجة: نجح ${passed} · فشل ${failed}\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
