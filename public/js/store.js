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
