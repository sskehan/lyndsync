/* LyndSync — app logic */
const VERSION = '1.01';

/* ---------- State ---------- */
const S = { meals: [], categories: [], settings: {} };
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
  const [meals, categories, settings] = await Promise.all([DB.get('meals'), DB.get('categories'), DB.get('settings')]);
  S.meals = Array.isArray(meals) ? meals : [];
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
  if (key === 'meals' || key === 'categories') {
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
function closeSheet() { $('#sheet-root').innerHTML = ''; }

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

function goBack(fallback) {
  if (navCount > 0) history.back();
  else location.hash = fallback;
}

/* ---------- Router ---------- */
function route() {
  const hash = location.hash.replace(/^#/, '') || '/home';
  const parts = hash.split('/').filter(Boolean);
  const [a, b, c] = parts;
  let html; let tab = ''; let nav = true;
  if (!a || a === 'home') { html = viewHome(); tab = 'home'; }
  else if (a === 'plan') { html = viewSoon('plan'); tab = 'plan'; }
  else if (a === 'need') { html = viewSoon('need'); tab = 'need'; }
  else if (a === 'wishes') { html = viewSoon('wishes'); tab = 'wishes'; }
  else if (a === 'dinners') { html = viewDinners(b, c); tab = 'dinners'; }
  else if (a === 'categories') { html = viewCategories(); tab = 'dinners'; }
  else if (a === 'meal' && b === 'new') { html = viewMealEdit(null, c); nav = false; }
  else if (a === 'meal' && c === 'edit') { html = viewMealEdit(b); nav = false; }
  else if (a === 'meal') { html = viewMeal(b); tab = 'dinners'; }
  else if (a === 'settings') { html = viewSettings(); tab = 'home'; }
  else { html = viewHome(); tab = 'home'; }
  $('#app').innerHTML = html;
  document.body.classList.toggle('hide-nav', !nav);
  $$('#nav a').forEach((el) => {
    const on = el.dataset.tab === tab;
    el.classList.toggle('active', on);
    if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  closeSheet();
  afterRender(a, b);
}

function afterRender(a) {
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
    const favList = favs.slice(0, 3).map((m) => `<a class="tag gold" href="#/meal/${m.id}">★ ${esc(m.name)}</a>`).join('');
    hero = `<div class="hero"><span class="eyebrow gold">Family favourites</span>
      <span class="big">${favs.length ? favs.length + ' the kids always eat' : 'No favourites yet'}</span>
      ${favs.length ? `<div class="chips">${favList}${favs.length > 3 ? `<a class="tag" href="#/dinners/fav">+${favs.length - 3} more</a>` : ''}</div>` : '<span class="small muted">Tap the ★ on a meal to make it a family favourite.</span>'}
      <div class="hero-actions"><a class="btn gold sm" href="#/dinners">Browse dinners</a><a class="btn sm" href="#/meal/new">${ICON.plus}Add a meal</a></div></div>`;
  }
  return `<section class="screen">
    <div class="head"><div class="head-left"><span class="eyebrow">${esc(today)}</span><h1 class="title lg">${greeting()},<br>Lyndsey</h1></div>
      <a href="#/settings" aria-label="Settings"><img class="logo-sm" src="icons/logo-256.png" alt=""></a></div>
    ${hero}
    <div class="tiles">
      <a class="tile gold" href="#/dinners">${ICON.fork.replace('<svg', '<svg')}<div><div class="t-name">Dinners</div><div class="t-sub">${total} idea${total === 1 ? '' : 's'}</div></div></a>
      <a class="tile sage" href="#/need">${ICON.list}<div><div class="t-name">Items we need</div><span class="soon">COMING v1.03</span></div></a>
      <a class="tile wide" href="#/plan">${ICON.cal.replace('<svg', '<svg style="stroke:var(--gold)"')}<div><div class="t-name">Meal planner</div><span class="soon">COMING v1.02</span></div></a>
      <a class="tile rose wide" href="#/wishes">${ICON.heart}<div><div class="t-name">Wish list &amp; inventory</div><span class="soon">COMING v1.04</span></div></a>
    </div>
  </section>`;
}

function viewSoon(which) {
  const info = {
    plan: ['Meal planner', 'v1.02', 'gold', ['Plan a dinner for each night, Monday to Sunday', 'Swap meals and add notes like "Takeaway night"', 'Send the week by SMS or Messenger']],
    need: ['Items we need', 'v1.03', 'sage', ['Cleaning and Food staples with sub-categories', 'Quick weekly check — tap what is running low', 'Send the list by SMS or Messenger']],
    wishes: ['Wish list & inventory', 'v1.04', 'rose', ['Categories like Bags, Perfume, Shoes and Tumblers', 'Group and sort by type, with colour, size and more', 'Tick a wish off and it moves to Inventory']]
  }[which];
  return `<section class="screen">
    <div class="head-left"><span class="eyebrow ${info[2]}">Coming in ${info[1]}</span><h1 class="title">${esc(info[0])}</h1></div>
    <div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:12px">
      ${info[3].map((t) => `<p>• ${esc(t)}</p>`).join('')}
    </div>
    <a class="btn gold" href="#/dinners">Go to Dinner ideas</a>
  </section>`;
}

function mealRow(m) {
  const sub = [catNames(m.cats).slice(0, 2).join(' · '), m.time ? m.time + ' min' : '', (!lines(m.ingredients).length && !lines(m.method).length) ? 'Name only' : '']
    .filter(Boolean).join(' · ');
  return `<a class="row" href="#/meal/${m.id}"><div class="r-main"><span class="r-name">${esc(m.name)}</span>${sub ? `<span class="r-sub">${esc(sub)}</span>` : ''}</div>${m.fav ? '<span class="star" aria-label="Family favourite">★</span>' : ''}${ICON.chev}</a>`;
}

function mealList(meals, emptyText) {
  if (!meals.length) return `<div class="empty"><span class="e-title">Nothing here yet</span><span class="muted small">${esc(emptyText)}</span></div>`;
  return `<div class="list">${meals.slice().sort(byName).map(mealRow).join('')}</div>`;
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
    <h2 class="section-label">All meals <span>${S.meals.length}</span></h2>
    ${mealList(S.meals, 'Tap + to add your first dinner idea.')}`;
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
    <div class="head-left"><span class="eyebrow gold">${m.fav ? '★ Family favourite' : 'Dinner idea'}</span><h1 class="title">${esc(m.name)}</h1></div>
    ${(m.cats || []).length || meta ? `<div class="meta">${catNames(m.cats).map((n) => `<span class="tag gold">${esc(n)}</span>`).join('')}${meta}</div>` : ''}
    <div class="seg" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" aria-selected="${recipeTab === k}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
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
    <div style="display:flex;align-items:center;gap:16px"><img class="logo-big" src="icons/logo-256.png" alt="LyndSync logo"><div class="head-left"><h1 class="title md">LyndSync</h1><span class="muted small">Version ${VERSION}</span></div></div>
    <h2 class="section-label">Backup</h2>
    <div class="list">
      ${dropboxRows()}
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Save a backup file to the phone</span><span class="muted small">Last saved: ${esc(lastExport)}</span></div><button type="button" class="btn sm" data-act="export">${ICON.download}Save</button></div>
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Restore from a backup file</span><span class="muted small">Replaces what's on this phone</span></div><label class="btn sm" style="cursor:pointer">${ICON.upload}Restore<input type="file" id="import-file" accept=".json,application/json" hidden></label></div>
    </div>
    <h2 class="section-label">App</h2>
    <div class="list">
      ${installPrompt ? `<div class="set-row"><div class="r-main"><span style="font-weight:600">Install LyndSync</span><span class="muted small">Adds it to the home screen</span></div><button type="button" class="btn gold sm" data-act="install">Install</button></div>` : ''}
      <div class="set-row"><div class="r-main"><span style="font-weight:600">Check for updates</span><span class="muted small">Looks for a newer version</span></div><button type="button" class="btn sm" data-act="check-update">Check</button></div>
      <div class="set-row"><div class="r-main"><span style="font-weight:600">On this phone</span><span class="muted small">${S.meals.length} meal${S.meals.length === 1 ? '' : 's'} · ${S.categories.length} categories</span></div></div>
    </div>
  </section>`;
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
  return JSON.stringify({ app: 'LyndSync', version: VERSION, exported: new Date().toISOString(), data: { meals: S.meals, categories: S.categories } }, null, 2);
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
  const ok = await confirmSheet('Restore this backup?', `${sourceLabel} from ${when} has ${data.meals.length} meals. It will replace the ${S.meals.length} meals on this phone.`, 'Restore', false);
  if (!ok) return false;
  S.meals = data.meals;
  S.categories = data.categories.length ? data.categories : S.categories;
  await Promise.all([save('meals'), save('categories')]);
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
    const data = { name, fav: d.fav, cats: d.cats, time: num(d.time), serves: num(d.serves), ingredients: d.ingredients.trim(), method: d.method.trim(), notes: d.notes.trim(), updated: Date.now() };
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
    await save('meals');
    editDraft = null;
    toast('Meal deleted');
    location.replace('#/dinners'); return;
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
  const result = await Dropbox.init();
  route();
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
