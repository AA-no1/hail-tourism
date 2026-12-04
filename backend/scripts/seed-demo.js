'use strict';
const store = require('../lib/store');
const seedPlaces = require('../data/seed-places.json');

const places = store.load('places', seedPlaces);
const visits = store.load('visits', { days: {} });
const reviews = store.load('reviews', []);

const dayKey = (t) => new Date(t + 3 * 3600 * 1000).toISOString().slice(0, 10);
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;

for (let i = 6; i >= 0; i--) {
  const d = dayKey(Date.now() - i * 86400000);
  visits.days[d] = visits.days[d] || {};
  for (const p of places) {
    const views = rnd(5, 90);
    visits.days[d][p.id] = { views, going: Math.floor(views * (rnd(8, 30) / 100)) };
  }
}

visits.site = visits.site || {};
for (let i = 6; i >= 0; i--) {
  const day = dayKey(Date.now() - i * 86400000);
  const visitors = rnd(40, 220);
  visits.site[day] = { visitors, pageviews: visitors * rnd(2, 5) };
}

const samples = [
  [5, 'سلطان', 'مكان رائع والطريق واضح، يستاهل الزيارة.'],
  [4, 'منيرة', 'جميل لكن كان فيه زحمة وقت العصر، الأفضل الصباح.'],
  [5, 'عبدالله', 'التخييم ممتاز والجو بارد وهادئ.'],
  [3, 'زائر', 'المكان حلو بس المواقف قليلة.'],
];
if (!reviews.some((r) => r.id.startsWith('r_demo'))) {
  samples.forEach(([rating, name, comment], i) => {
    reviews.push({
      id: 'r_demo' + i,
      placeId: places[i % places.length].id,
      name,
      rating,
      comment: comment + ' (تقييم تجريبي)',
      createdAt: new Date(Date.now() - (i + 1) * 3600 * 1000 * 5).toISOString(),
    });
  });
}

store.save('visits');
store.save('reviews');
console.log('تمت إضافة بيانات تجريبية ✅  أعد تشغيل الخادم ثم افتح لوحة التحكم.');
