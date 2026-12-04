'use strict';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const API_BASE = ((window.HAIL_CONFIG && window.HAIL_CONFIG.API_BASE) || '').replace(/\/$/, '');
const apiUrl = (path) => API_BASE + path;
const imageUrl = (p) => (p && p.image ? apiUrl('/uploads/' + encodeURIComponent(p.image)) : '');

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(apiUrl(path), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
  }
  if (!res.ok) {
    const err = new Error(trServer(data && data.error) || t('errGeneric'));
    err.status = res.status;
    throw err;
  }
  return data;
}

const I18N = {
  ar: {
    langBtn: 'English',
    errGeneric: 'حدث خطأ غير متوقع',
    brandName: 'وجهتك في حائل',
    brandSub: 'معلومات محدّثة من أمانة منطقة حائل',
    navPlaces: 'الأماكن',
    navStaff: 'دخول الموظفين',
    trToEn: '🌐 ترجمة إلى الإنجليزية',
    trToAr: '🌐 ترجمة إلى العربية',
    trShowOrig: 'عرض النص الأصلي',
    trShowTr: 'عرض الترجمة',
    trNote: 'ترجمة آلية',
    trBusy: 'جارٍ الترجمة...',
    metaDesc: 'اعرف حالة الأماكن السياحية في حائل قبل الخروج: هل هي متاحة؟ مزدحمة؟ وكيف تصل إليها؟',
    vLogin: 'تسجيل الدخول',
    vRegister: 'حساب جديد',
    vLogout: 'خروج',
    vName: 'الاسم',
    vEmail: 'البريد الإلكتروني',
    vPassword: 'كلمة المرور (8 أحرف على الأقل)',
    vClose: 'إغلاق',
    vToRegister: 'ما عندك حساب؟ أنشئ حساباً',
    vToLogin: 'عندك حساب؟ سجّل دخولك',
    vWhy: 'سجّل دخولك لتقييم الأماكن وحفظ مفضلتك وتسجيل «أنوي الزيارة اليوم».',
    vNeedLoginReview: 'سجّل دخولك لتكتب تقييمك.',
    vPostingAs: 'سيُنشر تقييمك باسم {name}',
    favAdd: '🤍 أضف للمفضلة',
    favOn: '❤ في مفضلتي',
    fFav: '❤ مفضلتي',
    favAria: 'المفضلة',
    navAria: 'التنقل الرئيسي',

    titleIndex: 'وجهتك في حائل | دليل الأماكن السياحية',
    titlePlace: '{name} | وجهتك في حائل',
    titlePlaceDefault: 'تفاصيل المكان | وجهتك في حائل',
    heroBadge: 'أمانة منطقة حائل',
    heroTitle: 'اعرف قبل ما تطلع من البيت',
    heroText: 'حالة الأماكن السياحية في حائل لحظة بلحظة: متاحة أو مزدحمة، طريقة الوصول، وهل تناسب التخييم أو تحتاج دفع رباعي.',
    searchPh: 'ابحث عن مكان... مثال: جبل، قلعة، تخييم',
    searchAria: 'ابحث عن مكان',
    typeAria: 'نوع المكان',
    allTypes: 'كل الأنواع',
    chipsAria: 'تصفية سريعة',
    fSuitable: '✅ مناسب الآن',
    fCamping: '⛺ يصلح للتخييم',
    fFamily: '👨‍👩‍👧 مناسب للعائلات',
    fNo4x4: '🚗 بدون دفع رباعي',
    count: '{n} من {m} أماكن',
    emptyTitle: 'ما لقينا أماكن مطابقة',
    emptyText: 'جرّب تغيير البحث أو إلغاء بعض الفلاتر.',
    loadFail: 'تعذّر تحميل الأماكن: {msg}',
    liveSuitable: '✅ {n} من {m} أماكن مناسبة للزيارة الآن',
    liveCrowded: '👥 {n} مزدحمة حالياً',
    liveClosed: '⛔ {n} مغلقة',

    tagCamping: '⛺ تخييم',
    tag4x4: '🚙 يحتاج دفع رباعي',
    tagFamily: '👨‍👩‍👧 عائلات',
    tagFree: 'دخول مجاني',
    goingChip: '👥 {n} اليوم',
    goingChipTitle: 'ينوون الزيارة اليوم',
    updated: 'آخر تحديث {when}',

    back: '→ كل الأماكن',
    verdictClosed: 'المكان مغلق حالياً',
    verdictCaution: 'متاح لكن يُنصح بالحذر',
    verdictCrowded: 'متاح لكنه مزدحم الآن',
    verdictOk: 'مناسب للزيارة الآن',
    muniNote: 'ملاحظة من الأمانة:',
    stale: '⚠ هذه الحالة لم تُحدَّث منذ أكثر من 24 ساعة · ',
    updatedBy: 'آخر تحديث {when} بواسطة {who}',
    about: 'نبذة',
    directions: 'طريقة الوصول',
    noDirections: 'لم تُضف تفاصيل الوصول بعد.',
    mapsBtn: '🧭 افتح في خرائط قوقل',
    copyCoords: '📋 نسخ الإحداثيات',
    copied: '✔ تم النسخ',
    facilities: 'الخدمات المتوفرة',
    tips: 'نصائح قبل الزيارة',
    factHours: 'أوقات الزيارة',
    factSeason: 'أفضل موسم',
    factRoad: 'نوع الطريق',
    fact4x4: 'دفع رباعي',
    factCamping: 'التخييم',
    factFamily: 'العائلات',
    factFee: 'رسوم الدخول',
    factGoing: 'ينوون الزيارة اليوم',
    notSpecified: 'غير محددة',
    allYear: 'طوال العام',
    required: 'مطلوب',
    notRequired: 'غير مطلوب',
    suitable: 'مناسب',
    notDesignated: 'غير مخصص',
    notSuitable: 'غير مناسب',
    free: 'مجاني',
    paid: 'برسوم',
    peopleN: '{n} شخص',

    planTitle: 'خطتك اليوم؟',
    planHint: 'إذا نويت الزيارة اليوم اضغط الزر، وهذا يساعد الآخرين على معرفة مدى الإقبال.',
    goingBtn: '👥 أنوي الزيارة اليوم',
    goingDone: '✔ تم تسجيل نيتك بالزيارة اليوم',

    reviewsTitle: 'تقييمات الزوار',
    noReviews: 'لا توجد تقييمات بعد، كن أول من يقيّم.',
    reviewsCount: '({n} تقييم)',
    noRatings: 'لا تقييمات بعد',
    shareTitle: 'شاركنا تجربتك',
    ratingLbl: 'التقييم',
    ratingAria: '{n} من 5',
    nameOpt: 'الاسم (اختياري)',
    commentLbl: 'تعليقك',
    commentPh: 'كيف كانت الزيارة؟ الطريق؟ الازدحام؟',
    sendReview: 'إرسال التقييم',
    pickStars: 'اختر عدد النجوم أولاً',
    thanks: 'شكراً لك! تم نشر تقييمك.',
    noPlaceId: 'لم يتم تحديد المكان',
    notFound: 'المكان غير موجود',
    loadError: 'تعذّر التحميل',
    loading: 'جارٍ التحميل...',
    backHome: 'العودة للرئيسية',
    visitor: 'زائر',

    'status.open': 'متاح',
    'status.caution': 'يُنصح بالحذر',
    'status.closed': 'مغلق',
    crowdTitle: 'مستوى الازدحام: {label}',
    'crowd.quiet': 'هادئ',
    'crowd.moderate': 'متوسط',
    'crowd.crowded': 'مزدحم',

    ago: 'قبل {x}',
    now: 'الآن',
    minutes: ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'],
    hours: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
    days: ['يوم', 'يومين', 'أيام', 'يوماً'],
  },

  en: {
    langBtn: 'العربية',
    errGeneric: 'Something went wrong',
    brandName: 'Your Destination in Hail',
    brandSub: 'Live information from Hail Region Municipality',
    navPlaces: 'Places',
    navStaff: 'Staff login',
    trToEn: '🌐 Translate to English',
    trToAr: '🌐 Translate to Arabic',
    trShowOrig: 'Show original',
    trShowTr: 'Show translation',
    trNote: 'Machine translation',
    trBusy: 'Translating...',
    metaDesc: 'Check the live status of tourist places in Hail before you go: is it open, is it crowded, and how do you get there?',
    vLogin: 'Log in',
    vRegister: 'Sign up',
    vLogout: 'Log out',
    vName: 'Name',
    vEmail: 'Email',
    vPassword: 'Password (at least 8 characters)',
    vClose: 'Close',
    vToRegister: "No account? Create one",
    vToLogin: 'Already have an account? Log in',
    vWhy: 'Log in to review places, save your favorites, and mark “I plan to visit today”.',
    vNeedLoginReview: 'Log in to write a review.',
    vPostingAs: 'Your review will be posted as {name}',
    favAdd: '🤍 Add to favorites',
    favOn: '❤ In my favorites',
    fFav: '❤ My favorites',
    favAria: 'Favorite',
    navAria: 'Main navigation',

    titleIndex: 'Your Destination in Hail | Tourist places guide',
    titlePlace: '{name} | Your Destination in Hail',
    titlePlaceDefault: 'Place details | Your Destination in Hail',
    heroBadge: 'Hail Region Municipality',
    heroTitle: 'Know before you leave home',
    heroText: 'The live status of tourist places in Hail: open or crowded, how to get there, and whether they suit camping or need a 4x4.',
    searchPh: 'Search for a place… e.g. mountain, fort, camping',
    searchAria: 'Search for a place',
    typeAria: 'Place type',
    allTypes: 'All types',
    chipsAria: 'Quick filters',
    fSuitable: '✅ Good to visit now',
    fCamping: '⛺ Camping',
    fFamily: '👨‍👩‍👧 Family-friendly',
    fNo4x4: '🚗 No 4x4 needed',
    count: 'Showing {n} of {m} places',
    emptyTitle: 'No matching places found',
    emptyText: 'Try changing your search or clearing some filters.',
    loadFail: 'Could not load places: {msg}',
    liveSuitable: '✅ {n} of {m} places are good to visit now',
    liveCrowded: '👥 {n} currently crowded',
    liveClosed: '⛔ {n} closed',

    tagCamping: '⛺ Camping',
    tag4x4: '🚙 Needs 4x4',
    tagFamily: '👨‍👩‍👧 Families',
    tagFree: 'Free entry',
    goingChip: '👥 {n} today',
    goingChipTitle: 'Planning to visit today',
    updated: 'Updated {when}',

    back: '← All places',
    verdictClosed: 'This place is currently closed',
    verdictCaution: 'Open, but use caution',
    verdictCrowded: 'Open, but crowded right now',
    verdictOk: 'Good to visit now',
    muniNote: 'Note from the Municipality:',
    stale: '⚠ This status has not been updated for over 24 hours · ',
    updatedBy: 'Updated {when} by {who}',
    about: 'About',
    directions: 'How to get there',
    noDirections: 'Directions have not been added yet.',
    mapsBtn: '🧭 Open in Google Maps',
    copyCoords: '📋 Copy coordinates',
    copied: '✔ Copied',
    facilities: 'Facilities',
    tips: 'Tips before you go',
    factHours: 'Visiting hours',
    factSeason: 'Best season',
    factRoad: 'Road type',
    fact4x4: '4x4',
    factCamping: 'Camping',
    factFamily: 'Families',
    factFee: 'Entry fee',
    factGoing: 'Planning to visit today',
    notSpecified: 'Not specified',
    allYear: 'Year-round',
    required: 'Required',
    notRequired: 'Not required',
    suitable: 'Suitable',
    notDesignated: 'Not designated',
    notSuitable: 'Not suitable',
    free: 'Free',
    paid: 'Paid',
    peopleN: '{n} people',

    planTitle: 'Going today?',
    planHint: 'If you plan to visit today, tap the button. It helps others see how busy the place may be.',
    goingBtn: '👥 I plan to visit today',
    goingDone: '✔ Your plan to visit today is recorded',

    reviewsTitle: 'Visitor reviews',
    noReviews: 'No reviews yet. Be the first to review.',
    reviewsCount: '({n} reviews)',
    noRatings: 'No ratings yet',
    shareTitle: 'Share your experience',
    ratingLbl: 'Rating',
    ratingAria: '{n} out of 5',
    nameOpt: 'Name (optional)',
    commentLbl: 'Your comment',
    commentPh: 'How was the visit? The road? The crowds?',
    sendReview: 'Submit review',
    pickStars: 'Please choose a star rating first',
    thanks: 'Thank you! Your review has been published.',
    noPlaceId: 'No place selected',
    notFound: 'Place not found',
    loadError: 'Could not load',
    loading: 'Loading…',
    backHome: 'Back to home',
    visitor: 'Visitor',

    'status.open': 'Open',
    'status.caution': 'Use caution',
    'status.closed': 'Closed',
    crowdTitle: 'Crowd level: {label}',
    'crowd.quiet': 'Quiet',
    'crowd.moderate': 'Moderate',
    'crowd.crowded': 'Crowded',

    ago: '{x} ago',
    now: 'Just now',
    minutes: ['1 minute', '2 minutes', 'minutes', 'minutes'],
    hours: ['1 hour', '2 hours', 'hours', 'hours'],
    days: ['1 day', '2 days', 'days', 'days'],

    'type.جبل': 'Mountain',
    'type.منتزه': 'Park',
    'type.معلم تاريخي': 'Historic landmark',
    'type.موقع أثري': 'Archaeological site',
    'type.موقع طبيعي': 'Natural site',
    'type.متحف': 'Museum',
    'type.وجهة ترفيهية': 'Entertainment',
    'road.مسفلت': 'Paved',
    'road.مختلط': 'Mixed',
    'road.ترابي': 'Dirt',
    'road.وعر': 'Rough terrain',
  },
};

const SERVER_ERR_EN = {
  'تعذّرت الترجمة الآن، حاول لاحقاً': 'Translation is unavailable right now. Please try again later',
  'وصلت للحد الأقصى من الترجمات، حاول لاحقاً': 'You have reached the translation limit. Try again later',
  'الاسم مطلوب (حرفان على الأقل)': 'Name is required (at least 2 characters)',
  'البريد الإلكتروني غير صحيح': 'Invalid email address',
  'هذا البريد مسجّل مسبقاً': 'This email is already registered',
  'البريد الإلكتروني أو كلمة المرور غير صحيحة': 'Incorrect email or password',
  'سجّل دخولك أولاً': 'Please log in first',
  'قيّمت هذا المكان من قبل': 'You have already reviewed this place',
  'لم تصل صورة': 'No image received',
  'حجم الصورة أكبر من 5 ميغا': 'The image is larger than 5 MB',
  'الصورة يجب أن تكون JPG أو PNG أو WebP': 'The image must be JPG, PNG or WebP',
  'اختر تقييماً من 1 إلى 5': 'Please choose a rating from 1 to 5',
  'اسم المستخدم أو كلمة المرور غير صحيحة': 'Incorrect username or password',
  'اسم المستخدم مستخدم مسبقاً': 'That username is already taken',
  'اسم المستخدم: 3-30 حرفاً إنجليزياً أو أرقاماً': 'Username must be 3–30 English letters or digits',
  'اسم الموظف مطلوب': 'Staff name is required',
  'اكتب تعليقاً قصيراً (3 أحرف على الأقل)': 'Please write a short comment (at least 3 characters)',
  'التقييم غير موجود': 'Review not found',
  'الحالة غير صحيحة': 'Invalid status',
  'المستخدم غير موجود': 'User not found',
  'المكان غير موجود': 'Place not found',
  'حجم الطلب كبير جداً': 'The request is too large',
  'صيغة الطلب غير صحيحة': 'Malformed request',
  'طلب غير مسموح': 'Request not allowed',
  'غير موجود': 'Not found',
  'كلمة المرور الجديدة يجب ألا تقل عن 8 أحرف': 'The new password must be at least 8 characters',
  'كلمة المرور الجديدة يجب أن تختلف عن الحالية': 'The new password must differ from the current one',
  'كلمة المرور الحالية غير صحيحة': 'The current password is incorrect',
  'كلمة المرور يجب ألا تقل عن 8 أحرف': 'The password must be at least 8 characters',
  'لا تملك صلاحية لهذا الإجراء': 'You do not have permission for this action',
  'لا يمكنك حذف حسابك الحالي': 'You cannot delete your own account',
  'محاولات كثيرة، حاول بعد 15 دقيقة': 'Too many attempts. Try again in 15 minutes',
  'مستوى الازدحام غير صحيح': 'Invalid crowd level',
  'نوع المحتوى غير مدعوم': 'Unsupported content type',
  'وصلت للحد الأقصى من التقييمات، حاول لاحقاً': 'You have reached the review limit. Try again later',
  'يجب تسجيل الدخول': 'Please log in',
  'حدث خطأ في الخادم': 'Server error',
  'طلب غير صحيح': 'Bad request',
  'اسم المكان مطلوب': 'Place name is required',
  'نوع المكان غير صحيح': 'Invalid place type',
  'الوصف مطلوب': 'Description is required',
  'الإحداثيات غير صحيحة': 'Invalid coordinates',
};
function trServer(msg) {
  if (lang !== 'en' || !msg) return msg;
  if (SERVER_ERR_EN[msg]) return SERVER_ERR_EN[msg];
  return msg.split('، ').map((m) => SERVER_ERR_EN[m] || m).join(', ');
}
const ACTIVITY_EN = {
  'تمت إضافة المكان': 'Place added',
  'تم تعديل بيانات المكان': 'Place details edited',
  'تم حذف المكان': 'Place deleted',
  'تم تغيير صورة المكان': 'Place photo changed',
  'تم حذف صورة المكان': 'Place photo removed',
  'متاح': 'Open', 'يُنصح بالحذر': 'Use caution', 'مغلق': 'Closed',
  'هادئ': 'Quiet', 'متوسط': 'Moderate', 'مزدحم': 'Crowded',
};
const trActivity = (text) => (lang === 'en' ? String(text).split(' · ').map((x) => ACTIVITY_EN[x] || x).join(' · ') : text);
const trName = (name) => (lang === 'en' && name === 'مدير النظام' ? 'System Admin' : name);

let lang = 'ar';
try {
  lang = document.documentElement.dataset.forceLang || localStorage.getItem('hail_lang') || 'ar';
} catch {
  lang = document.documentElement.dataset.forceLang || 'ar';
}
if (lang !== 'ar' && lang !== 'en') lang = 'ar';

function t(key, vars) {
  let s = I18N[lang] && I18N[lang][key];
  if (s === undefined) s = I18N.ar[key];
  if (s === undefined) s = key.includes('.') ? key.slice(key.indexOf('.') + 1) : key;
  if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}
const isEn = () => lang === 'en';

function L(p, field) {
  if (lang === 'en' && p.en) {
    const v = p.en[field];
    if (Array.isArray(v) ? v.length : v) return v;
  }
  return p[field];
}
const noteOf = (p) => (lang === 'en' && p.noteEn ? p.noteEn : p.note);
const hasEnglish = (p) => !!(p.en && p.en.description && p.en.name);

const langListeners = [];
function onLang(fn) {
  langListeners.push(fn);
}

function applyStatic() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $$('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  $$('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  $$('.lang-btn').forEach((b) => (b.textContent = t('langBtn')));
  const md = $('meta[name=description]');
  if (md) md.content = t('metaDesc');
}

function setLang(next) {
  lang = next;
  try {
    localStorage.setItem('hail_lang', next);
  } catch {
  }
  applyStatic();
  langListeners.forEach((fn) => fn());
}

applyStatic();
$$('.lang-btn').forEach((b) => b.addEventListener('click', () => setLang(lang === 'ar' ? 'en' : 'ar')));

const STATUS = { open: { cls: 'ok' }, caution: { cls: 'warn' }, closed: { cls: 'bad' } };
const CROWD = { quiet: { level: 1 }, moderate: { level: 2 }, crowded: { level: 3 } };
const TYPE_META = {
  'جبل': { icon: '⛰️', cls: 'mount' },
  'منتزه': { icon: '🌳', cls: 'park' },
  'معلم تاريخي': { icon: '🏰', cls: 'history' },
  'موقع أثري': { icon: '🗿', cls: 'archeo' },
  'موقع طبيعي': { icon: '🏜️', cls: 'nature' },
  'متحف': { icon: '🏛️', cls: 'history' },
  'وجهة ترفيهية': { icon: '🎡', cls: 'fun' },
};
const typeMeta = (type) => TYPE_META[type] || { icon: '📍', cls: 'nature' };
const typeLabel = (type) => t('type.' + type);
const roadLabel = (road) => t('road.' + road);

const statusPill = (status) => {
  const s = STATUS[status] || STATUS.open;
  return `<span class="pill ${s.cls}">${esc(t('status.' + (STATUS[status] ? status : 'open')))}</span>`;
};

const crowdMeter = (crowd) => {
  const key = CROWD[crowd] ? crowd : 'quiet';
  const level = CROWD[key].level;
  const label = t('crowd.' + key);
  const bars = [1, 2, 3].map((i) => `<i class="${i <= level ? 'on l' + level : ''}"></i>`).join('');
  return `<span class="crowd" title="${esc(t('crowdTitle', { label }))}"><span class="crowd-bars" aria-hidden="true">${bars}</span>${esc(label)}</span>`;
};

const starsHtml = (avg) => {
  if (avg == null) return `<span class="stars off">${esc(t('noRatings'))}</span>`;
  const full = Math.round(avg);
  return `<span class="stars" title="${avg} / 5">${'★'.repeat(full)}<span class="off">${'★'.repeat(5 - full)}</span></span>`;
};

function plural(n, key) {
  const forms = t(key);
  if (lang === 'en') return n === 1 ? forms[0] : n === 2 ? forms[1] : `${n} ${forms[2]}`;
  if (n === 1) return forms[0];
  if (n === 2) return forms[1];
  return `${n} ${n >= 3 && n <= 10 ? forms[2] : forms[3]}`;
}

function timeAgo(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return t('now');
  if (mins < 60) return t('ago', { x: plural(mins, 'minutes') });
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return t('ago', { x: plural(hrs, 'hours') });
  return t('ago', { x: plural(Math.round(hrs / 24), 'days') });
}

const isStale = (iso) => Date.now() - new Date(iso).getTime() > 24 * 3600 * 1000;

function clientId() {
  try {
    let id = localStorage.getItem('hail_cid');
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).slice(0, 36);
      localStorage.setItem('hail_cid', id);
    }
    return id;
  } catch {
    return '';
  }
}

const mapsUrl = (p) =>
  p.approx
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.mapsQuery || p.name + ' حائل')}`
    : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

function trackVisit() {
  fetch(apiUrl('/api/track'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cid: clientId() }),
  }).catch(() => {});
}

let visitor = null;
const authListeners = [];
const onAuth = (fn) => authListeners.push(fn);

function renderVisitorNav() {
  const nav = $('.site-header nav');
  if (!nav) return;
  $('#vNav')?.remove();
  const box = document.createElement('span');
  box.id = 'vNav';
  box.className = 'v-nav';
  box.innerHTML = visitor
    ? `<span class="v-name">${esc(visitor.name)}</span><button class="lang-btn" id="vOut" type="button">${esc(t('vLogout'))}</button>`
    : `<button class="lang-btn" id="vIn" type="button">${esc(t('vLogin'))}</button><button class="lang-btn" id="vReg" type="button">${esc(t('vRegister'))}</button>`;
  nav.insertBefore(box, $('.lang-btn', nav));
  $('#vIn')?.addEventListener('click', () => openAuth());
  $('#vReg')?.addEventListener('click', () => openAuth('register'));
  $('#vOut')?.addEventListener('click', async () => {
    try {
      await api('/api/visitor/logout', { method: 'POST', body: {} });
    } catch {
    }
    setVisitor(null);
  });
}

function setVisitor(v) {
  visitor = v;
  renderVisitorNav();
  authListeners.forEach((fn) => fn());
}

async function loadVisitor() {
  try {
    visitor = (await api('/api/visitor/me')).visitor;
  } catch {
    visitor = null;
  }
  renderVisitorNav();
}

let authDialog = null;
let authDone = null;

function buildAuthDialog() {
  authDialog = document.createElement('dialog');
  authDialog.className = 'auth-dialog';
  document.body.appendChild(authDialog);
  authDialog.addEventListener('close', () => {
    if (authDone) authDone(!!visitor);
    authDone = null;
  });
}

function openAuth(mode = 'login') {
  if (!authDialog) buildAuthDialog();
  const reg = mode === 'register';
  authDialog.innerHTML = `
    <form method="dialog" class="auth-form stack" novalidate>
      <h2>${esc(t(reg ? 'vRegister' : 'vLogin'))}</h2>
      <p class="hint">${esc(t('vWhy'))}</p>
      ${reg ? `<div><label class="f" for="aName">${esc(t('vName'))}</label><input id="aName" type="text" maxlength="40" autocomplete="name"></div>` : ''}
      <div><label class="f" for="aEmail">${esc(t('vEmail'))}</label><input id="aEmail" type="text" inputmode="email" dir="ltr" maxlength="120" autocomplete="email"></div>
      <div><label class="f" for="aPass">${esc(t('vPassword'))}</label><input id="aPass" type="password" dir="ltr" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>
      <div id="aMsg" hidden></div>
      <button class="btn" id="aGo" type="submit" value="go">${esc(t(reg ? 'vRegister' : 'vLogin'))}</button>
      <button class="btn secondary" id="aSwitch" type="button">${esc(t(reg ? 'vToLogin' : 'vToRegister'))}</button>
      <button class="link-btn" id="aClose" type="button">${esc(t('vClose'))}</button>
    </form>`;
  const msg = $('#aMsg', authDialog);
  $('#aSwitch', authDialog).addEventListener('click', () => openAuth(reg ? 'login' : 'register'));
  $('#aClose', authDialog).addEventListener('click', () => authDialog.close());
  $('form', authDialog).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#aGo', authDialog);
    btn.disabled = true;
    msg.hidden = true;
    try {
      const body = { email: $('#aEmail', authDialog).value, password: $('#aPass', authDialog).value };
      if (reg) body.name = $('#aName', authDialog).value;
      const r = await api(reg ? '/api/visitor/register' : '/api/visitor/login', { method: 'POST', body });
      setVisitor(r.visitor);
      authDialog.close();
    } catch (err) {
      msg.hidden = false;
      msg.className = 'msg err';
      msg.textContent = err.message;
      btn.disabled = false;
    }
  });
  if (!authDialog.open) authDialog.showModal();
  return new Promise((resolve) => {
    authDone = resolve;
  });
}

async function toggleFav(id) {
  if (!visitor && !(await openAuth())) return;
  try {
    const r = await api('/api/visitor/favorites/' + encodeURIComponent(id), { method: 'POST', body: {} });
    visitor.favorites = r.favorites;
    authListeners.forEach((fn) => fn());
  } catch {
  }
}

const isFav = (id) => !!(visitor && visitor.favorites.includes(id));
onLang(renderVisitorNav);
const visitorReady = loadVisitor();
