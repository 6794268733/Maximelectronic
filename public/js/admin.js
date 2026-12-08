// Panel de administración. Las escrituras pasan por /api/admin, protegido con ADMIN_PASSWORD en el servidor.
const Admin = {
  pending: null, tab: 'productos', pedidos: null, resenas: null, pw: sessionStorage.getItem('mx_pw') || '',
  view() { return this.base() + this.envioModal(); },
  base() {
    if (!this.pw) return `<section class="max-w-sm mx-auto px-4 py-20"><h2 class="text-2xl font-black mb-4">Administración</h2>
      <form onsubmit="return Admin.login(event)" class="space-y-3"><input name="pw" type="password" required placeholder="Contraseña de administrador" class="w-full border border-neutral-300 rounded-xl px-3 py-2">
      <button class="w-full bg-black text-white rounded-full py-3 font-semibold">Entrar</button></form></section>`;
    const pv = this.pending;
    return `<section class="max-w-7xl mx-auto px-4 py-10">
    <div class="flex justify-between items-center"><h2 class="text-3xl font-black">Panel de administración</h2><button onclick="Admin.logout()" class="text-sm underline">Salir</button></div>
    
    <div class="flex gap-2 mt-5 text-sm font-semibold">${[['productos', 'Productos'], ['pedidos', 'Pedidos'], ['resenas', 'Reseñas' + (this.pend() ? ' (' + this.pend() + ' por revisar)' : '')]].map(t => `<button onclick="Admin.go('${t[0]}')" class="px-4 py-2 rounded-full ${this.tab === t[0] ? 'bg-black text-white' : 'border border-neutral-400'}">${t[1]}</button>`).join('')}</div>
    ${this.tab === 'pedidos' ? this.pedidosView() : this.tab === 'resenas' ? this.resenasView() : `<p class="mt-2 text-sm bg-neutral-200 rounded-xl p-3">El stock se descuenta solo con cada pedido. Los pedidos y las reseñas se gestionan en las otras pestañas.</p>
    <div class="flex flex-wrap gap-2 mt-5">
      <button onclick="Excel.template()" class="bg-black text-white rounded-full px-5 py-2 text-sm">Descargar plantilla Excel</button>
      <button onclick="Excel.exportXlsx(Store.all)" class="border border-black rounded-full px-5 py-2 text-sm">Exportar Excel</button>
      <button onclick="Admin.seed()" class="border border-neutral-400 text-neutral-600 rounded-full px-5 py-2 text-sm">Cargar productos de ejemplo</button></div>
    <label class="mt-6 block border-2 border-dashed border-neutral-400 rounded-2xl p-10 text-center cursor-pointer grad-light"
      ondragover="event.preventDefault()" ondrop="event.preventDefault();Admin.file(event.dataTransfer.files[0])">
      Arrastrá tu Excel (.xlsx o .csv) acá o hacé clic para elegirlo
      <input type="file" accept=".xlsx,.xls,.csv" class="hidden" onchange="Admin.file(this.files[0])"></label>
    ${pv ? `<div class="mt-6"><p class="font-semibold">Vista previa: ${pv.ok.length} productos válidos, ${pv.errors.length} con errores</p>
      ${pv.errors.map(e => `<p class="text-sm text-red-700">Fila ${e.fila}: ${e.motivo}</p>`).join('')}
      <div class="overflow-x-auto mt-3"><table class="text-sm w-full">${pv.ok.slice(0, 15).map(p => `<tr class="border-b"><td class="py-1 pr-3">${p.sku}</td><td class="pr-3">${p.nombre}</td><td class="pr-3">${p.categoria}</td><td class="pr-3">${p.precio_usd ? Store.fmtUsd(p.precio_usd) + ' · ' : ''}${Store.fmt(p.precio_final)}</td><td>${p.stock}${p.stock_colores ? ' (' + Excel.textoStockColores(p.stock_colores).replace(/,/g, ', ') + ')' : ''}</td></tr>`).join('')}</table></div>
      <label class="block mt-3 text-sm"><input type="checkbox" id="ks" checked> Mantener el stock actual de los productos que ya existen, también el de cada color (recomendado)</label>
      <button onclick="Admin.confirm()" class="mt-3 bg-black text-white rounded-full px-6 py-2 font-semibold">Confirmar importación</button></div>` : ''}
    <h3 class="text-xl font-black mt-10 mb-3">Productos (<span id="qcount">${Store.all.filter(p => this.coincide(p)).length}</span> de ${Store.all.length})</h3>
    <input id="qprod" type="search" value="${this.esc(this.q || '')}" oninput="Admin.filtrar(this.value)" placeholder="Buscar por nombre, SKU, marca o categoría…" class="w-full max-w-md border rounded-full px-4 py-2 mb-3 text-sm">
    <div class="overflow-x-auto"><table class="text-sm w-full">${Store.all.map(p => `<tr class="border-b prod-row" data-b="${this.esc(this.norm([p.sku, p.nombre, p.marca, p.categoria].join(' ')))}"${this.coincide(p) ? '' : ' style="display:none"'}><td class="py-2 pr-3">${this.esc(p.sku)}</td><td class="pr-3">${this.esc(p.nombre)}</td><td class="pr-3">${this.esc(p.categoria)}</td><td class="pr-3">${p.precio_usd ? Store.fmtUsd(p.precio_usd) + ' · ' : ''}${Store.fmt(p.precio_final)}</td><td class="pr-3">Stock: ${p.stock}${Store.conColor(p) ? '<br><span class="text-xs text-neutral-600">' + Excel.textoStockColores(p.stock_colores).replace(/,/g, ' · ').replace(/:/g, ' ') + '</span>' : ''}</td>
      <td><button class="underline mr-3" data-sku="${this.esc(p.sku)}" onclick="Admin.setStock(this.dataset.sku)">Cambiar stock</button><button class="underline text-red-700" data-sku="${this.esc(p.sku)}" onclick="Admin.del(this.dataset.sku)">Eliminar</button></td></tr>`).join('')}</table></div>`}</section>`;
  },

  q: '',
  norm: s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
  coincide(p) { const q = this.norm(this.q).trim(); return !q || q.split(/\s+/).every(w => this.norm([p.sku, p.nombre, p.marca, p.categoria].join(' ')).includes(w)); },
  filtrar(v) {
    this.q = v; let n = 0;
    document.querySelectorAll('tr.prod-row').forEach(tr => { const ok = !this.norm(v).trim() || this.norm(v).trim().split(/\s+/).every(w => (tr.dataset.b || '').includes(w)); tr.style.display = ok ? '' : 'none'; if (ok) n++; });
    const c = document.getElementById('qcount'); if (c) c.textContent = n;
  },
  esc: t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  pend() { return (this.resenas || []).filter(r => r.estado === 'pendiente').length; },
  async go(t) { this.tab = t; App.render(); if (t === 'pedidos') await this.loadPedidos(); if (t === 'resenas') await this.loadResenas(); },
  async verFoto(n) { const w = window.open('', '_blank'); const j = await this.call('foto_url', { numero: n }); if (j && j.url && w) w.location = j.url; else if (w) w.close(); },
  async loadPedidos() { const j = await this.call('pedidos'); if (j) { this.pedidos = j.pedidos; App.render(); } },
  async loadResenas() { const j = await this.call('resenas'); if (j) { this.resenas = j.resenas; App.render(); } },
  pedidosView() {
    if (!this.pedidos) return '<p class="mt-6 text-neutral-500">Cargando pedidos…</p>';
    if (!this.pedidos.length) return '<p class="mt-6 text-neutral-500">Todavía no hay pedidos.</p>';
    const lbl = { pendiente: 'Esperando transferencia', pagado: 'Pagado', enviado: 'Enviado', entregado: 'Entregado ✓' };
    return `<div class="mt-6 space-y-3">${this.pedidos.map(p => { const e = p.envio || {}; return `<div class="border rounded-2xl p-4 text-sm"><div class="flex flex-wrap justify-between gap-2"><b>MX-${String(p.numero).padStart(5, '0')} · ${this.esc(p.nombre || p.email)}</b><span>${lbl[p.estado] || p.estado} · ${new Date(p.creado).toLocaleDateString('es-AR')}</span></div>
      <p class="text-neutral-600 mt-1">${p.items.map(i => i.qty + 'x ' + this.esc(i.nombre)).join(' · ')} — ${Store.fmt(p.total)}</p>
      <p class="text-neutral-600">${this.esc(e.direccion)}, ${this.esc(e.localidad)} (${this.esc(e.cp)}) · ${this.esc(e.carrier || '')} ${this.esc(e.servicio || '')} · Tel: ${this.esc(p.telefono)}${e.dni ? ' · DNI: ' + this.esc(e.dni) : ''}${e.ubicacion && e.ubicacion.url ? ` · <a class="underline" target="_blank" rel="noopener" href="${this.esc(e.ubicacion.url)}">Ver ubicación en Google Maps</a>` : ''}${e.piso ? '<br>Piso/depto: ' + this.esc(e.piso) : ''}${e.notas ? '<br><i>Notas: ' + this.esc(e.notas) + '</i>' : ''}</p>
      <div class="mt-2 flex flex-wrap gap-2">${e.foto ? `<button onclick="Admin.verFoto(${p.numero})" class="border border-black rounded-full px-3 py-1">Ver foto del domicilio</button>` : ''}${p.estado === 'pendiente' ? `<button onclick="Admin.estadoPedido(${p.numero},'pagado')" class="bg-black text-white rounded-full px-3 py-1">Confirmar pago recibido</button>` : ''}${p.estado === 'pagado' ? `<button onclick="Admin.abrirEnvio(${p.numero})" class="border border-black rounded-full px-3 py-1">Marcar enviado</button>` : ''}
      ${p.estado !== 'entregado' && p.estado !== 'pendiente' ? `<button onclick="Admin.estadoPedido(${p.numero},'entregado')" class="bg-black text-white rounded-full px-3 py-1">Marcar entregado</button>` : ''}</div></div>`; }).join('')}</div>`;
  },
  resenasView() {
    if (!this.resenas) return '<p class="mt-6 text-neutral-500">Cargando reseñas…</p>';
    if (!this.resenas.length) return '<p class="mt-6 text-neutral-500">Todavía no hay reseñas.</p>';
    const ord = { pendiente: 0, publicada: 1, oculta: 2 }, l = this.resenas.slice().sort((a, b) => ord[a.estado] - ord[b.estado]);
    return `<div class="mt-6 space-y-3">${l.map(r => { const pr = Store.find(r.sku); return `<div class="border rounded-2xl p-4 text-sm ${r.estado === 'pendiente' ? 'border-black' : ''}"><div class="flex flex-wrap justify-between gap-2"><b>${this.esc(pr ? pr.nombre : r.sku)}</b><span>${r.estado === 'pendiente' ? 'POR REVISAR' : r.estado === 'publicada' ? 'Publicada' : 'Oculta'}</span></div>
      <p class="mt-1"><span class="text-amber-500">${'★'.repeat(r.estrellas)}${'☆'.repeat(5 - r.estrellas)}</span> ${this.esc(r.nombre)} · pedido MX-${String(r.pedido_numero).padStart(5, '0')}</p>
      ${r.comentario ? `<p class="mt-1 text-neutral-700">${this.esc(r.comentario)}</p>` : '<p class="mt-1 text-neutral-400">(sin comentario)</p>'}
      <div class="mt-2 flex gap-2">${r.estado !== 'publicada' ? `<button onclick="Admin.moderar('${r.id}','publicada')" class="bg-black text-white rounded-full px-3 py-1">Publicar</button>` : ''}${r.estado !== 'oculta' ? `<button onclick="Admin.moderar('${r.id}','oculta')" class="border border-red-700 text-red-700 rounded-full px-3 py-1">Ocultar</button>` : ''}</div></div>`; }).join('')}</div>`;
  },
  async estadoPedido(numero, estado) { if (!confirm(estado === 'pagado' ? '¿Ya viste la plata en tu cuenta? Se marca como pagado y se le envía el comprobante al cliente.' : '¿Marcar el pedido como ' + estado + '?')) return; const j = await this.call('pedido_estado', { numero, estado }); if (j) { if (j.mail) alert('Mail al cliente: ' + (j.mail === 'enviado' ? 'enviado ✓' : 'NO se envió. Motivo: ' + j.mail)); this.loadPedidos(); } },
  envModal: null,
  abrirEnvio(numero) { this.envModal = { numero }; App.render(); setTimeout(() => { const i = document.getElementById('env_emp'); if (i) i.focus(); }, 50); },
  cerrarEnvio() { this.envModal = null; App.render(); },
  envioModal() {
    if (!this.envModal) return '';
    const n = this.envModal.numero, ref = 'MX-' + String(n).padStart(5, '0'), cls = 'w-full border border-neutral-300 rounded-xl px-3 py-2 text-sm';
    return `<div class="fixed inset-0 z-50 flex items-center justify-center p-4"><div class="absolute inset-0 bg-black/60" onclick="Admin.cerrarEnvio()"></div>
    <form onsubmit="return Admin.confirmarEnvio(event)" class="relative bg-white rounded-3xl max-w-md w-full p-6 space-y-3">
      <h3 class="text-xl font-black">Despachar pedido ${ref}</h3>
      <p class="text-sm text-neutral-600">Cargá los datos del envío. Al tocar <b>Finalizado</b> se marca como enviado y el cliente recibe el mail con estos datos.</p>
      <label class="block text-sm font-semibold">Empresa de envío
        <input id="env_emp" list="env_lista" required maxlength="60" placeholder="Elegí o escribí la empresa" class="${cls} mt-1 font-normal">
        <datalist id="env_lista"><option value="Correo Argentino"><option value="Andreani"><option value="Vía Cargo"><option value="OCA"><option value="Moto / entrega propia"></datalist></label>
      <label class="block text-sm font-semibold">Número de seguimiento
        <input id="env_seg" required maxlength="60" placeholder="Ej. 3600001234567" class="${cls} mt-1 font-normal"></label>
      <div class="flex gap-2 pt-1"><button type="button" onclick="Admin.cerrarEnvio()" class="flex-1 border border-neutral-400 rounded-full py-3 font-semibold">Cancelar</button>
        <button id="env_btn" class="flex-1 bg-black text-white rounded-full py-3 font-semibold">Finalizado</button></div></form></div>`;
  },
  async confirmarEnvio(ev) {
    ev.preventDefault();
    const emp = document.getElementById('env_emp').value.trim(), seg = document.getElementById('env_seg').value.trim(), btn = document.getElementById('env_btn');
    if (!emp || !seg) { alert('Completá la empresa y el número de seguimiento.'); return false; }
    btn.disabled = true; btn.textContent = 'Enviando…';
    const j = await this.call('pedido_estado', { numero: this.envModal.numero, estado: 'enviado', empresa: emp, seguimiento: seg });
    if (!j) { btn.disabled = false; btn.textContent = 'Finalizado'; return false; }
    this.envModal = null;
    if (j.mail) alert('Mail al cliente: ' + (j.mail === 'enviado' ? 'enviado ✓' : 'NO se envió. Motivo: ' + j.mail));
    this.loadPedidos();
    return false;
  },
  async moderar(id, estado) { const j = await this.call('resena_estado', { id, estado }); if (j) this.loadResenas(); },
  async call(accion, data = {}) {
    try {
      const r = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-password': this.pw }, body: JSON.stringify({ accion, ...data }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { alert(j.error || 'Esto solo funciona con la web publicada en Vercel.'); return null; }
      return j;
    } catch (e) { alert('No hay conexión con el servidor.'); return null; }
  },
  async refresh() { await Store.load(); App.render(); },
  login(e) { e.preventDefault(); this.pw = new FormData(e.target).get('pw'); this.call('ping').then(j => { if (j) sessionStorage.setItem('mx_pw', this.pw); else this.pw = ''; App.render(); if (this.pw) this.loadResenas(); }); return false; },
  logout() { this.pw = ''; sessionStorage.removeItem('mx_pw'); App.render(); },
  async file(f) { if (!f) return; try { this.pending = await Excel.parse(f); } catch (e) { alert('No se pudo leer el archivo. Usá la plantilla.'); } App.render(); },
  async confirm() { const j = await this.call('importar', { rows: this.pending.ok, mantenerStock: document.getElementById('ks').checked }); if (j) { this.pending = null; alert(j.cantidad + ' productos guardados.'); this.refresh(); } },
  async seed() { if (!confirm('Se cargan los productos de ejemplo (pisan los que tengan el mismo SKU).')) return; const j = await this.call('sembrar', { rows: window.CATALOG_SEED }); if (j) this.refresh(); },
  async setStock(sku) {
    const p = Store.find(sku);
    if (Store.conColor(p)) {   // stock por color: se cargan las cantidades de todos los colores, ej. Negro:5,Blanco:0
      const v = prompt('Stock por color de ' + p.nombre + '\nEscribí cada color con su cantidad, separados por coma:', Excel.textoStockColores(p.stock_colores)); if (v === null) return;
      const r = Excel.stockColores(v); if (r.error || !r.ok) { alert(r.error || 'Escribí al menos un color con su cantidad, por ejemplo Negro:5'); return; }
      const j = await this.call('stock', { sku, stock_colores: r.ok }); if (j) this.refresh(); return;
    }
    const v = prompt('Nuevo stock para ' + p.nombre, p.stock); if (v === null) return;
    const j = await this.call('stock', { sku, stock: parseInt(v, 10) || 0 }); if (j) this.refresh();
  },
  async del(sku) { if (!confirm('¿Eliminar este producto?')) return; const j = await this.call('eliminar', { sku }); if (j) this.refresh(); }
};
