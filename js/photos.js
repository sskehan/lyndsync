/* LyndSync — photo picker, editor (rotate / crop / zoom) and compression. */
const Photo = (() => {
  const MAX_SIDE = 1000;   // longest side of a saved photo, in pixels
  const QUALITY = 0.75;    // JPEG quality
  let st = null;           // editor state
  let pendingResolve = null;

  function pick(camera) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/*';
      if (camera) inp.setAttribute('capture', 'environment');
      inp.style.display = 'none';
      inp.addEventListener('change', () => { resolve(inp.files && inp.files[0] ? inp.files[0] : null); inp.remove(); });
      document.body.appendChild(inp);
      inp.click();
    });
  }

  async function loadImage(src) {
    if (src instanceof Blob && window.createImageBitmap) {
      try { return await createImageBitmap(src, { imageOrientation: 'from-image' }); } catch (e) { /* fall back */ }
    }
    const url = src instanceof Blob ? URL.createObjectURL(src) : src;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  }

  const dims = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];

  function layout() {
    const [iw, ih] = dims(st.img);
    const rw = st.rot % 2 ? ih : iw;
    const rh = st.rot % 2 ? iw : ih;
    const aspect = st.aspect === 'orig' ? rw / rh : st.aspect;
    let W = Math.min(window.innerWidth - 32, 520);
    let H = W / aspect;
    const maxH = Math.max(240, window.innerHeight - 330);
    if (H > maxH) { H = maxH; W = H * aspect; }
    st.W = Math.round(W); st.H = Math.round(H); st.rw = rw; st.rh = rh;
    st.minScale = Math.max(st.W / rw, st.H / rh);
    const c = st.canvas;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(st.W * dpr); c.height = Math.round(st.H * dpr);
    c.style.width = st.W + 'px'; c.style.height = st.H + 'px';
    clamp();
    draw();
  }

  function clamp() {
    const s = st.minScale * st.zoom;
    const mx = Math.max(0, (st.rw * s - st.W) / 2);
    const my = Math.max(0, (st.rh * s - st.H) / 2);
    st.ox = Math.max(-mx, Math.min(mx, st.ox));
    st.oy = Math.max(-my, Math.min(my, st.oy));
  }

  function paint(ctx, W, H, f, fy) {
    const [iw, ih] = dims(st.img);
    const s = st.minScale * st.zoom;
    ctx.save();
    ctx.scale(f, fy || f);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2 + st.ox, H / 2 + st.oy);
    ctx.rotate(st.rot * Math.PI / 2);
    ctx.scale(s, s);
    ctx.drawImage(st.img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }

  function draw() {
    const ctx = st.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    paint(ctx, st.W, st.H, window.devicePixelRatio || 1);
  }

  function exportJpeg() {
    const s = st.minScale * st.zoom;
    const cropW = st.W / s; const cropH = st.H / s;            // crop size in original pixels
    const m = Math.min(1, MAX_SIDE / Math.max(cropW, cropH));  // never upscale
    let outW = Math.max(1, Math.round(cropW * m));
    let outH = Math.max(1, Math.round(cropH * m));
    const asp = st.aspect === 'orig' ? st.rw / st.rh : st.aspect;
    if (outW >= outH) outH = Math.round(outW / asp); else outW = Math.round(outH * asp);
    const c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    paint(ctx, st.W, st.H, outW / st.W, outH / st.H);
    return c.toDataURL('image/jpeg', QUALITY);
  }

  function setZoom(z) {
    st.zoom = Math.max(1, Math.min(5, z));
    const r = document.getElementById('pe-zoom');
    if (r) r.value = st.zoom;
    clamp(); draw();
  }

  function bindPointers(c) {
    const pts = new Map();
    let pinch = null;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: st.zoom }; } });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      const cur = { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, cur);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / (pinch.d || 1));
      } else if (pts.size === 1) {
        st.ox += cur.x - prev.x; st.oy += cur.y - prev.y; clamp(); draw();
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(st.zoom * (e.deltaY < 0 ? 1.08 : 0.93)); }, { passive: false });
  }

  function close(result) {
    const root = document.getElementById('photo-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('photo-open');
    st = null;
    if (pendingResolve) { const r = pendingResolve; pendingResolve = null; r(result); }
  }

  /* Opens the editor for a File/Blob or a data URL. Resolves with a compressed JPEG data URL, or null if cancelled. */
  async function edit(src) {
    let img;
    try { img = await loadImage(src); } catch (e) { toast('That photo could not be opened'); return null; }
    close(null);
    const root = document.getElementById('photo-root');
    root.innerHTML = `<div class="pe" role="dialog" aria-modal="true" aria-label="Edit photo">
      <div class="pe-top"><button type="button" class="link-btn" id="pe-cancel">Cancel</button><strong>Edit photo</strong><button type="button" class="btn gold sm" id="pe-use">Use photo</button></div>
      <div class="pe-stage"><canvas id="pe-canvas" aria-label="Photo preview — drag to move"></canvas></div>
      <p class="pe-hint">Drag to move · pinch or use the slider to zoom</p>
      <div class="pe-tools">
        <label class="pe-zoom"><span>Zoom</span><input type="range" id="pe-zoom" min="1" max="5" step="0.01" value="1"></label>
        <div class="pe-row">
          <button type="button" class="btn sm" id="pe-rl" aria-label="Rotate left">⟲ Rotate</button>
          <button type="button" class="btn sm" id="pe-rr" aria-label="Rotate right">Rotate ⟳</button>
          <button type="button" class="btn sm" id="pe-reset">Reset</button>
        </div>
        <div class="chips pe-aspects">
          <button type="button" class="chip on" data-aspect="1">Square</button>
          <button type="button" class="chip" data-aspect="4/3">4:3</button>
          <button type="button" class="chip" data-aspect="3/4">3:4</button>
          <button type="button" class="chip" data-aspect="orig">Original</button>
        </div>
      </div>
    </div>`;
    document.body.classList.add('photo-open');
    st = { img, rot: 0, zoom: 1, ox: 0, oy: 0, aspect: 1, canvas: document.getElementById('pe-canvas') };
    bindPointers(st.canvas);
    layout();
    document.getElementById('pe-zoom').addEventListener('input', (e) => setZoom(+e.target.value));
    document.getElementById('pe-rl').onclick = () => { st.rot = (st.rot + 3) % 4; st.ox = st.oy = 0; layout(); };
    document.getElementById('pe-rr').onclick = () => { st.rot = (st.rot + 1) % 4; st.ox = st.oy = 0; layout(); };
    document.getElementById('pe-reset').onclick = () => { st.rot = 0; st.zoom = 1; st.ox = st.oy = 0; document.getElementById('pe-zoom').value = 1; layout(); };
    root.querySelectorAll('[data-aspect]').forEach((b) => b.addEventListener('click', () => {
      root.querySelectorAll('[data-aspect]').forEach((x) => x.classList.toggle('on', x === b));
      st.aspect = b.dataset.aspect === 'orig' ? 'orig' : b.dataset.aspect.split('/').reduce((x, y) => x / y);
      st.ox = st.oy = 0; layout();
    }));
    return new Promise((resolve) => {
      pendingResolve = resolve;
      document.getElementById('pe-cancel').onclick = () => close(null);
      document.getElementById('pe-use').onclick = () => { const out = exportJpeg(); close(out); };
    });
  }

  function view(dataUrl, alt) {
    close(null);
    const root = document.getElementById('photo-root');
    root.innerHTML = `<div class="pv" role="dialog" aria-modal="true" aria-label="Photo"><button type="button" class="pv-close" aria-label="Close photo">✕</button><img src="${dataUrl}" alt="${esc(alt || 'Photo')}"></div>`;
    document.body.classList.add('photo-open');
    root.querySelector('.pv').addEventListener('click', () => close(null));
  }

  window.addEventListener('resize', () => { if (st) layout(); });
  return { pick, edit, view, close, isOpen: () => !!document.querySelector('#photo-root > *') };
})();
