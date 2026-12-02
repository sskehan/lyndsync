/* LyndSync sync (v1.07, family added v1.08) — shares everything except photos between the family's phones
   and the kitchen assistant through Firebase (project "lyndsync").
   The phone keeps its own copy (IndexedDB), so LyndSync still opens and works offline;
   Firebase also keeps an offline queue and sends changes when the phone is back online. */
const Sync = (() => {
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const CONFIG = {
    apiKey: 'AIzaSyD1j6o12XOgafvBz6z-J130o0WWPjxAbL4',
    authDomain: 'lyndsync.firebaseapp.com',
    projectId: 'lyndsync',
    storageBucket: 'lyndsync.firebasestorage.app',
    messagingSenderId: '292425987202',
    appId: '1:292425987202:web:ec40895e4fe5b5366e709b'
  };
  // People who sign in to the app. The kitchen assistant has its own login and never uses the app.
  const PEOPLE = [
    { key: 'lyndsey', name: 'Lyndsey', email: 'lyndsey_gpn@yahoo.com' },
    { key: 'shaun', name: 'Shaun', email: 'shaun_skehan@hotmail.com' }
  ];

  // Each part of LyndSync and the Firebase collections it lives in.
  // Lists keep their on-screen order in "_o". Photos are never sent: they stay on the phone that took them.
  const UNITS = {
    meals: [{ coll: 'meals', docs: () => listDocs(S.meals) }],
    categories: [{ coll: 'categories', docs: () => listDocs(S.categories) }],
    plan: [{ coll: 'plan', docs: () => mapDocs(S.plan) }],
    staples: [
      { coll: 'staples', docs: () => listDocs(S.staples.items) },
      { coll: 'staplesSections', docs: () => listDocs(S.staples.sections) }
    ],
    wish: [
      { coll: 'wishItems', docs: () => listDocs(S.wish.items) },
      { coll: 'wishCats', docs: () => listDocs(S.wish.cats) }
    ],
    // v1.08: family members (for "Who likes it" and who's home) plus one "settings" document.
    // Only Lyndsey and Shaun can read it; the kitchen login has no access.
    family: [{ coll: 'family', docs: () => familyDocs() }]
  };
  function familyDocs() {
    const m = listDocs(S.family.members);
    m.set('settings', clean({ repeatDays: S.family.cfg.repeatDays }));
    return m;
  }
  const KEYS = Object.keys(UNITS);
  const COLLS = KEYS.flatMap((k) => UNITS[k].map((u) => u.coll));

  let fs = null; let authMod = null; let app = null; let db = null; let auth = null;
  let user = null; let me = null;
  let state = 'off'; // off | signed-out | checking | waiting | ready | error
  let lastError = '';
  const remote = {}; // coll -> Map(id -> data) as Firebase has it
  const seen = new Set(); // collections that have sent their first snapshot
  let unsubs = [];
  let hooks = { onChange: () => {}, onState: () => {} };
  let authKnown; const authKnownP = new Promise((r) => { authKnown = r; });
  let pending = false; // a remote change is waiting for the screen to be free

  const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function listDocs(arr) {
    const out = new Map();
    (arr || []).forEach((x, i) => { if (x && x.id) out.set(String(x.id), clean({ ...x, _o: i })); });
    return out;
  }
  function mapDocs(obj) {
    const out = new Map();
    Object.entries(obj || {}).forEach(([k, v]) => out.set(k, clean(v)));
    return out;
  }
  function toList(map) {
    return Array.from(map.entries()).map(([id, d]) => ({ ...d, id })).sort((a, b) => (a._o ?? 1e9) - (b._o ?? 1e9))
      .map((x) => { const y = { ...x }; delete y._o; return y; });
  }
  function toMap(map) { const o = {}; map.forEach((d, id) => { o[id] = { ...d }; }); return o; }

  function setState(s, err) { state = s; lastError = err || ''; hooks.onState(s); }
  const ready = () => state === 'ready';

  /* ---------- Start ---------- */
  async function init(h) {
    hooks = Object.assign(hooks, h || {});
    try {
      const [appMod, a, f] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
      fs = f; authMod = a;
      app = appMod.initializeApp(CONFIG);
      try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentSingleTabManager() }) }); }
      catch { db = fs.getFirestore(app); }
      auth = a.getAuth(app);
      await a.setPersistence(auth, a.browserLocalPersistence).catch(() => {});
      a.onAuthStateChanged(auth, (u) => { authKnown(); onAuth(u); });
    } catch (e) {
      setState('off', 'Sync is not available offline until LyndSync has connected once.');
      authKnown();
    }
  }

  function personFor(email) {
    const e = String(email || '').toLowerCase();
    return PEOPLE.find((p) => p.email === e) || { key: 'other', name: email || 'Someone', email: e };
  }

  async function onAuth(u) {
    stopListening();
    user = u; me = u ? personFor(u.email) : null;
    if (!u) { setState('signed-out'); return; }
    setState('checking');
    try {
      const info = await fs.getDoc(fs.doc(db, 'meta', 'info'));
      if (info.exists()) { listen(); return; }
      setState('waiting');
    } catch (e) {
      setState('error', friendly(e));
    }
  }

  /* ---------- First share (from Lyndsey's phone) ---------- */
  function localSummary() {
    return { meals: S.meals.length, staples: S.staples.items.length, wish: S.wish.items.length, plan: Object.keys(S.plan).length };
  }
  async function shareThisPhone() {
    if (!user) throw new Error('Sign in first');
    setState('checking');
    try {
      const info = await fs.getDoc(fs.doc(db, 'meta', 'info'));
      if (!info.exists()) {
        for (const k of KEYS) await pushKey(k, true);
        await fs.setDoc(fs.doc(db, 'meta', 'info'), { sharedAt: new Date().toISOString(), sharedBy: me.name, fromVersion: VERSION, counts: localSummary() });
      }
      S.settings.syncDirty = [];
      await DB.set('settings', S.settings);
      listen();
    } catch (e) {
      setState('error', friendly(e));
      throw e;
    }
  }

  /* ---------- Live updates ---------- */
  function listen() {
    stopListening();
    seen.clear();
    if (!S.settings.syncedOnce) { S.settings.syncedOnce = true; DB.set('settings', S.settings); }
    setState('ready');
    COLLS.forEach((c) => {
      const un = fs.onSnapshot(fs.collection(db, c), (snap) => {
        // An empty answer from the phone's own cache (before the server has replied) is not trusted
        if (snap.metadata && snap.metadata.fromCache && snap.empty) return;
        const m = new Map();
        snap.docs.forEach((d) => m.set(d.id, d.data()));
        remote[c] = m;
        seen.add(c);
        applyRemote(c);
      }, (e) => setState('error', friendly(e)));
      unsubs.push(un);
    });
  }
  function stopListening() { unsubs.forEach((u) => { try { u(); } catch { /* ignore */ } }); unsubs = []; seen.clear(); }

  function keyOfColl(c) { return KEYS.find((k) => UNITS[k].some((u) => u.coll === c)); }

  async function applyRemote(c) {
    const key = keyOfColl(c);
    if (!UNITS[key].every((u) => seen.has(u.coll))) return;
    // Changes made on this phone while sync was off go up first, so they are not lost.
    const dirty = S.settings.syncDirty || [];
    if (dirty.includes(key)) {
      S.settings.syncDirty = dirty.filter((k) => k !== key);
      await DB.set('settings', S.settings);
      await pushKey(key, false, true);
      return; // the next snapshot brings everything together
    }
    // v1.08: the family list is new. The first phone with v1.08 shares its list; it is never left empty after that
    // because the "settings" document stays.
    if (key === 'family' && !remote.family.size) { await pushKey('family', false, true); return; }
    let next;
    if (key === 'meals') next = toList(remote.meals);
    else if (key === 'categories') next = toList(remote.categories);
    else if (key === 'plan') next = toMap(remote.plan);
    else if (key === 'staples') next = { sections: toList(remote.staplesSections), items: toList(remote.staples) };
    else if (key === 'wish') next = { cats: toList(remote.wishCats), items: toList(remote.wishItems) };
    else if (key === 'family') {
      const m = new Map(remote.family); const cfg = m.get('settings') || {}; m.delete('settings');
      next = cleanFamily({ members: toList(m), cfg });
      if (!next) return;
    }
    if (key === 'categories' && !next.length) return; // never leave the app with no categories
    if (same(next, S[key])) return;
    S[key] = next;
    await DB.set(key, S[key]);
    hooks.onChange(key);
  }

  /* ---------- Sending changes ---------- */
  function markNeedBy(m) {
    // Who asked for an item to be bought, shown on the Items we need list.
    const had = remote.staples || new Map();
    m.forEach((d, id) => {
      const before = had.get(id);
      if (!d.need) { delete d.needBy; return; }
      if (before && before.need) { if (before.needBy) d.needBy = before.needBy; else delete d.needBy; return; }
      if (!d.needBy) d.needBy = me ? me.name : '';
    });
  }

  async function pushKey(key, all, mergeOnly) {
    if (!db) return;
    const writes = [];
    for (const u of UNITS[key]) {
      const want = u.docs();
      if (u.coll === 'staples') markNeedBy(want);
      const have = all ? new Map() : (remote[u.coll] || new Map());
      want.forEach((d, id) => { if (!have.has(id) || !same(stripMeta(have.get(id)), stripMeta(d))) writes.push(['set', u.coll, id, d]); });
      if (!all && !mergeOnly) have.forEach((d, id) => { if (!want.has(id)) writes.push(['del', u.coll, id]); });
    }
    for (let i = 0; i < writes.length; i += 400) {
      const b = fs.writeBatch(db);
      writes.slice(i, i + 400).forEach(([op, c, id, d]) => {
        const ref = fs.doc(db, c, id);
        if (op === 'set') b.set(ref, d); else b.delete(ref);
      });
      await b.commit();
    }
  }
  function stripMeta(d) { const x = { ...d }; delete x.needBy; return x; }

  // Called by LyndSync after every save.
  async function push(key) {
    if (!UNITS[key]) return;
    if (!ready() || !UNITS[key].every((u) => seen.has(u.coll))) {
      if (S.settings.syncedOnce) { // remember to send this change once sync is back
        const d = new Set(S.settings.syncDirty || []); d.add(key);
        S.settings.syncDirty = Array.from(d);
        await DB.set('settings', S.settings);
      }
      return;
    }
    try { await pushKey(key, false); } catch (e) { setState('error', friendly(e)); }
  }

  /* ---------- Sign in / out ---------- */
  function friendly(e) {
    const c = (e && e.code) || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'That email or password is not right.';
    if (/too-many-requests/.test(c)) return 'Too many tries. Wait a few minutes, or reset the password.';
    if (/network/.test(c)) return 'No internet connection.';
    if (/permission-denied/.test(c)) return 'This login is not allowed to use LyndSync.';
    return (e && e.message) || 'Something went wrong';
  }
  async function signIn(email, pw) {
    if (!authMod) throw new Error('Connect to the internet to sign in.');
    try { await authMod.signInWithEmailAndPassword(auth, email.trim(), pw); }
    catch (e) { throw new Error(friendly(e)); }
  }
  async function resetPassword(email) {
    if (!authMod) throw new Error('Connect to the internet first.');
    try { await authMod.sendPasswordResetEmail(auth, String(email || '').trim()); }
    catch (e) { throw new Error(friendly(e)); }
  }
  async function signOut() { if (authMod && auth) await authMod.signOut(auth); }

  /* ---------- Screen refresh helpers ---------- */
  function busy() {
    const a = document.activeElement;
    return !!($('#sheet-root').innerHTML || document.body.classList.contains('hide-nav') || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)));
  }
  function want() { pending = true; }
  function takePending() { const p = pending; pending = false; return p; }

  return {
    init, signIn, signOut, resetPassword, shareThisPhone, push, localSummary,
    whenAuthKnown: (ms) => Promise.race([authKnownP, new Promise((r) => setTimeout(r, ms))]),
    state: () => state, error: () => lastError, me: () => me, email: () => (user && user.email) || '',
    busy, want, takePending, PEOPLE
  };
})();
