/* LyndSync — Dropbox backup (OAuth PKCE, no secret stored in the app). */
const Dropbox = (() => {
  const APP_KEY = 'lbi4ciscuss38xz';
  const LATEST = '/LyndSync-latest.json';
  const FOLDER = '/backups';
  const KEEP_DAILY = 30;
  let auth = null; // { refresh, access, expires, email }

  const redirectUri = () => location.origin + location.pathname;

  function b64url(bytes) {
    let s = '';
    bytes.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function init() {
    auth = (await DB.get('dropbox')) || null;
    return handleRedirect();
  }

  const isConnected = () => !!(auth && auth.refresh);
  const email = () => (auth && auth.email) || '';

  async function connect() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
    localStorage.setItem('lyndsync-pkce', JSON.stringify({ verifier, state }));
    const q = new URLSearchParams({
      client_id: APP_KEY, response_type: 'code', code_challenge: b64url(digest), code_challenge_method: 'S256',
      token_access_type: 'offline', redirect_uri: redirectUri(), state
    });
    location.href = 'https://www.dropbox.com/oauth2/authorize?' + q.toString();
  }

  /* Returns 'connected', 'error:<msg>' or null when the page is not a Dropbox redirect. */
  async function handleRedirect() {
    const p = new URLSearchParams(location.search);
    if (!p.has('code') && !p.has('error')) return null;
    const saved = JSON.parse(localStorage.getItem('lyndsync-pkce') || 'null');
    localStorage.removeItem('lyndsync-pkce');
    history.replaceState(null, '', redirectUri() + '#/settings');
    if (p.has('error')) return 'error:Dropbox connection was cancelled.';
    if (!saved || saved.state !== p.get('state')) return 'error:Dropbox connection could not be verified. Please try again.';
    try {
      const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: p.get('code'), grant_type: 'authorization_code', client_id: APP_KEY, redirect_uri: redirectUri(), code_verifier: saved.verifier })
      });
      const j = await r.json();
      if (!r.ok || !j.refresh_token) throw new Error(j.error_description || 'token request failed');
      auth = { refresh: j.refresh_token, access: j.access_token, expires: Date.now() + (j.expires_in - 60) * 1000, email: '' };
      try {
        const acc = await api('https://api.dropboxapi.com/2/users/get_current_account', null);
        auth.email = (await acc.json()).email || '';
      } catch (e) { /* email is only for display */ }
      await DB.set('dropbox', auth);
      return 'connected';
    } catch (e) {
      return 'error:Could not connect to Dropbox (' + e.message + ').';
    }
  }

  async function accessToken(force) {
    if (!isConnected()) throw new Error('Dropbox is not connected');
    if (!force && auth.access && Date.now() < auth.expires) return auth.access;
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: auth.refresh, client_id: APP_KEY })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      if (r.status === 400 || r.status === 401) { auth = null; await DB.set('dropbox', null); throw new Error('Dropbox sign-in has expired — please connect again'); }
      throw new Error('Could not reach Dropbox');
    }
    auth.access = j.access_token;
    auth.expires = Date.now() + (j.expires_in - 60) * 1000;
    await DB.set('dropbox', auth);
    return auth.access;
  }

  /* RPC call (JSON body) or content call (arg header). Retries once with a fresh token. */
  async function api(url, body, arg, content) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await accessToken(attempt > 0);
      const headers = { Authorization: 'Bearer ' + token };
      let payload;
      if (arg !== undefined) {
        headers['Dropbox-API-Arg'] = JSON.stringify(arg);
        if (content !== undefined) { headers['Content-Type'] = 'application/octet-stream'; payload = content; }
      } else if (body !== null) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      const r = await fetch(url, { method: 'POST', headers, body: payload });
      if (r.status === 401 && attempt === 0) continue;
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        const err = new Error('Dropbox error ' + r.status + (t ? ': ' + t.slice(0, 120) : ''));
        err.status = r.status;
        throw err;
      }
      return r;
    }
    throw new Error('Dropbox sign-in failed');
  }

  const upload = (path, text) => api('https://content.dropboxapi.com/2/files/upload', null, { path, mode: 'overwrite', mute: true }, new Blob([text], { type: 'application/octet-stream' }));

  function dayStamp(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function listBackups() {
    const out = [];
    try {
      const r = await api('https://api.dropboxapi.com/2/files/list_folder', { path: FOLDER });
      const j = await r.json();
      j.entries.filter((e) => e['.tag'] === 'file' && /\.json$/.test(e.name)).forEach((e) => out.push({ path: e.path_lower, name: e.name, modified: e.server_modified, size: e.size }));
    } catch (e) {
      if (e.status !== 409) throw e; // 409 = folder doesn't exist yet
    }
    return out.sort((a, b) => b.name.localeCompare(a.name));
  }

  /* Writes the latest copy plus one copy per day; keeps the newest KEEP_DAILY daily copies. */
  async function backup(text) {
    await upload(LATEST, text);
    await upload(`${FOLDER}/LyndSync-${dayStamp()}.json`, text);
    try {
      const list = await listBackups();
      const old = list.filter((f) => /^lyndsync-\d{4}-\d{2}-\d{2}\.json$/i.test(f.name)).slice(KEEP_DAILY);
      for (const f of old) await api('https://api.dropboxapi.com/2/files/delete_v2', { path: f.path });
    } catch (e) { /* pruning is best-effort */ }
  }

  async function download(path) {
    const r = await api('https://content.dropboxapi.com/2/files/download', null, { path });
    return r.text();
  }

  async function disconnect() {
    try { if (isConnected()) await api('https://api.dropboxapi.com/2/auth/token/revoke', null); } catch (e) { /* ignore */ }
    auth = null;
    await DB.set('dropbox', null);
  }

  return { init, isConnected, email, connect, backup, listBackups, download, disconnect, LATEST };
})();
