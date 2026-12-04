'use strict';

const placeId = new URLSearchParams(location.search).get('id');
let data = null;
let rating = 0;

const fact = (label, value, kind = '') => `<div class="fact ${kind}"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;
const yesNo = (label, v, yesText, noText) => fact(label, v ? yesText : noText, v ? 'yes' : 'no');
const list = (items, cls = '') =>
  items.length ? `<ul class="checklist ${cls}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '';

const commentLang = (text) => ((String(text).match(/[\u0600-\u06FF]/g) || []).length >= (String(text).match(/[A-Za-z]/g) || []).length ? 'ar' : 'en');
const trState = {};

function reviewHtml(r) {
  const from = commentLang(r.comment);
  const st = trState[r.id];
  const showing = st && st.text && st.on;
  const label = st && st.busy ? t('trBusy') : showing ? t('trShowOrig') : st && st.text ? t('trShowTr') : t(from === 'ar' ? 'trToEn' : 'trToAr');
  return `<div class="review" data-rid="${esc(r.id)}">
    <header><strong>${esc(r.name)}</strong><span>${starsHtml(r.rating)} <span class="updated">${esc(timeAgo(r.createdAt))}</span></span></header>
    <p dir="${showing ? (st.to === 'ar' ? 'rtl' : 'ltr') : 'auto'}">${esc(showing ? st.text : r.comment)}</p>
    <div class="tr-row"><button class="link-btn" type="button" data-tr="${esc(r.id)}"${st && st.busy ? ' disabled' : ''}>${esc(label)}</button>${showing ? `<span class="hint"> · ${esc(t('trNote'))}</span>` : ''}${st && st.err ? `<span class="msg err"> ${esc(st.err)}</span>` : ''}</div>
  </div>`;
}

async function toggleTranslate(id) {
  const r = data.reviews.find((x) => x.id === id);
  if (!r) return;
  const st = trState[id] || (trState[id] = {});
  if (st.text) {
    st.on = !st.on;
    return repaintReviews();
  }
  st.busy = true;
  st.err = '';
  repaintReviews();
  try {
    const res = await api(`/api/reviews/${encodeURIComponent(id)}/translate`, { method: 'POST', body: {} });
    st.text = res.text;
    st.to = res.to;
    st.on = true;
  } catch (err) {
    st.err = err.message;
  }
  st.busy = false;
  repaintReviews();
}

function repaintReviews() {
  const box = $('#reviews');
  if (box && data.reviews.length) box.innerHTML = data.reviews.map(reviewHtml).join('');
}

const alreadyGoing = () => !!(visitor && visitor.goingToday.includes(placeId));

function render() {
  const p = data.place;
  const tm = typeMeta(p.type);
  const st = STATUS[p.status] || STATUS.open;
  const stale = isStale(p.statusUpdatedAt);
  const name = L(p, 'name');
  const note = noteOf(p);
  const directions = L(p, 'directions');
  const facilities = L(p, 'facilities');
  const tips = L(p, 'tips');
  document.title = t('titlePlace', { name });

  let verdict;
  if (p.status === 'closed') verdict = t('verdictClosed');
  else if (p.status === 'caution') verdict = t('verdictCaution');
  else if (p.crowd === 'crowded') verdict = t('verdictCrowded');
  else verdict = t('verdictOk');

  const notes = [
  ].join('');

  $('#root').innerHTML = `
  <section class="place-hero ${tm.cls}${p.image ? ' has-img' : ''}"${p.image ? ` style="--hero-img:url('${esc(imageUrl(p))}')"` : ''}>
    <div class="wrap">
      <div class="crumbs"><a href="index.html">${esc(t('back'))}</a></div>
      <h1><span class="icon" aria-hidden="true">${tm.icon}</span> ${esc(name)}</h1>
      <div class="sub"><span>${esc(typeLabel(p.type))} · ${esc(L(p, 'area'))}</span> ${p.rating.avg == null ? '' : starsHtml(p.rating.avg)} <span>${p.rating.count ? esc(t('reviewsCount', { n: p.rating.count })) : ''}</span></div>
    </div>
  </section>

  <div class="wrap">
    <section class="status-banner ${st.cls}" aria-live="polite">
      <h2>${esc(verdict)}</h2>
      <div>${statusPill(p.status)} &nbsp; ${crowdMeter(p.crowd)}</div>
      ${note ? `<p><strong>${esc(t('muniNote'))}</strong> ${esc(note)}</p>` : ''}
      <div class="status-meta ${stale ? 'stale' : ''}">
        ${stale ? esc(t('stale')) : ''}${esc(p.statusUpdatedBy === 'بيانات أولية' ? t('updated', { when: timeAgo(p.statusUpdatedAt) }) : t('updatedBy', { when: timeAgo(p.statusUpdatedAt), who: p.statusUpdatedBy }))}
      </div>
    </section>

    <div class="layout">
      <div>
        ${notes}
        <section class="panel">
          <h2>${esc(t('about'))}</h2>
          <p>${esc(L(p, 'description'))}</p>
          <div class="facts">
            ${fact(t('factHours'), L(p, 'hours') || t('notSpecified'))}
            ${fact(t('factSeason'), L(p, 'bestSeason') || t('allYear'))}
            ${fact(t('factRoad'), roadLabel(p.road))}
            ${fact(t('fact4x4'), p.needs4x4 ? t('required') : t('notRequired'), p.needs4x4 ? 'alert' : 'no')}
            ${yesNo(t('factCamping'), p.camping, t('suitable'), t('notDesignated'))}
            ${yesNo(t('factFamily'), p.familyFriendly, t('suitable'), t('notSuitable'))}
            ${yesNo(t('factFee'), p.freeEntry, t('free'), t('paid'))}
            <div class="fact"><small>${esc(t('factGoing'))}</small><strong id="goingCount">${esc(t('peopleN', { n: p.goingToday }))}</strong></div>
          </div>
        </section>

        <section class="panel">
          <h2>${esc(t('directions'))}</h2>
          ${directions.length ? `<ol class="steps">${directions.map((d) => `<li>${esc(d)}</li>`).join('')}</ol>` : `<p>${esc(t('noDirections'))}</p>`}
          <div class="stack" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
            <a class="btn" href="${esc(mapsUrl(p))}" target="_blank" rel="noopener">${esc(t('mapsBtn'))}</a>
            ${p.approx ? '' : `<button class="btn secondary" id="copyCoords" type="button">${esc(t('copyCoords'))}</button>`}
          </div>
        </section>

        ${facilities.length || tips.length ? `
        <section class="panel">
          ${facilities.length ? `<h2>${esc(t('facilities'))}</h2>${list(facilities)}` : ''}
          ${tips.length ? `<h2 style="margin-top:1rem">${esc(t('tips'))}</h2>${list(tips, 'tips')}` : ''}
        </section>` : ''}
      </div>

      <aside>
        <section class="panel">
          <h2>${esc(t('planTitle'))}</h2>
          <p class="hint">${esc(t('planHint'))}</p>
          <button class="btn block" id="goingBtn" type="button">${esc(t('goingBtn'))}</button>
          <button class="btn secondary block" id="favBtn" type="button" style="margin-top:.6rem">${esc(t(isFav(p.id) ? 'favOn' : 'favAdd'))}</button>
        </section>

        <section class="panel">
          <h2>${esc(t('reviewsTitle'))}</h2>
          <div id="reviews">${data.reviews.length ? data.reviews.map(reviewHtml).join('') : `<p class="hint" id="noReviews">${esc(t('noReviews'))}</p>`}</div>
        </section>

        <section class="panel">
          <h2>${esc(t('shareTitle'))}</h2>
          <form id="reviewForm" class="stack" novalidate>
            <div>
              <label class="f">${esc(t('ratingLbl'))}</label>
              <div class="star-pick" id="starPick" role="radiogroup" aria-label="${esc(t('ratingLbl'))}">
                ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-v="${n}" role="radio" aria-checked="false" aria-label="${esc(t('ratingAria', { n }))}">★</button>`).join('')}
              </div>
            </div>
            ${visitor
              ? `<p class="hint">${esc(t('vPostingAs', { name: visitor.name }))}</p>
            <div><label class="f" for="rvText">${esc(t('commentLbl'))}</label><textarea id="rvText" maxlength="500" placeholder="${esc(t('commentPh'))}"></textarea></div>
            <div id="rvMsg" hidden></div>
            <button class="btn" type="submit">${esc(t('sendReview'))}</button>`
              : `<div class="login-prompt"><span>${esc(t('vNeedLoginReview'))}</span><button class="btn" id="rvLogin" type="button">${esc(t('vLogin'))}</button></div>`}
          </form>
        </section>
      </aside>
    </div>
  </div>`;

  bind();
}

function setMsg(el, text, kind) {
  el.hidden = !text;
  el.className = 'msg ' + kind;
  el.textContent = text || '';
}

function bind() {
  const p = data.place;

  $('#copyCoords')?.addEventListener('click', async (e) => {
    const text = `${p.lat}, ${p.lng}`;
    try {
      await navigator.clipboard.writeText(text);
      e.target.textContent = t('copied');
    } catch {
      e.target.textContent = text;
    }
    setTimeout(() => (e.target.textContent = t('copyCoords')), 2500);
  });

  const gb = $('#goingBtn');
  const markGoing = () => {
    gb.disabled = true;
    gb.textContent = t('goingDone');
  };
  if (alreadyGoing()) markGoing();
  gb.addEventListener('click', async () => {
    if (!visitor && !(await openAuth())) return;
    try {
      const r = await api(`/api/places/${encodeURIComponent(placeId)}/going`, { method: 'POST', body: {} });
      if (!visitor.goingToday.includes(placeId)) visitor.goingToday.push(placeId);
      p.goingToday = r.goingToday;
      $('#goingCount').textContent = t('peopleN', { n: r.goingToday });
      markGoing();
    } catch (err) {
      gb.textContent = err.message;
    }
  });

  $('#favBtn').addEventListener('click', () => toggleFav(placeId));
  $('#reviews').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tr]');
    if (b) toggleTranslate(b.dataset.tr);
  });
  $('#rvLogin')?.addEventListener('click', () => openAuth());

  const stars = $$('#starPick button');
  if (!stars.length) return;
  const paint = (n) =>
    stars.forEach((s) => {
      s.classList.toggle('on', Number(s.dataset.v) <= n);
      s.setAttribute('aria-checked', String(Number(s.dataset.v) === rating));
    });
  paint(rating);
  stars.forEach((s) => {
    s.addEventListener('click', () => {
      rating = Number(s.dataset.v);
      paint(rating);
    });
    s.addEventListener('mouseenter', () => paint(Number(s.dataset.v)));
    s.addEventListener('mouseleave', () => paint(rating));
  });

  $('#reviewForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#rvMsg');
    setMsg(msg, '', '');
    if (!rating) return setMsg(msg, t('pickStars'), 'err');
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = await api(`/api/places/${encodeURIComponent(placeId)}/reviews`, {
        method: 'POST',
        body: { rating, comment: $('#rvText').value },
      });
      data.reviews.unshift(r.review);
      $('#noReviews')?.remove();
      $('#reviews').insertAdjacentHTML('afterbegin', reviewHtml(r.review));
      $('#rvText').value = '';
      rating = 0;
      paint(0);
      setMsg(msg, t('thanks'), 'good');
    } catch (err) {
      setMsg(msg, err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });
}

const rerender = () => {
  if (!data) return;
  const text = $('#rvText')?.value || '';
  render();
  if ($('#rvText')) $('#rvText').value = text;
};
onLang(rerender);
onAuth(rerender);

async function boot() {
  if (!placeId) {
    $('#root').innerHTML = `<div class="empty"><h2>${esc(t('noPlaceId'))}</h2><a href="index.html">${esc(t('backHome'))}</a></div>`;
    return;
  }
  try {
    await visitorReady;
    data = await api(`/api/places/${encodeURIComponent(placeId)}`);
    render();
    api(`/api/places/${encodeURIComponent(placeId)}/view`, { method: 'POST', body: { cid: clientId() } }).catch(() => {});
  } catch (err) {
    $('#root').innerHTML = `<div class="empty"><h2>${esc(err.status === 404 ? t('notFound') : t('loadError'))}</h2><p>${esc(err.message)}</p><a href="index.html">${esc(t('backHome'))}</a></div>`;
  }
}

document.title = t('titlePlaceDefault');
trackVisit();
boot();

