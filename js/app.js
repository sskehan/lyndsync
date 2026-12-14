/* LyndSync — app logic */
const VERSION = '1.09';

/* ---------- State ---------- */
const S = { meals: [], categories: [], plan: {}, staples: null, wish: null, photos: {}, settings: {}, family: null };
let navCount = 0;          // in-app navigations, for the back button
let dinnersQuery = '';     // search text kept while moving around
let recipeTab = 'ing';     // last tab used on a recipe
let editDraft = null;      // unsaved meal form while a sheet is open
let installPrompt = null;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
const lines = (t) => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  fork: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 21h14"/></svg>'
};

/* ---------- Data ---------- */
async function load() {
  const [meals, categories, settings, plan, staples, wish, photos, family] = await Promise.all([DB.get('meals'), DB.get('categories'), DB.get('settings'), DB.get('plan'), DB.get('staples'), DB.get('wish'), DB.get('photos'), DB.get('family')]);
  S.family = cleanFamily(family);   // v1.08: family list for "Who likes it" and who's home
  if (!S.family) { S.family = seedFamily(); await DB.set('family', S.family); }
  S.photos = cleanPhotos(photos);
  if (wish && Array.isArray(wish.cats) && Array.isArray(wish.items)) S.wish = wish;
  else { S.wish = seedWish(); await DB.set('wish', S.wish); }
  if (!S.settings.brandFirst) {           // v1.051: show Brand first, then Colour
    S.wish.cats.forEach((c) => {
      const lower = c.fields.map((f) => f.toLowerCase());
      const b = lower.indexOf('brand'); const col = lower.findIndex((f) => /^colou?r$/.test(f));
      if (b >= 0 && col >= 0) { const bf = c.fields[b]; const cf = c.fields[col]; c.fields = [bf, cf].concat(c.fields.filter((f) => f !== bf && f !== cf)); }
    });
    S.settings.brandFirst = true;
    await Promise.all([DB.set('wish', S.wish), DB.set('settings', S.settings)]);
  }
  if (staples && Array.isArray(staples.sections) && Array.isArray(staples.items)) S.staples = staples;
  else { S.staples = seedStaples(); await DB.set('staples', S.staples); }
  S.meals = Array.isArray(meals) ? meals : [];
  S.plan = plan && typeof plan === 'object' ? plan : {};
  S.settings = settings || {};
  if (Array.isArray(categories) && categories.length) {
    S.categories = categories;
  } else {
    S.categories = SEED.categories.map(([group, name], i) => ({ id: 'c' + (i + 1), name, group }));
    await DB.set('categories', S.categories);
  }
}

async function save(key) {
  await DB.set(key, S[key]);
  Sync.push(key).catch(() => {});   // v1.07: share the change (not awaited, so it never waits on a slow connection)
  if (key === 'meals' || key === 'categories' || key === 'plan' || key === 'staples' || key === 'wish' || key === 'photos' || key === 'family') {
    S.settings.lastChange = Date.now();
    await DB.set('settings', S.settings);
    scheduleAutoBackup();
  }
  if (!S.settings.persistAsked && navigator.storage && navigator.storage.persist) {
    S.settings.persistAsked = true;
    navigator.storage.persist().catch(() => {});
    DB.set('settings', S.settings);
  }
}

const catById = (id) => S.categories.find((c) => c.id === id);
const mealById = (id) => S.meals.find((m) => m.id === id);
const catNames = (ids) => (ids || []).map(catById).filter(Boolean).map((c) => c.name);
function catCounts() {
  const n = {};
  S.meals.forEach((m) => (m.cats || []).forEach((id) => { n[id] = (n[id] || 0) + 1; }));
  return n;
}
function groupName(id) { return (SEED.groups.find((g) => g.id === id) || { name: 'Other' }).name; }

/* ---------- UI helpers ---------- */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

function openSheet(html) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="backdrop" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  const first = $('.sheet input, .sheet select, .sheet textarea', root);
  if (first) setTimeout(() => first.focus(), 50);
}
function closeSheet() { $('#sheet-root').innerHTML = ''; if (Sync.takePending()) setTimeout(refresh, 0); }

function confirmSheet(title, body, okLabel = 'Delete', danger = true) {
  return new Promise((resolve) => {
    openSheet(`<h2>${esc(title)}</h2><p class="muted">${esc(body)}</p>
      <div class="actions"><button type="button" class="btn" id="cf-no">Cancel</button>
      <button type="button" class="btn ${danger ? 'danger' : 'gold'}" id="cf-yes">${esc(okLabel)}</button></div>`);
    $('#cf-no').onclick = () => { closeSheet(); resolve(false); };
    $('#cf-yes').onclick = () => { closeSheet(); resolve(true); };
    $('.backdrop').onclick = () => { closeSheet(); resolve(false); };
  });
}

function categorySheet(existing) {
  return new Promise((resolve) => {
    const groups = SEED.groups.map((g) => `<option value="${g.id}" ${(existing ? existing.group : 'custom') === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
    openSheet(`<h2>${existing ? 'Rename category' : 'New category'}</h2>
      <label class="field"><span>Name</span><input id="cs-name" maxlength="40" value="${esc(existing ? existing.name : '')}" placeholder="e.g. Mexican"></label>
      <label class="field"><span>Group</span><select id="cs-group">${groups}</select></label>
      <div class="err" id="cs-err" hidden></div>
      <div class="actions"><button type="button" class="btn" id="cs-no">Cancel</button><button type="button" class="btn gold" id="cs-yes">Save</button></div>`);
    const done = (v) => { closeSheet(); resolve(v); };
    $('#cs-no').onclick = () => done(null);
    $('.backdrop').onclick = () => done(null);
    $('#cs-yes').onclick = () => {
      const name = $('#cs-name').value.trim();
      const group = $('#cs-group').value;
      const clash = S.categories.find((c) => c.name.toLowerCase() === name.toLowerCase() && (!existing || c.id !== existing.id));
      if (!name) { $('#cs-err').textContent = 'Please enter a name.'; $('#cs-err').hidden = false; return; }
      if (clash) { $('#cs-err').textContent = 'There is already a category called ' + clash.name + '.'; $('#cs-err').hidden = false; return; }
      done({ name, group });
    };
  });
}

function refresh() {
  const y = window.scrollY;
  route();
  window.scrollTo(0, y);
}

// Change screen without adding a Back step (the hashchange that follows counts it back up)
function replaceHash(h) { if (location.hash === h) return; navCount--; location.replace(h); }

function goBack(fallback) {
  if (navCount > 0) history.back();
  else location.hash = fallback;
}

/* ---------- Router ---------- */
function route() {
  Sync.takePending();
  histReset();
  const hash = location.hash.replace(/^#/, '') || '/home';
  const parts = hash.split('/').filter(Boolean);
  const [a, b, c] = parts;
  let html; let tab = ''; let nav = true;
  if (!a || a === 'home') { html = viewHome(); tab = 'home'; }
  else if (a === 'plan') { html = viewPlan(); tab = 'plan'; }
  else if (a === 'need' && b === 'manage') { html = viewNeedManage(); tab = 'need'; }
  else if (a === 'need') { html = viewNeed(); tab = 'need'; }
  else if (a === 'wishes' && b === 'inv') { html = viewWish('inv'); tab = 'wishes'; }
  else if (a === 'wishes' && b === 'manage') { html = viewWishManage(); tab = 'wishes'; }
  else if (a === 'wishes' && b === 'new') { html = viewWishEdit(null, c, parts[3]); nav = false; }
  else if (a === 'wishes' && b === 'item' && parts[3] === 'edit') { html = viewWishEdit(c); nav = false; }
  else if (a === 'wishes' && b === 'item') { html = viewWishItem(c); tab = 'wishes'; }
  else if (a === 'wishes') { html = viewWish('wish'); tab = 'wishes'; }
  else if (a === 'dinners' && b === 'likes') { html = viewLikes(c); tab = 'dinners'; }
  else if (a === 'dinners') { html = viewDinners(b, c); tab = 'dinners'; }
  else if (a === 'categories') { html = viewCategories(); tab = 'dinners'; }
  else if (a === 'meal' && b === 'new') { html = viewMealEdit(null, c); nav = false; }
  else if (a === 'meal' && c === 'edit') { html = viewMealEdit(b); nav = false; }
  else if (a === 'meal') { html = viewMeal(b); tab = 'dinners'; }
  else if (a === 'settings') { html = viewSettings(); tab = 'home'; }
  else if (a === 'signin') { html = viewSignIn(); nav = false; }
  else { html = viewHome(); tab = 'home'; }
  $('#app').innerHTML = html;
  document.body.classList.toggle('hide-nav', !nav);
  $$('#nav a').forEach((el) => {
    const on = el.dataset.tab === tab;
    el.classList.toggle('active', on);
    if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  closeSheet();
  Photo.close(null);
  afterRender(a, b);
}

function afterRender(a, b) {
  window.scrollTo(0, 0);
  if (a === 'dinners') {
    const inp = $('#dq');
    if (inp) {
      inp.addEventListener('input', () => { dinnersQuery = inp.value; renderSearch(); });
      if (dinnersQuery.trim()) renderSearch();
    }
  }
  if (a === 'settings') {
    const f = $('#import-file');
    if (f) f.addEventListener('change', importBackup);
    famBindSettings();
    const fam = $('#fam-section');
    if (b === 'family' && fam) fam.scrollIntoView();
  }
}

/* ---------- Views ---------- */
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function viewHome() {
  const today = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  const favs = S.meals.filter((m) => m.fav).sort(byName);
  const total = S.meals.length;
  let hero;
  if (!total) {
    hero = `<div class="hero"><span class="eyebrow gold">Dinner ideas</span>
      <span class="big">Let's add your first dinner idea</span>
      <span class="small muted">Save just the name, or the full recipe — you can add more later.</span>
      <div class="hero-actions"><a class="btn gold sm" href="#/meal/new">${ICON.plus}Add a meal</a></div></div>`;
  } else {
    const tk = dkey(new Date());
    const e = planEntry(tk);
    const meal = e && e.mealId ? mealById(e.mealId) : null;
    const ws = weekStart(new Date());
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(ws, i)));
    const planned = days.filter((k) => planEntry(k)).length;
    const strip = days.map((k, i) => {
      const en = planEntry(k);
      const cls = (k === tk ? 'today ' : '') + (en ? (en.mealId ? 'meal' : 'note') : '');
      return `<span class="mini ${cls}"><b>${'MTWTFSS'[i]}</b><i></i></span>`;
    }).join('');
    const more = meal ? extraDishes(e).map((x) => x.name) : [];
    const tonight = meal ? `<span class="big">${esc(meal.name)}</span>${more.length ? `<span class="small" style="color:var(--gold)">+ ${esc(more.join(', '))}</span>` : ''}${e.note ? `<span class="small muted">${esc(e.note)}</span>` : ''}`
      : e && e.note ? `<span class="big">${esc(e.note)}</span>` : '<span class="big">Nothing planned yet</span>';
    hero = `<a class="hero" href="#/plan" data-act="plan-today"><span class="eyebrow gold">Tonight · ${esc(new Date().toLocaleDateString('en-AU', { weekday: 'long' }))}</span>
      ${tonight}
      <span class="small muted">${planned} of 7 nights planned this week</span>
      <div class="ministrip">${strip}</div>
      <div class="hero-actions"><span class="btn gold sm">${meal || (e && e.note) ? 'View the week' : 'Plan tonight'}</span>${meal ? `<span class="btn sm" data-act="open-meal" data-id="${meal.id}">Open recipe</span>` : ''}</div></a>`;
  }
  return `<section class="screen">
    <div class="head home-head"><div class="head-left"><span class="eyebrow">${esc(today)}</span><h1 class="title lg">${greeting()},<br>${esc(homeName())}</h1></div>
      <a href="#/settings" aria-label="Settings"><img class="logo-sm" src="icons/logo-dark-256.png" alt=""></a></div>
    ${syncCard()}
    ${hero}
    <div class="tiles">
      <a class="tile gold" href="#/dinners">${ICON.fork.replace('<svg', '<svg')}<div><div class="t-name">Dinners</div><div class="t-sub">${total} idea${total === 1 ? '' : 's'}</div></div></a>
      <a class="tile sage" href="#/need">${ICON.list}<div><div class="t-name">Items we need</div><div class="t-sub">${needCount() ? needCount() + ' to buy' : 'All stocked'}</div></div></a>
      <a class="tile wide" href="#/dinners/fav"><span style="font-size:26px;color:var(--gold);width:30px;text-align:center">★</span><div><div class="t-name">Family favourites</div><div class="t-sub">${favs.length ? favs.length + ' the kids always eat' : 'Tap ★ on a meal to add it'}</div></div></a>
      <a class="tile rose wide" href="#/wishes">${ICON.heart}<div><div class="t-name">Wish list &amp; inventory</div><div class="t-sub">${wCount('wish')} wish${wCount('wish') === 1 ? '' : 'es'} · ${wCount('inv')} owned</div></div></a>
    </div>
  </section>`;
}

function mealRow(m) {
  const sub = [catNames(m.cats).slice(0, 2).join(' · '), m.time ? m.time + ' min' : '', (!lines(m.ingredients).length && !lines(m.method).length) ? 'Name only' : '', lastHadShort(m)]
    .filter(Boolean).join(' · ');
  return `<a class="row" href="#/meal/${m.id}">${thumb(m.photo)}<div class="r-main"><span class="r-name">${esc(m.name)}</span>${sub ? `<span class="r-sub">${esc(sub)}</span>` : ''}</div>${m.fav ? '<span class="star" aria-label="Family favourite">★</span>' : ''}${ICON.chev}</a>`;
}

function mealList(meals, emptyText, sort) {
  if (!meals.length) return `<div class="empty"><span class="e-title">Nothing here yet</span><span class="muted small">${esc(emptyText)}</span></div>`;
  return `<div class="list">${sortMeals(meals, sort || 'az').map(mealRow).join('')}</div>`;
}

function searchMeals(q) {
  const t = q.trim().toLowerCase();
  return S.meals.filter((m) => m.name.toLowerCase().includes(t) || (m.ingredients || '').toLowerCase().includes(t) || catNames(m.cats).some((n) => n.toLowerCase().includes(t)));
}

function renderSearch() {
  const box = $('#dinners-body');
  if (!box) return;
  const q = dinnersQuery.trim();
  $('#dq-clear').hidden = !q;
  box.innerHTML = q ? `<h2 class="section-label">Results <span>${searchMeals(q).length}</span></h2>${mealList(searchMeals(q), 'No meals match "' + q + '".')}` : dinnersBrowse();
}

function dinnersBrowse() {
  const counts = catCounts();
  const favN = S.meals.filter((m) => m.fav).length;
  const used = S.categories.filter((c) => counts[c.id]).sort((x, y) => counts[y.id] - counts[x.id] || byName(x, y)).slice(0, 6);
  const tiles = (used.length ? used : S.categories.filter((c) => c.group === 'main').slice(0, 6))
    .map((c) => `<a class="cat-tile" href="#/dinners/cat/${c.id}"><span>${esc(c.name)}</span><span class="n">${counts[c.id] || 0}</span></a>`).join('');
  return `<div class="cat-grid">
      <a class="cat-tile fav" href="#/dinners/fav"><div><div class="t-name">★ Family favourites</div><div class="small" style="font-weight:600">The ones the kids always eat</div></div><span class="n">${favN}</span></a>
      ${tiles}
      <a class="cat-tile more" href="#/categories">See all categories</a>
    </div>
    ${likesTiles()}
    <h2 class="section-label">All meals <span>${S.meals.length}</span></h2>
    ${S.meals.length > 1 ? sortChips() : ''}
    ${mealList(S.meals, 'Tap + to add your first dinner idea.', dinnersSort)}`;
}

function viewDinners(mode, id) {
  if (mode === 'fav' || mode === 'cat') {
    const cat = mode === 'cat' ? catById(id) : null;
    if (mode === 'cat' && !cat) return notFound('That category no longer exists.', '#/categories');
    const meals = mode === 'fav' ? S.meals.filter((m) => m.fav) : S.meals.filter((m) => (m.cats || []).includes(id));
    const title = mode === 'fav' ? '★ Family favourites' : cat.name;
    return `<section class="screen">
      <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/dinners" aria-label="Back">${ICON.back}</button><span class="spacer"></span>
        ${cat ? `<button type="button" class="icon-btn" data-act="cat-menu" data-id="${cat.id}" aria-label="Category options">${ICON.more}</button>` : ''}</div>
      <div class="head-left"><span class="eyebrow gold">${cat ? esc(groupName(cat.group)) : 'Dinner ideas'}</span><h1 class="title">${esc(title)}</h1><span class="muted small">${meals.length} meal${meals.length === 1 ? '' : 's'}</span></div>
      ${mealList(meals, mode === 'fav' ? 'Open a meal and tap the ★ to add it here.' : 'No meals in this category yet.')}
      <a class="btn block" href="#/meal/new/${mode === 'fav' ? 'fav' : cat.id}">${ICON.plus}Add a meal here</a>
    </section>`;
  }
  return `<section class="screen">
    <div class="head"><h1 class="title">Dinner ideas</h1><a class="icon-btn gold" href="#/meal/new" aria-label="Add a meal">${ICON.plus}</a></div>
    <label class="search">${ICON.search}<input id="dq" type="search" placeholder="Search meals or ingredients" aria-label="Search meals" value="${esc(dinnersQuery)}" autocomplete="off"><button type="button" class="clear" id="dq-clear" data-act="clear-search" aria-label="Clear search" ${dinnersQuery ? '' : 'hidden'}>✕</button></label>
    <div id="dinners-body">${dinnersQuery.trim() ? '' : dinnersBrowse()}</div>
  </section>`;
}

function viewCategories() {
  const counts = catCounts();
  const blocks = SEED.groups.map((g) => {
    const cats = S.categories.filter((c) => c.group === g.id).sort(byName);
    if (!cats.length) return '';
    return `<h2 class="section-label">${esc(g.name)}</h2><div class="cat-grid">${cats.map((c) => `<a class="cat-tile" href="#/dinners/cat/${c.id}"><span>${esc(c.name)}</span><span class="n">${counts[c.id] || 0}</span></a>`).join('')}</div>`;
  }).join('');
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/dinners" aria-label="Back">${ICON.back}</button><span class="spacer"></span></div>
    <div class="head-left"><h1 class="title">All categories</h1><span class="muted small">A meal can sit in more than one. Open a category to rename or delete it.</span></div>
    ${blocks}
    <button type="button" class="btn gold block" data-act="new-cat">${ICON.plus}New category</button>
  </section>`;
}

function notFound(msg, back) {
  return `<section class="screen"><div class="empty"><span class="e-title">Not found</span><span class="muted small">${esc(msg)}</span><a class="btn gold sm" href="${back}">Go back</a></div></section>`;
}

function viewMeal(id) {
  const m = mealById(id);
  if (!m) return notFound('This meal may have been deleted.', '#/dinners');
  const ing = lines(m.ingredients);
  const steps = lines(m.method);
  const tabs = [['ing', 'Ingredients'], ['method', 'Method'], ['notes', 'Notes']];
  let body;
  if (recipeTab === 'ing') {
    body = ing.length ? `<div class="checks">${ing.map((l, i) => `<label class="check"><input type="checkbox" id="ing${i}"><span>${esc(l)}</span></label>`).join('')}</div>` : emptyPart('No ingredients yet.', m.id);
  } else if (recipeTab === 'method') {
    body = steps.length ? `<ol class="steps">${steps.map((l) => `<li><span>${esc(l)}</span></li>`).join('')}</ol>` : emptyPart('No method yet.', m.id);
  } else {
    body = (m.notes || '').trim() ? `<div class="notes">${esc(m.notes.trim())}</div>` : emptyPart('No notes yet.', m.id);
  }
  const meta = [m.time ? `<span class="tag">${m.time} min</span>` : '', m.serves ? `<span class="tag">Serves ${m.serves}</span>` : ''].join('');
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/dinners" aria-label="Back">${ICON.back}</button><span class="spacer"></span>
      <button type="button" class="icon-btn ${m.fav ? 'on' : ''}" data-act="toggle-fav" data-id="${m.id}" aria-pressed="${m.fav ? 'true' : 'false'}" aria-label="Family favourite" style="font-size:19px">★</button>
      <a class="icon-btn" href="#/meal/${m.id}/edit" aria-label="Edit meal">${ICON.edit}</a></div>
    ${photoHero(m.photo, m.name)}
    <div class="head-left"><span class="eyebrow gold">${m.fav ? '★ Family favourite' : 'Dinner idea'}</span><h1 class="title">${esc(m.name)}</h1></div>
    ${(m.cats || []).length || meta ? `<div class="meta">${catNames(m.cats).map((n) => `<span class="tag gold">${esc(n)}</span>`).join('')}${meta}</div>` : ''}
    <span class="small muted history-line">${esc(historyLine(m))}</span>
    ${likesBlock(m)}
    <div class="hero-actions" style="margin-top:0"><button type="button" class="btn sm" data-act="plan-meal" data-id="${m.id}">${ICON.cal}Add to planner</button>${ing.length ? `<button type="button" class="btn sm" data-act="need-from-meal" data-id="${m.id}" style="border-color:var(--sage-line);color:var(--sage)">${ICON.plus}Items we need</button>` : ''}</div>
    <div class="seg recipe-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" aria-selected="${recipeTab === k}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
    <div>${body}</div>
  </section>`;
}

function emptyPart(msg, id) {
  return `<div class="empty"><span class="muted small">${esc(msg)}</span><a class="btn sm" href="#/meal/${id}/edit">${ICON.edit}Add it now</a></div>`;
}

function viewMealEdit(id, preset) {
  const existing = id ? mealById(id) : null;
  if (id && !existing) return notFound('This meal may have been deleted.', '#/dinners');
  const key = id || 'new';
  if (!editDraft || editDraft.key !== key) {
    const base = existing || { name: '', fav: preset === 'fav', cats: preset && preset !== 'fav' && catById(preset) ? [preset] : [], time: '', serves: '', ingredients: '', method: '', notes: '' };
    editDraft = { key, ...JSON.parse(JSON.stringify(base)) };
    editDraft.photoData = photoSrc(editDraft.photo);
    editDraft.photoChanged = false;
  }
  const d = editDraft;
  const catBlocks = SEED.groups.map((g) => {
    const cats = S.categories.filter((c) => c.group === g.id).sort(byName);
    if (!cats.length) return '';
    return `<div class="group-label">${esc(g.name)}</div><div class="chips">${cats.map((c) => `<button type="button" class="chip ${d.cats.includes(c.id) ? 'on' : ''}" data-act="toggle-cat" data-id="${c.id}" aria-pressed="${d.cats.includes(c.id)}">${esc(c.name)}</button>`).join('')}</div>`;
  }).join('');
  return `<section class="screen no-nav">
    <div class="topbar"><button type="button" class="link-btn" data-act="cancel-edit" data-fallback="${existing ? '#/meal/' + id : '#/dinners'}">Cancel</button>
      <strong>${existing ? 'Edit meal' : 'New meal'}</strong>
      <button type="button" class="btn gold sm" data-act="save-meal">Save</button></div>
    <form class="form" id="meal-form" onsubmit="return false">
      <label class="field"><span>Meal name</span><input id="f-name" maxlength="80" value="${esc(d.name)}" placeholder="e.g. Chicken Adobo" autocomplete="off"></label>
      <div class="err" id="f-err" hidden>Please enter a meal name.</div>
      ${photoField(d, 'meal')}
      <label class="switch"><span>★ Family favourite</span><input type="checkbox" id="f-fav" ${d.fav ? 'checked' : ''}></label>
      <div class="field"><span class="field-label">Categories</span>${catBlocks}
        <div class="chips"><button type="button" class="chip add" data-act="new-cat-inline">${ICON.plus.replace('<svg', '<svg width="16" height="16" style="fill:none;stroke:currentColor;stroke-width:2.2"')}New category</button></div></div>
      <div class="two">
        <label class="field"><span>Time (minutes)</span><input id="f-time" type="number" inputmode="numeric" min="0" max="999" value="${esc(d.time)}" placeholder="Optional"></label>
        <label class="field"><span>Serves</span><input id="f-serves" type="number" inputmode="numeric" min="0" max="99" value="${esc(d.serves)}" placeholder="Optional"></label>
      </div>
      <label class="field"><span>Ingredients</span><textarea id="f-ing" placeholder="One per line, e.g.&#10;1 kg chicken thighs&#10;1/3 cup soy sauce">${esc(d.ingredients)}</textarea><span class="hint">One ingredient per line.</span></label>
      <label class="field"><span>Method</span><textarea id="f-method" placeholder="One step per line">${esc(d.method)}</textarea><span class="hint">Each line becomes a numbered step.</span></label>
      <label class="field"><span>Notes</span><textarea id="f-notes" placeholder="Tips, swaps, what the kids think…" style="min-height:90px">${esc(d.notes)}</textarea></label>
      ${existing ? '<button type="button" class="btn danger block" data-act="delete-meal">Delete this meal</button>' : ''}
    </form>
  </section>`;
}

function readForm() {
  const d = editDraft;
  d.name = $('#f-name').value;
  d.fav = $('#f-fav').checked;
  d.cats = $$('[data-act="toggle-cat"].on').map((b) => b.dataset.id);
  d.time = $('#f-time').value;
  d.serves = $('#f-serves').value;
  d.ingredients = $('#f-ing').value;
  d.method = $('#f-method').value;
  d.notes = $('#f-notes').value;
  return d;
}

function viewSettings() {
  const lastExport = S.settings.lastExport ? new Date(S.settings.lastExport).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/home" aria-label="Back">${ICON.back}</button><span class="spacer"></span></div>
    <div style="display:flex;align-items:center;gap:16px"><img class="logo-big" src="icons/logo-dark-256.png" alt="LyndSync logo"><div class="head-left"><h1 class="title md">LyndSync</h1><span class="muted small">Version ${VERSION}</span></div></div>
    <h2 class="section-label">Sync</h2>
    <div class="list">${syncRows()}</div>
    <h2 class="section-label" id="fam-section">Family &amp; dinner rotation</h2>
    <div class="list">${famSettingsRows()}</div>
    <h2 class="section-label">Backup</h2>
    <div class="list">
      ${dropboxRows()}
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Save a backup file to the phone</span><span class="muted small">Last saved: ${esc(lastExport)}</span></div><button type="button" class="btn sm" data-act="export">${ICON.download}Save</button></div>
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Restore from a backup file</span><span class="muted small">${Sync.state() === 'ready' ? 'Replaces the shared lists for everyone' : "Replaces what's on this phone"}</span></div><label class="btn sm" style="cursor:pointer">${ICON.upload}Restore<input type="file" id="import-file" accept=".json,application/json" hidden></label></div>
    </div>
    <h2 class="section-label">App</h2>
    <div class="list">
      ${installPrompt ? `<div class="set-row"><div class="r-main"><span style="font-weight:600">Install LyndSync</span><span class="muted small">Adds it to the home screen</span></div><button type="button" class="btn gold sm" data-act="install">Install</button></div>` : ''}
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Check for updates</span><span class="muted small">Looks for a newer version</span></div><button type="button" class="btn sm" data-act="check-update">Check</button></div>
      <div class="set-row"><div class="r-main"><span style="font-weight:600">On this phone</span><span class="muted small">${S.meals.length} meal${S.meals.length === 1 ? '' : 's'} · ${S.categories.length} categories · ${Object.keys(S.plan).length} planned nights · ${S.staples.items.length} staples · ${S.wish.items.length} wish list &amp; inventory items · ${Object.keys(S.photos).length} photos (${photoKB()} KB)</span></div></div>
    </div>
  </section>`;
}

/* ---------- Sync (v1.07) ---------- */
function homeName() { const me = Sync.me(); return me && me.key !== 'other' ? me.name : 'Lyndsey'; }
function syncCard() {
  const st = Sync.state(); const me = Sync.me();
  if (st === 'waiting') {
    return me && me.key === 'lyndsey'
      ? `<a class="hero" href="#/settings"><span class="eyebrow sage">Sync</span><span class="big">Share your lists</span><span class="small muted">One tap in Settings shares LyndSync with Shaun's phone and the kitchen assistant.</span></a>`
      : `<div class="hero"><span class="eyebrow sage">Sync</span><span class="big">Waiting for Lyndsey</span><span class="small muted">Once Lyndsey signs in on her phone and shares her lists, they appear here.</span></div>`;
  }
  if (st === 'signed-out' && S.settings.syncSkip) return `<a class="row" href="#/signin"><div class="r-main"><span class="r-name">Turn on sync</span><span class="r-sub">Sign in to share LyndSync between phones</span></div>${ICON.chev}</a>`;
  if (st === 'error') return `<a class="row" href="#/settings"><div class="r-main"><span class="r-name">Sync problem</span><span class="r-sub">${esc(Sync.error())}</span></div>${ICON.chev}</a>`;
  return '';
}
function syncRows() {
  const st = Sync.state(); const me = Sync.me();
  const row = (t, sub, btn) => `<div class="set-row"><div class="r-main"><span style="font-weight:600">${t}</span><span class="muted small">${sub}</span></div>${btn || ''}</div>`;
  if (st === 'off') return row('Sync', esc(Sync.error() || 'Starting…'));
  if (st === 'signed-out') return row('Sync is off', 'Sign in to share LyndSync with the family and the kitchen assistant', '<a class="btn gold sm" href="#/signin">Sign in</a>');
  if (st === 'checking') return row('Sync', 'Connecting…');
  if (st === 'error') return row('Sync problem', esc(Sync.error()), '<button type="button" class="btn sm" data-act="sync-retry">Retry</button>')
    + row('Sign out', esc(Sync.email()), '<button type="button" class="btn sm danger" data-act="sync-signout">Sign out</button>');
  const who = row('Signed in', `${esc(me ? me.name : '')} · ${esc(Sync.email())}`);
  const acct = row('Change password', 'Emails you a link to choose a new password', '<button type="button" class="btn sm" data-act="sync-reset">Send link</button>')
    + row('Sign out', 'LyndSync stays on this phone', '<button type="button" class="btn sm danger" data-act="sync-signout">Sign out</button>');
  if (st === 'waiting') {
    const c = Sync.localSummary();
    return who + row('Share this phone\'s lists', `Nothing is shared yet. Do this on Lyndsey's phone: it shares ${c.meals} meals, ${c.staples} staples, ${c.wish} wish list &amp; inventory items and ${c.plan} planned nights.`, '<button type="button" class="btn gold sm" data-act="sync-share">Share</button>') + acct;
  }
  return who + row('Synced', 'Changes appear on every phone and the kitchen assistant within seconds. Photos stay on the phone that took them.') + acct;
}
function viewSignIn() {
  return `<section class="screen">
    <div style="display:flex;align-items:center;gap:16px;margin-top:24px"><img class="logo-big" src="icons/logo-dark-256.png" alt="LyndSync logo"><div class="head-left"><h1 class="title md">Sign in</h1><span class="muted small">Shares LyndSync between phones and the kitchen assistant</span></div></div>
    <div class="list" style="padding:16px;display:flex;flex-direction:column;gap:12px">
      <label class="field"><span>Email</span><input id="si-email" type="email" autocomplete="username" inputmode="email" value="${esc(S.settings.lastEmail || '')}"></label>
      <label class="field"><span>Password</span><input id="si-pw" type="password" autocomplete="current-password"></label>
      <p id="si-msg" class="small" style="margin:0" hidden></p>
      <button type="button" class="btn gold block" data-act="sync-signin">Sign in</button>
      <button type="button" class="link-btn" data-act="sync-forgot" style="align-self:center">Forgot password?</button>
    </div>
    <button type="button" class="link-btn" data-act="sync-skip" style="align-self:center">Use on this phone only for now</button>
  </section>`;
}
function signInMsg(text, bad) { const m = $('#si-msg'); if (!m) { toast(text); return; } m.hidden = false; m.textContent = text; m.style.color = bad ? 'var(--danger)' : 'var(--sage)'; }
async function syncAction(act) {
  if (act === 'sync-signin') {
    const email = ($('#si-email') || {}).value || ''; const pw = ($('#si-pw') || {}).value || '';
    if (!email.trim() || !pw) { signInMsg('Enter your email and password', true); return; }
    signInMsg('Signing in…');
    try {
      await Sync.signIn(email, pw);
      S.settings.lastEmail = email.trim(); S.settings.syncSkip = false; await DB.set('settings', S.settings);
      replaceHash('#/home'); toast('Signed in');
    } catch (e) { signInMsg(e.message, true); }
    return;
  }
  if (act === 'sync-forgot') {
    const email = ($('#si-email') || {}).value || '';
    if (!email.trim()) { signInMsg('Type your email above first, then tap Forgot password', true); return; }
    try { await Sync.resetPassword(email); signInMsg('Check your email for a link to choose a new password.'); } catch (e) { signInMsg(e.message, true); }
    return;
  }
  if (act === 'sync-skip') { S.settings.syncSkip = true; await DB.set('settings', S.settings); replaceHash('#/home'); return; }
  if (act === 'sync-reset') {
    try { await Sync.resetPassword(Sync.email()); toast('Reset link sent to ' + Sync.email()); } catch (e) { toast(e.message); }
    return;
  }
  if (act === 'sync-signout') {
    const ok = await confirmSheet('Sign out?', 'LyndSync stays on this phone, but changes stop syncing until you sign in again.', 'Sign out', true);
    if (!ok) return;
    await Sync.signOut(); toast('Signed out'); refresh(); return;
  }
  if (act === 'sync-retry') { location.reload(); return; }
  if (act === 'sync-share') {
    const c = Sync.localSummary();
    const ok = await confirmSheet('Share this phone\'s LyndSync?', `This shares ${c.meals} meals, ${c.staples} staples, ${c.wish} wish list & inventory items and ${c.plan} planned nights with Shaun's phone and the kitchen assistant. Photos stay on this phone. Only do this on Lyndsey's phone.`, 'Share', false);
    if (!ok) return;
    toast('Sharing…');
    try { await Sync.shareThisPhone(); toast('Shared. Sync is on.'); } catch (e) { toast(e.message); }
    refresh(); return;
  }
}

/* ---------- Photos ---------- */
function cleanPhotos(obj) {
  const out = {};
  if (obj && typeof obj === 'object') Object.keys(obj).forEach((k) => { const v = obj[k]; if (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) out[k] = v; });
  return out;
}
const photoSrc = (id) => (id && S.photos[id]) || null;
function photoKB() { return Math.round(Object.values(S.photos).reduce((n, v) => n + v.length * 0.75, 0) / 1024); }
function thumb(id) { const src = photoSrc(id); return src ? `<img class="thumb" src="${esc(src)}" alt="" loading="lazy">` : ''; }
function photoHero(id, name) { const src = photoSrc(id); return src ? `<button type="button" class="photo-hero" data-act="ph-view" data-id="${esc(id)}" aria-label="View photo of ${esc(name)}"><img src="${esc(src)}" alt="Photo of ${esc(name)}"></button>` : ''; }
function photoField(d, target) {
  if (d.photoData) {
    return `<div class="field"><span class="field-label">Photo</span><div class="photo-edit"><img src="${esc(d.photoData)}" alt="Selected photo">
      <div class="pe-actions"><button type="button" class="btn sm" data-act="ph-edit" data-target="${target}">Rotate / crop</button><button type="button" class="btn sm" data-act="ph-gallery" data-target="${target}">Change</button><button type="button" class="btn sm danger" data-act="ph-remove" data-target="${target}">Remove</button></div></div></div>`;
  }
  return `<div class="field"><span class="field-label">Photo <span style="font-weight:500">(optional)</span></span><div class="photo-add">
    <button type="button" class="btn sm" data-act="ph-camera" data-target="${target}">Take photo</button><button type="button" class="btn sm" data-act="ph-gallery" data-target="${target}">Choose from gallery</button></div></div>`;
}
async function commitPhoto(d) {
  if (!d.photoChanged) return d.photo || null;
  await dropPhoto(d.photo, true);
  let id = null;
  if (d.photoData) { id = 'p' + uid(); S.photos[id] = d.photoData; }
  await save('photos');
  return id;
}
async function dropPhoto(id, noSave) {
  if (!id || !S.photos[id]) return;
  delete S.photos[id];
  if (!noSave) await save('photos');
}
async function photoAction(act, el) {
  if (act === 'ph-view') { const src = photoSrc(el.dataset.id); if (src) Photo.view(src); return; }
  const isWish = el.dataset.target === 'wish';
  const draft = isWish ? readWishForm() : readForm();
  if (act === 'ph-remove') { draft.photoData = null; draft.photoChanged = true; route(); return; }
  let src;
  if (act === 'ph-edit') src = draft.photoData;
  else { src = await Photo.pick(act === 'ph-camera'); if (!src) return; }
  const out = await Photo.edit(src);
  if (!out) return;
  draft.photoData = out; draft.photoChanged = true;
  route();
}

/* ---------- Meal planner ---------- */
let planWeek = null;   // Monday of the week being viewed
let planDay = null;    // selected day key
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function dkey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fromKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
function weekStart(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function planEntry(k) {
  const e = S.plan[k];
  if (!e) return null;
  const ok = (e.mealId && mealById(e.mealId)) || (e.note && e.note.trim());
  return ok ? e : null;
}
// v1.09: a night can have extra dishes as well as its main dinner: { mealId, extra: [mealId, …], note }
const MAX_EXTRA = 4;
function dishIds(e) { if (!e || !e.mealId) return []; return [e.mealId].concat((e.extra || []).filter((id) => id !== e.mealId && mealById(id))); }
function dishes(e) { return dishIds(e).map(mealById).filter(Boolean); }
const extraDishes = (e) => dishes(e).slice(1);
function dayLabel(k, long) { return fromKey(k).toLocaleDateString('en-AU', long ? { weekday: 'long', day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' }); }
function weekLabel(ws) {
  const we = addDays(ws, 6);
  const m1 = ws.toLocaleDateString('en-AU', { month: 'short' });
  const m2 = we.toLocaleDateString('en-AU', { month: 'short' });
  return m1 === m2 ? `${ws.getDate()} – ${we.getDate()} ${m2}` : `${ws.getDate()} ${m1} – ${we.getDate()} ${m2}`;
}
function weekName(ws) {
  const diff = Math.round((ws - weekStart(new Date())) / 864e5 / 7);
  return diff === 0 ? 'This week' : diff === 1 ? 'Next week' : diff === -1 ? 'Last week' : weekLabel(ws);
}
async function setPlan(k, patch) {
  const e = Object.assign({}, S.plan[k] || {}, patch);
  if (!e.mealId) delete e.mealId;
  if (!e.note || !e.note.trim()) delete e.note;
  if (e.mealId && Array.isArray(e.extra)) e.extra = Array.from(new Set(e.extra.filter((id) => id && id !== e.mealId))).slice(0, MAX_EXTRA);
  if (!e.mealId || !Array.isArray(e.extra) || !e.extra.length) delete e.extra;
  if (e.mealId || e.note) S.plan[k] = e; else delete S.plan[k];
  histReset();
  await save('plan');
}

function viewPlan() {
  const today = dkey(new Date());
  if (!planWeek) planWeek = weekStart(new Date());
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(planWeek, i)));
  if (!planDay || !days.includes(planDay)) planDay = days.includes(today) ? today : days[0];
  const isThisWeek = days.includes(today);
  const strip = days.map((k, i) => {
    const e = planEntry(k);
    const cls = [k === planDay ? 'on' : '', k === today ? 'today' : '', !e ? 'empty' : ''].join(' ');
    const dot = e ? (e.mealId ? 'meal' : 'note') : 'none';
    return `<button type="button" class="day ${cls}" data-act="plan-select" data-day="${k}" aria-pressed="${k === planDay}" aria-label="${esc(dayLabel(k, true))}"><span class="d-w">${DAY_SHORT[i].charAt(0)}</span><span class="d-n">${fromKey(k).getDate()}</span><span class="d-dot ${dot}"></span></button>`;
  }).join('');
  const sel = planEntry(planDay);
  const meal = sel && sel.mealId ? mealById(sel.mealId) : null;
  const extras = meal ? extraDishes(sel) : [];
  let card;
  if (meal) {
    const sub = [catNames(meal.cats).slice(0, 2).join(' · '), meal.time ? meal.time + ' min' : ''].filter(Boolean).join(' · ');
    card = `<a class="big" href="#/meal/${meal.id}">${esc(meal.name)}${meal.fav ? ' <span style="color:var(--gold)">★</span>' : ''}</a>
      ${sub ? `<span class="small muted">${esc(sub)}</span>` : ''}
      ${extras.length ? `<div class="dish-list"><span class="field-label">Also</span>${extras.map((x) => `<div class="dish"><a class="dish-name" href="#/meal/${x.id}">${esc(x.name)}${x.fav ? ' <span style="color:var(--gold)">★</span>' : ''}</a><button type="button" class="dish-btn" data-act="plan-dish-main" data-id="${x.id}">Make main</button><button type="button" class="dish-btn" data-act="plan-dish-remove" data-id="${x.id}" aria-label="Remove ${esc(x.name)}">✕</button></div>`).join('')}</div>` : ''}
      ${sel.note ? `<span class="plan-note">${esc(sel.note)}</span>` : ''}
      ${planHomeLine(planDay, dishes(sel))}
      <div class="hero-actions"><a class="btn gold sm" href="#/meal/${meal.id}">Open recipe</a><button type="button" class="btn sm" data-act="plan-pick">Swap</button>${extras.length < MAX_EXTRA ? `<button type="button" class="btn sm" data-act="plan-add-dish">${ICON.plus}Another dish</button>` : ''}<button type="button" class="btn sm" data-act="plan-note">${sel.note ? 'Edit note' : 'Add note'}</button></div>`;
  } else if (sel) {
    card = `<span class="big">${esc(sel.note)}</span>
      ${planHomeLine(planDay, [])}
      <div class="hero-actions"><button type="button" class="btn gold sm" data-act="plan-pick">Pick a dinner</button><button type="button" class="btn sm" data-act="plan-note">Edit note</button></div>`;
  } else {
    card = `<span class="big muted">Nothing planned</span>
      ${planHomeLine(planDay, [])}
      <div class="hero-actions"><button type="button" class="btn gold sm" data-act="plan-pick">${ICON.plus}Pick a dinner</button><button type="button" class="btn sm" data-act="plan-note">Add a note</button></div>`;
  }
  const planned = days.filter((k) => planEntry(k)).length;
  const canFill = S.meals.length && fillTargets(planWeek).length;
  const canClear = days.some((k) => k >= today && planEntry(k));
  const rows = days.map((k, i) => {
    const e = planEntry(k);
    const m = e && e.mealId ? mealById(e.mealId) : null;
    const main = m ? esc(m.name) + (m.fav ? ' <span class="star">★</span>' : '') : e ? `<span class="muted">${esc(e.note)}</span>` : '<span style="color:var(--gold)">+ Pick a dinner</span>';
    const more = m ? extraDishes(e).map((x) => x.name) : [];
    const sub = (more.length ? `<span class="r-sub" style="color:var(--gold)">+ ${esc(more.join(', '))}</span>` : '') + (m && e.note ? `<span class="r-sub">${esc(e.note)}</span>` : '') + planRowWarn(k, m ? dishes(e) : []);
    return `<button type="button" class="row plan-row ${k === planDay ? 'sel' : ''}" data-act="plan-select" data-day="${k}"><span class="pr-day ${k === today ? 'today' : ''}">${DAY_SHORT[i].toUpperCase()}<b>${fromKey(k).getDate()}</b></span><span class="r-main"><span class="r-name">${main}</span>${sub}</span></button>`;
  }).join('');
  return `<section class="screen">
    <div class="head"><div class="head-left"><span class="eyebrow">${esc(weekLabel(planWeek))}</span><h1 class="title">${esc(weekName(planWeek))}</h1></div>
      <button type="button" class="icon-btn" data-act="plan-share" aria-label="Share this week's plan" style="color:var(--gold)">${ICON.upload}</button></div>
    <div class="weeknav"><button type="button" class="icon-btn" data-act="plan-week" data-step="-1" aria-label="Previous week">${ICON.back}</button>
      ${isThisWeek ? '<span class="muted small">Arrows change the week</span>' : '<button type="button" class="btn sm" data-act="plan-week" data-step="0">Back to this week</button>'}
      <button type="button" class="icon-btn" data-act="plan-week" data-step="1" aria-label="Next week" style="transform:scaleX(-1)">${ICON.back}</button></div>
    <div class="daystrip">${strip}</div>
    <div class="hero"><div class="hero-top"><span class="eyebrow gold">${esc(dayLabel(planDay, true))}${planDay === today ? ' · Tonight' : ''}</span>${sel ? '<button type="button" class="clear-link" data-act="plan-clear">Clear</button>' : ''}</div>${card}</div>
    <h2 class="section-label">The week <span>${planned} of 7 planned</span></h2>
    <div class="list">${rows}</div>
    ${canFill ? '<button type="button" class="btn gold block" data-act="fam-fill">Fill empty nights</button>' : ''}
    ${weekIngredients(days).length ? '<button type="button" class="btn block" data-act="need-from-week" style="border-color:var(--sage-line);color:var(--sage)">+ Add this week\'s ingredients to Items we need</button>' : ''}
    ${canClear ? `<button type="button" class="link-btn" data-act="plan-clear-week" style="align-self:center">${isThisWeek ? 'Clear the rest of this week' : 'Clear this week'}</button>` : ''}
  </section>`;
}

let pickMode = 'main';   // v1.09: 'main' picks the night's dinner, 'add' adds another dish
function pickList(q, k) {
  const t = (q || '').trim().toLowerCase();
  const cur = S.plan[k] && S.plan[k].mealId;
  const adding = pickMode === 'add';
  const have = new Set(adding ? dishIds(S.plan[k]) : []);
  const match = S.meals.filter((m) => !have.has(m.id) && (!t || m.name.toLowerCase().includes(t) || catNames(m.cats).some((n) => n.toLowerCase().includes(t)))).sort(byName);
  const ago = (m) => { const t = lastHadShort(m); return t ? ` <span class="muted small">· ${esc(t)}</span>` : ''; };
  const btn = (m) => `<button type="button" data-act="plan-set" data-id="${m.id}">${m.fav ? '<span style="color:var(--gold)">★</span> ' : ''}${esc(m.name)}${m.id === cur ? ' <span class="muted small">(current)</span>' : ago(m)}</button>`;
  const typed = (q || '').trim();
  const exact = typed && S.meals.some((m) => m.name.trim().toLowerCase() === typed.toLowerCase());
  const addNew = typed && !exact ? (adding
    ? `<div class="menu new-meal-opts"><button type="button" data-act="plan-new-meal" data-name="${esc(typed)}"><span style="color:var(--gold)">+</span> Add "${esc(typed)}" to Dinner ideas and to this night</button></div>`
    : `<div class="menu new-meal-opts"><button type="button" data-act="plan-new-meal" data-name="${esc(typed)}"><span style="color:var(--gold)">+</span> Add "${esc(typed)}" to Dinner ideas and plan it</button><button type="button" data-act="plan-once" data-name="${esc(typed)}"><span class="muted">↳</span> Plan "${esc(typed)}" just this once <span class="muted small">(not saved)</span></button></div>`) : '';
  const hint = !typed ? (adding ? '<p class="muted small">Pick a side, salad or second main to cook as well. Type a name to add a new one.</p>' : '<p class="muted small">Type a dinner name above. If it isn\'t in your list yet, you can add it right here.</p>') : '';
  if (!S.meals.length) return hint + addNew;
  if (!match.length) return addNew;
  const favs = match.filter((m) => m.fav);
  const rest = match.filter((m) => !m.fav);
  return hint + addNew + (!typed && !adding ? pickSuggestions(k) : '') + (favs.length ? `<div class="group-label">Family favourites</div><div class="menu">${favs.map(btn).join('')}</div>` : '')
    + (rest.length ? `<div class="group-label">${favs.length ? 'All other meals' : 'All meals'}</div><div class="menu">${rest.map(btn).join('')}</div>` : '');
}

function openPicker(mode) {
  const k = planDay;
  pickMode = mode === 'add' ? 'add' : 'main';
  const adding = pickMode === 'add';
  openSheet(`<h2>${adding ? 'Another dish for ' : 'Dinner for '}${esc(dayLabel(k, true))}</h2>
    <label class="search">${ICON.search}<input id="pk-q" type="search" placeholder="Search or type a new dinner" aria-label="Search or type a new dinner" autocomplete="off"></label>
    <div class="chips" ${adding ? 'hidden' : ''}><button type="button" class="chip" data-act="plan-quick" data-note="Takeaway night">Takeaway night</button><button type="button" class="chip" data-act="plan-quick" data-note="Leftovers">Leftovers</button><button type="button" class="chip" data-act="plan-quick" data-note="Eating out">Eating out</button></div>
    <div id="pk-list">${pickList('', k)}</div>
    <button type="button" class="btn block" data-act="close-sheet">Cancel</button>`);
  const q = $('#pk-q');
  q.addEventListener('input', () => { $('#pk-list').innerHTML = pickList(q.value, k); });
}

function openNote() {
  const k = planDay;
  const cur = (S.plan[k] && S.plan[k].note) || '';
  openSheet(`<h2>Note for ${esc(dayLabel(k, true))}</h2>
    <label class="field"><span>Note</span><input id="pn-text" maxlength="80" value="${esc(cur)}" placeholder="e.g. Takeaway night, Brooke at a party"></label>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn gold" data-act="plan-note-save">Save</button></div>`);
}

function planShareText(ws) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(ws, i)));
  const out = [`Dinners ${weekLabel(ws)}`];
  days.forEach((k, i) => {
    const e = planEntry(k);
    const m = e && e.mealId ? mealById(e.mealId) : null;
    const what = m ? dishes(e).map((x) => x.name).join(' + ') + (e.note ? ` (${e.note})` : '') : e ? e.note : '—';
    out.push(`${DAY_SHORT[i]} ${fromKey(k).getDate()}: ${what}`);
  });
  out.push('', 'Sent from LyndSync');
  return out.join('\n');
}

function shareSheet(title, text) {
  openSheet(`<h2>${esc(title)}</h2>
    <div class="share-preview">${esc(text)}</div>
    <div class="share-grid">
      <a class="btn" href="sms:?body=${encodeURIComponent(text)}">SMS</a>
      ${navigator.share ? '<button type="button" class="btn gold" data-act="share-native">Messenger / more</button>' : ''}
      <button type="button" class="btn" data-act="share-copy">Copy</button>
    </div>
    <button type="button" class="btn block" data-act="close-sheet">Close</button>`);
  shareSheet.text = text;
  shareSheet.title = title;
}

function planMealSheet(mealId, step) {
  const m = mealById(mealId);
  if (!m) return;
  const ws = addDays(weekStart(new Date()), 7 * (step || 0));
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(ws, i)));
  const rows = days.map((k) => {
    const e = planEntry(k);
    const em = e && e.mealId ? mealById(e.mealId) : null;
    const cur = em ? dishes(e).map((x) => x.name).join(' + ') : e ? e.note : '';
    return `<button type="button" data-act="plan-meal-set" data-id="${m.id}" data-day="${k}">${esc(dayLabel(k))}${cur ? ` <span class="muted small">— ${esc(cur)}</span>` : ''}</button>`;
  }).join('');
  openSheet(`<h2>Plan ${esc(m.name)}</h2>
    <div class="chips"><button type="button" class="chip ${step === -1 ? 'on' : ''}" data-act="plan-meal" data-id="${m.id}" data-step="-1">Last week</button><button type="button" class="chip ${!step ? 'on' : ''}" data-act="plan-meal" data-id="${m.id}" data-step="0">This week</button><button type="button" class="chip ${step === 1 ? 'on' : ''}" data-act="plan-meal" data-id="${m.id}" data-step="1">Next week</button></div>
    <p class="muted small" style="margin:0">Pick a past night to record that you had it.</p>
    <div class="menu">${rows}</div>
    <button type="button" class="btn block" data-act="close-sheet">Cancel</button>`);
}

/* ---------- Items we need ---------- */
let needSection = null;
let needOnly = false;
function seedStaples() {
  const sections = []; const items = [];
  SEED.staples.forEach((sec, i) => {
    const sid = 's' + (i + 1);
    const subs = sec.subs.map(([name, list], j) => {
      const bid = sid + 'b' + (j + 1);
      list.forEach((n, k) => items.push({ id: bid + 'i' + (k + 1), name: n, section: sid, sub: bid, need: false, qty: '', note: '' }));
      return { id: bid, name };
    });
    sections.push({ id: sid, name: sec.name, subs });
  });
  return { sections, items };
}
const secById = (id) => S.staples.sections.find((x) => x.id === id);
const itemById = (id) => S.staples.items.find((x) => x.id === id);
const needCount = (secId) => S.staples.items.filter((i) => i.need && (!secId || i.section === secId)).length;
function subName(it) { const sec = secById(it.section); const sb = sec && sec.subs.find((b) => b.id === it.sub); return sb ? sb.name : ''; }

function viewNeed() {
  const secs = S.staples.sections;
  if (!secs.length) return `<section class="screen"><div class="head"><h1 class="title">Items we need</h1></div><div class="empty"><span class="e-title">No sections yet</span><a class="btn gold sm" href="#/need/manage">Add a section</a></div></section>`;
  if (!needSection || !secById(needSection)) needSection = secs[0].id;
  const sec = secById(needSection);
  const total = needCount();
  const chips = secs.map((x) => `<button type="button" class="chip sage-chip ${x.id === needSection ? 'on' : ''}" data-act="need-sec" data-id="${x.id}">${esc(x.name)}${needCount(x.id) ? ` · ${needCount(x.id)}` : ''}</button>`).join('')
    + `<button type="button" class="chip sage-chip ${needOnly ? 'on' : ''}" data-act="need-only" aria-pressed="${needOnly}">Needed only</button>`;
  const banner = total
    ? `<div class="need-banner"><div class="r-main"><span class="nb-title">${total} item${total === 1 ? '' : 's'} to buy</span><span class="small">Send the list, then reset when the shopping's done</span></div>
        <div class="hero-actions" style="margin-top:0"><button type="button" class="btn sm sage" data-act="need-share">${ICON.upload}Send list</button><button type="button" class="btn sm" data-act="need-done">Shopping done</button></div></div>`
    : `<div class="need-banner"><div class="r-main"><span class="nb-title">All stocked</span><span class="small">Tap <b>Need</b> on anything that's running low</span></div></div>`;
  const blocks = sec.subs.map((b) => {
    let items = S.staples.items.filter((i) => i.section === sec.id && i.sub === b.id).sort(byName);
    const n = items.filter((i) => i.need).length;
    if (needOnly) items = items.filter((i) => i.need);
    if (needOnly && !items.length) return '';
    const rows = items.map((i) => {
      const me = Sync.me();
      const who = i.need && i.needBy && (!me || i.needBy !== me.name) ? 'added by ' + i.needBy : '';
      const sub = [i.qty, i.note, who].filter(Boolean).join(' · ');
      return `<div class="row need-row ${i.need ? 'is-need' : ''}"><button type="button" class="r-main as-btn" data-act="need-edit" data-id="${i.id}"><span class="r-name">${esc(i.name)}</span>${sub ? `<span class="r-sub">${esc(sub)}</span>` : ''}</button>
        <button type="button" class="pill ${i.need ? 'need' : ''}" data-act="need-toggle" data-id="${i.id}" aria-pressed="${i.need}" aria-label="${esc(i.name)}: ${i.need ? 'needed' : 'have'}">${i.need ? 'Need' : 'Have'}</button></div>`;
    }).join('');
    return `<h2 class="section-label">${esc(b.name)} <span>${n ? `<b style="color:var(--sage)">${n} needed</b>` : ''}<button type="button" class="mini-add" data-act="need-add" data-sec="${sec.id}" data-sub="${b.id}" aria-label="Add to ${esc(b.name)}">+</button></span></h2>
      ${rows ? `<div class="list">${rows}</div>` : `<button type="button" class="empty-row" data-act="need-add" data-sec="${sec.id}" data-sub="${b.id}">+ Add the first item</button>`}`;
  }).join('');
  return `<section class="screen">
    <div class="head"><div class="head-left"><span class="eyebrow sage">${total ? total + ' to buy' : 'Weekly staples'}</span><h1 class="title">Items we need</h1></div>
      <button type="button" class="icon-btn sage" data-act="need-add" data-sec="${sec.id}" aria-label="Add an item">${ICON.plus}</button></div>
    <div class="chips scroll">${chips}</div>
    ${banner}
    ${blocks || '<div class="empty"><span class="e-title">Nothing needed here</span><span class="muted small">Turn off "Needed only" to see everything.</span></div>'}
    <button type="button" class="btn block" data-act="need-paste" style="border-color:var(--sage-line);color:var(--sage)">${ICON.upload}Paste a list (e.g. from Google Keep)</button>
    <p class="muted small" style="text-align:center;margin:0">Tap an item's name to edit, move or delete it. Tip: in Google Keep, open your list → ⋮ → Send → LyndSync.</p>
    <a class="link-btn" href="#/need/manage" style="align-self:center">Manage sections &amp; subcategories</a>
  </section>`;
}

function viewNeedManage() {
  const blocks = S.staples.sections.map((sec) => `<div class="card manage-card">
      <div class="mc-head"><span class="mc-name">${esc(sec.name)}</span><button type="button" class="icon-btn" data-act="need-sec-menu" data-id="${sec.id}" aria-label="${esc(sec.name)} options">${ICON.more}</button></div>
      ${sec.subs.map((b) => {
        const n = S.staples.items.filter((i) => i.sub === b.id).length;
        return `<div class="mc-row"><span>${esc(b.name)} <span class="muted small">· ${n} item${n === 1 ? '' : 's'}</span></span><button type="button" class="icon-btn" data-act="need-sub-menu" data-sec="${sec.id}" data-id="${b.id}" aria-label="${esc(b.name)} options" style="width:40px;height:40px">${ICON.more}</button></div>`;
      }).join('')}
      <button type="button" class="chip add" data-act="need-sub-add" data-id="${sec.id}" style="align-self:flex-start;color:var(--sage)">+ Add subcategory</button>
    </div>`).join('');
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/need" aria-label="Back">${ICON.back}</button><span class="spacer"></span></div>
    <div class="head-left"><h1 class="title">Sections &amp; subcategories</h1><span class="muted small">Sections are the tabs (Cleaning, Food). Subcategories group the items inside them.</span></div>
    ${blocks}
    <button type="button" class="btn sage block" data-act="need-sec-add">${ICON.plus}New section</button>
  </section>`;
}

function textPrompt(title, label, value, placeholder) {
  return new Promise((resolve) => {
    openSheet(`<h2>${esc(title)}</h2><label class="field"><span>${esc(label)}</span><input id="tp-v" maxlength="40" value="${esc(value || '')}" placeholder="${esc(placeholder || '')}"></label>
      <div class="err" id="tp-err" hidden>Please enter a name.</div>
      <div class="actions"><button type="button" class="btn" id="tp-no">Cancel</button><button type="button" class="btn gold" id="tp-yes">Save</button></div>`);
    const done = (v) => { closeSheet(); resolve(v); };
    $('#tp-no').onclick = () => done(null);
    $('.backdrop').onclick = () => done(null);
    $('#tp-yes').onclick = () => { const v = $('#tp-v').value.trim(); if (!v) { $('#tp-err').hidden = false; return; } done(v); };
  });
}

function subOptions(secId, selected) {
  const sec = secById(secId);
  return (sec ? sec.subs : []).map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}

function itemSheet(item, secId, subId) {
  const it = item || { name: '', section: secId || S.staples.sections[0].id, sub: subId || '', need: true, qty: '', note: '' };
  if (!it.sub) it.sub = (secById(it.section).subs[0] || {}).id;
  openSheet(`<h2>${item ? 'Edit item' : 'Add an item'}</h2>
    <label class="field"><span>Item</span><input id="it-name" maxlength="60" value="${esc(it.name)}" placeholder="e.g. Dishwasher tablets" autocomplete="off"></label>
    <div class="err" id="it-err" hidden>Please enter the item.</div>
    <div class="two">
      <label class="field"><span>Section</span><select id="it-sec">${S.staples.sections.map((x) => `<option value="${x.id}" ${x.id === it.section ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Subcategory</span><select id="it-sub">${subOptions(it.section, it.sub)}</select></label>
    </div>
    <div class="two">
      <label class="field"><span>Size / quantity</span><input id="it-qty" maxlength="30" value="${esc(it.qty)}" placeholder="Optional, e.g. 10 kg"></label>
      <label class="field"><span>Note</span><input id="it-note" maxlength="60" value="${esc(it.note)}" placeholder="Optional, e.g. brand"></label>
    </div>
    <label class="switch"><span>Need it now</span><input type="checkbox" id="it-need" ${it.need ? 'checked' : ''}></label>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn sage" data-act="need-save" data-id="${item ? item.id : ''}">Save</button></div>
    ${item ? `<button type="button" class="btn danger block" data-act="need-delete" data-id="${item.id}">Delete item</button>` : ''}`);
  $('#it-sec').addEventListener('change', (ev) => { $('#it-sub').innerHTML = subOptions(ev.target.value); });
}

const QTY_RE = /^((?:about\s+)?[\d\s.,/½¼¾⅓⅔⅛-]+(?:\s*(?:kg|g|grams?|ml|l|litres?|liters?|cups?|tbsp|tsp|tablespoons?|teaspoons?|cloves?|cans?|tins?|packets?|packs?|bunch(?:es)?|pieces?|slices?|x)\b)?(?:\s+of)?)\s+/i;
function parseIngredient(line) {
  const m = line.match(QTY_RE);
  let name = m ? line.slice(m[0].length) : line;
  name = name.replace(/\s*\(.*?\)\s*/g, ' ').replace(/,.*$/, '').trim();
  name = name.charAt(0).toUpperCase() + name.slice(1);
  return { name: name || line, qty: m ? m[1].trim() : '' };
}
function weekIngredients(days) {
  const seen = new Set(); const out = [];
  days.forEach((k) => {
    const e = planEntry(k);
    dishes(e).forEach((m) => lines(m.ingredients).forEach((l) => { const key = l.toLowerCase(); if (!seen.has(key)) { seen.add(key); out.push(l); } }));
  });
  return out;
}
function findItemByName(name) { const n = name.trim().toLowerCase(); return S.staples.items.find((i) => i.name.trim().toLowerCase() === n); }

function ingredientsSheet(title, ingLines) {
  const food = S.staples.sections.find((x) => /food/i.test(x.name)) || S.staples.sections[0];
  if (!food) { toast('Add a section in Items we need first'); return; }
  const pantry = food.subs.find((b) => /pantry/i.test(b.name)) || food.subs[0];
  const rows = ingLines.map((l, i) => {
    const pi = parseIngredient(l);
    const ex = findItemByName(pi.name);
    const tag = ex ? (ex.need ? ' <span class="muted small">— already on the list</span>' : ' <span class="muted small">— in your staples</span>') : '';
    return `<label class="check"><input type="checkbox" class="ing-pick" data-i="${i}" ${ex && ex.need ? '' : 'checked'}><span>${esc(pi.name)}${pi.qty ? ` <span class="muted small">(${esc(pi.qty)})</span>` : ''}${tag}</span></label>`;
  }).join('');
  openSheet(`<h2>${esc(title)}</h2><p class="muted small">Untick anything you already have. Items already in your staples are marked as needed; new ones are added to the subcategory below.</p>
    <div class="checks pick">${rows}</div>
    <div class="two"><label class="field"><span>New items go in</span><select id="ing-sec">${S.staples.sections.map((x) => `<option value="${x.id}" ${x.id === food.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Subcategory</span><select id="ing-sub">${subOptions(food.id, pantry && pantry.id)}</select></label></div>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn sage" data-act="need-ing-add">Add to list</button></div>`);
  $('#ing-sec').addEventListener('change', (ev) => { $('#ing-sub').innerHTML = subOptions(ev.target.value); });
  ingredientsSheet.lines = ingLines;
}

function needShareText(full) {
  const d = new Date().toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  const out = [`${full ? 'Staples list' : 'Items we need'} — ${d}`];
  S.staples.sections.forEach((sec) => {
    const secItems = S.staples.items.filter((i) => i.section === sec.id && (full || i.need));
    if (!secItems.length) return;
    out.push('', sec.name.toUpperCase());
    sec.subs.forEach((b) => {
      const its = secItems.filter((i) => i.sub === b.id).sort(byName);
      if (!its.length) return;
      out.push(b.name);
      its.forEach((i) => out.push(`${full && !i.need ? '◦' : '•'} ${i.name}${i.qty ? ` (${i.qty})` : ''}${i.note ? ` — ${i.note}` : ''}${full && i.need ? '  ← NEED' : ''}`));
    });
  });
  out.push('', 'Sent from LyndSync');
  return out.join('\n');
}

function needShareSheet(full) {
  shareSheet(full ? 'Send full staples list' : 'Send shopping list', needShareText(full));
  const box = $('.sheet .share-preview');
  box.insertAdjacentHTML('beforebegin', `<div class="chips"><button type="button" class="chip sage-chip ${full ? '' : 'on'}" data-act="need-share-mode" data-full="0">Only items needed</button><button type="button" class="chip sage-chip ${full ? 'on' : ''}" data-act="need-share-mode" data-full="1">Full list</button></div>`);
}

/* ---------- Import a shared / pasted list (v1.06) ---------- */
const TICKED_RE = /^\s*(?:☑|✅|✔|✓|\[[xX✓]\])\s*/;
const BULLET_RE = /^\s*(?:☐|⬜|□|▢|\[\s?\]|[-*•·◦▪]|\d+[.)])\s*/;
function normName(n) { return String(n).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/(es|s)$/, ''); }
function matchStaple(name) {
  const n = normName(name);
  if (!n) return null;
  let hit = S.staples.items.find((i) => normName(i.name) === n);
  if (!hit && n.length >= 4) hit = S.staples.items.find((i) => { const m = normName(i.name); return m.length >= 4 && (m.startsWith(n + ' ') || n.startsWith(m + ' ')); });
  return hit || null;
}
function parseSharedList(text, title) {
  const out = [];
  const seen = new Set();
  const ttl = (title || '').trim().toLowerCase();
  String(text || '').split(/\r?\n|,(?=\s*[^\d])/).forEach((raw, idx) => {
    let line = raw.trim();
    if (!line) return;
    if (/^https?:\/\//i.test(line)) return;
    const ticked = TICKED_RE.test(line);
    line = line.replace(TICKED_RE, '').replace(BULLET_RE, '').trim();
    if (!line) return;
    const low = line.toLowerCase();
    if (ttl && low === ttl) return;
    if (idx === 0 && /^(shopping|grocery|groceries)( list)?:?$/i.test(line)) return;
    if (/^(checked items|ticked items|\d+ (checked|ticked) items?)$/i.test(line)) return;
    const pi = parseIngredient(line);
    const key = pi.name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ name: pi.name, qty: pi.qty, ticked, match: matchStaple(pi.name) });
  });
  return out;
}
function allSubOptions(selected) {
  return S.staples.sections.map((sec) => sec.subs.map((b) => `<option value="${sec.id}|${b.id}" ${selected === sec.id + '|' + b.id ? 'selected' : ''}>${esc(sec.name)} › ${esc(b.name)}</option>`).join('')).join('');
}
function defaultSub() {
  if (S.settings.lastImportSub) {
    const [sid, bid] = S.settings.lastImportSub.split('|');
    const sec = secById(sid);
    if (sec && sec.subs.some((b) => b.id === bid)) return S.settings.lastImportSub;
  }
  const food = S.staples.sections.find((x) => /food/i.test(x.name)) || S.staples.sections[0];
  if (!food || !food.subs.length) return '';
  const pantry = food.subs.find((b) => /pantry/i.test(b.name)) || food.subs[0];
  return food.id + '|' + pantry.id;
}
function importSheet(items, source) {
  if (!S.staples.sections.length) { toast('Add a section in Items we need first'); return; }
  if (!items.length) { toast('No items found in that list'); return; }
  const def = defaultSub();
  const rows = items.map((it, i) => {
    const status = it.match
      ? `<span class="imp-tag match">${it.match.need ? 'Already needed' : 'Matches'}: ${esc(it.match.name)} · ${esc(subName(it.match))}</span>`
      : `<select class="imp-sub" data-i="${i}" aria-label="Where to file ${esc(it.name)}">${allSubOptions(def)}</select>`;
    return `<div class="imp-row"><label class="imp-check"><input type="checkbox" class="imp-pick" data-i="${i}" ${it.ticked ? '' : 'checked'}><span class="imp-name">${esc(it.name)}${it.qty ? ` <span class="muted small">(${esc(it.qty)})</span>` : ''}${it.ticked ? ' <span class="muted small">— ticked in your list</span>' : ''}</span></label>${it.match ? status : `<div class="imp-new"><span class="imp-tag new">New item →</span>${status}</div>`}</div>`;
  }).join('');
  const nMatch = items.filter((x) => x.match).length;
  openSheet(`<h2>Add to Items we need</h2>
    <p class="muted small">${esc(source)}: ${items.length} item${items.length === 1 ? '' : 's'} — ${nMatch} match your staples, ${items.length - nMatch} new. Untick anything you don't want.</p>
    <div class="imp-list">${rows}</div>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn sage" data-act="need-import-add">Add to list</button></div>`);
  importSheet.items = items;
}
function pasteSheet() {
  openSheet(`<h2>Paste a list</h2>
    <p class="muted small">Paste a shopping list — one item per line. Ticked items (☑) are left off by default.</p>
    <label class="field"><span>List</span><textarea id="paste-text" placeholder="Milk&#10;2 x bread&#10;Dishwasher tablets" style="min-height:180px"></textarea></label>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn sage" data-act="need-paste-next">Next</button></div>`);
}
function takeSharedList() {
  const sp = new URLSearchParams(location.search);
  if (!sp.has('text') && !sp.has('title') && !sp.has('url')) return null;
  const title = sp.get('title') || '';
  const text = sp.get('text') || '';
  history.replaceState(null, '', location.pathname + '#/need');
  return { title, text: text || title };
}

/* ---------- Dropbox backup ---------- */
let autoTimer = null;
let backupBusy = false;
const fmtWhen = (t) => new Date(t).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function onWifi() {
  if (!navigator.onLine) return false;
  const c = navigator.connection;
  if (!c || !c.type) return true; // browser can't tell — allow
  return c.type === 'wifi' || c.type === 'ethernet';
}

function backupText() {
  return JSON.stringify({ app: 'LyndSync', version: VERSION, exported: new Date().toISOString(), data: { meals: S.meals, categories: S.categories, plan: S.plan, staples: S.staples, wish: S.wish, photos: S.photos, family: S.family } }, null, 2);
}

function dropboxRows() {
  if (!Dropbox.isConnected()) {
    return `<div class="set-row"><div class="r-main"><span style="font-weight:600">Dropbox backup</span><span class="muted small">Not connected. Backs up automatically once connected.</span></div><button type="button" class="btn gold sm" data-act="dbx-connect">Connect</button></div>`;
  }
  const st = S.settings;
  const status = st.backupError ? `<span class="small" style="color:var(--danger)">Last try failed: ${esc(st.backupError)}</span>`
    : `<span class="muted small">Last backup: ${st.lastBackup ? esc(fmtWhen(st.lastBackup)) : 'not yet'}${st.lastChange && st.lastBackup && st.lastChange > st.lastBackup ? ' · changes waiting' : ''}</span>`;
  return `<div class="set-row"><div class="r-main"><span style="font-weight:600">Dropbox backup</span><span class="muted small">${esc(Dropbox.email() || 'Connected')}</span>${status}</div><button type="button" class="btn gold sm" data-act="dbx-backup">Back up now</button></div>
    <div class="set-row"><div class="r-main"><span style="font-weight:600">Restore from Dropbox</span><span class="muted small">Latest copy or one of the last 30 days</span></div><button type="button" class="btn sm" data-act="dbx-restore">Restore</button></div>
    <label class="set-row" style="cursor:pointer"><div class="r-main"><span style="font-weight:600">Auto-backup on Wi-Fi only</span><span class="muted small">${st.wifiOnly === false ? 'Backs up on Wi-Fi or mobile data' : 'Saves your mobile data'}</span></div><span class="switch" style="border:none;background:none;padding:0;min-height:0"><input type="checkbox" data-act="dbx-wifi" ${st.wifiOnly === false ? '' : 'checked'}></span></label>
    <div class="set-row"><div class="r-main"><span style="font-weight:600">Disconnect Dropbox</span><span class="muted small">Backups already in Dropbox are kept</span></div><button type="button" class="btn sm danger" data-act="dbx-disconnect">Disconnect</button></div>`;
}

async function runBackup(manual) {
  if (backupBusy || !Dropbox.isConnected()) return false;
  if (!S.meals.length && !manual) return false; // never auto-upload an empty app over a good backup
  backupBusy = true;
  const started = Date.now();
  try {
    await Dropbox.backup(backupText());
    S.settings.lastBackup = started;
    S.settings.backupError = '';
    if (manual) toast('Backed up to Dropbox');
    return true;
  } catch (e) {
    S.settings.backupError = e.message;
    if (manual) toast(e.message);
    return false;
  } finally {
    backupBusy = false;
    await DB.set('settings', S.settings);
    if (location.hash.startsWith('#/settings') && !$('#sheet-root').innerHTML) route();
  }
}

function needsBackup() {
  const st = S.settings;
  return Dropbox.isConnected() && (st.lastChange || 0) > (st.lastBackup || 0);
}

function autoBackup() {
  if (!needsBackup()) return;
  if (S.settings.wifiOnly !== false && !onWifi()) return;
  runBackup(false);
}

function scheduleAutoBackup() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(autoBackup, 20000); // waits for a pause in editing
}

async function restoreFromDropbox() {
  openSheet('<h2>Restore from Dropbox</h2><p class="muted">Loading backups…</p>');
  let files;
  try { files = await Dropbox.listBackups(); } catch (e) { closeSheet(); toast(e.message); return; }
  const items = [`<button type="button" data-act="dbx-pick" data-path="${Dropbox.LATEST}">Latest backup</button>`]
    .concat(files.map((f) => {
      const m = f.name.match(/(\d{4})-(\d{2})-(\d{2})/);
      const label = m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : f.name;
      return `<button type="button" data-act="dbx-pick" data-path="${esc(f.path)}">${esc(label)}</button>`;
    }));
  openSheet(`<h2>Restore from Dropbox</h2><p class="muted small">Pick a backup. You'll see what's in it before anything is replaced.</p><div class="menu">${items.join('')}<button type="button" data-act="close-sheet">Cancel</button></div>`);
}

async function applyBackup(payload, sourceLabel) {
  const data = payload && payload.app === 'LyndSync' && payload.data;
  if (!data || !Array.isArray(data.meals) || !Array.isArray(data.categories)) { toast('That is not a LyndSync backup'); return false; }
  const when = payload.exported ? new Date(payload.exported).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : 'unknown date';
  const ok = await confirmSheet('Restore this backup?', `${sourceLabel} from ${when} has ${data.meals.length} meals. It will replace the ${S.meals.length} meals ${Sync.state() === 'ready' ? 'for everyone who shares LyndSync' : 'on this phone'}.`, 'Restore', false);
  if (!ok) return false;
  S.meals = data.meals;
  S.categories = data.categories.length ? data.categories : S.categories;
  if (data.plan && typeof data.plan === 'object') S.plan = data.plan;
  if (data.staples && Array.isArray(data.staples.sections) && Array.isArray(data.staples.items)) S.staples = data.staples;
  if (data.wish && Array.isArray(data.wish.cats) && Array.isArray(data.wish.items)) S.wish = data.wish;
  if (data.photos && typeof data.photos === 'object') S.photos = cleanPhotos(data.photos);
  const fam = cleanFamily(data.family);   // backups from before v1.08 have no family list: keep the current one
  if (fam) S.family = fam;
  await Promise.all([save('meals'), save('categories'), save('plan'), save('staples'), save('wish'), save('photos'), save('family')]);
  toast('Backup restored');
  route();
  return true;
}

/* ---------- Actions ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;

  if (act === 'close-sheet') { closeSheet(); return; }
  if (act.startsWith('sync-')) { await syncAction(act); return; }
  if (act.startsWith('w-')) { await wishAction(act, el); return; }
  if (act.startsWith('fam-')) { await famAction(act, el); return; }
  if (act.startsWith('ph-')) { await photoAction(act, el); return; }
  if (act === 'back') { goBack(el.dataset.fallback || '#/home'); return; }
  if (act === 'clear-search') { dinnersQuery = ''; $('#dq').value = ''; renderSearch(); $('#dq').focus(); return; }
  if (act === 'tab') { recipeTab = el.dataset.tab; route(); return; }

  if (act === 'toggle-fav') {
    const m = mealById(id); if (!m) return;
    m.fav = !m.fav; m.updated = Date.now();
    await save('meals');
    toast(m.fav ? 'Added to family favourites' : 'Removed from family favourites');
    route(); return;
  }

  if (act === 'toggle-cat') {
    const on = !el.classList.contains('on');
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on);
    return;
  }

  if (act === 'new-cat' || act === 'new-cat-inline') {
    if (act === 'new-cat-inline') readForm();
    const r = await categorySheet(null);
    if (!r) return;
    const cat = { id: 'c' + uid(), name: r.name, group: r.group };
    S.categories.push(cat);
    await save('categories');
    if (act === 'new-cat-inline') editDraft.cats.push(cat.id);
    toast('Category added');
    route(); return;
  }

  if (act === 'cat-menu') {
    const cat = catById(id); if (!cat) return;
    openSheet(`<h2>${esc(cat.name)}</h2><div class="menu">
      <button type="button" data-act="rename-cat" data-id="${cat.id}">Rename or move group</button>
      <button type="button" class="danger" data-act="delete-cat" data-id="${cat.id}">Delete category</button>
      <button type="button" data-act="close-sheet">Cancel</button></div>`);
    return;
  }

  if (act === 'rename-cat') {
    const cat = catById(id); if (!cat) return;
    closeSheet();
    const r = await categorySheet(cat);
    if (!r) return;
    cat.name = r.name; cat.group = r.group;
    await save('categories');
    toast('Category updated');
    route(); return;
  }

  if (act === 'delete-cat') {
    const cat = catById(id); if (!cat) return;
    closeSheet();
    const n = catCounts()[cat.id] || 0;
    const ok = await confirmSheet('Delete ' + cat.name + '?', n ? `It will be removed from ${n} meal${n === 1 ? '' : 's'}. The meals themselves stay.` : 'No meals use this category.');
    if (!ok) return;
    S.categories = S.categories.filter((c) => c.id !== cat.id);
    S.meals.forEach((m) => { m.cats = (m.cats || []).filter((x) => x !== cat.id); });
    await Promise.all([save('categories'), save('meals')]);
    toast('Category deleted');
    location.replace('#/categories'); return;
  }

  if (act === 'cancel-edit') { editDraft = null; goBack(el.dataset.fallback); return; }

  if (act === 'save-meal') {
    const d = readForm();
    const name = d.name.trim();
    if (!name) { $('#f-err').hidden = false; $('#f-name').focus(); return; }
    const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : null; };
    const data = { name, fav: d.fav, cats: d.cats, time: num(d.time), serves: num(d.serves), ingredients: d.ingredients.trim(), method: d.method.trim(), notes: d.notes.trim(), photo: await commitPhoto(d), updated: Date.now() };
    let mealId;
    if (d.key === 'new') {
      mealId = 'm' + uid();
      S.meals.push({ id: mealId, created: Date.now(), ...data });
    } else {
      mealId = d.key;
      Object.assign(mealById(mealId), data);
    }
    await save('meals');
    editDraft = null;
    toast('Meal saved');
    if (d.key !== 'new' && navCount > 0) history.back();
    else location.replace('#/meal/' + mealId);
    return;
  }

  if (act === 'delete-meal') {
    const d = readForm();
    const m = mealById(d.key); if (!m) return;
    const ok = await confirmSheet('Delete ' + m.name + '?', 'This removes the meal and its recipe from LyndSync.');
    if (!ok) return;
    S.meals = S.meals.filter((x) => x.id !== m.id);
    await dropPhoto(m.photo);
    Object.keys(S.plan).forEach((k) => {
      const e = S.plan[k];
      if (Array.isArray(e.extra)) { e.extra = e.extra.filter((x) => x !== m.id); if (!e.extra.length) delete e.extra; }
      if (e.mealId !== m.id) return;
      delete e.mealId;
      if (e.extra) { e.mealId = e.extra.shift(); if (!e.extra.length) delete e.extra; }   // v1.09: the next dish becomes the main
      else if (!e.note) delete S.plan[k];
    });
    await Promise.all([save('meals'), save('plan')]);
    editDraft = null;
    toast('Meal deleted');
    location.replace('#/dinners'); return;
  }

  if (act === 'open-meal') { e.preventDefault(); location.hash = '#/meal/' + id; return; }
  if (act === 'plan-today') { planWeek = weekStart(new Date()); planDay = dkey(new Date()); return; }
  if (act === 'plan-select') { planDay = el.dataset.day; refresh(); return; }
  if (act === 'plan-week') {
    const step = +el.dataset.step;
    planWeek = step === 0 ? weekStart(new Date()) : addDays(planWeek, 7 * step);
    planDay = null; route(); return;
  }
  if (act === 'plan-pick') { openPicker('main'); return; }
  if (act === 'plan-add-dish') { openPicker('add'); return; }
  if (act === 'plan-set' && pickMode === 'add') {
    const e = S.plan[planDay] || {};
    await setPlan(planDay, { extra: (e.extra || []).concat(id) });
    toast(mealById(id).name + ' added to ' + dayLabel(planDay));
    route(); return;
  }
  if (act === 'plan-dish-remove') {
    const e = S.plan[planDay]; if (!e) return;
    await setPlan(planDay, { extra: (e.extra || []).filter((x) => x !== id) });
    refresh(); return;
  }
  if (act === 'plan-dish-main') {
    const e = S.plan[planDay]; if (!e || !e.mealId) return;
    await setPlan(planDay, { mealId: id, extra: [e.mealId].concat((e.extra || []).filter((x) => x !== id)) });
    toast(mealById(id).name + ' is now the main dinner');
    refresh(); return;
  }
  if (act === 'plan-set') {
    await setPlan(planDay, { mealId: id });
    toast(mealById(id).name + ' planned for ' + dayLabel(planDay));
    route(); return;
  }
  if (act === 'plan-new-meal') {
    const name = el.dataset.name.trim();
    const mealId = 'm' + uid();
    S.meals.push({ id: mealId, created: Date.now(), updated: Date.now(), name, fav: false, cats: [], time: null, serves: null, ingredients: '', method: '', notes: '' });
    await save('meals');
    if (pickMode === 'add') { const e = S.plan[planDay] || {}; await setPlan(planDay, { extra: (e.extra || []).concat(mealId) }); }
    else await setPlan(planDay, { mealId });
    toast(name + ' added to Dinner ideas and ' + (pickMode === 'add' ? 'to this night' : 'planned'));
    route(); return;
  }
  if (act === 'plan-once') { await setPlan(planDay, { mealId: null, extra: [], note: el.dataset.name.trim() }); toast('Planned for ' + dayLabel(planDay)); route(); return; }
  if (act === 'plan-quick') { await setPlan(planDay, { mealId: null, extra: [], note: el.dataset.note }); route(); return; }
  if (act === 'plan-note') { openNote(); return; }
  if (act === 'plan-note-save') { await setPlan(planDay, { note: $('#pn-text').value.trim() }); route(); return; }
  if (act === 'plan-clear') { await setPlan(planDay, { mealId: null, extra: [], note: '' }); toast('Night cleared'); route(); return; }
  if (act === 'plan-clear-week') {
    const today = dkey(new Date());
    const keys = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(planWeek, i))).filter((k) => k >= today);
    const past = keys.length < 7;
    const ok = await confirmSheet(past ? 'Clear the rest of this week?' : 'Clear ' + weekName(planWeek).toLowerCase() + '?', `Dinners and notes from ${dayLabel(keys[0])} to ${dayLabel(keys[keys.length - 1])} will be removed.${past ? ' Past nights are kept as dinner history.' : ''} Your meals stay in Dinner ideas.`, 'Clear');
    if (!ok) return;
    keys.forEach((k) => { delete S.plan[k]; });
    histReset();
    await save('plan'); toast('Week cleared'); route(); return;
  }
  if (act === 'plan-share') {
    if (![0, 1, 2, 3, 4, 5, 6].some((i) => planEntry(dkey(addDays(planWeek, i))))) { toast('Plan at least one dinner first'); return; }
    shareSheet('Share ' + weekName(planWeek).toLowerCase(), planShareText(planWeek)); return;
  }
  if (act === 'share-native') {
    try { await navigator.share({ title: shareSheet.title, text: shareSheet.text }); closeSheet(); } catch (err) { /* cancelled */ }
    return;
  }
  if (act === 'share-copy') {
    try { await navigator.clipboard.writeText(shareSheet.text); toast('Copied — paste it into any message'); closeSheet(); } catch (err) { toast('Could not copy on this phone'); }
    return;
  }
  if (act === 'plan-meal') { planMealSheet(id, +(el.dataset.step || 0)); return; }
  if (act === 'plan-meal-set' || act === 'plan-meal-replace' || act === 'plan-meal-add') {
    const k = el.dataset.day; const e = S.plan[k];
    const have = dishIds(e);
    if (act === 'plan-meal-set' && have.length && !have.includes(id)) {   // v1.09: that night already has a dinner
      const full = have.length > MAX_EXTRA;
      openSheet(`<h2>${esc(dayLabel(k, true))}</h2><p class="muted">That night already has ${esc(dishes(e).map((x) => x.name).join(' + '))}.</p>
        <div class="menu">${full ? '' : `<button type="button" data-act="plan-meal-add" data-id="${id}" data-day="${k}"><span style="color:var(--gold)">+</span> Add ${esc(mealById(id).name)} as another dish</button>`}
        <button type="button" data-act="plan-meal-replace" data-id="${id}" data-day="${k}">Replace the main dinner</button>
        <button type="button" data-act="close-sheet">Cancel</button></div>`);
      return;
    }
    if (have.includes(id)) { closeSheet(); toast('Already planned for ' + dayLabel(k)); return; }
    if (act === 'plan-meal-add') await setPlan(k, { extra: ((e && e.extra) || []).concat(id) });
    else await setPlan(k, { mealId: id });
    closeSheet();
    toast((act === 'plan-meal-add' ? 'Added to ' : k < dkey(new Date()) ? 'Recorded for ' : 'Planned for ') + dayLabel(k));
    refresh();   // v1.08: update "Last had" on the recipe page
    return;
  }
  if (act === 'need-paste') { pasteSheet(); return; }
  if (act === 'need-paste-next') { const t = $('#paste-text').value; if (!t.trim()) { toast('Paste a list first'); return; } importSheet(parseSharedList(t, ''), 'Pasted list'); return; }
  if (act === 'need-import-add') {
    let marked = 0; let added = 0; let lastSub = '';
    $$('.imp-pick').forEach((cb) => {
      if (!cb.checked) return;
      const it = importSheet.items[+cb.dataset.i];
      const ex = it.match && itemById(it.match.id);
      if (ex) { if (!ex.need) marked++; ex.need = true; if (!ex.qty && it.qty) ex.qty = it.qty; return; }
      const sel = $(`.imp-sub[data-i="${cb.dataset.i}"]`);
      const [sec, sub] = (sel ? sel.value : defaultSub()).split('|');
      if (!sec || !sub) return;
      lastSub = sec + '|' + sub;
      const dup = findItemByName(it.name);
      if (dup) { dup.need = true; marked++; return; }
      S.staples.items.push({ id: 'i' + uid(), name: it.name, section: sec, sub, need: true, qty: it.qty, note: '' });
      added++;
    });
    if (lastSub) S.settings.lastImportSub = lastSub;
    await save('staples');
    closeSheet();
    toast(marked + added ? `${marked} marked as needed, ${added} new item${added === 1 ? '' : 's'} added` : 'Nothing was added');
    if (location.hash !== '#/need') location.hash = '#/need'; else refresh();
    return;
  }
  if (act === 'need-sec') { needSection = id; refresh(); return; }
  if (act === 'need-only') { needOnly = !needOnly; refresh(); return; }
  if (act === 'need-toggle') { const it = itemById(id); if (!it) return; it.need = !it.need; await save('staples'); refresh(); return; }
  if (act === 'need-add') { itemSheet(null, el.dataset.sec || needSection, el.dataset.sub); return; }
  if (act === 'need-edit') { const it = itemById(id); if (it) itemSheet(it); return; }
  if (act === 'need-save') {
    const name = $('#it-name').value.trim();
    if (!name) { $('#it-err').hidden = false; return; }
    const data = { name, section: $('#it-sec').value, sub: $('#it-sub').value, qty: $('#it-qty').value.trim(), note: $('#it-note').value.trim(), need: $('#it-need').checked };
    if (!data.sub) { toast('Add a subcategory to that section first'); return; }
    if (id) Object.assign(itemById(id), data);
    else {
      const dup = findItemByName(name);
      if (dup) { Object.assign(dup, data); toast(name + ' was already on the list — updated'); }
      else S.staples.items.push({ id: 'i' + uid(), ...data });
    }
    await save('staples'); closeSheet();
    needSection = data.section;
    if (!id) toast(name + (data.need ? ' added — needed' : ' added'));
    refresh(); return;
  }
  if (act === 'need-delete') {
    const it = itemById(id); if (!it) return;
    closeSheet();
    const ok = await confirmSheet('Delete ' + it.name + '?', 'It will be removed from your staples list.');
    if (!ok) return;
    S.staples.items = S.staples.items.filter((x) => x.id !== id);
    await save('staples'); toast('Item deleted'); refresh(); return;
  }
  if (act === 'need-share') { if (!needCount()) { toast('Nothing is marked as needed'); return; } needShareSheet(false); return; }
  if (act === 'need-share-mode') { needShareSheet(el.dataset.full === '1'); return; }
  if (act === 'need-done') {
    const n = needCount();
    const ok = await confirmSheet('Shopping done?', `This marks all ${n} needed item${n === 1 ? '' : 's'} as "Have", ready for next week's check.`, 'Mark all as Have', false);
    if (!ok) return;
    S.staples.items.forEach((i) => { i.need = false; });
    await save('staples'); toast('All stocked up'); refresh(); return;
  }
  if (act === 'need-sec-add') {
    const name = await textPrompt('New section', 'Section name', '', 'e.g. Pets');
    if (!name) return;
    const sid = 's' + uid();
    S.staples.sections.push({ id: sid, name, subs: [{ id: sid + 'b1', name: 'General' }] });
    await save('staples'); toast('Section added'); route(); return;
  }
  if (act === 'need-sec-menu') {
    const sec = secById(id); if (!sec) return;
    openSheet(`<h2>${esc(sec.name)}</h2><div class="menu"><button type="button" data-act="need-sec-rename" data-id="${id}">Rename section</button><button type="button" class="danger" data-act="need-sec-delete" data-id="${id}">Delete section</button><button type="button" data-act="close-sheet">Cancel</button></div>`);
    return;
  }
  if (act === 'need-sec-rename') {
    const sec = secById(id); closeSheet();
    const name = await textPrompt('Rename section', 'Section name', sec.name);
    if (!name) return;
    sec.name = name; await save('staples'); route(); return;
  }
  if (act === 'need-sec-delete') {
    const sec = secById(id); closeSheet();
    if (S.staples.sections.length === 1) { toast('You need at least one section'); return; }
    const n = S.staples.items.filter((i) => i.section === id).length;
    const ok = await confirmSheet('Delete ' + sec.name + '?', n ? `Its ${n} item${n === 1 ? '' : 's'} will be deleted too.` : 'It has no items.');
    if (!ok) return;
    S.staples.sections = S.staples.sections.filter((x) => x.id !== id);
    S.staples.items = S.staples.items.filter((i) => i.section !== id);
    await save('staples'); toast('Section deleted'); route(); return;
  }
  if (act === 'need-sub-add') {
    const sec = secById(id);
    const name = await textPrompt('New subcategory in ' + sec.name, 'Subcategory name', '', 'e.g. Fridge');
    if (!name) return;
    sec.subs.push({ id: 'b' + uid(), name }); await save('staples'); toast('Subcategory added'); route(); return;
  }
  if (act === 'need-sub-menu') {
    const sec = secById(el.dataset.sec); const sb = sec && sec.subs.find((b) => b.id === id); if (!sb) return;
    openSheet(`<h2>${esc(sb.name)}</h2><div class="menu"><button type="button" data-act="need-sub-rename" data-sec="${sec.id}" data-id="${id}">Rename subcategory</button><button type="button" class="danger" data-act="need-sub-delete" data-sec="${sec.id}" data-id="${id}">Delete subcategory</button><button type="button" data-act="close-sheet">Cancel</button></div>`);
    return;
  }
  if (act === 'need-sub-rename') {
    const sec = secById(el.dataset.sec); const sb = sec.subs.find((b) => b.id === id); closeSheet();
    const name = await textPrompt('Rename subcategory', 'Subcategory name', sb.name);
    if (!name) return;
    sb.name = name; await save('staples'); route(); return;
  }
  if (act === 'need-sub-delete') {
    const sec = secById(el.dataset.sec); const sb = sec.subs.find((b) => b.id === id); closeSheet();
    if (sec.subs.length === 1) { toast('A section needs at least one subcategory'); return; }
    const n = S.staples.items.filter((i) => i.sub === id).length;
    const ok = await confirmSheet('Delete ' + sb.name + '?', n ? `Its ${n} item${n === 1 ? '' : 's'} will be deleted too.` : 'It has no items.');
    if (!ok) return;
    sec.subs = sec.subs.filter((b) => b.id !== id);
    S.staples.items = S.staples.items.filter((i) => i.sub !== id);
    await save('staples'); toast('Subcategory deleted'); route(); return;
  }
  if (act === 'need-from-meal') { const m = mealById(id); if (m) ingredientsSheet('Add ' + m.name + ' ingredients', lines(m.ingredients)); return; }
  if (act === 'need-from-week') {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(planWeek, i)));
    ingredientsSheet('Add ' + weekName(planWeek).toLowerCase() + '\'s ingredients', weekIngredients(days)); return;
  }
  if (act === 'need-ing-add') {
    const secId = $('#ing-sec').value; const subId = $('#ing-sub').value;
    if (!subId) { toast('Pick a subcategory'); return; }
    let added = 0; let marked = 0;
    $$('.ing-pick').forEach((cb) => {
      if (!cb.checked) return;
      const pi = parseIngredient(ingredientsSheet.lines[+cb.dataset.i]);
      const ex = findItemByName(pi.name);
      if (ex) { if (!ex.need) marked++; ex.need = true; if (!ex.qty && pi.qty) ex.qty = pi.qty; }
      else { S.staples.items.push({ id: 'i' + uid(), name: pi.name, section: secId, sub: subId, need: true, qty: pi.qty, note: '' }); added++; }
    });
    await save('staples'); closeSheet();
    toast(added + marked ? `${added + marked} item${added + marked === 1 ? '' : 's'} added to Items we need` : 'Nothing new to add');
    return;
  }
  if (act === 'export') { exportBackup(); return; }
  if (act === 'dbx-connect') {
    if (!navigator.onLine) { toast('Connect to the internet first'); return; }
    Dropbox.connect(); return;
  }
  if (act === 'dbx-backup') { toast('Backing up…'); runBackup(true); return; }
  if (act === 'dbx-restore') { restoreFromDropbox(); return; }
  if (act === 'dbx-pick') {
    const path = el.dataset.path;
    openSheet('<h2>Restore from Dropbox</h2><p class="muted">Downloading…</p>');
    let payload;
    try { payload = JSON.parse(await Dropbox.download(path)); } catch (err) { closeSheet(); toast(err.status === 409 ? 'No backup found in Dropbox yet' : 'Could not download that backup'); return; }
    closeSheet();
    applyBackup(payload, 'Dropbox backup');
    return;
  }
  if (act === 'dbx-wifi') {
    S.settings.wifiOnly = el.checked;
    await DB.set('settings', S.settings);
    route(); return;
  }
  if (act === 'dbx-disconnect') {
    const ok = await confirmSheet('Disconnect Dropbox?', 'LyndSync will stop backing up. Backups already in Dropbox are kept.', 'Disconnect');
    if (!ok) return;
    await Dropbox.disconnect();
    toast('Dropbox disconnected');
    route(); return;
  }
  if (act === 'install') {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null; route(); return;
  }
  if (act === 'check-update') {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (!reg) { toast('Updates work once the app is installed'); return; }
    await reg.update().catch(() => {});
    if (reg.waiting) showUpdate(reg); else toast('You have the latest version (' + VERSION + ')');
  }
});

/* ---------- Backup file ---------- */
function exportBackup() {
  const blob = new Blob([backupText()], { type: 'application/json' });
  const d = new Date();
  const name = `LyndSync-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  S.settings.lastExport = Date.now();
  DB.set('settings', S.settings);
  toast('Backup saved to Downloads');
  setTimeout(route, 300);
}

async function importBackup(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let payload;
  try { payload = JSON.parse(await file.text()); } catch { toast('That file is not a LyndSync backup'); return; }
  applyBackup(payload, 'Backup file');
}

/* ---------- Service worker & updates ---------- */
let updateRequested = false;
function showUpdate(reg) {
  const bar = $('#update-bar');
  bar.hidden = false;
  $('#update-btn').onclick = () => { updateRequested = true; if (reg.waiting) reg.waiting.postMessage('skip-waiting'); };
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(reg);
        });
      });
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (updateRequested && !reloading) { reloading = true; location.reload(); } });
    } catch (err) { /* offline support unavailable */ }
  });
}

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
window.addEventListener('hashchange', () => { navCount++; route(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sheet-root').innerHTML) closeSheet(); });

/* ---------- Start ---------- */
async function start() {
  await load();
  Sync.init({
    onChange: () => {
      S.settings.lastChange = Date.now(); DB.set('settings', S.settings); scheduleAutoBackup();
      if (Sync.busy()) Sync.want(); else refresh();
    },
    onState: () => {
      const h = location.hash;
      if (/^#\/(home|settings)?$/.test(h) || h === '') { if (Sync.busy()) Sync.want(); else refresh(); }
    }
  });
  await Sync.whenAuthKnown(4000);
  if (Sync.state() === 'signed-out' && !S.settings.syncSkip && !location.hash.startsWith('#/signin')) replaceHash('#/signin');
  const result = await Dropbox.init();
  const shared = takeSharedList();
  route();
  if (shared) { importSheet(parseSharedList(shared.text, shared.title), 'Shared list'); return; }
  if (result === 'connected') {
    toast('Dropbox connected');
    let files = [];
    try { files = await Dropbox.listBackups(); } catch (e) { /* ignore */ }
    if (!S.meals.length && files.length) {
      const ok = await confirmSheet('Backups found in Dropbox', 'This phone has no meals yet. Would you like to restore your latest Dropbox backup?', 'Choose backup', false);
      if (ok) restoreFromDropbox();
    } else if (S.meals.length) {
      S.settings.lastChange = Math.max(S.settings.lastChange || 0, 1);
      runBackup(false);
    }
  } else if (result && result.startsWith('error:')) {
    toast(result.slice(6));
  } else {
    autoBackup();
  }
}
window.addEventListener('online', autoBackup);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autoBackup(); });
if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', autoBackup);

start().catch((err) => {
  $('#app').innerHTML = `<section class="screen"><div class="empty"><span class="e-title">LyndSync couldn't start</span><span class="muted small">${esc(err && err.message)}</span></div></section>`;
});
