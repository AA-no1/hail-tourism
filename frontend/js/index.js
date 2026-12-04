'use strict';

let all = [];
let types = [];
const filters = { q: '', type: '', suitable: false, camping: false, family: false, no4x4: false, fav: false };

function card(p) {
  const tm = typeMeta(p.type);
  const stale = isStale(p.statusUpdatedAt);
  const tags = [
    p.camping ? `<span class="tag">${esc(t('tagCamping'))}</span>` : '',
    p.needs4x4 ? `<span class="tag alert">${esc(t('tag4x4'))}</span>` : '',
    p.familyFriendly ? `<span class="tag">${esc(t('tagFamily'))}</span>` : '',
    p.freeEntry ? `<span class="tag">${esc(t('tagFree'))}</span>` : '',
  ].join('');
  const going = p.goingToday ? `<span title="${esc(t('goingChipTitle'))}">${esc(t('goingChip', { n: p.goingToday }))}</span>` : '';
  return `
  <a class="card" href="place.html?id=${encodeURIComponent(p.id)}">
    <button class="fav${isFav(p.id) ? ' on' : ''}" type="button" data-fav="${esc(p.id)}" aria-pressed="${isFav(p.id)}" aria-label="${esc(t('favAria'))}">${isFav(p.id) ? '❤' : '🤍'}</button>
    <div class="card-top ${tm.cls}${p.image ? ' has-img' : ''}">${p.image ? `<img src="${esc(imageUrl(p))}" alt="" loading="lazy">` : ''}<span class="pill-wrap">${statusPill(p.status)}</span>${p.image ? '' : `<span aria-hidden="true">${tm.icon}</span>`}</div>
    <div class="card-body">
      <h3>${esc(L(p, 'name'))}</h3>
      <div class="area">${esc(typeLabel(p.type))} · ${esc(L(p, 'area'))}</div>
      <div class="tags">${tags}</div>
      <div class="card-meta">
        ${crowdMeter(p.crowd)}
        ${starsHtml(p.rating.avg)}
      </div>
      <div class="card-meta updated ${stale ? 'stale' : ''}">
        <span>${stale ? '⚠ ' : ''}${esc(t('updated', { when: timeAgo(p.statusUpdatedAt) }))}</span>
        ${going}
      </div>
    </div>
  </a>`;
}

function haystack(p) {
  const en = p.en || {};
  return [
    p.name, p.type, p.area, p.description,
    en.name, en.area, en.description, typeLabel(p.type),
    p.camping ? 'تخييم camping camp' : '',
    p.needs4x4 ? 'دفع رباعي 4x4' : '',
  ].join(' ').toLowerCase();
}

function render() {
  const q = filters.q.trim().toLowerCase();
  const list = all.filter((p) => {
    if (filters.type && p.type !== filters.type) return false;
    if (filters.suitable && !p.suitable) return false;
    if (filters.camping && !p.camping) return false;
    if (filters.family && !p.familyFriendly) return false;
    if (filters.no4x4 && p.needs4x4) return false;
    if (filters.fav && !isFav(p.id)) return false;
    if (q && !haystack(p).includes(q)) return false;
    return true;
  });
  $('#grid').innerHTML = list.map(card).join('');
  $('#empty').hidden = list.length > 0;
  $('#count').textContent = list.length ? t('count', { n: list.length, m: all.length }) : '';
}

function renderLive() {
  const open = all.filter((p) => p.suitable).length;
  const crowded = all.filter((p) => p.crowd === 'crowded').length;
  const closed = all.filter((p) => p.status === 'closed').length;
  const pills = [t('liveSuitable', { n: open, m: all.length })];
  if (crowded) pills.push(t('liveCrowded', { n: crowded }));
  if (closed) pills.push(t('liveClosed', { n: closed }));
  $('#live').innerHTML = pills.map((x) => `<span class="live-pill">${esc(x)}</span>`).join('');
}

function renderTypes() {
  const sel = $('#type');
  const cur = filters.type;
  sel.innerHTML =
    `<option value="">${esc(t('allTypes'))}</option>` +
    types.map((x) => `<option value="${esc(x)}">${esc(typeLabel(x))}</option>`).join('');
  sel.value = cur;
}

function renderAll() {
  document.title = t('titleIndex');
  renderTypes();
  renderLive();
  render();
}

async function boot() {
  try {
    const [meta, places] = await Promise.all([api('/api/meta'), api('/api/places')]);
    all = places;
    types = meta.types;
    renderAll();
  } catch (err) {
    $('#grid').innerHTML = `<p class="msg err">${esc(t('loadFail', { msg: err.message }))}</p>`;
  }
}

onLang(() => {
  if (all.length) renderAll();
  else document.title = t('titleIndex');
});

$('#q').addEventListener('input', (e) => {
  filters.q = e.target.value;
  render();
});
$('#type').addEventListener('change', (e) => {
  filters.type = e.target.value;
  render();
});
$$('.chip').forEach((btn) =>
  btn.addEventListener('click', () => {
    const key = btn.dataset.f;
    filters[key] = !filters[key];
    btn.setAttribute('aria-pressed', String(filters[key]));
    render();
  })
);

$('#grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  toggleFav(b.dataset.fav);
});

onAuth(() => {
  const chip = $('#favChip');
  chip.hidden = !visitor;
  if (!visitor && filters.fav) {
    filters.fav = false;
    chip.setAttribute('aria-pressed', 'false');
  }
  render();
});

document.title = t('titleIndex');
trackVisit();
visitorReady.then(() => {
  $('#favChip').hidden = !visitor;
  boot();
});
