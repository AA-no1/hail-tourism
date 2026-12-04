'use strict';

let me = null;
let meta = null;
let places = [];
let editingId = null;
let pendingPhoto = null;
let currentTab = 'overview';

const show = (el, on) => (el.hidden = !on);
function setMsg(el, text, kind) {
  el.hidden = !text;
  el.className = 'msg ' + kind;
  el.textContent = text || '';
}
const opts = (keys, label, selected) =>
  keys.map((k) => `<option value="${esc(k)}" ${k === selected ? 'selected' : ''}>${esc(label(k))}</option>`).join('');
const STATUS_KEYS = ['open', 'caution', 'closed'];
const CROWD_KEYS = ['quiet', 'moderate', 'crowded'];
const placeName = (ar, en) => (isEn() && en ? en : ar);

function fillSelects() {
  if (!meta) return;
  const fillKeep = (el, keys, label) => {
    const cur = el.value;
    el.innerHTML = keys.map((k) => `<option value="${esc(k)}">${esc(label(k))}</option>`).join('');
    if (keys.includes(cur)) el.value = cur;
  };
  fillKeep($('#fType'), meta.types, typeLabel);
  fillKeep($('#fRoad'), meta.roads, roadLabel);
}
const whoLabel = () => `${trName(me.name)} (${t('role.' + me.role)})`;

async function boot() {
  applyStatic();
  document.title = t('a.title');
  try {
    meta = await api('/api/meta');
    me = (await api('/api/auth/me')).user;
    if (!me) return showLogin();
    enterApp();
  } catch (err) {
    showLogin();
  }
}

function showLogin() {
  show($('#app'), false);
  show($('#login'), true);
  $('#lgUser').focus();
}

async function enterApp() {
  show($('#login'), false);
  show($('#app'), true);
  $('#whoami').textContent = whoLabel();
  $$('[data-admin]').forEach((el) => show(el, me.role === 'admin'));
  fillSelects();
  switchTab(me.mustChange ? 'account' : 'overview');
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#lgMsg');
  setMsg(msg, '', '');
  try {
    if (!meta) meta = await api('/api/meta');
    me = (await api('/api/auth/login', { method: 'POST', body: { username: $('#lgUser').value, password: $('#lgPass').value } })).user;
    $('#lgPass').value = '';
    await enterApp();
  } catch (err) {
    setMsg(msg, err.message, 'err');
  }
});

$('#logoutBtn').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } finally {
    me = null;
    showLogin();
  }
});

async function call(path, options) {
  try {
    return await api(path, options);
  } catch (err) {
    if (err.status === 401) showLogin();
    throw err;
  }
}

const LOADERS = () => ({ overview: loadOverview, status: loadStatus, places: loadPlaces, reviews: loadReviews, data: loadData, account: loadUsers });
function switchTab(name) {
  document.body.classList.toggle('must-change', !!me.mustChange);
  if (me.mustChange && name !== 'account') {
    if (currentTab === 'account' || name !== 'overview') {
      setMsg($('#pwMsg'), t('a.lockedTab'), 'err');
      $('#pwCur').focus();
    }
    name = 'account';
  }
  currentTab = name;
  $$('.tab').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === name)));
  ['overview', 'status', 'places', 'reviews', 'data', 'account'].forEach((n) => show($('#tab-' + n), n === name));
  LOADERS()[name]();
}
$('#tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) switchTab(tab.dataset.tab);
});

onLang(() => {
  document.title = t('a.title');
  fillSelects();
  if (!me) return;
  $('#whoami').textContent = whoLabel();
  if (dlg.open) setDlgTitle(editingId ? $('#fName').value : null);
  LOADERS()[currentTab]();
});

async function loadPlaces_() {
  places = await call('/api/places');
  return places;
}

const dayLabel = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString(isEn() ? 'en-US' : 'ar-SA', { weekday: 'short' });

async function loadOverview() {
  const box = $('#tab-overview');
  try {
    const s = await call('/api/admin/stats');
    const k = s.kpis;
    const max = Math.max(1, ...s.series.map((d) => Math.max(d.views, d.going, d.visitors)));
    const h = (n) => Math.max(2, Math.round((n / max) * 140));

    box.innerHTML = `
    <div class="kpis">
      <div class="kpi"><small>${esc(t('a.kPlaces'))}</small><strong>${k.places}</strong></div>
      <div class="kpi"><small>${esc(t('a.kSuitable'))}</small><strong>${k.open}</strong><small>${esc(t('a.kCrowdedClosed', { c: k.crowded, x: k.closed }))}</small></div>
      <div class="kpi"><small>${esc(t('a.kVisitorsToday'))}</small><strong>${k.visitorsToday}</strong><small>${esc(t('a.kPageviews', { n: k.pageviewsToday }))}</small></div>
      <div class="kpi"><small>${esc(t('a.kVisitors7'))}</small><strong>${k.visitors7}</strong><small>${esc(t('a.kVisitors7Sub'))}</small></div>
      <div class="kpi"><small>${esc(t('a.kPlaceViewsToday'))}</small><strong>${k.viewsToday}</strong></div>
      <div class="kpi"><small>${esc(t('a.kGoing'))}</small><strong>${k.goingToday}</strong></div>
      <div class="kpi"><small>${esc(t('a.kViews7'))}</small><strong>${k.views7}</strong></div>
      <div class="kpi"><small>${esc(t('a.kReviews'))}</small><strong>${k.reviews}</strong><small>${esc(k.avgRating == null ? t('a.noAvg') : t('a.avg', { n: k.avgRating }))}</small></div>
    </div>
    <div class="two-col">
      <div>
        <div class="panel">
          <h2>${esc(t('a.trafficTitle'))}</h2>
          <div class="chart" role="img" aria-label="${esc(t('a.chartAria'))}">
            ${s.series
              .map(
                (d) => `<div class="col"><div class="bars">
                  <div class="bar s" style="height:${h(d.visitors)}px" title="${esc(t('a.tipVisitors', { n: d.visitors }))}"><span>${d.visitors}</span></div>
                  <div class="bar v" style="height:${h(d.views)}px" title="${esc(t('a.tipViews', { n: d.views }))}"><span>${d.views}</span></div>
                  <div class="bar g" style="height:${h(d.going)}px" title="${esc(t('a.tipGoing', { n: d.going }))}"><span>${d.going}</span></div>
                </div><div class="lbl">${esc(dayLabel(d.date))}</div></div>`
              )
              .join('')}
          </div>
          <div class="legend"><span><i style="background:#3f6aa6"></i>${esc(t('a.lgVisitors'))}</span><span><i style="background:var(--terra)"></i>${esc(t('a.lgViews'))}</span><span><i style="background:var(--ok)"></i>${esc(t('a.lgGoing'))}</span></div>
        </div>
        <div class="panel table-wrap">
          <h2>${esc(t('a.perPlaceTitle'))}</h2>
          <table>
            <thead><tr><th>${esc(t('a.thPlace'))}</th><th>${esc(t('a.thStatus'))}</th><th>${esc(t('a.thViewsToday'))}</th><th>${esc(t('a.thViews7'))}</th><th>${esc(t('a.thGoingToday'))}</th><th>${esc(t('a.thRating'))}</th></tr></thead>
            <tbody>${s.perPlace
              .slice()
              .sort((a, b) => b.views7 - a.views7)
              .map(
                (p) => `<tr><td>${esc(placeName(p.name, p.nameEn))}</td><td>${statusPill(p.status)}</td><td>${p.viewsToday}</td><td>${p.views7}</td><td>${p.goingToday}</td><td>${p.rating.avg == null ? '—' : p.rating.avg + ' (' + p.rating.count + ')'}</td></tr>`
              )
              .join('')}</tbody>
          </table>
        </div>
      </div>
      <div class="panel">
        <h2>${esc(t('a.recent'))}</h2>
        ${s.activity.length
          ? `<ul class="log">${s.activity.map((a) => `<li><strong>${esc(placeName(a.placeName, a.placeNameEn))}</strong> — ${esc(trActivity(a.text))}<small>${esc(trName(a.by))} · ${esc(timeAgo(a.at))}</small></li>`).join('')}</ul>`
          : `<p class="hint">${esc(t('a.noUpdates'))}</p>`}
      </div>
    </div>`;
  } catch (err) {
    box.innerHTML = `<p class="msg err">${esc(err.message)}</p>`;
  }
}

async function loadStatus() {
  const tbl = $('#statusTable');
  try {
    await loadPlaces_();
    tbl.innerHTML = `<thead><tr><th>${esc(t('a.thPlace'))}</th><th>${esc(t('a.thStatus'))}</th><th>${esc(t('a.thCrowd'))}</th><th>${esc(t('a.thNote'))}</th><th>${esc(t('a.thUpdated'))}</th><th></th></tr></thead>
    <tbody>${places
      .map((p) => {
        const stale = isStale(p.statusUpdatedAt);
        return `<tr data-id="${esc(p.id)}">
          <td><strong>${esc(L(p, 'name'))}</strong></td>
          <td><select class="s-status" aria-label="${esc(t('a.thStatus'))}">${opts(STATUS_KEYS, (k) => t('status.' + k), p.status)}</select></td>
          <td><select class="s-crowd" aria-label="${esc(t('a.thCrowd'))}">${opts(CROWD_KEYS, (k) => t('crowd.' + k), p.crowd)}</select></td>
          <td><input class="note s-note" type="text" maxlength="300" value="${esc(p.note)}" placeholder="${esc(t('a.noteArPh'))}" aria-label="${esc(t('a.ariaNote'))}"><input class="note s-noteen" type="text" maxlength="300" dir="ltr" value="${esc(p.noteEn || '')}" placeholder="${esc(t('a.noteEnPh'))}" aria-label="${esc(t('a.ariaNoteEn'))}" style="margin-top:.3rem"></td>
          <td><span class="updated ${stale ? 'stale' : ''}">${stale ? '⚠ ' : ''}${esc(timeAgo(p.statusUpdatedAt))}${p.statusUpdatedBy === 'بيانات أولية' ? '' : '<br>' + esc(trName(p.statusUpdatedBy))}</span></td>
          <td><button class="btn small s-save" type="button">${esc(t('a.save'))}</button></td>
        </tr>`;
      })
      .join('')}</tbody>`;
  } catch (err) {
    tbl.innerHTML = `<tr><td class="msg err">${esc(err.message)}</td></tr>`;
  }
}

$('#statusTable').addEventListener('click', async (e) => {
  const btn = e.target.closest('.s-save');
  if (!btn) return;
  const tr = btn.closest('tr');
  btn.disabled = true;
  try {
    await call(`/api/admin/places/${encodeURIComponent(tr.dataset.id)}/status`, {
      method: 'PATCH',
      body: { status: $('.s-status', tr).value, crowd: $('.s-crowd', tr).value, note: $('.s-note', tr).value, noteEn: $('.s-noteen', tr).value },
    });
    btn.textContent = t('a.done');
    setTimeout(loadStatus, 700);
  } catch (err) {
    btn.disabled = false;
    alert(err.message);
  }
});

async function loadPlaces() {
  const tbl = $('#placesTable');
  try {
    await loadPlaces_();
    tbl.innerHTML = `<thead><tr><th>${esc(t('a.thPlace'))}</th><th>${esc(t('a.thType'))}</th><th>${esc(t('a.thCoords'))}</th><th>${esc(t('a.thEnglish'))}</th><th></th></tr></thead>
    <tbody>${places
      .map(
        (p) => `<tr data-id="${esc(p.id)}">
        <td><strong>${esc(L(p, 'name'))}</strong><br><span class="updated">${esc(L(p, 'area'))}</span></td>
        <td>${esc(typeLabel(p.type))}</td>
        <td dir="ltr">${esc(p.lat)}, ${esc(p.lng)}</td>
        <td>${p.en && p.en.name && p.en.description ? `<span class="pill ok">${esc(t('a.available'))}</span>` : `<span class="pill warn">${esc(t('a.incomplete'))}</span>`}</td>
        <td style="white-space:nowrap"><button class="btn secondary small p-edit" type="button">${esc(t('a.edit'))}</button> <button class="btn danger small p-del" type="button">${esc(t('a.del'))}</button></td>
      </tr>`
      )
      .join('')}</tbody>`;
  } catch (err) {
    tbl.innerHTML = `<tr><td class="msg err">${esc(err.message)}</td></tr>`;
  }
}

const dlg = $('#placeDialog');
function setDlgTitle(name) {
  const el = $('#dlgTitle');
  el.innerHTML = name === null ? esc(t('a.dlgNew')) : esc(t('a.dlgEdit', { name: '\u0001' })).replace('\u0001', `<bdi>${esc(name)}</bdi>`);
}
function openPlace(p) {
  editingId = p ? p.id : null;
  setDlgTitle(p ? p.name : null);
  $('#fName').value = p?.name || '';
  $('#fType').value = p?.type || meta.types[0];
  $('#fArea').value = p?.area || '';
  $('#fDesc').value = p?.description || '';
  $('#fLat').value = p?.lat ?? '';
  $('#fLng').value = p?.lng ?? '';
  $('#fRoad').value = p?.road || meta.roads[0];
  $('#fHours').value = p?.hours || '';
  $('#fSeason').value = p?.bestSeason || '';
  $('#fCamping').checked = !!p?.camping;
  $('#f4x4').checked = !!p?.needs4x4;
  $('#fFamily').checked = p ? !!p.familyFriendly : true;
  $('#fFree').checked = p ? !!p.freeEntry : true;
  $('#fDirs').value = (p?.directions || []).join('\n');
  $('#fFac').value = (p?.facilities || []).join('\n');
  $('#fTips').value = (p?.tips || []).join('\n');
  const en = p?.en || {};
  $('#eName').value = en.name || '';
  $('#eArea').value = en.area || '';
  $('#eHours').value = en.hours || '';
  $('#eDesc').value = en.description || '';
  $('#eSeason').value = en.bestSeason || '';
  $('#eDirs').value = (en.directions || []).join('\n');
  $('#eFac').value = (en.facilities || []).join('\n');
  $('#eTips').value = (en.tips || []).join('\n');
  pendingPhoto = null;
  $('#photoFile').value = '';
  showPhoto(p ? imageUrl(p) : '');
  setMsg($('#fMsg'), '', '');
  dlg.showModal();
  $('#fName').focus();
}
function showPhoto(url) {
  $('#photoPrev').innerHTML = url ? `<img src="${esc(url)}" alt="">` : '';
  $('#photoDel').hidden = !url;
}
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('bad image')); };
    img.src = src;
  });
}
async function uploadPhoto(id, dataUrl) {
  return call(`/api/admin/places/${encodeURIComponent(id)}/image`, { method: 'POST', body: { data: dataUrl } });
}
$('#photoFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const msg = $('#fMsg');
  try {
    const dataUrl = await resizeImage(file);
    if (editingId) {
      const r = await uploadPhoto(editingId, dataUrl);
      showPhoto(imageUrl(r.place));
      setMsg(msg, t('a.photoDone'), 'good');
      loadPlaces();
    } else {
      pendingPhoto = dataUrl;
      showPhoto(dataUrl);
      setMsg(msg, t('a.photoPending'), 'good');
    }
  } catch (err) {
    setMsg(msg, err.status ? err.message : t('a.photoBad'), 'err');
  }
  e.target.value = '';
});
$('#photoDel').addEventListener('click', async () => {
  if (!editingId) { pendingPhoto = null; return showPhoto(''); }
  try {
    await call(`/api/admin/places/${encodeURIComponent(editingId)}/image`, { method: 'DELETE' });
    showPhoto('');
    loadPlaces();
  } catch (err) { setMsg($('#fMsg'), err.message, 'err'); }
});

const closeDlg = () => dlg.close();
$('#dlgClose').addEventListener('click', closeDlg);
$('#dlgCancel').addEventListener('click', closeDlg);
$('#addPlace').addEventListener('click', () => openPlace(null));

$('#placesTable').addEventListener('click', async (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const p = places.find((x) => x.id === tr.dataset.id);
  if (e.target.closest('.p-edit')) openPlace(p);
  if (e.target.closest('.p-del')) {
    if (!confirm(t('a.confirmDelPlace', { name: L(p, 'name') }))) return;
    try {
      await call(`/api/admin/places/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      loadPlaces();
    } catch (err) {
      alert(err.message);
    }
  }
});

$('#placeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    name: $('#fName').value,
    type: $('#fType').value,
    area: $('#fArea').value,
    description: $('#fDesc').value,
    lat: $('#fLat').value,
    lng: $('#fLng').value,
    road: $('#fRoad').value,
    hours: $('#fHours').value,
    bestSeason: $('#fSeason').value,
    camping: $('#fCamping').checked,
    needs4x4: $('#f4x4').checked,
    familyFriendly: $('#fFamily').checked,
    freeEntry: $('#fFree').checked,
    directions: $('#fDirs').value,
    facilities: $('#fFac').value,
    tips: $('#fTips').value,
    en: {
      name: $('#eName').value,
      area: $('#eArea').value,
      hours: $('#eHours').value,
      description: $('#eDesc').value,
      bestSeason: $('#eSeason').value,
      directions: $('#eDirs').value,
      facilities: $('#eFac').value,
      tips: $('#eTips').value,
    },
  };
  const btn = $('#dlgSave');
  btn.disabled = true;
  try {
    const saved = await call(editingId ? `/api/admin/places/${encodeURIComponent(editingId)}` : '/api/admin/places', {
      method: editingId ? 'PUT' : 'POST',
      body,
    });
    if (!editingId && pendingPhoto && saved.place) {
      try { await uploadPhoto(saved.place.id, pendingPhoto); } catch { /* يُضاف لاحقاً من نافذة التعديل */ }
    }
    closeDlg();
    loadPlaces();
  } catch (err) {
    setMsg($('#fMsg'), err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

async function loadReviews() {
  const tbl = $('#reviewsTable');
  try {
    const list = await call('/api/admin/reviews');
    tbl.innerHTML = list.length
      ? `<thead><tr><th>${esc(t('a.thPlace'))}</th><th>${esc(t('a.thRating'))}</th><th>${esc(t('a.thComment'))}</th><th>${esc(t('a.thAuthor'))}</th><th>${esc(t('a.thDate'))}</th><th></th></tr></thead>
        <tbody>${list
          .map(
            (r) => `<tr data-id="${esc(r.id)}"><td>${esc(placeName(r.placeName, r.placeNameEn))}</td><td>${starsHtml(r.rating)}</td><td style="max-width:320px;overflow-wrap:anywhere">${esc(r.comment)}</td><td>${esc(r.name)}</td><td class="updated">${esc(timeAgo(r.createdAt))}</td><td><button class="btn danger small r-del" type="button">${esc(t('a.del'))}</button></td></tr>`
          )
          .join('')}</tbody>`
      : `<tbody><tr><td class="hint">${esc(t('a.noReviewsYet'))}</td></tr></tbody>`;
  } catch (err) {
    tbl.innerHTML = `<tr><td class="msg err">${esc(err.message)}</td></tr>`;
  }
}
$('#reviewsTable').addEventListener('click', async (e) => {
  const btn = e.target.closest('.r-del');
  if (!btn) return;
  if (!confirm(t('a.confirmDelReview'))) return;
  try {
    await call(`/api/admin/reviews/${encodeURIComponent(btn.closest('tr').dataset.id)}`, { method: 'DELETE' });
    loadReviews();
  } catch (err) {
    alert(err.message);
  }
});

async function loadData() {
  if (me.role !== 'admin') return;
  const box = $('#tab-data');
  try {
    const d = await call('/api/admin/data');
    const kb = (n) => (n / 1024).toFixed(1) + ' KB';
    const ltr = 'dir="ltr" style="text-align:start"';
    const prevRaw = $('#rawSel')?.value || '';
    box.innerHTML = `
    <div class="panel">
      <h2>${esc(t('a.dFiles'))}</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>${esc(t('a.thFile'))}</th><th>${esc(t('a.thRecords'))}</th><th>${esc(t('a.thSize'))}</th></tr></thead>
        <tbody>${d.files.map((f) => `<tr><td ${ltr}>${esc(f.name)}</td><td>${f.records}</td><td>${kb(f.size)}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>

    <div class="panel">
      <h2>${esc(t('a.dExport'))}</h2>
      <p class="hint">${esc(t('a.dExportHint'))}</p>
      <div class="stack" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <a class="btn secondary" href="${apiUrl('/api/admin/export/site.csv')}" download>${esc(t('a.exSite'))}</a>
        <a class="btn secondary" href="${apiUrl('/api/admin/export/visits.csv')}" download>${esc(t('a.exVisits'))}</a>
        <a class="btn secondary" href="${apiUrl('/api/admin/export/reviews.csv')}" download>${esc(t('a.exReviews'))}</a>
        <a class="btn secondary" href="${apiUrl('/api/admin/export/places.csv')}" download>${esc(t('a.exPlaces'))}</a>
      </div>
    </div>

    <div class="two-col">
      <div class="panel table-wrap">
        <h2>${esc(t('a.dSiteTitle'))}</h2>
        <table>
          <thead><tr><th>${esc(t('a.thDate'))}</th><th>${esc(t('a.thVisitors'))}</th><th>${esc(t('a.thPageviews'))}</th></tr></thead>
          <tbody>${d.site.length ? d.site.map((r) => `<tr><td ${ltr}>${esc(r.date)}</td><td>${r.visitors}</td><td>${r.pageviews}</td></tr>`).join('') : `<tr><td colspan="3" class="hint">${esc(t('a.noData'))}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="panel table-wrap" style="max-height:420px;overflow:auto">
        <h2>${esc(t('a.dPerPlaceTitle'))}</h2>
        <table>
          <thead><tr><th>${esc(t('a.thDate'))}</th><th>${esc(t('a.thPlace'))}</th><th>${esc(t('a.thVisits'))}</th><th>${esc(t('a.thGoing'))}</th></tr></thead>
          <tbody>${d.perPlace.length ? d.perPlace.map((r) => `<tr><td ${ltr}>${esc(r.date)}</td><td>${esc(placeName(r.name, r.nameEn))}</td><td>${r.views}</td><td>${r.going}</td></tr>`).join('') : `<tr><td colspan="4" class="hint">${esc(t('a.noData'))}</td></tr>`}</tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <h2>${esc(t('a.dRaw'))}</h2>
      <select id="rawSel" aria-label="${esc(t('a.rawAria'))}">
        <option value="">${esc(t('a.dRawPick'))}</option>
        <option value="places">${esc(t('a.rawPlaces'))}</option>
        <option value="reviews">${esc(t('a.rawReviews'))}</option>
        <option value="visits">${esc(t('a.rawVisits'))}</option>
        <option value="activity">${esc(t('a.rawActivity'))}</option>
      </select>
      <pre id="rawView" dir="ltr" style="text-align:left;max-height:420px;overflow:auto;background:#fff;border:1px solid var(--line);border-radius:10px;padding:.8rem;margin-top:.6rem;font-size:.82rem" hidden></pre>
    </div>`;

    const sel = $('#rawSel');
    const showRaw = async () => {
      const pre = $('#rawView');
      if (!sel.value) return (pre.hidden = true);
      try {
        pre.textContent = JSON.stringify(await call('/api/admin/raw/' + sel.value), null, 2);
      } catch (err) {
        pre.textContent = err.message;
      }
      pre.hidden = false;
    };
    sel.addEventListener('change', showRaw);
    if (prevRaw) {
      sel.value = prevRaw;
      showRaw();
    }
  } catch (err) {
    box.innerHTML = `<p class="msg err">${esc(err.message)}</p>`;
  }
}

async function loadUsers() {
  if (me.role !== 'admin') return;
  const tbl = $('#usersTable');
  try {
    const list = await call('/api/admin/users');
    tbl.innerHTML = `<thead><tr><th>${esc(t('a.thName'))}</th><th>${esc(t('a.thUser'))}</th><th>${esc(t('a.thRole'))}</th><th></th></tr></thead>
      <tbody>${list
        .map(
          (u) => `<tr data-id="${esc(u.id)}"><td>${esc(trName(u.name))}</td><td dir="ltr">${esc(u.username)}</td><td>${esc(t('role.' + u.role))}</td><td>${u.id === me.id ? `<span class="updated">${esc(t('a.you'))}</span>` : `<button class="btn danger small u-del" type="button">${esc(t('a.del'))}</button>`}</td></tr>`
        )
        .join('')}</tbody>`;
  } catch (err) {
    tbl.innerHTML = `<tr><td class="msg err">${esc(err.message)}</td></tr>`;
  }
}

$('#usersTable').addEventListener('click', async (e) => {
  const btn = e.target.closest('.u-del');
  if (!btn) return;
  if (!confirm(t('a.confirmDelUser'))) return;
  try {
    await call(`/api/admin/users/${encodeURIComponent(btn.closest('tr').dataset.id)}`, { method: 'DELETE' });
    loadUsers();
  } catch (err) {
    alert(err.message);
  }
});

$('#userForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#usMsg');
  try {
    await call('/api/admin/users', {
      method: 'POST',
      body: { name: $('#usName').value, username: $('#usUser').value, password: $('#usPass').value, role: $('#usRole').value },
    });
    e.target.reset();
    setMsg(msg, t('a.userAdded'), 'good');
    loadUsers();
  } catch (err) {
    setMsg(msg, err.message, 'err');
  }
});

$('#pwForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#pwMsg');
  try {
    const r = await call('/api/auth/password', { method: 'POST', body: { current: $('#pwCur').value, next: $('#pwNew').value } });
    me = r.user;
    e.target.reset();
      document.body.classList.toggle('must-change', !!me.mustChange);
    setMsg(msg, t('a.pwChanged'), 'good');
  } catch (err) {
    setMsg(msg, err.message, 'err');
  }
});

boot();
