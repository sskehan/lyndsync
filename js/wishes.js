/* LyndSync — Wish list & Inventory (v1.04). Uses helpers defined in app.js. */
let wishCat = 'all';       // category filter
let wishSort = 'type';     // 'type' | 'name' | 'new'
let wDraft = null;         // unsaved item form

const COLOURS = {
  black: '#111111', white: '#F5F5F5', cream: '#F3EBDD', ivory: '#FFFFF0', beige: '#D9C3A5', nude: '#E3BC9A', tan: '#A0673A',
  brown: '#6B4226', camel: '#C19A6B', chocolate: '#4E2A1E', pink: '#E9A3B8', blush: '#F2C4CE', rose: '#E8A0B4', red: '#C0392B',
  burgundy: '#7B1E3A', maroon: '#6D1A2A', wine: '#722F37', orange: '#E67E22', coral: '#FF7F66', yellow: '#F1C40F', mustard: '#D4A017',
  gold: '#D4AF37', silver: '#C0C0C0', grey: '#8E8E93', gray: '#8E8E93', charcoal: '#36454F', navy: '#1F2F5A', blue: '#4A7FBF',
  teal: '#2A9D8F', green: '#3E8E5E', olive: '#6B7A3A', sage: '#9CAF88', mint: '#98D7C2', purple: '#7E3AA6', lilac: '#C8A2C8',
  lavender: '#B57EDC', khaki: '#C3B091', denim: '#4F6D8F'
};
function colourHex(text) {
  const words = String(text || '').toLowerCase().split(/[^a-z]+/);
  for (const w of words) if (COLOURS[w]) return COLOURS[w];
  return null;
}
function seedWish() {
  return {
    cats: SEED.wish.map((c, i) => ({
      id: 'w' + (i + 1), name: c.name,
      types: c.types.map((t, j) => ({ id: 'w' + (i + 1) + 't' + (j + 1), name: t })),
      fields: c.fields.slice()
    })),
    items: []
  };
}
const wCat = (id) => S.wish.cats.find((c) => c.id === id);
const wItem = (id) => S.wish.items.find((i) => i.id === id);
const wType = (cat, id) => (cat && id ? cat.types.find((t) => t.id === id) : null);
const wCount = (list, catId) => S.wish.items.filter((i) => i.list === list && (!catId || catId === 'all' || i.cat === catId)).length;
function needsType(it) { const c = wCat(it.cat); return !!(c && c.types.length && !wType(c, it.type)); }
function todayISO() { return dkey(new Date()); }
function fmtDate(iso) { if (!iso) return ''; const d = fromKey(iso); return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); }
const WICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></svg>';

/* ---------- List views ---------- */
function wishChips(it, showType) {
  const c = wCat(it.cat);
  const out = [];
  if (showType) { const t = wType(c, it.type); if (t) out.push(`<span class="w-chip">${esc(t.name)}</span>`); }
  (c ? c.fields : []).forEach((f) => {
    const v = (it.details || {})[f];
    if (!v) return;
    const hex = /colou?r/i.test(f) ? colourHex(v) : null;
    out.push(`<span class="w-chip">${hex ? `<span class="sw" style="background:${hex}"></span>` : ''}${esc(v)}</span>`);
  });
  if (it.price) out.push(`<span class="w-chip">$${esc(it.price)}</span>`);
  return out.slice(0, 5).join('');
}

function wishRow(it, showType) {
  const tick = it.list === 'wish' ? `<button type="button" class="tick" data-act="w-tick" data-id="${it.id}" aria-label="I got ${esc(it.name)}"></button>` : `<span class="src-dot ${it.fromWish ? 'wish' : ''}" title="${it.fromWish ? 'From wish list' : 'Added'}"></span>`;
  return `<div class="w-row">${tick}${thumb(it.photo)}<a class="w-main" href="#/wishes/item/${it.id}"><span class="w-top"><span class="w-name">${esc(it.name)}</span>${it.top && it.list === 'wish' ? '<span class="w-top-tag">♥ Top</span>' : ''}</span><span class="w-chips">${wishChips(it, showType)}</span></a></div>`;
}

function sortItems(items) {
  const a = items.slice();
  if (wishSort === 'new') return a.sort((x, y) => (y.created || 0) - (x.created || 0));
  return a.sort(byName);
}

function catBlock(cat, items, withCatHeader) {
  if (!items.length) return '';
  let body;
  if (wishSort === 'type' && cat.types.length) {
    const groups = [];
    const untyped = items.filter((i) => !wType(cat, i.type));
    if (untyped.length) groups.push([cat.types.length ? 'Needs a type' : '', untyped, true]);
    cat.types.forEach((t) => { const g = items.filter((i) => i.type === t.id); if (g.length) groups.push([t.name, g, false]); });
    body = groups.map(([label, g, warn]) => `<h3 class="type-label ${warn ? 'warn' : ''}">${esc(label)} · ${g.length}</h3><div class="w-list">${sortItems(g).map((i) => wishRow(i, false)).join('')}</div>`).join('');
  } else {
    body = `<div class="w-list">${sortItems(items).map((i) => wishRow(i, true)).join('')}</div>`;
  }
  return `${withCatHeader ? `<h2 class="section-label">${esc(cat.name)} <span>${items.length}</span></h2>` : ''}${body}`;
}

function viewWish(list) {
  if (wishCat !== 'all' && !wCat(wishCat)) wishCat = 'all';
  const isWish = list === 'wish';
  const items = S.wish.items.filter((i) => i.list === list && (wishCat === 'all' || i.cat === wishCat));
  const chips = `<button type="button" class="chip rose-chip ${wishCat === 'all' ? 'on' : ''}" data-act="w-cat" data-id="all">All</button>`
    + S.wish.cats.map((c) => { const n = wCount(list, c.id); return `<button type="button" class="chip rose-chip ${wishCat === c.id ? 'on' : ''}" data-act="w-cat" data-id="${c.id}">${esc(c.name)}${n ? ' · ' + n : ''}</button>`; }).join('');
  const sortLabel = { type: 'Group: Type', name: 'Sort: A–Z', new: 'Sort: Newest' }[wishSort];
  const untyped = items.filter(needsType).length;
  let body;
  if (!items.length) {
    body = `<div class="empty"><span class="e-title">${isWish ? 'No wishes here yet' : 'Nothing here yet'}</span><span class="muted small">${isWish ? 'Tap + to add something you’d love.' : 'Items you tick off the wish list land here, or tap + to add something you already own.'}</span></div>`;
  } else if (wishCat === 'all') {
    body = S.wish.cats.map((c) => catBlock(c, items.filter((i) => i.cat === c.id), true)).join('');
  } else {
    body = catBlock(wCat(wishCat), items, false);
  }
  return `<section class="screen">
    <div class="head"><div class="head-left"><span class="eyebrow rose">${isWish ? 'Things I’d love' : 'What I own'}</span><h1 class="title">${isWish ? 'Wish list' : 'Inventory'}</h1></div>
      <a class="icon-btn rose" href="#/wishes/new/${list}/${wishCat}" aria-label="Add an item">${ICON.plus}</a></div>
    <div class="seg two-tabs" role="tablist"><a role="tab" href="#/wishes" aria-selected="${isWish}">Wish list · ${wCount('wish')}</a><a role="tab" href="#/wishes/inv" aria-selected="${!isWish}">Inventory · ${wCount('inv')}</a></div>
    <div class="chips scroll">${chips}</div>
    <div class="topbar"><a class="w-manage" href="#/wishes/manage">${ICON.edit}Categories &amp; types</a><button type="button" class="btn sm" data-act="w-sort">${sortLabel}</button></div>
    ${untyped && wishSort === 'type' ? `<div class="warn-banner">${untyped} item${untyped === 1 ? '' : 's'} need${untyped === 1 ? 's' : ''} a type — open ${untyped === 1 ? 'it' : 'one'} and pick a type to finish sorting.</div>` : ''}
    ${isWish && items.length ? '<p class="muted small" style="margin:-6px 0 0">Tick the circle when you get something — it moves to Inventory.</p>' : ''}
    ${body}
  </section>`;
}

/* ---------- Item view ---------- */
function viewWishItem(id) {
  const it = wItem(id);
  if (!it) return notFound('This item may have been deleted.', '#/wishes');
  const c = wCat(it.cat);
  const t = wType(c, it.type);
  const cells = [];
  if (c && c.types.length) cells.push(['Type', t ? t.name : 'Not set']);
  (c ? c.fields : []).forEach((f) => { const v = (it.details || {})[f]; if (v) cells.push([f, v]); });
  if (it.price) cells.push([it.list === 'inv' && it.acquired && it.acquired.how === 'bought' ? 'Price paid' : 'Price', '$' + it.price]);
  const grid = cells.map(([k, v]) => {
    const hex = /colou?r/i.test(k) ? colourHex(v) : null;
    return `<div class="cell"><span class="c-k">${esc(k)}</span><span class="c-v">${hex ? `<span class="sw lg" style="background:${hex}"></span>` : ''}${esc(v)}</span></div>`;
  }).join('');
  const acq = it.acquired;
  const badge = it.list === 'wish' ? '<span class="w-badge">♥ On the wish list</span>'
    : `<span class="w-badge">${it.fromWish ? 'From wish list' : 'Added to inventory'}${acq && acq.how === 'gifted' ? ' · Gifted' + (acq.by ? ' by ' + esc(acq.by) : '') : acq && acq.how === 'bought' ? ' · Bought' : ''}</span>`;
  const hist = (it.history || []).map((h, i, arr) => `<div class="tl-row"><div class="tl-dot-col"><span class="tl-dot ${i === arr.length - 1 ? 'on' : ''}"></span>${i < arr.length - 1 ? '<span class="tl-line"></span>' : ''}</div><div class="tl-text"><span class="tl-t">${esc(h.text)}</span><span class="muted small">${esc(fmtDate(h.date))}</span></div></div>`).join('');
  let safeLink = '';
  if (it.link) { try { const u = new URL(/^https?:\/\//i.test(it.link) ? it.link : 'https://' + it.link); if (u.protocol === 'https:' || u.protocol === 'http:') safeLink = u.href; } catch (e) { safeLink = ''; } }
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="${it.list === 'wish' ? '#/wishes' : '#/wishes/inv'}" aria-label="Back">${ICON.back}</button>
      <span class="w-crumb">${esc(c ? c.name : '')}${t ? ' › ' + esc(t.name) : ''}</span>
      <a class="icon-btn" href="#/wishes/item/${it.id}/edit" aria-label="Edit item">${ICON.edit}</a></div>
    ${photoHero(it.photo, it.name)}
    <div class="head-left"><h1 class="title">${esc(it.name)}</h1>${badge}</div>
    ${grid ? `<div class="cells">${grid}</div>` : ''}
    ${safeLink ? `<a class="btn block" href="${esc(safeLink)}" target="_blank" rel="noopener">Open link / where to buy</a>` : ''}
    ${it.notes ? `<div class="card" style="padding:14px 16px"><span class="c-k">Notes</span><p style="margin-top:4px;white-space:pre-wrap">${esc(it.notes)}</p></div>` : ''}
    ${it.list === 'wish' ? `<button type="button" class="btn rose block" data-act="w-tick" data-id="${it.id}">I got it — move to Inventory</button>` : ''}
    ${hist ? `<h2 class="section-label">History</h2><div class="card" style="padding:14px 16px">${hist}</div>` : ''}
    <div class="actions" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px"><a class="btn" href="#/wishes/item/${it.id}/edit">${ICON.edit}Edit item</a><button type="button" class="btn danger" data-act="w-del-item" data-id="${it.id}">Delete item</button></div>
  </section>`;
}

/* ---------- Add / edit ---------- */
function viewWishEdit(id, list, catId) {
  const existing = id ? wItem(id) : null;
  if (id && !existing) return notFound('This item may have been deleted.', '#/wishes');
  const key = id || 'new';
  if (!wDraft || wDraft.key !== key) {
    const firstCat = (catId && wCat(catId)) ? catId : (S.wish.cats[0] || {}).id;
    const base = existing ? JSON.parse(JSON.stringify(existing))
      : { list: list === 'inv' ? 'inv' : 'wish', cat: firstCat, type: '', name: '', details: {}, price: '', link: '', notes: '', top: false, acquired: { how: '', by: '', date: todayISO() } };
    if (!base.acquired) base.acquired = { how: '', by: '', date: '' };
    wDraft = { key, ...base };
    wDraft.photoData = photoSrc(wDraft.photo);
    wDraft.photoChanged = false;
  }
  const d = wDraft;
  const c = wCat(d.cat);
  const catChips = S.wish.cats.map((x) => `<button type="button" class="chip rose-chip ${x.id === d.cat ? 'on' : ''}" data-act="w-f-cat" data-id="${x.id}">${esc(x.name)}</button>`).join('')
    + '<button type="button" class="chip add rose-add" data-act="w-f-newcat">+ New</button>';
  const typeBlock = c ? `<div class="field"><span class="field-label">Type${c.types.length ? '' : ' (none set up for ' + esc(c.name) + ')'}</span><div class="chips">
      ${c.types.map((t) => `<button type="button" class="chip rose-chip ${t.id === d.type ? 'on' : ''}" data-act="w-f-type" data-id="${t.id}" aria-pressed="${t.id === d.type}">${esc(t.name)}</button>`).join('')}
      <button type="button" class="chip add rose-add" data-act="w-f-newtype">+ Type</button></div></div>` : '';
  const fields = (c ? c.fields : []).map((f, i) => {
    const v = (d.details || {})[f] || '';
    const isColour = /colou?r/i.test(f);
    const sw = isColour ? `<div class="swatches">${['Black', 'White', 'Tan', 'Brown', 'Cream', 'Pink', 'Red', 'Blue', 'Navy', 'Green', 'Gold', 'Silver'].map((n) => `<button type="button" class="swatch" data-act="w-f-colour" data-i="${i}" data-name="${n}" aria-label="${n}" style="background:${COLOURS[n.toLowerCase()]}"></button>`).join('')}</div>` : '';
    return `<label class="field"><span>${esc(f)}</span>${sw}<input class="w-detail" data-field="${esc(f)}" id="wf-${i}" maxlength="60" value="${esc(v)}" placeholder="${isColour ? 'Tap a swatch or type, e.g. Blush pink' : 'Optional'}"></label>`;
  }).join('');
  const isInv = d.list === 'inv';
  return `<section class="screen no-nav">
    <div class="topbar"><button type="button" class="link-btn" data-act="w-cancel" data-fallback="${existing ? '#/wishes/item/' + id : (isInv ? '#/wishes/inv' : '#/wishes')}">Cancel</button>
      <strong>${existing ? 'Edit item' : 'New item'}</strong>
      <button type="button" class="btn rose sm" data-act="w-save">Save</button></div>
    <form class="form" onsubmit="return false">
      <div class="seg two-tabs" role="radiogroup" aria-label="Which list"><button type="button" role="radio" aria-checked="${!isInv}" aria-selected="${!isInv}" data-act="w-f-list" data-list="wish">Wish list</button><button type="button" role="radio" aria-checked="${isInv}" aria-selected="${isInv}" data-act="w-f-list" data-list="inv">Inventory</button></div>
      <label class="field"><span>Item name</span><input id="wf-name" maxlength="80" value="${esc(d.name)}" placeholder="e.g. Quilted crossbody" autocomplete="off"></label>
      <div class="err" id="wf-err" hidden>Please enter a name.</div>
      ${photoField(d, 'wish')}
      <div class="field"><span class="field-label">Category</span><div class="chips">${catChips}</div></div>
      ${typeBlock}
      ${fields}
      <div class="two">
        <label class="field"><span>${isInv ? 'Price paid' : 'Price (est.)'}</span><input id="wf-price" inputmode="decimal" maxlength="12" value="${esc(d.price)}" placeholder="$ optional"></label>
        <label class="field"><span>Link / where to buy</span><input id="wf-link" type="url" inputmode="url" maxlength="300" value="${esc(d.link)}" placeholder="Optional"></label>
      </div>
      ${isInv ? `<div class="two">
        <label class="field"><span>How did you get it?</span><select id="wf-how"><option value="" ${!d.acquired.how ? 'selected' : ''}>—</option><option value="bought" ${d.acquired.how === 'bought' ? 'selected' : ''}>Bought</option><option value="gifted" ${d.acquired.how === 'gifted' ? 'selected' : ''}>Gifted</option></select></label>
        <label class="field"><span>Gifted by / from</span><input id="wf-by" maxlength="40" value="${esc(d.acquired.by)}" placeholder="Optional"></label>
      </div>
      <label class="field"><span>Date received</span><input id="wf-date" type="date" value="${esc(d.acquired.date || '')}"></label>` : `<label class="switch"><span>♥ Top wish</span><input type="checkbox" id="wf-top" ${d.top ? 'checked' : ''}></label>`}
      <label class="field"><span>Notes</span><textarea id="wf-notes" style="min-height:90px" placeholder="Anything else — size guide, store, gift ideas…">${esc(d.notes)}</textarea></label>
      ${existing ? '<button type="button" class="btn danger block" data-act="w-delete">Delete this item</button>' : ''}
    </form>
  </section>`;
}

function readWishForm() {
  const d = wDraft;
  d.name = $('#wf-name').value;
  d.details = d.details || {};
  $$('.w-detail').forEach((inp) => { d.details[inp.dataset.field] = inp.value.trim(); });
  d.price = $('#wf-price').value.trim().replace(/^\$/, '');
  d.link = $('#wf-link').value.trim();
  d.notes = $('#wf-notes').value;
  if ($('#wf-top')) d.top = $('#wf-top').checked;
  if ($('#wf-how')) { d.acquired.how = $('#wf-how').value; d.acquired.by = $('#wf-by').value.trim(); d.acquired.date = $('#wf-date').value; }
  return d;
}

/* ---------- Tick off ---------- */
function tickSheet(it) {
  openSheet(`<span class="eyebrow rose">Move to Inventory</span><h2 style="margin-top:-8px">${esc(it.name)}</h2>
    <div class="seg two-tabs" role="radiogroup" aria-label="How did you get it"><button type="button" role="radio" aria-checked="false" aria-selected="false" data-act="w-how" data-how="bought">I bought it</button><button type="button" role="radio" aria-checked="true" aria-selected="true" data-act="w-how" data-how="gifted">It was gifted</button></div>
    <div class="two"><label class="field" id="tk-by-wrap"><span>Gifted by</span><input id="tk-by" maxlength="40" placeholder="e.g. Shaun"></label>
    <label class="field"><span>Date received</span><input id="tk-date" type="date" value="${todayISO()}"></label></div>
    <div class="two"><label class="field" id="tk-occ-wrap"><span>Occasion</span><input id="tk-occ" maxlength="40" placeholder="Optional, e.g. Birthday"></label>
    <label class="field"><span>Price paid</span><input id="tk-price" inputmode="decimal" maxlength="12" placeholder="Optional"></label></div>
    <div class="move-note">Will be filed in Inventory › ${esc((wCat(it.cat) || {}).name || '')}${wType(wCat(it.cat), it.type) ? ' › ' + esc(wType(wCat(it.cat), it.type).name) : ''}, with all its details.</div>
    <div class="actions"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn rose" data-act="w-move" data-id="${it.id}">Move to Inventory</button></div>`);
  tickSheet.how = 'gifted';
}

/* ---------- Categories & types manager ---------- */
function viewWishManage() {
  const blocks = S.wish.cats.map((c) => {
    const n = S.wish.items.filter((i) => i.cat === c.id).length;
    return `<div class="card manage-card">
      <div class="mc-head"><span class="mc-name">${esc(c.name)} <span class="muted small" style="font-family:var(--sans)">· ${n} item${n === 1 ? '' : 's'}</span></span><button type="button" class="icon-btn" data-act="w-m-cat" data-id="${c.id}" aria-label="${esc(c.name)} options">${ICON.more}</button></div>
      <span class="group-label">Types (group &amp; sort by)</span>
      <div class="chips">${c.types.map((t) => `<button type="button" class="chip" data-act="w-m-type" data-cat="${c.id}" data-id="${t.id}">${esc(t.name)}</button>`).join('')}<button type="button" class="chip add rose-add" data-act="w-m-addtype" data-cat="${c.id}">+ Type</button></div>
      <span class="group-label">Details asked for (in display order — tap to move)</span>
      <div class="chips">${c.fields.map((f, i) => `<button type="button" class="chip" data-act="w-m-field" data-cat="${c.id}" data-i="${i}">${esc(f)}</button>`).join('')}<button type="button" class="chip add rose-add" data-act="w-m-addfield" data-cat="${c.id}">+ Detail</button></div>
    </div>`;
  }).join('');
  return `<section class="screen">
    <div class="topbar"><button type="button" class="icon-btn" data-act="back" data-fallback="#/wishes" aria-label="Back">${ICON.back}</button><span class="spacer"></span></div>
    <div class="head-left"><h1 class="title">Categories &amp; types</h1><span class="muted small">Shared by the Wish list and Inventory. Tap a type or detail to rename or delete it.</span></div>
    ${blocks}
    <button type="button" class="btn rose block" data-act="w-m-addcat">${ICON.plus}New category</button>
  </section>`;
}

function moveSheet(title, items) {
  openSheet(`<h2>${esc(title)}</h2><div class="menu">${items.map(([act, label, attrs, danger]) => `<button type="button" class="${danger ? 'danger' : ''}" data-act="${act}" ${attrs}>${esc(label)}</button>`).join('')}<button type="button" data-act="close-sheet">Cancel</button></div>`);
}

/* ---------- Actions (called from app.js) ---------- */
async function wishAction(act, el) {
  const id = el.dataset.id;
  if (act === 'w-cat') { wishCat = id; refresh(); return; }
  if (act === 'w-sort') { wishSort = { type: 'name', name: 'new', new: 'type' }[wishSort]; refresh(); return; }
  if (act === 'w-tick') { const it = wItem(id); if (it) tickSheet(it); return; }
  if (act === 'w-how') {
    tickSheet.how = el.dataset.how;
    $$('.sheet [data-act="w-how"]').forEach((b) => { const on = b === el; b.setAttribute('aria-selected', on); b.setAttribute('aria-checked', on); });
    $('#tk-by-wrap').hidden = tickSheet.how !== 'gifted';
    return;
  }
  if (act === 'w-move') {
    const it = wItem(id); if (!it) return;
    const how = tickSheet.how;
    const by = how === 'gifted' ? $('#tk-by').value.trim() : '';
    const date = $('#tk-date').value || todayISO();
    const occ = $('#tk-occ').value.trim();
    const price = $('#tk-price').value.trim().replace(/^\$/, '');
    it.list = 'inv'; it.fromWish = true; it.top = false;
    it.acquired = { how, by, date, occasion: occ };
    if (price) it.price = price;
    it.history = (it.history || []).concat([{ date, text: (how === 'gifted' ? 'Gifted' + (by ? ' by ' + by : '') : 'Bought') + (occ ? ' · ' + occ : '') + ' — moved to Inventory' }]);
    it.updated = Date.now();
    await save('wish'); closeSheet();
    toast(it.name + ' moved to Inventory');
    if (location.hash.startsWith('#/wishes/item/')) route(); else refresh();
    return;
  }

  /* form */
  if (act === 'w-f-list') { readWishForm(); wDraft.list = el.dataset.list; route(); return; }
  if (act === 'w-f-cat') { readWishForm(); wDraft.cat = id; if (!wType(wCat(id), wDraft.type)) wDraft.type = ''; route(); return; }
  if (act === 'w-f-type') { readWishForm(); wDraft.type = wDraft.type === id ? '' : id; route(); return; }
  if (act === 'w-f-colour') { const inp = $('#wf-' + el.dataset.i); if (inp) inp.value = el.dataset.name; return; }
  if (act === 'w-f-newcat') {
    readWishForm();
    const name = await textPrompt('New category', 'Category name', '', 'e.g. JEWELLERY');
    if (!name) return;
    const c = newWishCat(name); await save('wish');
    wDraft.cat = c.id; wDraft.type = ''; route(); return;
  }
  if (act === 'w-f-newtype') {
    readWishForm();
    const c = wCat(wDraft.cat); if (!c) return;
    const name = await textPrompt('New type for ' + c.name, 'Type name', '', 'e.g. Belt bags');
    if (!name) return;
    const t = { id: c.id + 't' + uid(), name }; c.types.push(t); await save('wish');
    wDraft.type = t.id; route(); return;
  }
  if (act === 'w-cancel') { wDraft = null; goBack(el.dataset.fallback); return; }
  if (act === 'w-save') {
    const d = readWishForm();
    const name = d.name.trim();
    if (!name) { $('#wf-err').hidden = false; $('#wf-name').focus(); return; }
    const c = wCat(d.cat);
    const details = {};
    (c ? c.fields : []).forEach((f) => { if (d.details[f]) details[f] = d.details[f]; });
    const data = { list: d.list, cat: d.cat, type: wType(c, d.type) ? d.type : '', name, details, price: d.price, link: d.link, notes: d.notes.trim(), top: d.list === 'wish' && !!d.top, acquired: d.list === 'inv' ? d.acquired : (d.acquired || null), photo: await commitPhoto(d), updated: Date.now() };
    let itemId;
    if (d.key === 'new') {
      itemId = 'x' + uid();
      const date = todayISO();
      const history = [{ date, text: d.list === 'wish' ? 'Added to wish list' : 'Added to Inventory' + (d.acquired.how === 'gifted' ? ' (gifted' + (d.acquired.by ? ' by ' + d.acquired.by : '') + ')' : d.acquired.how === 'bought' ? ' (bought)' : '') }];
      S.wish.items.push({ id: itemId, created: Date.now(), fromWish: false, history, ...data });
    } else {
      itemId = d.key;
      const it = wItem(itemId);
      if (it.list !== data.list) it.history = (it.history || []).concat([{ date: todayISO(), text: data.list === 'inv' ? 'Moved to Inventory' : 'Moved back to wish list' }]);
      Object.assign(it, data);
    }
    await save('wish');
    wDraft = null;
    wishCat = wishCat === 'all' ? 'all' : d.cat;
    toast('Saved');
    if (d.key !== 'new' && navCount > 0) history.back();
    else location.replace('#/wishes/item/' + itemId);
    return;
  }
  if (act === 'w-delete') {
    const d = readWishForm(); const it = wItem(d.key); if (!it) return;
    const ok = await confirmSheet('Delete ' + it.name + '?', 'This removes it from LyndSync.');
    if (!ok) return;
    const back = it.list === 'inv' ? '#/wishes/inv' : '#/wishes';
    S.wish.items = S.wish.items.filter((x) => x.id !== it.id);
    await dropPhoto(it.photo);
    await save('wish'); wDraft = null; toast('Item deleted');
    location.replace(back); return;
  }

  /* manager */
  if (act === 'w-m-addcat') {
    const name = await textPrompt('New category', 'Category name', '', 'e.g. JEWELLERY');
    if (!name) return;
    newWishCat(name); await save('wish'); toast('Category added'); route(); return;
  }
  if (act === 'w-m-cat') {
    const c = wCat(id); if (!c) return;
    moveSheet(c.name, [['w-m-cat-rename', 'Rename category', `data-id="${id}"`], ['w-m-cat-delete', 'Delete category', `data-id="${id}"`, true]]);
    return;
  }
  if (act === 'w-m-cat-rename') {
    const c = wCat(id); closeSheet();
    const name = await textPrompt('Rename category', 'Category name', c.name);
    if (!name) return;
    c.name = name; await save('wish'); route(); return;
  }
  if (act === 'w-m-cat-delete') {
    const c = wCat(id); closeSheet();
    const items = S.wish.items.filter((i) => i.cat === id);
    const others = S.wish.cats.find((x) => x.id !== id && /^others?$/i.test(x.name.trim()));
    if (items.length && !others) { toast('Move or delete its ' + items.length + ' items first'); return; }
    const ok = await confirmSheet('Delete ' + c.name + '?', items.length ? `Its ${items.length} item${items.length === 1 ? '' : 's'} will move to ${others.name}.` : 'It has no items.');
    if (!ok) return;
    items.forEach((i) => { i.cat = others.id; i.type = ''; });
    S.wish.cats = S.wish.cats.filter((x) => x.id !== id);
    if (wishCat === id) wishCat = 'all';
    await save('wish'); toast('Category deleted'); route(); return;
  }
  if (act === 'w-m-addtype') {
    const c = wCat(el.dataset.cat);
    const name = await textPrompt('New type for ' + c.name, 'Type name', '', 'e.g. Belt bags');
    if (!name) return;
    c.types.push({ id: c.id + 't' + uid(), name }); await save('wish'); route(); return;
  }
  if (act === 'w-m-type') {
    const c = wCat(el.dataset.cat); const t = wType(c, id); if (!t) return;
    moveSheet(t.name, [['w-m-type-rename', 'Rename type', `data-cat="${c.id}" data-id="${id}"`], ['w-m-type-delete', 'Delete type', `data-cat="${c.id}" data-id="${id}"`, true]]);
    return;
  }
  if (act === 'w-m-type-rename') {
    const c = wCat(el.dataset.cat); const t = wType(c, id); closeSheet();
    const name = await textPrompt('Rename type', 'Type name', t.name);
    if (!name) return;
    t.name = name; await save('wish'); route(); return;
  }
  if (act === 'w-m-type-delete') {
    const c = wCat(el.dataset.cat); const t = wType(c, id); closeSheet();
    const n = S.wish.items.filter((i) => i.type === id).length;
    const ok = await confirmSheet('Delete ' + t.name + '?', n ? `${n} item${n === 1 ? '' : 's'} will show under "Needs a type" until you pick another.` : 'No items use this type.');
    if (!ok) return;
    c.types = c.types.filter((x) => x.id !== id);
    S.wish.items.forEach((i) => { if (i.type === id) i.type = ''; });
    await save('wish'); route(); return;
  }
  if (act === 'w-m-addfield') {
    const c = wCat(el.dataset.cat);
    const name = await textPrompt('New detail for ' + c.name, 'Detail name', '', 'e.g. Scent');
    if (!name) return;
    if (c.fields.some((f) => f.toLowerCase() === name.toLowerCase())) { toast(c.name + ' already has ' + name); return; }
    c.fields.push(name); await save('wish'); route(); return;
  }
  if (act === 'w-m-field') {
    const c = wCat(el.dataset.cat); const f = c.fields[+el.dataset.i];
    const i = +el.dataset.i;
    const opts = [];
    if (i > 0) opts.push(['w-m-field-move', 'Move earlier (shows sooner)', `data-cat="${c.id}" data-i="${i}" data-step="-1"`]);
    if (i < c.fields.length - 1) opts.push(['w-m-field-move', 'Move later', `data-cat="${c.id}" data-i="${i}" data-step="1"`]);
    opts.push(['w-m-field-rename', 'Rename detail', `data-cat="${c.id}" data-i="${i}"`], ['w-m-field-delete', 'Delete detail', `data-cat="${c.id}" data-i="${i}"`, true]);
    moveSheet(f, opts);
    return;
  }
  if (act === 'w-m-field-move') {
    const c = wCat(el.dataset.cat); const i = +el.dataset.i; const j = i + (+el.dataset.step);
    if (j < 0 || j >= c.fields.length) return;
    [c.fields[i], c.fields[j]] = [c.fields[j], c.fields[i]];
    closeSheet(); await save('wish'); route(); return;
  }
  if (act === 'w-del-item') {
    const it = wItem(id); if (!it) return;
    const ok = await confirmSheet('Delete ' + it.name + '?', 'This removes it from LyndSync.');
    if (!ok) return;
    const back = it.list === 'inv' ? '#/wishes/inv' : '#/wishes';
    S.wish.items = S.wish.items.filter((x) => x.id !== it.id);
    await dropPhoto(it.photo);
    await save('wish'); toast('Item deleted');
    location.replace(back); return;
  }
  if (act === 'w-m-field-rename') {
    const c = wCat(el.dataset.cat); const i = +el.dataset.i; const old = c.fields[i]; closeSheet();
    const name = await textPrompt('Rename detail', 'Detail name', old);
    if (!name || name === old) return;
    c.fields[i] = name;
    S.wish.items.forEach((it) => { if (it.cat === c.id && it.details && old in it.details) { it.details[name] = it.details[old]; delete it.details[old]; } });
    await save('wish'); route(); return;
  }
  if (act === 'w-m-field-delete') {
    const c = wCat(el.dataset.cat); const i = +el.dataset.i; const f = c.fields[i]; closeSheet();
    const ok = await confirmSheet('Delete ' + f + '?', `Items in ${c.name} will no longer show their ${f}.`);
    if (!ok) return;
    c.fields.splice(i, 1);
    S.wish.items.forEach((it) => { if (it.cat === c.id && it.details) delete it.details[f]; });
    await save('wish'); route(); return;
  }
}

function newWishCat(name) {
  const c = { id: 'w' + uid(), name, types: [], fields: ['Brand', 'Colour', 'Size'] };
  const oi = S.wish.cats.findIndex((x) => /^others?$/i.test(x.name.trim()));
  if (oi >= 0) S.wish.cats.splice(oi, 0, c); else S.wish.cats.push(c);
  return c;
}
