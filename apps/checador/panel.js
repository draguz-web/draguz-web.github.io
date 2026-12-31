// Checa · panel del encargado: empleados, invitaciones, tabletas y asistencia de hoy.
'use strict';

let empresaId = null, empresaNombre = '', vistaActual = 'hoy';
let sb = null;

// ---------------------------------------------------------------------
// Datos: Supabase o demostración (misma interfaz)
// ---------------------------------------------------------------------
const Nube = {
  async empleados() {
    const { data, error } = await sb.from('empleados').select('id, nombre, numero_checador, puesto, hora_entrada, tolerancia_min, activo, modo_checada, casa_lat, casa_lng')
      .eq('empresa_id', empresaId).eq('activo', true).order('nombre');
    if (error) throw error; return data;
  },
  async celulares() {
    const { data } = await sb.from('celulares').select('id, empleado_id, creado_en, ultimo_uso, foto_path, equipo')
      .eq('empresa_id', empresaId).eq('activo', true);
    return data || [];
  },
  async guardarEmpleado(e) {
    const fila = { nombre: e.nombre, numero_checador: e.numero_checador, puesto: e.puesto || null, hora_entrada: e.hora_entrada || null, tolerancia_min: e.tolerancia_min ?? 10, modo_checada: e.modo_checada || 'qr' };
    if (e.borrar_casa) { fila.casa_lat = null; fila.casa_lng = null; }
    const q = e.id ? sb.from('empleados').update(fila).eq('id', e.id) : sb.from('empleados').insert({ ...fila, empresa_id: empresaId });
    const { error } = await q;
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'Ya hay un empleado con ese número' : error.message);
  },
  async bajaEmpleado(id) { const { error } = await sb.from('empleados').update({ activo: false, fecha_baja: new Date().toISOString().slice(0, 10) }).eq('id', id); if (error) throw error; },
  async invitacion(empleadoId) { const { data, error } = await sb.rpc('crear_invitacion_app', { p_empleado: empleadoId }); if (error) throw error; return data; },
  async bajaCelular(id) { const { error } = await sb.from('celulares').update({ activo: false }).eq('id', id); if (error) throw error; },
  async kioscos() {
    const { data } = await sb.from('dispositivos').select('id, nombre, lat, lng, radio_m, ultimo_contacto')
      .eq('empresa_id', empresaId).eq('tipo', 'kiosco').eq('activo', true).or('modelo.is.null,modelo.neq.remoto').order('creado_en');
    return data || [];
  },
  async crearKiosco(k) {
    const { data, error } = await sb.rpc('crear_kiosco', { p_empresa: empresaId, p_nombre: k.nombre, p_lat: k.lat, p_lng: k.lng, p_radio: k.radio_m });
    if (error) throw error; return data[0];
  },
  async secretoKiosco(id) { const { data, error } = await sb.rpc('secreto_kiosco', { p_dispositivo: id }); if (error) throw error; return data; },
  async bajaKiosco(id) { const { error } = await sb.from('dispositivos').update({ activo: false }).eq('id', id); if (error) throw error; },
  async checadas(desde) {
    const { data, error } = await sb.from('checadas').select('id, empleado_id, numero_checador, tipo, ocurrido_en, origen, metodo, foto_path, crudo, dispositivo_id')
      .eq('empresa_id', empresaId).gte('ocurrido_en', desde.toISOString()).order('ocurrido_en').limit(2000);
    if (error) throw error; return data;
  },
  async ajustes() {
    const { data } = await sb.from('empresas').select('nombre_comercial, razon_social, pedir_selfie').eq('id', empresaId).single();
    return { nombre: data?.nombre_comercial || data?.razon_social || '', pedir_selfie: data?.pedir_selfie !== false };
  },
  async guardarAjustes(a) {
    const { error } = await sb.from('empresas').update({ nombre_comercial: a.nombre, pedir_selfie: a.pedir_selfie }).eq('id', empresaId);
    if (error) throw error;
  },
  async fotos(rutas) {
    rutas = [...new Set(rutas.filter(Boolean))];
    if (!rutas.length) return {};
    const { data } = await sb.storage.from('evidencias').createSignedUrls(rutas, 3600);
    return Object.fromEntries((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  },
};

const DemoDatos = {
  _d: () => Demo.leer(),
  async empleados() { return this._d().empleados.filter((e) => e.activo !== false).sort((a, b) => a.nombre.localeCompare(b.nombre)); },
  async celulares() { return this._d().celulares.filter((c) => c.activo).map((c) => ({ ...c, foto_path: c.foto ? 'demo:' + c.id : null })); },
  async guardarEmpleado(e) {
    const d = this._d();
    if (d.empleados.some((x) => x.numero_checador === e.numero_checador && x.id !== e.id && x.activo !== false)) throw new Error('Ya hay un empleado con ese número');
    if (e.borrar_casa) { e.casa_lat = null; e.casa_lng = null; } delete e.borrar_casa;
    if (e.id) Object.assign(d.empleados.find((x) => x.id === e.id), e);
    else d.empleados.push({ ...e, id: uuid(), activo: true });
    Demo.guardar(d);
  },
  async bajaEmpleado(id) { const d = this._d(); d.empleados.find((x) => x.id === id).activo = false; Demo.guardar(d); },
  async invitacion(empleadoId) {
    const d = this._d(); const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const codigo = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => A[b % A.length]).join('');
    for (const [k, v] of Object.entries(d.invitaciones)) if (v === empleadoId) delete d.invitaciones[k];
    d.invitaciones[codigo] = empleadoId; Demo.guardar(d); return codigo;
  },
  async bajaCelular(id) { const d = this._d(); d.celulares.find((c) => c.id === id).activo = false; Demo.guardar(d); },
  async kioscos() { return this._d().kioscos.filter((k) => k.activo); },
  async crearKiosco(k) {
    const d = this._d(); const t = d.kioscos[0];
    Object.assign(t, { nombre: k.nombre, lat: k.lat, lng: k.lng, radio_m: k.radio_m }); Demo.guardar(d);
    aviso('En la demostración sólo hay una tableta: se actualizó la existente');
    return { id: DEMO_KIOSCO.id, secreto: DEMO_KIOSCO.secreto };
  },
  async secretoKiosco() { return DEMO_KIOSCO.secreto; },
  async bajaKiosco() { throw new Error('En la demostración no se puede quitar la tableta'); },
  async ajustes() { const d = this._d(); return { nombre: d.empresa, pedir_selfie: d.pedir_selfie !== false }; },
  async guardarAjustes(a) { const d = this._d(); d.empresa = a.nombre; d.pedir_selfie = a.pedir_selfie; Demo.guardar(d); },
  async checadas(desde) { return this._d().checadas.filter((c) => new Date(c.ocurrido_en) >= desde).map((c) => ({ ...c, foto_path: c.foto ? 'demo:' + c.id : null })); },
  async fotos(rutas) {
    const d = this._d(); const m = {};
    rutas.filter(Boolean).forEach((r) => {
      const id = r.slice(5);
      const x = d.checadas.find((c) => c.id === id) || d.celulares.find((c) => c.id === id);
      if (x?.foto) m[r] = x.foto;
    });
    return m;
  },
};

const Datos = MODO_DEMO ? DemoDatos : Nube;

// ---------------------------------------------------------------------
// Sesión
// ---------------------------------------------------------------------
async function arrancar() {
  $('#banda-demo').hidden = !MODO_DEMO;
  if (MODO_DEMO) { empresaNombre = Demo.leer().empresa; return abrirPanel('demo@checa'); }
  sb = supabase.createClient(CFG.url, CFG.anonKey);
  const { data } = await sb.auth.getSession();
  if (data.session) return despuesDeEntrar(data.session.user);
  $('#v-login').hidden = false;
}

async function despuesDeEntrar(user) {
  const { data: m } = await sb.from('miembros').select('empresa_id, rol, empresas(nombre_comercial, razon_social)')
    .eq('user_id', user.id).in('rol', ['dueno', 'admin', 'rrhh', 'supervisor']).limit(1);
  if (!m || !m.length) {
    const nombre = $('#l-empresa').value.trim();
    if (!nombre) {
      $('#v-login').hidden = false; $('#l-empresa-caja').hidden = false;
      $('#login-sub').textContent = 'Último paso: escribe el nombre de tu empresa y vuelve a tocar Entrar.';
      return;
    }
    const { error } = await sb.rpc('crear_mi_empresa', { p_nombre: nombre });
    if (error) return aviso(error.message, 'error');
    return despuesDeEntrar(user);
  }
  empresaId = m[0].empresa_id;
  empresaNombre = m[0].empresas?.nombre_comercial || m[0].empresas?.razon_social || '';
  abrirPanel(user.email);
}

function abrirPanel(correo) {
  $('#v-login').hidden = true; $('#v-panel').hidden = false;
  $('#pie-empresa').textContent = empresaNombre; $('#pie-correo').textContent = correo;
  ir(vistaActual);
}

$('#b-login').onclick = async () => {
  const email = $('#l-correo').value.trim(), password = $('#l-clave').value;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return aviso(/Invalid login/i.test(error.message) ? 'Correo o contraseña incorrectos' : error.message, 'error');
  despuesDeEntrar(data.user);
};
$('#b-crear').onclick = async () => {
  const email = $('#l-correo').value.trim(), password = $('#l-clave').value;
  if (password.length < 8) return aviso('La contraseña debe tener al menos 8 caracteres', 'error');
  $('#l-empresa-caja').hidden = false;
  if (!$('#l-empresa').value.trim()) return aviso('Escribe el nombre de tu empresa', 'error');
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href } });
  if (error) return aviso(error.message, 'error');
  if (!data.session) return aviso('Te mandamos un correo para confirmar tu cuenta. Confírmalo y luego entra.');
  despuesDeEntrar(data.user);
};
$('#b-salir').onclick = async () => { if (sb) await sb.auth.signOut(); location.reload(); };

$$('[data-v]').forEach((b) => b.onclick = () => ir(b.dataset.v));
function ir(v) {
  vistaActual = v;
  $$('[data-v]').forEach((b) => b.classList.toggle('activo', b.dataset.v === v));
  ({ hoy: vistaHoy, empleados: vistaEmpleados, tabletas: vistaTabletas, ajustes: vistaAjustes })[v]().catch((e) => aviso(e.message || String(e), 'error'));
}

// ---------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------
function modal(html) {
  const f = document.createElement('div'); f.className = 'modal-fondo';
  f.innerHTML = `<div class="modal">${html}</div>`;
  f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-cerrar]')) f.remove(); });
  document.body.appendChild(f);
  return f;
}
const qrSvg = (texto) => { const q = qrcode(0, 'M'); q.addData(texto); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); };
const iniciales = (n) => String(n || '?').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
function verFoto(url, titulo) { modal(`<h2>${esc(titulo)}</h2><img class="foto-zoom" src="${esc(url)}" alt=""><div class="acciones"><button class="btn sec" data-cerrar>Cerrar</button></div>`); }
async function copiar(t) { try { await navigator.clipboard.writeText(t); aviso('Copiado'); } catch { prompt('Copia este texto:', t); } }

// ---------------------------------------------------------------------
// HOY
// ---------------------------------------------------------------------
async function vistaHoy() {
  const v = $('#vista');
  v.innerHTML = `<div class="cab"><div><h1>Hoy</h1><div class="suave">${fechaLarga(new Date())}</div></div><button class="btn sec chico" id="b-act">Actualizar</button></div><div class="vacio">Cargando…</div>`;
  $('#b-act').onclick = () => vistaHoy();
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  const [emps, chs, cels, kios] = await Promise.all([Datos.empleados(), Datos.checadas(inicio), Datos.celulares(), Datos.kioscos()]);
  const fotos = await Datos.fotos([...chs.map((c) => c.foto_path), ...cels.map((c) => c.foto_path)]);
  const celDe = Object.fromEntries(cels.map((c) => [c.empleado_id, c]));
  const kioDe = Object.fromEntries(kios.map((k) => [k.id, k.nombre]));
  const porEmp = {};
  chs.forEach((c) => (porEmp[c.empleado_id || 'n' + c.numero_checador] ||= []).push(c));
  const ahora = new Date();

  let presentes = 0, retardos = 0, sinLlegar = 0, comiendo = 0;
  const filas = emps.map((e) => {
    const l = porEmp[e.id] || [];
    const entradas = l.filter((c) => esEntrada(c.tipo)), salidas = l.filter((c) => c.tipo === 'salida' || c.tipo === 'salida_extra');
    const primera = entradas[0], ultima = l[l.length - 1];
    const adentro = ultima && esEntrada(ultima.tipo);
    if (adentro) presentes++;
    let estado = '<span class="pildora gris">Sin checar</span>', retardo = false;
    if (e.hora_entrada) {
      const [h, m] = String(e.hora_entrada).split(':').map(Number);
      const limite = new Date(inicio); limite.setHours(h, m + (e.tolerancia_min ?? 10));
      if (primera && new Date(primera.ocurrido_en) > limite) retardo = true;
      if (!primera && ahora > limite) { sinLlegar++; estado = '<span class="pildora rojo">No ha llegado</span>'; }
    }
    if (retardo) retardos++;
    const enComida = ultima && ultima.tipo === 'inicio_descanso';
    if (enComida) comiendo++;
    if (primera) estado = enComida ? `<span class="pildora morado">En comida desde ${hora(ultima.ocurrido_en)}</span>`
      : adentro ? `<span class="pildora ${retardo ? 'ambar' : 'verde'}">${retardo ? 'Retardo' : 'Adentro'}</span>` : '<span class="pildora">Ya salió</span>';
    const foto = fotos[celDe[e.id]?.foto_path];
    return `<tr>
      <td><div class="persona">${foto ? `<img class="avatar" src="${esc(foto)}" data-foto="${esc(foto)}" data-t="${esc(e.nombre)} · registro" alt="">` : `<span class="avatar">${esc(iniciales(e.nombre))}</span>`}
        <div><b>${esc(e.nombre)}</b><small>#${esc(e.numero_checador)}${e.hora_entrada ? ` · entra ${esc(String(e.hora_entrada).slice(0, 5))}` : ''}</small></div></div></td>
      <td>${primera ? hora(primera.ocurrido_en) : '—'}</td>
      <td>${salidas.length ? hora(salidas[salidas.length - 1].ocurrido_en) : '—'}</td>
      <td>${estado}</td></tr>`;
  });
  const revisar = chs.filter((c) => c.crudo?.revisar).length;

  const lista = chs.slice().reverse().map((c) => {
    const e = emps.find((x) => x.id === c.empleado_id);
    const f = fotos[c.foto_path], reg = fotos[celDe[c.empleado_id]?.foto_path];
    const cr = c.crudo || {};
    const lugar = c.origen === 'celular' && cr.modo === 'ruta' ? '<span class="pildora">En ruta</span>'
      : c.origen === 'celular' && cr.modo === 'casa' ? (cr.fuera_de_zona ? `<span class="pildora rojo">A ${cr.distancia_m} m de su casa</span>` : '<span class="pildora verde">Home office</span>')
      : c.origen === 'celular'
      ? (cr.sin_gps ? '<span class="pildora ambar">Sin ubicación</span>'
        : cr.fuera_de_zona ? `<span class="pildora rojo">A ${cr.distancia_m} m</span>`
        : cr.distancia_m != null ? `<span class="pildora verde">A ${cr.distancia_m} m</span>` : '<span class="pildora gris">Tableta sin ubicación</span>')
      : '<span class="pildora gris">Checador</span>';
    const mapa = cr.lat != null ? ` <a href="https://www.google.com/maps?q=${Number(cr.lat)},${Number(cr.lng)}" target="_blank" rel="noopener">mapa</a>` : '';
    return `<tr>
      <td><div class="persona">${f ? `<img class="avatar" src="${esc(f)}" data-foto="${esc(f)}" data-t="${esc(e?.nombre || c.numero_checador)} · ${hora(c.ocurrido_en)}" alt="">` : '<span class="avatar">—</span>'}
        ${reg ? `<img class="avatar oculto-movil" src="${esc(reg)}" data-foto="${esc(reg)}" data-t="Foto de registro" alt="" style="opacity:.75">` : ''}
        <div><b>${esc(e?.nombre || 'No. ' + c.numero_checador)}</b><small>${c.origen === 'celular' ? (cr.modo === 'casa' ? 'Celular · home office' : cr.modo === 'ruta' ? 'Celular · en ruta' : 'Celular · QR') : 'Checador K30'}${kioDe[c.dispositivo_id] ? ' · ' + esc(kioDe[c.dispositivo_id]) : ''}</small></div></div></td>
      <td><span class="pildora ${c.tipo.includes('descanso') ? 'morado' : esEntrada(c.tipo) ? 'verde' : ''}">${esc(NOMBRE_TIPO[c.tipo] || c.tipo)}</span></td>
      <td><b>${hora(c.ocurrido_en)}</b></td>
      <td>${lugar}${mapa}</td></tr>`;
  }).join('');

  v.innerHTML = `<div class="cab"><div><h1>Hoy</h1><div class="suave">${fechaLarga(new Date())}</div></div><button class="btn sec chico" id="b-act">Actualizar</button></div>
    <div class="kpis">
      <div class="kpi verde"><b>${presentes}</b><span>Adentro ahora${comiendo ? ` · ${comiendo} comiendo` : ''}</span></div>
      <div class="kpi ambar"><b>${retardos}</b><span>Retardos</span></div>
      <div class="kpi rojo"><b>${sinLlegar}</b><span>No han llegado</span></div>
      <div class="kpi"><b>${revisar}</b><span>Por revisar (ubicación)</span></div>
    </div>
    <div class="tabla">${emps.length ? `<table><thead><tr><th>Empleado</th><th>Entrada</th><th>Salida</th><th>Estado</th></tr></thead><tbody>${filas.join('')}</tbody></table>`
      : `<div class="vacio">Aún no hay empleados. <a href="#" id="ir-emp">Agrega el primero</a>.</div>`}</div>
    <h2 class="seccion" style="margin:24px 4px 10px">Checadas de hoy</h2>
    <div class="tabla">${chs.length ? `<table><thead><tr><th>Quién</th><th>Tipo</th><th>Hora</th><th>Ubicación</th></tr></thead><tbody>${lista}</tbody></table>` : '<div class="vacio">Nadie ha checado hoy.</div>'}</div>`;
  $('#b-act').onclick = () => vistaHoy();
  $('#ir-emp')?.addEventListener('click', (e) => { e.preventDefault(); ir('empleados'); });
  $$('[data-foto]', v).forEach((i) => i.onclick = () => verFoto(i.dataset.foto, i.dataset.t));
}

// ---------------------------------------------------------------------
// EMPLEADOS
// ---------------------------------------------------------------------
async function vistaEmpleados() {
  const v = $('#vista');
  const [emps, cels] = await Promise.all([Datos.empleados(), Datos.celulares()]);
  const fotos = await Datos.fotos(cels.map((c) => c.foto_path));
  const celDe = Object.fromEntries(cels.map((c) => [c.empleado_id, c]));
  v.innerHTML = `<div class="cab"><div><h1>Empleados</h1><div class="suave">${emps.length} activos · cada uno usa la app con su propio celular</div></div><button class="btn chico" id="b-nuevo">+ Agregar empleado</button></div>
    <div class="tabla">${emps.length ? `<table><thead><tr><th>Empleado</th><th class="oculto-movil">Horario</th><th>Celular</th><th></th></tr></thead><tbody>${emps.map((e) => {
      const c = celDe[e.id], f = c && fotos[c.foto_path];
      return `<tr>
        <td><div class="persona">${f ? `<img class="avatar" src="${esc(f)}" alt="">` : `<span class="avatar">${esc(iniciales(e.nombre))}</span>`}<div><b>${esc(e.nombre)}</b><small>#${esc(e.numero_checador)}${e.puesto ? ' · ' + esc(e.puesto) : ''}${e.modo_checada === 'casa' ? ' · <b style="color:#16A34A">Home office</b>' : e.modo_checada === 'ruta' ? ' · <b style="color:#2563EB">En ruta</b>' : ''}</small></div></div></td>
        <td class="oculto-movil">${e.hora_entrada ? `Entra ${esc(String(e.hora_entrada).slice(0, 5))} <span class="suave">(±${e.tolerancia_min ?? 10} min)</span>` : '<span class="suave">Sin horario</span>'}</td>
        <td>${c ? `<span class="pildora verde">Ligado</span><small class="suave" style="display:block;margin-top:4px">desde ${new Date(c.creado_en).toLocaleDateString('es-MX')}</small>` : '<span class="pildora gris">Sin celular</span>'}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn chico" data-inv="${e.id}">${c ? 'Nueva invitación' : 'Invitar'}</button> <button class="btn sec chico" data-edit="${e.id}">Editar</button></td></tr>`;
    }).join('')}</tbody></table>` : '<div class="vacio">Agrega a tu primer empleado para mandarle su invitación.</div>'}</div>
    <p class="suave" style="font-size:14px;margin-top:14px">Usa el mismo número que tiene en el checador K30: así sus checadas de huella y de celular salen juntas.</p>`;
  $('#b-nuevo').onclick = () => formEmpleado();
  $$('[data-edit]', v).forEach((b) => b.onclick = () => formEmpleado(emps.find((e) => e.id === b.dataset.edit), celDe[b.dataset.edit]));
  $$('[data-inv]', v).forEach((b) => b.onclick = () => invitar(emps.find((e) => e.id === b.dataset.inv), !!celDe[b.dataset.inv]));
}

function formEmpleado(e = {}, cel) {
  const m = modal(`<h2>${e.id ? 'Editar empleado' : 'Agregar empleado'}</h2>
    <label class="etiqueta">Nombre completo</label><input class="campo" id="f-nombre" value="${esc(e.nombre || '')}">
    <div class="rejilla">
      <div><label class="etiqueta">Número de empleado</label><input class="campo" id="f-num" inputmode="numeric" value="${esc(e.numero_checador || '')}" placeholder="Igual que en el K30"></div>
      <div><label class="etiqueta">Puesto</label><input class="campo" id="f-puesto" value="${esc(e.puesto || '')}"></div>
      <div><label class="etiqueta">Hora de entrada</label><input class="campo" id="f-hora" type="time" value="${esc(String(e.hora_entrada || '').slice(0, 5))}"></div>
      <div><label class="etiqueta">Tolerancia (min)</label><input class="campo" id="f-tol" type="number" min="0" max="120" value="${esc(e.tolerancia_min ?? 10)}"></div>
    </div>
    <label class="etiqueta">Cómo checa</label>
    <select class="campo" id="f-modo">
      <option value="qr">Con el QR de la entrada</option>
      <option value="casa">Home office (desde su casa, sin QR)</option>
      <option value="ruta">En ruta: vendedor o chofer (sin QR)</option>
    </select>
    <div class="suave" style="font-size:13px;margin-top:6px">Sin QR siempre pide selfie y ubicación. En home office, la primera checada guarda su casa y se marcan las que salgan lejos.</div>
    ${e.casa_lat != null ? '<label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:14px"><input type="checkbox" id="f-casa"> Borrar la ubicación de su casa (se guarda otra en su próxima checada)</label>' : ''}
    <div class="acciones"><button class="btn" id="f-ok">Guardar</button><button class="btn sec" data-cerrar>Cancelar</button></div>
    ${e.id ? `<div class="acciones">${cel ? '<button class="btn peligro chico" id="f-baja-cel">Desligar su celular</button>' : ''}<button class="btn peligro chico" id="f-baja">Dar de baja</button></div>` : ''}`);
  $('#f-modo', m).value = e.modo_checada || 'qr';
  $('#f-ok', m).onclick = async () => {
    const d = { modo_checada: $('#f-modo', m).value, borrar_casa: !!$('#f-casa', m)?.checked, id: e.id, nombre: $('#f-nombre', m).value.trim(), numero_checador: $('#f-num', m).value.trim(), puesto: $('#f-puesto', m).value.trim(), hora_entrada: $('#f-hora', m).value || null, tolerancia_min: Number($('#f-tol', m).value) || 0 };
    if (!d.nombre || !/^\w{1,24}$/.test(d.numero_checador)) return aviso('Escribe nombre y número (sólo letras y números)', 'error');
    try { await Datos.guardarEmpleado(d); m.remove(); aviso('Guardado'); vistaEmpleados(); } catch (x) { aviso(x.message, 'error'); }
  };
  $('#f-baja-cel', m)?.addEventListener('click', async () => {
    if (!confirm('Su celular dejará de funcionar para checar. ¿Continuar?')) return;
    await Datos.bajaCelular(cel.id); m.remove(); vistaEmpleados();
  });
  $('#f-baja', m)?.addEventListener('click', async () => {
    if (!confirm(`¿Dar de baja a ${e.nombre}? Sus checadas se conservan.`)) return;
    await Datos.bajaEmpleado(e.id); m.remove(); vistaEmpleados();
  });
}

async function invitar(e, yaTiene) {
  if (yaTiene && !confirm(`${e.nombre} ya tiene un celular ligado. Si usa la invitación nueva, el celular anterior deja de funcionar. ¿Continuar?`)) return;
  const codigo = await Datos.invitacion(e.id);
  const enlace = `${baseApp()}index.html?inv=${codigo}`;
  const texto = `Hola ${e.nombre.split(' ')[0]}, para checar tu entrada y salida en ${empresaNombre} abre este enlace en tu celular y sigue los pasos: ${enlace}`;
  const m = modal(`<h2>Invitación para ${esc(e.nombre)}</h2>
    <p class="suave" style="margin:0">Sirve una sola vez y vence en 7 días. Que la abra en <b>su</b> celular.</p>
    <div class="qr-grande">${qrSvg(enlace)}</div>
    <div class="codigo">${codigo}</div>
    <div class="acciones">
      <a class="btn" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Mandar por WhatsApp</a>
      <button class="btn sec" id="i-copiar">Copiar enlace</button>
    </div>
    <div class="acciones"><button class="btn sec" data-cerrar>Listo</button></div>`);
  $('#i-copiar', m).onclick = () => copiar(enlace);
  vistaEmpleados();
}

// ---------------------------------------------------------------------
// TABLETAS
// ---------------------------------------------------------------------
async function vistaTabletas() {
  const v = $('#vista');
  const ks = await Datos.kioscos();
  v.innerHTML = `<div class="cab"><div><h1>Tabletas de entrada</h1><div class="suave">La pantalla que muestra el QR que cambia cada 20 segundos</div></div><button class="btn chico" id="b-nueva">+ Agregar tableta</button></div>
    <div class="tabla">${ks.length ? `<table><thead><tr><th>Nombre</th><th>Ubicación</th><th class="oculto-movil">Última conexión</th><th></th></tr></thead><tbody>${ks.map((k) => `<tr>
      <td><b>${esc(k.nombre)}</b></td>
      <td>${k.lat != null ? `<span class="pildora verde">Radio ${k.radio_m} m</span> <a href="https://www.google.com/maps?q=${Number(k.lat)},${Number(k.lng)}" target="_blank" rel="noopener">mapa</a>` : '<span class="pildora ambar">Sin ubicación</span>'}</td>
      <td class="oculto-movil">${k.ultimo_contacto ? new Date(k.ultimo_contacto).toLocaleString('es-MX') : '—'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn chico" data-enl="${k.id}">Enlace</button> <button class="btn sec chico" data-baja="${k.id}">Quitar</button></td></tr>`).join('')}</tbody></table>`
      : '<div class="vacio">Agrega la tableta, TV o monitor que pondrás en la entrada.</div>'}</div>
    <div class="tarjeta" style="margin-top:16px"><b>Cómo ponerla</b>
      <ol class="suave" style="margin:8px 0 0;padding-left:20px;line-height:1.7">
        <li>Toca <b>Agregar tableta</b> estando en la entrada, para guardar la ubicación.</li>
        <li>Abre el enlace en la tablet (o escanea su QR con ella) y ponla en pantalla completa.</li>
        <li>Déjala conectada a la corriente. El QR funciona aunque se caiga el internet.</li>
      </ol></div>`;
  $('#b-nueva').onclick = formTableta;
  $$('[data-enl]', v).forEach((b) => b.onclick = async () => {
    const k = ks.find((x) => x.id === b.dataset.enl);
    mostrarEnlaceTableta(k, await Datos.secretoKiosco(k.id));
  });
  $$('[data-baja]', v).forEach((b) => b.onclick = async () => {
    if (!confirm('La tableta dejará de servir para checar. ¿Quitarla?')) return;
    try { await Datos.bajaKiosco(b.dataset.baja); vistaTabletas(); } catch (x) { aviso(x.message, 'error'); }
  });
}

function formTableta() {
  let pos = null;
  const m = modal(`<h2>Agregar tableta</h2>
    <label class="etiqueta">Nombre</label><input class="campo" id="t-nombre" value="Entrada principal">
    <label class="etiqueta">Ubicación de la entrada</label>
    <button class="btn sec ancho" id="t-gps">📍 Usar mi ubicación actual</button>
    <div class="suave" id="t-pos" style="font-size:14px;margin-top:6px">Sin ubicación: las checadas no se revisarán por distancia.</div>
    <label class="etiqueta">Distancia permitida (metros)</label><input class="campo" id="t-radio" type="number" min="30" max="2000" value="150">
    <div class="acciones"><button class="btn" id="t-ok">Crear</button><button class="btn sec" data-cerrar>Cancelar</button></div>`);
  $('#t-gps', m).onclick = () => {
    $('#t-pos', m).textContent = 'Buscando…';
    navigator.geolocation.getCurrentPosition((p) => {
      pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      $('#t-pos', m).textContent = `Listo (precisión ±${Math.round(p.coords.accuracy)} m)`;
    }, () => { $('#t-pos', m).textContent = 'No se pudo leer la ubicación. Revisa el permiso.'; }, { enableHighAccuracy: true, timeout: 15000 });
  };
  $('#t-ok', m).onclick = async () => {
    const k = { nombre: $('#t-nombre', m).value.trim() || 'Entrada', lat: pos?.lat ?? null, lng: pos?.lng ?? null, radio_m: Number($('#t-radio', m).value) || 150 };
    try { const r = await Datos.crearKiosco(k); m.remove(); mostrarEnlaceTableta({ ...k, id: r.id }, r.secreto); vistaTabletas(); }
    catch (x) { aviso(x.message, 'error'); }
  };
}

function mostrarEnlaceTableta(k, secreto) {
  const enlace = MODO_DEMO ? `${baseApp()}kiosco.html` : `${baseApp()}kiosco.html#k=${k.id}&s=${secreto}`;
  const m = modal(`<h2>${esc(k.nombre)}</h2>
    <p class="suave" style="margin:0">Abre este enlace en la tablet de la entrada. ${MODO_DEMO ? '' : '<b>No lo compartas:</b> con él cualquiera podría mostrar el QR.'}</p>
    <div class="qr-grande">${qrSvg(enlace)}</div>
    <div class="acciones"><a class="btn" href="${esc(enlace)}" target="_blank" rel="noopener">Abrir aquí</a><button class="btn sec" id="k-copiar">Copiar enlace</button></div>
    <div class="acciones"><button class="btn sec" data-cerrar>Listo</button></div>`);
  $('#k-copiar', m).onclick = () => copiar(enlace);
}

// ---------------------------------------------------------------------
// AJUSTES
// ---------------------------------------------------------------------
async function vistaAjustes() {
  const a = await Datos.ajustes();
  const v = $('#vista');
  v.innerHTML = `<div class="cab"><div><h1>Ajustes</h1><div class="suave">Cómo checan tus empleados</div></div></div>
    <div class="tarjeta" style="max-width:640px">
      <label class="etiqueta" style="margin-top:0">Nombre de la empresa (sale en la app y en la tableta)</label>
      <input class="campo" id="a-nombre" value="${esc(a.nombre)}">
      <div class="interruptor" style="margin-top:22px">
        <div><b>Pedir selfie al checar</b><div class="suave" style="font-size:14px;margin-top:4px">Evita que un compañero cheque por otro. Si lo apagas, basta con escanear el QR y la ubicación.</div></div>
        <input type="checkbox" id="a-selfie" ${a.pedir_selfie ? 'checked' : ''}>
      </div>
      <div class="acciones"><button class="btn" id="a-ok" style="flex:0 0 auto">Guardar</button></div>
    </div>`;
  $('#a-ok').onclick = async () => {
    const n = { nombre: $('#a-nombre').value.trim() || a.nombre, pedir_selfie: $('#a-selfie').checked };
    try { await Datos.guardarAjustes(n); empresaNombre = n.nombre; $('#pie-empresa').textContent = n.nombre; aviso('Guardado. Los celulares lo toman la próxima vez que abran la app.'); }
    catch (x) { aviso(x.message, 'error'); }
  };
}

arrancar();
