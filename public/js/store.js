const Store = {
  products: [],
  cart: JSON.parse(localStorage.getItem('mx_cart') || '[]'),
  fmt: n => '$' + Number(n || 0).toLocaleString('es-AR'),
  all: [],        // todo el catálogo (lo usa el panel de administración)
  fmtUsd: n => 'US$ ' + Number(n || 0).toLocaleString('es-AR'),
  async load() {
    let rows = null;
    try {
      if (CONFIG.SUPABASE_URL) {
        const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/productos?select=*&order=sku`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY } });
        if (!r.ok) throw new Error('db');
        const j = await r.json();
        rows = j;   // si la base responde, manda ella (aunque esté vacía); el archivo de ejemplo solo se usa si la base falla
      }
      if (!rows) {
        const r2 = await fetch(CONFIG.CATALOG_URL, { cache: 'no-store' });
        if (!r2.ok) throw new Error('sin archivo');
        rows = await r2.json();
      }
    } catch (e) { rows = window.CATALOG_SEED; }
    this.all = rows;
    this.products = rows.filter(p => p.stock > 0);   // la tienda solo publica lo que hay en stock
  },
  reviews: [],
  async loadReviews() {
    try {
      if (!CONFIG.SUPABASE_URL) return;
      const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/resenas?estado=eq.publicada&select=sku,nombre,estrellas,comentario,creado&order=creado.desc&limit=500`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY } });
      if (r.ok) this.reviews = await r.json();
    } catch (e) { this.reviews = []; }
  },
  reviewsOf(sku) { return this.reviews.filter(x => x.sku === sku); },
  rating(sku) { const l = this.reviewsOf(sku); return { n: l.length, avg: l.length ? l.reduce((a, x) => a + x.estrellas, 0) / l.length : 0 }; },
  cats() { return [...new Set(this.products.map(p => p.categoria).filter(Boolean))]; },
  // Unidades disponibles de un producto (o de un color, si el producto maneja stock por color)
  conColor(p) { return !!(p && p.stock_colores && typeof p.stock_colores === 'object' && Object.keys(p.stock_colores).length); },
  stockDe(p, color = '') { if (!p) return 0; return this.conColor(p) ? (Number(p.stock_colores[color]) || 0) : (Number(p.stock) || 0); },
  find(sku) { return this.all.find(p => p.sku === sku); },
  list({ cat, q, sort, onlyStock } = {}) {
    let l = this.products.slice();
    if (cat === 'ofertas') l = l.filter(p => p.oferta);
    else if (cat && cat !== 'todos') l = l.filter(p => p.categoria === cat);
    if (q) { const s = q.toLowerCase(); l = l.filter(p => (p.nombre + ' ' + p.marca + ' ' + p.categoria).toLowerCase().includes(s)); }
    if (onlyStock) l = l.filter(p => p.stock > 0);
    if (sort === 'asc') l.sort((a, b) => a.precio_final - b.precio_final);
    if (sort === 'desc') l.sort((a, b) => b.precio_final - a.precio_final);
    return l;
  },
  saveCart() { localStorage.setItem('mx_cart', JSON.stringify(this.cart)); },
  count() { return this.cart.reduce((a, i) => a + i.qty, 0); },
  total() { return this.cart.reduce((a, i) => a + i.qty * i.precio, 0); },
  totalUsd() { return this.cart.length && this.cart.every(i => i.usd > 0) ? this.cart.reduce((a, i) => a + i.qty * i.usd, 0) : null; },
  add(sku, color = '', alm = '') {
    const p = this.find(sku), max = this.stockDe(p, color); if (!p || max <= 0) return;
    const it = this.cart.find(i => i.sku === sku && i.color === color && i.alm === alm);
    if (it) it.qty = Math.min(it.qty + 1, max);
    else this.cart.push({ sku, nombre: p.nombre, precio: p.precio_final, usd: Number(p.precio_usd) || 0, qty: 1, color, alm });
    this.saveCart();
  },
  qty(i, d) { const it = this.cart[i]; if (!it) return; it.qty += d; if (d > 0) { const max = this.stockDe(this.find(it.sku), it.color); if (this.conColor(this.find(it.sku)) && it.qty > max) it.qty = Math.max(max, 1); } if (it.qty <= 0) this.cart.splice(i, 1); this.saveCart(); },
  wa(text) { return 'https://wa.me/' + CONFIG.WHATSAPP + '?text=' + encodeURIComponent(text); },
  cartMessage() {
    const l = this.cart.map(i => `• ${i.qty}x ${i.nombre}${i.color ? ' (' + i.color + (i.alm ? ', ' + i.alm : '') + ')' : ''} - ${this.fmt(i.precio * i.qty)}`);
    return `Hola ${CONFIG.STORE_NAME}, quiero hacer este pedido:\n${l.join('\n')}\nTotal: ${this.fmt(this.total())}`;
  }
};

// Galería + imagen por color en la ficha del producto (columna imagenes_extra).
// Enlaces separados por coma. Para ligar una foto a un color se escribe  Color=enlace  (ejemplo: Gris=https://sitio.com/gris.jpg).
// Los enlaces sin color forman la galería de miniaturas; los que tienen color cambian la foto grande al elegir ese color.
(function () {
  const key = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');   // ignora espacios, guiones y mayúsculas: 'White Titanium' = 'whitetitanium'
  const partir = p => {
    const gen = [], col = {};
    let im = (p && p.imagenes) || [];
    if (typeof im === 'string') { try { im = JSON.parse(im); } catch (e) { im = [im]; } }
    [].concat(im).forEach(x => String(x).split(/[\n,;|]+/).forEach(t => {
      t = t.trim().replace(/^["'\[]+|["'\]]+$/g, ''); if (!t) return;
      const m = t.match(/^([^=\/]+?)\s*=\s*(https?:\/\/\S+)$/i);
      if (m) col[key(m[1])] = m[2];
      else t.split(/\s+/).forEach(u => { if (/^https?:\/\//i.test(u)) gen.push(u); });
    }));
    return { gen, col };
  };
  const instalar = () => {
    if (typeof App === 'undefined' || typeof Store === 'undefined' || !App.open || App.open.__gal) return false;
    const orig = App.open;
    App.open = function (sku) {
      const r = orig.apply(this, arguments);
      try {
        const p = Store.find(sku), img = document.querySelector('#overlay img');
        if (!p || !img) return r;
        const { gen, col } = partir(p), base = p.imagen, sel = document.getElementById('vc');
        const porUrl = {}; Object.keys(col).forEach(k => { porUrl[col[k]] = k; });
        const minis = [base, ...gen, ...Object.values(col)].filter((u, i, a) => u && a.indexOf(u) === i);
        if (minis.length > 1) {
          const w = document.createElement('div'), fila = document.createElement('div');
          fila.className = 'flex flex-wrap gap-2 p-2';
          img.replaceWith(w); w.appendChild(img); w.appendChild(fila);
          minis.forEach(u => {
            const m = document.createElement('img');
            m.src = u; m.loading = 'lazy'; m.alt = 'Otra foto de ' + (p.nombre || 'producto');
            m.className = 'h-14 w-14 object-cover rounded-lg cursor-pointer border';
            m.onclick = () => {
              img.src = u;
              if (sel && porUrl[u]) Array.from(sel.options).forEach(o => { if (key(o.value) === porUrl[u] && !o.disabled) sel.value = o.value; });   // al tocar la miniatura de un color, el selector lo sigue
            };
            m.onerror = () => m.remove();
            fila.appendChild(m);
          });
        }
        if (sel && Object.keys(col).length) {
          const aplicar = () => { img.src = col[key(sel.value)] || base; };
          sel.addEventListener('change', aplicar);
          aplicar();
        }
      } catch (e) { console.error('galería', e); }
      return r;
    };
    App.open.__gal = true; return true;
  };
  if (!instalar()) { let n = 0; const t = setInterval(() => { if (instalar() || ++n > 80) clearInterval(t); }, 100); }
})();

// Carrusel del inicio: si un slide no tiene productos propios (por ejemplo, ninguno marcado como destacado u oferta),
// muestra productos con foto y en stock, distintos en cada slide, para que siempre pasen imágenes de productos.
(function () {
  const instalar = () => {
    if (typeof C === 'undefined' || typeof Store === 'undefined' || !C.slideProducts || C.slideProducts.__fb) return false;
    const orig = C.slideProducts;
    C.slideProducts = function (s) {
      const h = orig.apply(this, arguments);
      if (h || !s.prod) return h;   // slide con prod vacío (prod: ''): sin productos, solo la foto de fondo
      const con = (Store.products || []).filter(p => p.imagen && !(p.stock <= 0));
      if (!con.length) return '';
      const i = Math.max(0, (C.slides || []).indexOf(s));
      const pick = [0, 1, 2].map(k => con[(i * 3 + k) % con.length]).filter((p, k, a) => a.indexOf(p) === k);
      return orig.call(this, { prod: pick.map(p => p.sku) });
    };
    C.slideProducts.__fb = true; return true;
  };
  if (!instalar()) { let n = 0; const t = setInterval(() => { if (instalar() || ++n > 80) clearInterval(t); }, 50); }
})();

// Filas que se deslizan hacia el costado (categorías, etc.): en computadora no hay scroll táctil ni barra,
// así que se agregan flechas y se puede arrastrar con el mouse. En celular/tablet sigue funcionando el dedo.
(function () {
  const equipar = el => {
    if (el.__sc) return; el.__sc = true;
    const wrap = document.createElement('div'); wrap.style.position = 'relative';
    el.parentNode.insertBefore(wrap, el); wrap.appendChild(el);
    [['‹', -1, 'left', 'Anterior'], ['›', 1, 'right', 'Siguiente']].forEach(([txt, dir, lado, aria]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.setAttribute('aria-label', aria);
      b.style.cssText = 'position:absolute;top:40%;' + lado + ':6px;z-index:5;width:42px;height:42px;border-radius:9999px;background:#000;color:#fff;font-size:26px;line-height:1;border:0;cursor:pointer;opacity:.85';
      b.onclick = () => el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
      wrap.appendChild(b);
    });
    let down = false, x0 = 0, s0 = 0, moved = false;
    el.addEventListener('mousedown', e => { down = true; moved = false; x0 = e.pageX; s0 = el.scrollLeft; });
    window.addEventListener('mouseup', () => { down = false; });
    el.addEventListener('mousemove', e => { if (!down) return; const d = e.pageX - x0; if (Math.abs(d) > 5) moved = true; el.scrollLeft = s0 - d; });
    el.addEventListener('dragstart', e => e.preventDefault());
    el.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  };
  const buscar = () => {
    if (!(window.matchMedia && matchMedia('(hover: hover)').matches)) return;   // solo con mouse
    document.querySelectorAll('.overflow-x-auto.no-scrollbar').forEach(el => { if (el.scrollWidth > el.clientWidth + 4) equipar(el); });
  };
  new MutationObserver(buscar).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', buscar); window.addEventListener('load', buscar); buscar();
})();

// Imágenes que no cargan: primero se reintenta sin mandar el sitio de origen (algunos servidores bloquean eso);
// si sigue fallando, se usa otra foto del mismo producto (de imagenes_extra).
(function () {
  const alternas = p => {
    const r = []; [].concat((p && p.imagenes) || []).forEach(x => String(x).split(/[\n,;|]+/).forEach(t => {
      t = t.trim().replace(/^["'\[]+|["'\]]+$/g, ''); const m = t.match(/^([^=\/]+?)\s*=\s*(https?:\/\/\S+)$/i);
      const u = m ? m[2] : (/^https?:\/\//i.test(t) ? t : ''); if (u) r.push(u);
    })); return r;
  };
  document.addEventListener('error', e => {
    const im = e.target; if (!im || im.tagName !== 'IMG' || im.dataset.fb === '2') return;
    const src = im.getAttribute('src') || '';
    if (im.dataset.fb !== '1') { im.dataset.fb = '1'; im.referrerPolicy = 'no-referrer'; im.src = src; return; }
    im.dataset.fb = '2';
    const p = (Store.all || []).find(x => x.imagen === src);
    const alt = p && alternas(p).find(u => u !== src);
    if (alt) im.src = alt;
  }, true);
})();

// ===== Decoración navideña (se activa sola del 1 de diciembre al 6 de enero) =====
// Para probarla fuera de fecha: agregar ?navidad=1 al final del link. Para apagarla: botón 🎄 abajo a la izquierda.
(function () {
  try {
    const hoy = new Date(), m = hoy.getMonth(), d = hoy.getDate();
    const enFecha = m === 11 || (m === 0 && d <= 6);
    const forzar = /[?&]navidad=1/.test(location.search);
    if (!enFecha && !forzar) return;
    const init = () => {
      if (document.getElementById('mx-nav-css')) return;
      let off = false; try { off = localStorage.getItem('mx_navidad_off') === '1'; } catch (e) {}
      const html = document.documentElement;
      html.classList.add('mx-nav-on'); if (off) html.classList.add('mx-nav-off');

      const css = document.createElement('style'); css.id = 'mx-nav-css';
      css.textContent = `
.mx-nav-off .mx-nav{display:none!important}
.mx-nav{pointer-events:none}
#mx-luces{position:fixed;top:0;left:0;right:0;height:16px;z-index:60;display:flex;justify-content:space-between;padding:0 4px}
#mx-luces:before{content:'';position:absolute;left:0;right:0;top:2px;height:2px;background:#1b5e20}
.mx-luz{position:relative;margin-top:3px;width:8px;height:11px;border-radius:50% 50% 50% 50%/40% 40% 60% 60%;color:#e53935;background:currentColor;box-shadow:0 0 7px 1px currentColor;animation:mxparp 1.6s ease-in-out infinite}
.mx-luz:nth-child(4n+2){color:#fdd835}.mx-luz:nth-child(4n+3){color:#43a047}.mx-luz:nth-child(4n+4){color:#1e88e5}
@keyframes mxparp{0%,100%{opacity:1}50%{opacity:.35}}
.mx-bola{position:fixed;top:14px;z-index:59;width:0;height:0;transform-origin:50% 0;animation:mxbal 3.2s ease-in-out infinite;display:none}
.mx-bola:before{content:'';position:absolute;left:0;top:0;width:1px;height:var(--h);background:#9e9e9e}
.mx-bola:after{content:'';position:absolute;left:-13px;top:var(--h);width:26px;height:26px;border-radius:50%;background:radial-gradient(circle at 32% 28%,#fff 0 7%,var(--c) 8% 100%);box-shadow:0 2px 5px rgba(0,0,0,.35)}
@keyframes mxbal{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
@media (min-width:760px){.mx-bola{display:block}}
.mx-copo{position:fixed;top:-24px;z-index:40;color:#cfe8ff;text-shadow:0 0 3px #4f9de0;user-select:none;animation:mxcae linear infinite}
@keyframes mxcae{0%{transform:translate3d(0,-5vh,0) rotate(0)}50%{transform:translate3d(28px,52vh,0) rotate(180deg)}100%{transform:translate3d(-16px,108vh,0) rotate(360deg)}}
.mx-nav-on:not(.mx-nav-off) h2::after{content:' 🎄'}
#mx-banda{background:#fff;text-align:center;padding:0 10px 18px}
#mx-banda .mx-cinta{height:10px;background:repeating-linear-gradient(135deg,#d32f2f 0 12px,#fff 12px 24px);margin-bottom:14px}
#mx-banda .mx-t{font-weight:900;font-size:1.15rem;color:#b71c1c}
#mx-banda .mx-e{font-size:1.6rem;letter-spacing:.4rem;margin-top:4px}
#mx-banda svg{height:46px;vertical-align:middle;margin:0 10px}
#mx-banda svg.mx-gr{height:72px;margin:0 14px}
.mx-rin{position:fixed;bottom:0;z-index:30;line-height:0}
.mx-rin svg{height:96px;width:auto;display:block}
.mx-rin.izq{left:58px}.mx-rin.der{right:8px}
@media (max-width:999px){.mx-rin{display:none}}
#mx-btn{position:fixed;left:10px;bottom:10px;z-index:70;width:36px;height:36px;border-radius:9999px;border:0;background:#0A0A0A;color:#fff;font-size:18px;cursor:pointer;opacity:.85}
@media (prefers-reduced-motion:reduce){.mx-luz,.mx-bola,.mx-copo{animation:none}.mx-copo{display:none}}
`;
      document.head.appendChild(css);

      // Guirnalda de luces
      const luces = document.createElement('div'); luces.id = 'mx-luces'; luces.className = 'mx-nav'; luces.setAttribute('aria-hidden', 'true');
      const nl = Math.max(14, Math.min(60, Math.round(innerWidth / 26)));
      for (let i = 0; i < nl; i++) { const l = document.createElement('span'); l.className = 'mx-luz'; l.style.animationDelay = (i % 5) * 0.3 + 's'; luces.appendChild(l); }
      document.body.appendChild(luces);

      // Pelotas navideñas colgando
      const cols = ['#d32f2f', '#fbc02d', '#2e7d32', '#1565c0', '#8e24aa', '#d32f2f'], pos = [8, 22, 38, 61, 77, 91];
      pos.forEach((x, i) => {
        const b = document.createElement('div'); b.className = 'mx-bola mx-nav'; b.setAttribute('aria-hidden', 'true');
        b.style.left = x + '%'; b.style.setProperty('--c', cols[i]); b.style.setProperty('--h', (14 + (i % 3) * 14) + 'px'); b.style.animationDelay = (i * 0.5) + 's';
        document.body.appendChild(b);
      });

      // Nieve
      const nc = Math.max(14, Math.min(34, Math.round(innerWidth / 45))), cop = ['❄', '❅', '❆'];
      for (let i = 0; i < nc; i++) {
        const s = document.createElement('span'); s.className = 'mx-copo mx-nav'; s.setAttribute('aria-hidden', 'true'); s.textContent = cop[i % 3];
        s.style.left = Math.random() * 100 + 'vw'; s.style.fontSize = (10 + Math.random() * 14) + 'px';
        s.style.animationDuration = (9 + Math.random() * 9) + 's'; s.style.animationDelay = (-Math.random() * 16) + 's';
        document.body.appendChild(s);
      }

      // Banda festiva al final de la página
      const bastón = '<svg viewBox="0 0 60 90" aria-hidden="true"><path d="M14 86V30a18 18 0 0 1 36 0" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/><path d="M14 86V30a18 18 0 0 1 36 0" fill="none" stroke="#d32f2f" stroke-width="12" stroke-linecap="round" stroke-dasharray="9 9"/></svg>';
      const arbol = '<svg class="mx-gr" viewBox="0 0 80 110" aria-hidden="true"><polygon points="40,4 44,16 57,16 47,24 51,36 40,29 29,36 33,24 23,16 36,16" fill="#ffd23f"/><polygon points="40,14 62,52 18,52" fill="#1e7a3c"/><polygon points="40,36 70,82 10,82" fill="#17803a"/><polygon points="40,62 76,102 4,102" fill="#106b30"/><rect x="34" y="100" width="12" height="10" fill="#7a4a21"/><circle cx="34" cy="48" r="3.2" fill="#e11d2a"/><circle cx="48" cy="40" r="3.2" fill="#ffd23f"/><circle cx="26" cy="76" r="3.4" fill="#4aa8ff"/><circle cx="50" cy="72" r="3.4" fill="#e11d2a"/><circle cx="58" cy="92" r="3.6" fill="#ffd23f"/><circle cx="30" cy="94" r="3.6" fill="#4aa8ff"/></svg>';
      const gnomo = '<svg class="mx-gr" viewBox="0 0 70 110" aria-hidden="true"><path d="M35 2 Q40 20 50 52 L18 52 Q30 30 35 2Z" fill="#c1121f"/><rect x="15" y="48" width="40" height="8" rx="4" fill="#fff"/><circle cx="35" cy="62" r="6" fill="#f2a58e"/><path d="M14 56 Q10 96 35 104 Q60 96 56 56 Q35 70 14 56Z" fill="#fff" stroke="#ddd"/><rect x="18" y="88" width="14" height="16" rx="4" fill="#2b2b2b"/><rect x="38" y="88" width="14" height="16" rx="4" fill="#2b2b2b"/><circle cx="35" cy="2" r="4" fill="#fff" stroke="#ddd"/></svg>';
      const banda = document.createElement('div'); banda.id = 'mx-banda'; banda.className = 'mx-nav'; banda.style.pointerEvents = 'auto';
      banda.innerHTML = '<div class="mx-cinta"></div>' + arbol + bastón + '<span class="mx-t">🎅 ¡Felices Fiestas! 🎄</span>' + bastón + gnomo + '<div class="mx-e">🧝 ⛄ 🎁 🔔 🍬 🧦 ⭐ 🦌</div>';
      // Gnomo y arbolito asomados en las esquinas de abajo (solo pantallas anchas; el botón 🎄 también los apaga)
      [['izq', gnomo], ['der', arbol]].forEach(([c, s]) => { const r = document.createElement('div'); r.className = 'mx-rin mx-nav ' + c; r.setAttribute('aria-hidden', 'true'); r.innerHTML = s.replace(' class="mx-gr"', ''); document.body.appendChild(r); });
      document.body.appendChild(banda);

      // Botón para apagar o prender la decoración
      const btn = document.createElement('button'); btn.id = 'mx-btn'; btn.type = 'button'; btn.textContent = '🎄';
      btn.title = 'Quitar o poner la decoración navideña'; btn.setAttribute('aria-label', 'Quitar o poner la decoración navideña');
      btn.onclick = () => { const v = html.classList.toggle('mx-nav-off'); try { localStorage.setItem('mx_navidad_off', v ? '1' : '0'); } catch (e) {} };
      document.body.appendChild(btn);
    };
    if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
  } catch (e) { console.error('navidad', e); }
})();

// Especificaciones ocultas en la ficha del producto: aparece un botón "Especificaciones" (gris con borde rojo)
// y el detalle se despliega solo al tocarlo.
(function () {
  const instalar = () => {
    if (typeof App === 'undefined' || typeof Store === 'undefined' || !App.open || App.open.__spec) return false;
    const orig = App.open;
    App.open = function (sku) {
      const r = orig.apply(this, arguments);
      try {
        const p = Store.find(sku), txt = String((p && p.especificaciones) || '').replace(/\s+/g, ' ').trim();
        if (!txt) return r;
        const el = Array.from(document.querySelectorAll('#overlay p')).find(x => x.textContent.replace(/\s+/g, ' ').trim() === txt);
        if (!el) return r;
        el.style.display = 'none';
        // Cada dato en su propia línea (en el Excel van separados por punto y coma)
        const items = txt.split(/\s*[;\n]+\s*/).map(s => s.trim()).filter(Boolean);
        const ul = document.createElement('ul');
        ul.style.cssText = 'display:none;margin:10px 0 0;padding-left:20px;list-style:disc;font-size:14px;color:#525252;line-height:1.7'; ul.style.display = 'none';
        items.forEach(s => {
          const li = document.createElement('li'), i = s.indexOf(':');
          if (i > 0 && i < 40) { const st = document.createElement('strong'); st.textContent = s.slice(0, i + 1); st.style.color = '#171717'; li.appendChild(st); li.appendChild(document.createTextNode(' ' + s.slice(i + 1).trim())); }
          else li.textContent = s;
          ul.appendChild(li);
        });
        const b = document.createElement('button');
        b.type = 'button'; b.setAttribute('aria-expanded', 'false');
        b.style.cssText = 'display:inline-flex;align-items:center;gap:8px;margin-top:12px;padding:8px 20px;background:#e5e5e5;color:#171717;border:2px solid #dc2626;border-radius:9999px;font-weight:700;font-size:14px;cursor:pointer';
        const pintar = abierto => { b.textContent = 'Especificaciones ' + (abierto ? '▴' : '▾'); b.setAttribute('aria-expanded', abierto ? 'true' : 'false'); };
        pintar(false);
        b.onclick = () => { const abrir = ul.style.display === 'none'; ul.style.display = abrir ? 'block' : 'none'; pintar(abrir); };
        el.parentNode.insertBefore(b, el); el.parentNode.insertBefore(ul, el);
      } catch (e) { console.error('especificaciones', e); }
      return r;
    };
    App.open.__spec = true; return true;
  };
  if (!instalar()) { let n = 0; const t = setInterval(() => { if (instalar() || ++n > 80) clearInterval(t); }, 100); }
})();
