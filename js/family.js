/* LyndSync — Dinner history & rotation, family and "who likes it" (v1.08; extra dishes counted from v1.09). Uses helpers defined in app.js.
   Dinner history comes from the meal planner: every night a dinner was planned (up to tonight) counts as "had".
   The family list is shared through Firebase in the "family" collection (kitchen login has no access).
   Likes live on each meal as  likes: { <member id>: 1 (likes) | -1 (doesn't like) }. */
const FAM_REPEAT_CHOICES = [7, 10, 14, 21, 28];
const FAM_REPEAT_DEFAULT = 14;
let dinnersSort = 'az';    // 'az' | 'stale' | 'most'
let fillState = null;      // the "Fill empty nights" sheet

function seedFamily() {
  return { members: [{ id: 'p1', name: 'Lyndsey', home: 'always' }, { id: 'p2', name: 'Shaun', home: 'always' }], cfg: { repeatDays: FAM_REPEAT_DEFAULT } };
}
function cleanFamily(f) {
  if (!f || !Array.isArray(f.members)) return null;
  const rd = f.cfg && +f.cfg.repeatDays;
  return {
    members: f.members.filter((p) => p && p.id && p.name).map((p) => ({ id: String(p.id), name: String(p.name), home: p.home === 'alt' ? 'alt' : 'always', ...(p.home === 'alt' && p.arrive ? { arrive: p.arrive } : {}) })),
    cfg: { repeatDays: FAM_REPEAT_CHOICES.includes(rd) ? rd : FAM_REPEAT_DEFAULT }
  };
}
const famMembers = () => (S.family && S.family.members) || [];
const famMember = (id) => famMembers().find((p) => p.id === id);
const repeatDays = () => (S.family && S.family.cfg && S.family.cfg.repeatDays) || FAM_REPEAT_DEFAULT;
const isDayKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k);
function daysBetween(a, b) { return Math.round((fromKey(b) - fromKey(a)) / 864e5); }
function nameList(names) { return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1]; }

/* ---------- Dinner history (from the planner) ---------- */
let histCache = null;
function histReset() { histCache = null; }
function hist() {
  if (histCache) return histCache;
  const today = dkey(new Date());
  const m = new Map();
  Object.keys(S.plan).forEach((k) => {
    const e = S.plan[k];
    if (!e || !e.mealId || !isDayKey(k)) return;
    dishIds(e).forEach((id) => {   // the main dinner and any extra dishes
      if (!m.has(id)) m.set(id, { past: [], future: [] });
      (k <= today ? m.get(id).past : m.get(id).future).push(k);
    });
  });
  m.forEach((v) => { v.past.sort().reverse(); v.future.sort(); });
  histCache = m;
  return m;
}
const pastDates = (id) => (hist().get(id) || { past: [] }).past;
function relDays(n) {
  if (n <= 0) return 'tonight';
  if (n === 1) return 'last night';
  if (n < 7) return n + ' days ago';
  if (n < 14) return 'last week';
  if (n < 63) return Math.round(n / 7) + ' weeks ago';
  const mo = Math.round(n / 30.4);
  return mo < 12 ? mo + ' months ago' : 'over a year ago';
}
function lastHadShort(m) {
  const p = pastDates(m.id);
  if (!p.length) return '';
  const n = daysBetween(p[0], dkey(new Date()));
  return n <= 0 ? 'Tonight' : 'Had ' + relDays(n);
}
function historyLine(m) {
  const today = dkey(new Date());
  const h = hist().get(m.id) || { past: [], future: [] };
  const before = h.past.filter((k) => k < today);
  const bits = [];
  if (h.past[0] === today) bits.push('Having it tonight');
  if (before.length) bits.push(`Last had ${relDays(daysBetween(before[0], today))} (${dayLabel(before[0])})`);
  else if (h.past[0] !== today) bits.push('Not had yet');
  if (before.length > 1) bits.push(`${before.length} times in all`);
  if (h.future.length) bits.push('Next planned ' + dayLabel(h.future[0]));
  return bits.join(' · ');
}
function sortMeals(list, mode) {
  const out = list.slice();
  if (mode === 'stale') {
    // Had before, longest ago first; never had at the end
    return out.sort((a, b) => {
      const pa = pastDates(a.id)[0] || ''; const pb = pastDates(b.id)[0] || '';
      if (!pa !== !pb) return pa ? -1 : 1;
      return pa.localeCompare(pb) || byName(a, b);
    });
  }
  if (mode === 'most') return out.sort((a, b) => pastDates(b.id).length - pastDates(a.id).length || byName(a, b));
  return out.sort(byName);
}
function sortChips() {
  const c = (k, l) => `<button type="button" class="chip ${dinnersSort === k ? 'on' : ''}" data-act="fam-sort" data-sort="${k}" aria-pressed="${dinnersSort === k}">${l}</button>`;
  return `<div class="chips scroll sort-chips">${c('az', 'A–Z')}${c('stale', 'Not had lately')}${c('most', 'Most had')}</div>`;
}

/* ---------- Who's home ---------- */
function homeOn(p, k) {
  if (p.home !== 'alt' || !p.arrive || !isDayKey(p.arrive)) return true;
  const d = daysBetween(p.arrive, k);
  return ((d % 14) + 14) % 14 < 7;
}
const homeList = (k) => famMembers().filter((p) => homeOn(p, k));
const likeOf = (m, pid) => (m && m.likes && m.likes[pid]) || 0;
function dislikersHome(m, k) { return homeList(k).filter((p) => likeOf(m, p.id) === -1); }
function homeText(p) {
  if (p.home !== 'alt') return 'Home every night';
  if (!p.arrive) return 'Every second week — tap to set the day they arrive';
  const today = dkey(new Date());
  if (homeOn(p, today)) {
    const left = 7 - (((daysBetween(p.arrive, today) % 14) + 14) % 14);
    return `Every second week · here now, leaves ${dayLabel(dkey(addDays(fromKey(today), left)))}`;
  }
  const until = 14 - (((daysBetween(p.arrive, today) % 14) + 14) % 14);
  return `Every second week · back ${dayLabel(dkey(addDays(fromKey(today), until)))}`;
}
// Line shown on the planner's day card. list = the night's dishes (main first).
function planHomeLine(k, list) {
  const meal = list[0] || null;
  const fam = famMembers();
  if (!fam.length) return '';
  const alt = fam.some((p) => p.home === 'alt' && p.arrive);
  const home = homeList(k);
  const out = [];
  if (alt) out.push(`<span class="small muted">Home: ${esc(nameList(home.map((p) => p.name)))}</span>`);
  if (meal && list.length > 1) {
    list.forEach((d) => { const no = dislikersHome(d, k); if (no.length) out.push(`<span class="small like-warn">✕ ${esc(nameList(no.map((p) => p.name)))} ${no.length === 1 ? "doesn't" : "don't"} like ${esc(d.name)}</span>`); });
  } else if (meal) {
    const no = dislikersHome(meal, k);
    const yes = home.filter((p) => likeOf(meal, p.id) === 1);
    if (no.length) out.push(`<span class="small like-warn">✕ ${esc(nameList(no.map((p) => p.name)))} ${no.length === 1 ? "doesn't" : "don't"} like this</span>`);
    else if (yes.length) out.push(`<span class="small" style="color:var(--sage)">✓ ${esc(nameList(yes.map((p) => p.name)))} ${yes.length === 1 ? 'likes' : 'like'} this</span>`);
  }
  return out.join('');
}
function planRowWarn(k, list) {
  if (!list.length) return '';
  const no = homeList(k).filter((p) => list.some((d) => likeOf(d, p.id) === -1));
  return no.length ? `<span class="r-sub like-warn">✕ ${esc(nameList(no.map((p) => p.name)))}</span>` : '';
}

/* ---------- Who likes it (recipe page) ---------- */
function likesBlock(m) {
  const fam = famMembers();
  const chips = fam.map((p) => {
    const v = likeOf(m, p.id);
    const cls = v === 1 ? 'chip sage-chip on' : v === -1 ? 'chip like-no' : 'chip';
    const mark = v === 1 ? '✓ ' : v === -1 ? '✕ ' : '';
    const state = v === 1 ? 'likes it' : v === -1 ? "doesn't like it" : 'not set';
    return `<button type="button" class="${cls}" data-act="fam-like" data-id="${m.id}" data-p="${p.id}" aria-label="${esc(p.name)}: ${state}">${mark}${esc(p.name)}</button>`;
  }).join('');
  return `<div class="likes"><span class="field-label">Who likes it</span>
    <div class="chips">${chips}<a class="chip add" href="#/settings/family">${fam.length ? 'Family' : '+ Add the family'}</a></div>
    <span class="hint">Tap a name: ✓ likes it → ✕ doesn't like it → not set.</span></div>`;
}
function likesTiles() {
  const rows = famMembers().map((p) => ({ p, n: S.meals.filter((m) => likeOf(m, p.id) === 1).length })).filter((x) => x.n);
  if (!rows.length) return '';
  return `<h2 class="section-label">Who likes what</h2><div class="chips">${rows.map(({ p, n }) => `<a class="chip" href="#/dinners/likes/${p.id}">${esc(p.name)} <span class="muted">${n}</span></a>`).join('')}</div>`;
}
function viewLikes(pid) {
  const p = famMember(pid);
  if (!p) return notFound('That family member is no longer in the list.', '#/dinners');
  const yes = S.meals.filter((m) => likeOf(m, p.id) === 1);
  const no = S.meals.filter((m) => likeOf(m, p.id) === -1);
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/dinners" aria-label="Back">${ICON.back}</button><span class="spacer"></span></div>
    <div class="head-left"><span class="eyebrow gold">Who likes it</span><h1 class="title">${esc(p.name)} likes</h1><span class="muted small">${yes.length} meal${yes.length === 1 ? '' : 's'}</span></div>
    ${mealList(yes, 'Open a meal and tap ' + p.name + ' under "Who likes it".')}
    ${no.length ? `<h2 class="section-label">Doesn't like <span>${no.length}</span></h2>${mealList(no, '')}` : ''}
  </section>`;
}

/* ---------- Suggestions & filling the week ---------- */
function suggest(k, exclude) {
  const rd = repeatDays();
  const home = homeList(k);
  const h = hist();
  const out = [];
  S.meals.forEach((m) => {
    if (exclude && exclude.has(m.id)) return;
    if (home.some((p) => likeOf(m, p.id) === -1)) return;
    const hm = h.get(m.id) || { past: [], future: [] };
    const others = hm.past.concat(hm.future).filter((d) => d !== k);
    const gap = others.length ? Math.min(...others.map((d) => Math.abs(daysBetween(d, k)))) : null;
    if (gap !== null && gap < rd) return;
    const before = hm.past.filter((d) => d < k);
    const since = before.length ? daysBetween(before[0], k) : null;
    const likers = home.filter((p) => likeOf(m, p.id) === 1);
    const score = Math.min(since === null ? 45 : since, 90) + (m.fav ? 25 : 0) + likers.length * 12;
    out.push({ m, since, likers, score });
  });
  return out.sort((a, b) => b.score - a.score || byName(a.m, b.m));
}
function suggestWhy(s) {
  const bits = [s.since === null ? 'Not had yet' : 'Last had ' + relDays(s.since).replace('tonight', 'recently')];
  if (s.likers.length) bits.push(nameList(s.likers.map((p) => p.name)) + (s.likers.length === 1 ? ' likes it' : ' like it'));
  return bits.join(' · ');
}
function weekMealIds(ws, skip) {
  const ids = new Set();
  [0, 1, 2, 3, 4, 5, 6].forEach((i) => { const k = dkey(addDays(ws, i)); if (k !== skip) dishIds(S.plan[k]).forEach((id) => ids.add(id)); });
  return ids;
}
// "Suggested" group at the top of the dinner picker
function pickSuggestions(k) {
  const list = suggest(k, weekMealIds(weekStart(fromKey(k)), k)).slice(0, 4);
  if (!list.length) return '';
  return `<div class="group-label">Suggested for ${esc(dayLabel(k))}</div><div class="menu">${list.map((s) => `<button type="button" data-act="plan-set" data-id="${s.m.id}">${s.m.fav ? '<span style="color:var(--gold)">★</span> ' : ''}${esc(s.m.name)} <span class="muted small">· ${esc(suggestWhy(s))}</span></button>`).join('')}</div>`;
}
function fillTargets(ws) {
  const today = dkey(new Date());
  return [0, 1, 2, 3, 4, 5, 6].map((i) => dkey(addDays(ws, i))).filter((k) => k >= today && !planEntry(k));
}
function openFill(ws) {
  const nights = fillTargets(ws);
  if (!nights.length) { toast('Every night from tonight on is planned'); return; }
  if (!S.meals.length) { toast('Add some dinner ideas first'); return; }
  fillState = { ws, nights, cands: {}, idx: {} };
  const used = weekMealIds(ws);
  nights.forEach((k) => {
    fillState.cands[k] = suggest(k, null);
    const i = fillState.cands[k].findIndex((s) => !used.has(s.m.id));
    fillState.idx[k] = i;
    if (i >= 0) used.add(fillState.cands[k][i].m.id);
  });
  renderFill();
}
function fillPicked(k) { const i = fillState.idx[k]; return i >= 0 ? fillState.cands[k][i] : null; }
function renderFill() {
  const st = fillState;
  const keep = new Set($$('.fill-pick').filter((cb) => !cb.checked).map((cb) => cb.dataset.day));
  const rows = st.nights.map((k) => {
    const s = fillPicked(k);
    if (!s) return `<div class="imp-row"><span class="imp-name"><b>${esc(dayLabel(k))}</b> — <span class="muted">no dinner fits. Try a shorter "don't repeat within" in Settings.</span></span></div>`;
    return `<div class="imp-row fill-row"><label class="imp-check"><input type="checkbox" class="fill-pick" data-day="${k}" ${keep.has(k) ? '' : 'checked'}><span class="imp-name"><b>${esc(dayLabel(k))}</b> · ${s.m.fav ? '<span style="color:var(--gold)">★</span> ' : ''}${esc(s.m.name)}<br><span class="muted small">${esc(suggestWhy(s))}</span></span></label>
      <button type="button" class="btn sm" data-act="fam-fill-next" data-day="${k}" aria-label="Suggest another dinner for ${esc(dayLabel(k))}">↻ Another</button></div>`;
  }).join('');
  openSheet(`<h2>Fill empty nights</h2>
    <p class="muted small">Suggestions skip anything had or planned within ${repeatDays()} days and anything someone at home doesn't like. Favourites and dinners the family likes come first.</p>
    <div class="imp-list">${rows}</div>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn gold" data-act="fam-fill-save">Plan these</button></div>`);
}
function fillNext(k) {
  const st = fillState;
  const others = new Set(st.nights.filter((x) => x !== k).map((x) => fillPicked(x)).filter(Boolean).map((s) => s.m.id));
  weekMealIds(st.ws).forEach((id) => others.add(id));
  const list = st.cands[k];
  if (!list.length) return;
  let i = st.idx[k];
  for (let n = 0; n < list.length; n++) {
    i = (i + 1) % list.length;
    if (!others.has(list[i].m.id)) break;
  }
  if (i === st.idx[k]) { toast('No other dinner fits that night'); return; }
  st.idx[k] = i;
  renderFill();
}
async function fillSave() {
  const picks = $$('.fill-pick').filter((cb) => cb.checked).map((cb) => cb.dataset.day);
  let n = 0;
  picks.forEach((k) => {
    const s = fillPicked(k);
    if (!s || planEntry(k)) return;
    S.plan[k] = Object.assign({}, S.plan[k] || {}, { mealId: s.m.id });
    n++;
  });
  closeSheet();
  if (!n) { toast('Nothing planned'); return; }
  histReset();
  await save('plan');
  toast(`${n} night${n === 1 ? '' : 's'} planned`);
  route();
}

/* ---------- Settings › Family & dinner rotation ---------- */
function famSettingsRows() {
  const rows = famMembers().map((p) => `<button type="button" class="set-row fam-row" data-act="fam-edit" data-p="${p.id}"><div class="r-main"><span style="font-weight:600">${esc(p.name)}</span><span class="muted small">${esc(homeText(p))}</span></div>${ICON.chev}</button>`).join('');
  const opts = FAM_REPEAT_CHOICES.map((d) => `<option value="${d}" ${repeatDays() === d ? 'selected' : ''}>${d} days</option>`).join('');
  return `${rows}
    <div class="set-row"><div class="r-main"><span style="font-weight:600">Add a family member</span><span class="muted small">For "Who likes it" and who's home each night</span></div><button type="button" class="btn sm" data-act="fam-add">${ICON.plus}Add</button></div>
    <div class="set-row"><div class="r-main"><span style="font-weight:600">Don't repeat a dinner within</span><span class="muted small">Used by suggestions and "Fill empty nights"</span></div><select id="fam-repeat" class="mini-select" aria-label="Don't repeat a dinner within">${opts}</select></div>`;
}
function memberSheet(p) {
  const alt = p && p.home === 'alt';
  openSheet(`<h2>${p ? 'Edit ' + esc(p.name) : 'Add a family member'}</h2>
    <label class="field"><span>Name</span><input id="fm-name" maxlength="30" value="${esc(p ? p.name : '')}" placeholder="e.g. Brooke"></label>
    <label class="field"><span>At this house</span><select id="fm-home"><option value="always" ${alt ? '' : 'selected'}>Every night</option><option value="alt" ${alt ? 'selected' : ''}>Every second week (week on, week off)</option></select></label>
    <label class="field" id="fm-arrive-wrap" ${alt ? '' : 'hidden'}><span>A day they arrive</span><input id="fm-arrive" type="date" value="${esc((p && p.arrive) || '')}"><span class="hint">Any day they arrive here, past or coming. LyndSync counts every second week from it, so the changeover day can be any day.</span></label>
    <div class="err" id="fm-err" hidden></div>
    <div class="actions">${p ? `<button type="button" class="btn danger" data-act="fam-delete" data-p="${p.id}">Delete</button>` : ''}<button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn gold" data-act="fam-save" data-p="${p ? p.id : ''}">Save</button></div>`);
  $('#fm-home').addEventListener('change', () => { $('#fm-arrive-wrap').hidden = $('#fm-home').value !== 'alt'; });
}
function famBindSettings() {
  const sel = $('#fam-repeat');
  if (sel) sel.addEventListener('change', async () => { S.family.cfg.repeatDays = +sel.value; await save('family'); toast("Won't repeat a dinner within " + sel.value + ' days'); });
}

/* ---------- Actions (data-act="fam-…") ---------- */
async function famAction(act, el) {
  if (act === 'fam-sort') { dinnersSort = el.dataset.sort; refresh(); return; }
  if (act === 'fam-like') {
    const m = mealById(el.dataset.id); const pid = el.dataset.p;
    if (!m || !famMember(pid)) return;
    const v = likeOf(m, pid);
    const likes = Object.assign({}, m.likes || {});
    if (v === 0) likes[pid] = 1; else if (v === 1) likes[pid] = -1; else delete likes[pid];
    m.likes = likes; m.updated = Date.now();
    await save('meals'); refresh(); return;
  }
  if (act === 'fam-fill') { openFill(planWeek); return; }
  if (act === 'fam-fill-next') { fillNext(el.dataset.day); return; }
  if (act === 'fam-fill-save') { await fillSave(); return; }
  if (act === 'fam-add') { memberSheet(null); return; }
  if (act === 'fam-edit') { const p = famMember(el.dataset.p); if (p) memberSheet(p); return; }
  if (act === 'fam-save') {
    const name = $('#fm-name').value.trim();
    const home = $('#fm-home').value === 'alt' ? 'alt' : 'always';
    const arrive = $('#fm-arrive').value;
    const err = (t) => { $('#fm-err').textContent = t; $('#fm-err').hidden = false; };
    if (!name) { err('Please enter a name.'); return; }
    const clash = famMembers().find((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== el.dataset.p);
    if (clash) { err(clash.name + ' is already in the family list.'); return; }
    if (home === 'alt' && arrive && !isDayKey(arrive)) { err('Please pick a date.'); return; }
    const data = { name, home };
    if (home === 'alt' && arrive) data.arrive = arrive;
    const p = el.dataset.p && famMember(el.dataset.p);
    if (p) { delete p.arrive; Object.assign(p, data); } else S.family.members.push({ id: 'p' + uid(), ...data });
    await save('family'); closeSheet(); toast(name + ' saved'); refresh(); return;
  }
  if (act === 'fam-delete') {
    const p = famMember(el.dataset.p); if (!p) return;
    closeSheet();
    const n = S.meals.filter((m) => likeOf(m, p.id)).length;
    const ok = await confirmSheet('Delete ' + p.name + '?', n ? `Their likes on ${n} meal${n === 1 ? '' : 's'} are removed too.` : 'They have no likes saved.');
    if (!ok) return;
    S.family.members = S.family.members.filter((x) => x.id !== p.id);
    let touched = false;
    S.meals.forEach((m) => { if (m.likes && m.likes[p.id] !== undefined) { const l = Object.assign({}, m.likes); delete l[p.id]; m.likes = l; touched = true; } });
    await save('family');
    if (touched) await save('meals');
    toast(p.name + ' deleted'); refresh();
  }
}
