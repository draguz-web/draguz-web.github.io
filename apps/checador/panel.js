// Checa · panel del encargado: empleados, invitaciones, tabletas y asistencia de hoy.
'use strict';

let empresaId = null, empresaNombre = '', vistaActual = 'hoy';
let sb = null;

// ---------------------------------------------------------------------
// Datos: Supabase o demostración (misma interfaz)
// ---------------------------------------------------------------------
const Nube = {
  async empleados() {
    const { data, error } = await sb.from('empleados').select('id, nombre, numero_checador, puesto, hora_entrada, tolerancia_min, activo, modo_checada, casa_lat, casa_lng, horario, telefono, centro_id')
      .eq('empresa_id', empresaId).eq('activo', true).order('nombre');
    if (error) throw error; return data;
  },
  async celulares() {
    const { data } = await sb.from('celulares').select('id, empleado_id, creado_en, ultimo_uso, foto_path, equipo')
      .eq('empresa_id', empresaId).eq('activo', true);
    return data || [];
  },
  async guardarEmpleado(e) {
    const fila = { nombre: e.nombre, numero_checador: e.numero_checador, puesto: e.puesto || null, hora_entrada: e.hora_entrada || null, tolerancia_min: e.tolerancia_min ?? 10, modo_checada: e.modo_checada || 'qr', horario: e.horario || null, telefono: e.telefono || null, centro_id: e.centro_id || null };
    if (e.borrar_casa) { fila.casa_lat = null; fila.casa_lng = null; }
    const q = e.id ? sb.from('empleados').update(fila).eq('id', e.id) : sb.from('empleados').insert({ ...fila, empresa_id: empresaId });
    const { error } = await q;
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'Ya hay un empleado con ese número' : error.message);
  },
  async bajaEmpleado(id) { const { error } = await sb.from('empleados').update({ activo: false, fecha_baja: new Date().toISOString().slice(0, 10) }).eq('id', id); if (error) throw error; },
  async invitacion(empleadoId) { const { data, error } = await sb.rpc('crear_invitacion_app', { p_empleado: empleadoId }); if (error) throw error; return data; },
  async bajaCelular(id) { const { error } = await sb.from('celulares').update({ activo: false }).eq('id', id); if (error) throw error; },
  async kioscos() {
    const { data } = await sb.from('dispositivos').select('id, nombre, lat, lng, radio_m, ultimo_contacto, centro_id')
      .eq('empresa_id', empresaId).eq('tipo', 'kiosco').eq('activo', true).or('modelo.is.null,modelo.neq.remoto').order('creado_en');
    return data || [];
  },
  async crearKiosco(k) {
    const { data, error } = await sb.rpc('crear_kiosco', { p_empresa: empresaId, p_nombre: k.nombre, p_lat: k.lat, p_lng: k.lng, p_radio: k.radio_m, p_centro: k.centro_id || null });
    if (error) throw error; return data[0];
  },
  async secretoKiosco(id) { const { data, error } = await sb.rpc('secreto_kiosco', { p_dispositivo: id }); if (error) throw error; return data; },
  async bajaKiosco(id) { const { error } = await sb.from('dispositivos').update({ activo: false }).eq('id', id); if (error) throw error; },
  async checadas(desde) {
    const { data, error } = await sb.from('checadas').select('id, empleado_id, numero_checador, tipo, ocurrido_en, origen, metodo, foto_path, crudo, dispositivo_id')
      .eq('empresa_id', empresaId).gte('ocurrido_en', desde.toISOString()).order('ocurrido_en').limit(2000);
    if (error) throw error; return data;
  },
  async correcciones(desde) {
    const { data } = await sb.from('ajustes').select('id, empleado_id, tipo, ocurrido_en, motivo')
      .eq('empresa_id', empresaId).eq('accion', 'agregar').eq('estado', 'aprobado').gte('ocurrido_en', desde.toISOString());
    return (data || []).map((a) => ({ ...a, origen: 'ajuste', crudo: { motivo: a.motivo } }));
  },
  async solicitudes(soloPendientes) {
    let q = sb.from('solicitudes').select('*').eq('empresa_id', empresaId).order('creada_en', { ascending: false }).limit(200);
    if (soloPendientes) q = q.eq('estado', 'pendiente');
    const { data, error } = await q; if (error) throw error; return data || [];
  },
  async resolverSolicitud(id, aprobar, respuesta) {
    const { error } = await sb.rpc('resolver_solicitud', { p_id: id, p_aprobar: aprobar, p_respuesta: respuesta || null });
    if (error) throw new Error(error.message);
  },
  async centros() {
    const { data } = await sb.from('centros_trabajo').select('id, nombre, domicilio').eq('empresa_id', empresaId).order('creado_en');
    return data || [];
  },
  async guardarCentro(c) {
    const fila = { nombre: c.nombre, domicilio: c.domicilio || null };
    const { error } = c.id ? await sb.from('centros_trabajo').update(fila).eq('id', c.id) : await sb.from('centros_trabajo').insert({ ...fila, empresa_id: empresaId });
    if (error) throw error;
  },
  async borrarCentro(id) {
    const { error } = await sb.from('centros_trabajo').delete().eq('id', id);
    if (error) throw new Error('No se puede quitar: todavía tiene empleados o tabletas');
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
    Object.assign(t, { nombre: k.nombre, lat: k.lat, lng: k.lng, radio_m: k.radio_m, centro_id: k.centro_id || null }); Demo.guardar(d);
    aviso('En la demostración sólo hay una tableta: se actualizó la existente');
    return { id: DEMO_KIOSCO.id, secreto: DEMO_KIOSCO.secreto };
  },
  async secretoKiosco() { return DEMO_KIOSCO.secreto; },
  async bajaKiosco() { throw new Error('En la demostración no se puede quitar la tableta'); },
  async correcciones(desde) { return (this._d().ajustes || []).filter((a) => new Date(a.ocurrido_en) >= desde); },
  async solicitudes(soloPendientes) { return (this._d().solicitudes || []).filter((x) => !soloPendientes || x.estado === 'pendiente').sort((a, b) => b.creada_en.localeCompare(a.creada_en)); },
  async resolverSolicitud(id, aprobar, respuesta) {
    const d = this._d(); const x = (d.solicitudes || []).find((y) => y.id === id);
    if (!x || x.estado !== 'pendiente') throw new Error('Ya se resolvió');
    x.estado = aprobar ? 'aprobada' : 'rechazada'; x.respuesta = respuesta || null; x.resuelta_en = new Date().toISOString();
    if (aprobar && x.tipo === 'olvido') {
      const e = d.empleados.find((y) => y.id === x.empleado_id);
      (d.ajustes ||= []).push({ id: uuid(), empleado_id: x.empleado_id, numero_checador: e?.numero_checador, tipo: x.tipo_checada, ocurrido_en: new Date(`${x.fecha}T${x.hora}`).toISOString(), origen: 'ajuste', crudo: { motivo: 'Olvidó checar: ' + (x.motivo || 'sin motivo') } });
    }
    Demo.guardar(d);
  },
  async centros() { return this._d().centros || []; },
  async guardarCentro(c) { const d = this._d(); d.centros ||= []; if (c.id) Object.assign(d.centros.find((x) => x.id === c.id), c); else d.centros.push({ ...c, id: uuid() }); Demo.guardar(d); },
  async borrarCentro(id) {
    const d = this._d();
    if (d.empleados.some((e) => e.centro_id === id && e.activo !== false) || d.kioscos.some((k) => k.centro_id === id && k.activo)) throw new Error('No se puede quitar: todavía tiene empleados o tabletas');
    d.centros = (d.centros || []).filter((x) => x.id !== id); Demo.guardar(d);
  },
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
  Vigia.iniciar();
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
  if (v !== vistaActual) $('#vista').innerHTML = '<div class="vacio">Cargando…</div>';
  vistaActual = v;
  $$('[data-v]').forEach((b) => b.classList.toggle('activo', b.dataset.v === v));
  ({ hoy: vistaHoy, solicitudes: vistaSolicitudes, empleados: vistaEmpleados, tabletas: vistaTabletas, sucursales: vistaSucursales, ajustes: vistaAjustes })[v]().catch((e) => aviso(e.message || String(e), 'error'));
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

// Calcula, para un empleado, su jornada actual (incluye turnos de noche que empezaron ayer),
// sus checadas de esa jornada y su estado. Lo usan "Hoy" y los avisos.
function jornadaDe(e, chs, solAprob, ahora = new Date()) {
  const hoy0 = new Date(ahora); hoy0.setHours(0, 0, 0, 0);
  const ayer = new Date(hoy0); ayer.setDate(ayer.getDate() - 1);
  const tAyer = turnoDe(e, ayer), tHoy = turnoDe(e, hoy0);
  let dia = hoy0, turno = tHoy;
  if (tAyer?.noche) {
    const finAyer = enFecha(ayer, tAyer.s, 1);
    const inicioHoy = tHoy ? enFecha(hoy0, tHoy.e) : null;
    if (ahora < new Date(+finAyer + 3 * 3600e3) && (!inicioHoy || ahora < new Date(+inicioHoy - 2 * 3600e3))) { dia = ayer; turno = tAyer; }
  }
  const inicio = turno ? enFecha(dia, turno.e) : null;
  let desde = inicio ? new Date(+inicio - 4 * 3600e3) : hoy0;
  if (dia === hoy0 && tAyer?.noche) desde = new Date(Math.max(+desde, +enFecha(ayer, tAyer.s, 1) + 3 * 3600e3));
  const l = chs.filter((c) => c.empleado_id === e.id && new Date(c.ocurrido_en) >= desde).sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
  const entradas = l.filter((c) => esEntrada(c.tipo)), salidas = l.filter((c) => c.tipo === 'salida' || c.tipo === 'salida_extra');
  const primera = entradas[0], ultima = l[l.length - 1];
  const fecha = claveDia(dia);
  const ausencia = solAprob.find((x) => x.empleado_id === e.id && x.tipo !== 'olvido' && x.fecha <= fecha && (x.fecha_fin || x.fecha) >= fecha);
  const limite = inicio ? new Date(+inicio + (e.tolerancia_min ?? 10) * 60000) : null;
  const r = { turno, dia, l, primera, ultima, salidas, ausencia, limite, adentro: !!(ultima && esEntrada(ultima.tipo)), enComida: ultima?.tipo === 'inicio_descanso' };
  r.retardo = !!(primera && limite && new Date(primera.ocurrido_en) > limite);
  r.falta = !primera && !ausencia && !!limite && ahora > limite;
  r.minRetardo = r.retardo ? Math.round((new Date(primera.ocurrido_en) - inicio) / 60000) : 0;
  return r;
}

let filtroCentro = localStorage.getItem('checa-filtro-centro') || '';
const enCentro = (e) => !filtroCentro || e.centro_id === filtroCentro;

async function cargarDia() {
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - 1); desde.setHours(12);
  const [emps, chs, corr, cels, kios, sols, centros] = await Promise.all([Datos.empleados(), Datos.checadas(desde), Datos.correcciones(desde), Datos.celulares(), Datos.kioscos(), Datos.solicitudes(), Datos.centros()]);
  return { emps, chs: [...chs, ...corr], cels, kios, sols, centros };
}

// ---------------------------------------------------------------------
// HOY
// ---------------------------------------------------------------------
async function vistaHoy() {
  const v = $('#vista');
  if (!v.innerHTML) v.innerHTML = '<div class="vacio">Cargando…</div>';
  const { emps: todos, chs, cels, kios, sols, centros } = await cargarDia();
  const emps = todos.filter(enCentro);
  const hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
  const fotos = await Datos.fotos([...chs.map((c) => c.foto_path), ...cels.map((c) => c.foto_path)]);
  const celDe = Object.fromEntries(cels.map((c) => [c.empleado_id, c]));
  const kioDe = Object.fromEntries(kios.map((k) => [k.id, k.nombre]));
  const aprob = sols.filter((x) => x.estado === 'aprobada');
  const pendientes = sols.filter((x) => x.estado === 'pendiente' && todos.some((e) => e.id === x.empleado_id && enCentro(e)));

  let presentes = 0, retardos = 0, sinLlegar = 0, comiendo = 0, ausentes = 0;
  const jornadas = {};
  const filas = emps.map((e) => {
    const j = jornadas[e.id] = jornadaDe(e, chs, aprob);
    if (j.adentro) presentes++;
    if (j.retardo) retardos++;
    if (j.falta) sinLlegar++;
    if (j.enComida) comiendo++;
    if (j.ausencia) ausentes++;
    let estado = j.ausencia ? `<span class="pildora morado">${esc(NOMBRE_SOLICITUD[j.ausencia.tipo])}</span>`
      : j.turno === null && !j.primera ? '<span class="pildora gris">Descansa hoy</span>'
      : j.falta ? '<span class="pildora rojo">No ha llegado</span>' : '<span class="pildora gris">Sin checar</span>';
    if (j.primera) estado = j.enComida ? `<span class="pildora morado">En comida desde ${hora(j.ultima.ocurrido_en)}</span>`
      : j.adentro ? `<span class="pildora ${j.retardo ? 'ambar' : 'verde'}">${j.retardo ? `Retardo ${j.minRetardo} min` : 'Adentro'}</span>` : '<span class="pildora">Ya salió</span>';
    const foto = fotos[celDe[e.id]?.foto_path];
    const t = j.turno;
    return `<tr>
      <td><div class="persona">${foto ? `<img class="avatar" src="${esc(foto)}" data-foto="${esc(foto)}" data-t="${esc(e.nombre)} · registro" alt="">` : `<span class="avatar">${esc(iniciales(e.nombre))}</span>`}
        <div><b>${esc(e.nombre)}</b><small>#${esc(e.numero_checador)}${t ? ` · ${t.e}${t.s ? '–' + t.s : ''}${t.noche ? ' 🌙' : ''}` : ''}${!filtroCentro && centros.length > 1 && e.centro_id ? ' · ' + esc(centros.find((c) => c.id === e.centro_id)?.nombre || '') : ''}</small></div></div></td>
      <td>${j.primera ? hora(j.primera.ocurrido_en) : '—'}</td>
      <td>${j.salidas.length ? hora(j.salidas[j.salidas.length - 1].ocurrido_en) : '—'}</td>
      <td>${estado}</td></tr>`;
  });
  const deHoy = chs.filter((c) => new Date(c.ocurrido_en) >= hoy0 && (!filtroCentro || emps.some((e) => e.id === c.empleado_id)));
  const revisar = deHoy.filter((c) => c.crudo?.revisar).length;
  const alertas = calcularAvisos(emps, jornadas, deHoy, pendientes);

  const lista = deHoy.slice().sort((a, b) => b.ocurrido_en.localeCompare(a.ocurrido_en)).map((c) => {
    const e = todos.find((x) => x.id === c.empleado_id);
    const f = fotos[c.foto_path], reg = fotos[celDe[c.empleado_id]?.foto_path];
    const cr = c.crudo || {};
    const lugar = c.origen === 'ajuste' ? '<span class="pildora morado">Corrección aprobada</span>'
      : c.origen === 'celular' && cr.modo === 'ruta' ? '<span class="pildora">En ruta</span>'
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
        <div><b>${esc(e?.nombre || 'No. ' + c.numero_checador)}</b><small>${c.origen === 'ajuste' ? 'Solicitud del empleado' : c.origen === 'celular' ? (cr.modo === 'casa' ? 'Celular · home office' : cr.modo === 'ruta' ? 'Celular · en ruta' : 'Celular · QR') : 'Checador K30'}${kioDe[c.dispositivo_id] ? ' · ' + esc(kioDe[c.dispositivo_id]) : ''}</small></div></div></td>
      <td><span class="pildora ${c.tipo.includes('descanso') ? 'morado' : esEntrada(c.tipo) ? 'verde' : ''}">${esc(NOMBRE_TIPO[c.tipo] || c.tipo)}</span></td>
      <td><b>${hora(c.ocurrido_en)}</b></td>
      <td>${lugar}${mapa}</td></tr>`;
  }).join('');

  v.innerHTML = `<div class="cab"><div><h1>Hoy</h1><div class="suave">${fechaLarga(new Date())}</div></div>
      <div style="display:flex;gap:8px;align-items:center">${centros.length ? `<select class="campo" id="f-centro" style="padding:9px 12px;width:auto"><option value="">Todas las sucursales</option>${centros.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select>` : ''}
      <button class="btn sec chico" id="b-act">Actualizar</button></div></div>
    <div class="kpis">
      <div class="kpi verde"><b>${presentes}</b><span>Adentro ahora${comiendo ? ` · ${comiendo} comiendo` : ''}</span></div>
      <div class="kpi ambar"><b>${retardos}</b><span>Retardos</span></div>
      <div class="kpi rojo"><b>${sinLlegar}</b><span>No han llegado${ausentes ? ` · ${ausentes} con permiso` : ''}</span></div>
      <div class="kpi"><b>${revisar}</b><span>Por revisar (ubicación)</span></div>
    </div>
    ${alertas.length ? `<div class="tarjeta avisos"><div class="avisos-cab"><b>🔔 Avisos</b>${'Notification' in window && Notification.permission !== 'granted' ? '<button class="btn sec chico" id="b-notif">Avisarme en esta compu</button>' : ''}</div>
      ${alertas.map((a) => `<div class="aviso-fila ${a.tipo}"><span>${a.icono}</span><div class="txt">${a.html}</div>${a.accion || ''}</div>`).join('')}</div>` : ''}
    <div class="tabla">${emps.length ? `<table><thead><tr><th>Empleado</th><th>Entrada</th><th>Salida</th><th>Estado</th></tr></thead><tbody>${filas.join('')}</tbody></table>`
      : `<div class="vacio">Aún no hay empleados${filtroCentro ? ' en esta sucursal' : ''}. <a href="#" id="ir-emp">Agrega el primero</a>.</div>`}</div>
    <h2 class="seccion" style="margin:24px 4px 10px">Checadas de hoy</h2>
    <div class="tabla">${deHoy.length ? `<table><thead><tr><th>Quién</th><th>Tipo</th><th>Hora</th><th>Ubicación</th></tr></thead><tbody>${lista}</tbody></table>` : '<div class="vacio">Nadie ha checado hoy.</div>'}</div>`;
  $('#b-act').onclick = () => vistaHoy();
  if ($('#f-centro')) { $('#f-centro').value = filtroCentro; $('#f-centro').onchange = (x) => { filtroCentro = x.target.value; localStorage.setItem('checa-filtro-centro', filtroCentro); vistaHoy(); }; }
  $('#b-notif')?.addEventListener('click', async () => { if (await Notification.requestPermission() === 'granted') { aviso('Listo: te avisaremos mientras esta pestaña esté abierta'); vistaHoy(); } });
  $('#ir-emp')?.addEventListener('click', (e) => { e.preventDefault(); ir('empleados'); });
  $$('[data-ir]', v).forEach((b) => b.onclick = () => ir(b.dataset.ir));
  $$('[data-foto]', v).forEach((i) => i.onclick = () => verFoto(i.dataset.foto, i.dataset.t));
  pintarGlobo(pendientes.length);
}

// ---------------------------------------------------------------------
// AVISOS: retardos, faltas, checadas fuera de zona y solicitudes nuevas.
// Se muestran en "Hoy" y, si das permiso, como notificación de la compu o
// el celular mientras el panel está abierto (revisa cada 2 minutos).
// ---------------------------------------------------------------------
const waEnlace = (tel, texto) => { const n = String(tel || '').replace(/\D/g, ''); return n ? `https://wa.me/${n.length === 10 ? '52' + n : n}?text=${encodeURIComponent(texto)}` : null; };
function calcularAvisos(emps, jornadas, deHoy, pendientes) {
  const r = [];
  if (pendientes.length) r.push({ clave: 'sol-' + pendientes.map((x) => x.id).sort().join(','), tipo: 'azul', icono: '📝', titulo: `${pendientes.length} solicitud${pendientes.length > 1 ? 'es' : ''} por revisar`,
    html: `<b>${pendientes.length} solicitud${pendientes.length > 1 ? 'es' : ''}</b> de tus empleados esperan respuesta`, accion: '<button class="btn chico" data-ir="solicitudes">Ver</button>' });
  emps.forEach((e) => {
    const j = jornadas[e.id], primero = e.nombre.split(' ')[0];
    if (j.falta) {
      const wa = waEnlace(e.telefono, `Hola ${primero}, no vemos tu entrada de hoy (${j.turno.e}). ¿Todo bien?`);
      r.push({ clave: `falta-${e.id}-${claveDia(j.dia)}`, tipo: 'rojo', icono: '⛔', titulo: `${e.nombre} no ha llegado`, html: `<b>${esc(e.nombre)}</b> no ha llegado · entraba a las ${j.turno.e}`,
        accion: wa ? `<a class="btn sec chico" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '' });
    } else if (j.retardo) r.push({ clave: `ret-${e.id}-${claveDia(j.dia)}`, tipo: 'ambar', icono: '⏰', titulo: `${e.nombre} llegó tarde`, html: `<b>${esc(e.nombre)}</b> llegó ${j.minRetardo} min tarde (${hora(j.primera.ocurrido_en)})` });
  });
  deHoy.filter((c) => c.crudo?.fuera_de_zona || c.crudo?.sin_gps).forEach((c) => {
    const e = emps.find((x) => x.id === c.empleado_id); if (!e) return;
    r.push({ clave: 'zona-' + c.id, tipo: 'ambar', icono: '📍', titulo: `${e.nombre} checó ${c.crudo.sin_gps ? 'sin ubicación' : 'lejos'}`,
      html: `<b>${esc(e.nombre)}</b> checó ${esc((NOMBRE_TIPO[c.tipo] || '').toLowerCase())} ${c.crudo.sin_gps ? 'sin ubicación' : `a ${c.crudo.distancia_m} m`} (${hora(c.ocurrido_en)})` });
  });
  return r;
}
function pintarGlobo(n) { $$('[data-globo]').forEach((g) => { g.textContent = n; g.hidden = !n; }); }

const Vigia = {
  vistos: null,
  async revisar() {
    if (!empresaId && !MODO_DEMO) return;
    try {
      const { emps: todos, chs, sols } = await cargarDia();
      const hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
      const aprob = sols.filter((x) => x.estado === 'aprobada'), pend = sols.filter((x) => x.estado === 'pendiente');
      const jornadas = Object.fromEntries(todos.map((e) => [e.id, jornadaDe(e, chs, aprob)]));
      const lista = calcularAvisos(todos, jornadas, chs.filter((c) => new Date(c.ocurrido_en) >= hoy0), pend);
      pintarGlobo(pend.length);
      const llave = 'checa-avisos-' + claveDia(new Date());
      const vistos = new Set(JSON.parse(localStorage.getItem(llave) || '[]'));
      const nuevos = lista.filter((a) => !vistos.has(a.clave));
      if (Vigia.vistos && nuevos.length && 'Notification' in window && Notification.permission === 'granted') {
        nuevos.slice(0, 3).forEach((a) => { try { new Notification('Checa · ' + a.titulo, { icon: 'iconos/icono-192.png', tag: a.clave }); } catch { } });
      }
      Vigia.vistos = true;
      lista.forEach((a) => vistos.add(a.clave));
      localStorage.setItem(llave, JSON.stringify([...vistos]));
      if (vistaActual === 'hoy' && nuevos.length && document.visibilityState === 'visible' && !$('.modal-fondo')) vistaHoy();
    } catch { }
  },
  iniciar() { Vigia.revisar(); setInterval(Vigia.revisar, 2 * 60 * 1000); },
};

// ---------------------------------------------------------------------
// SOLICITUDES de los empleados
// ---------------------------------------------------------------------
async function vistaSolicitudes() {
  const v = $('#vista');
  const [sols, emps] = await Promise.all([Datos.solicitudes(), Datos.empleados()]);
  const nombre = (id) => emps.find((e) => e.id === id)?.nombre || 'Empleado dado de baja';
  const fc = (f) => { const d = new Date(f + 'T12:00'); return `${DIAS_CORTOS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
  const detalle = (x) => x.tipo === 'olvido' ? `${esc(NOMBRE_TIPO[x.tipo_checada])} del ${fc(x.fecha)} a las ${esc(String(x.hora).slice(0, 5))}`
    : `${fc(x.fecha)}${x.fecha_fin && x.fecha_fin !== x.fecha ? ' al ' + fc(x.fecha_fin) : ''}`;
  const pend = sols.filter((x) => x.estado === 'pendiente'), hechas = sols.filter((x) => x.estado !== 'pendiente').slice(0, 40);
  const fila = (x) => `<tr>
      <td><b>${esc(nombre(x.empleado_id))}</b><small class="suave" style="display:block">${new Date(x.creada_en).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</small></td>
      <td><span class="pildora ${x.tipo === 'olvido' ? '' : 'morado'}">${esc(NOMBRE_SOLICITUD[x.tipo])}</span><div style="margin-top:6px">${detalle(x)}</div>${x.motivo ? `<div class="suave" style="font-size:14px">“${esc(x.motivo)}”</div>` : ''}</td>
      <td style="text-align:right;white-space:nowrap">${x.estado === 'pendiente' ? `<button class="btn chico" data-ok="${x.id}">Aprobar</button> <button class="btn sec chico" data-no="${x.id}">Rechazar</button>`
        : `<span class="pildora ${x.estado === 'aprobada' ? 'verde' : 'rojo'}">${x.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'}</span>${x.respuesta ? `<div class="suave" style="font-size:13px;margin-top:4px">${esc(x.respuesta)}</div>` : ''}`}</td></tr>`;
  v.innerHTML = `<div class="cab"><div><h1>Solicitudes</h1><div class="suave">Olvidos de checada, permisos, vacaciones e incapacidades que piden desde la app</div></div></div>
    <div class="tabla">${pend.length ? `<table><thead><tr><th>Empleado</th><th>Pide</th><th></th></tr></thead><tbody>${pend.map(fila).join('')}</tbody></table>` : '<div class="vacio">No hay solicitudes pendientes. 🎉</div>'}</div>
    <p class="suave" style="font-size:14px;margin:12px 4px 0">Al aprobar un “olvidé checar” se agrega la checada como <b>corrección</b>: la original nunca se borra y queda quién la aprobó, como pide la ley.</p>
    ${hechas.length ? `<h2 class="seccion" style="margin:24px 4px 10px">Ya resueltas</h2><div class="tabla"><table><tbody>${hechas.map(fila).join('')}</tbody></table></div>` : ''}`;
  const resolver = async (id, aprobar) => {
    const x = sols.find((y) => y.id === id);
    const resp = aprobar ? '' : prompt(`¿Por qué rechazas la solicitud de ${nombre(x.empleado_id)}? (lo verá en su app)`, '');
    if (resp === null) return;
    try { await Datos.resolverSolicitud(id, aprobar, resp); aviso(aprobar ? 'Aprobada' : 'Rechazada'); vistaSolicitudes(); Vigia.revisar(); } catch (e) { aviso(e.message, 'error'); }
  };
  $$('[data-ok]', v).forEach((b) => b.onclick = () => resolver(b.dataset.ok, true));
  $$('[data-no]', v).forEach((b) => b.onclick = () => resolver(b.dataset.no, false));
  pintarGlobo(pend.length);
}

// ---------------------------------------------------------------------
// SUCURSALES
// ---------------------------------------------------------------------
async function vistaSucursales() {
  const v = $('#vista');
  const [cs, emps, ks] = await Promise.all([Datos.centros(), Datos.empleados(), Datos.kioscos()]);
  v.innerHTML = `<div class="cab"><div><h1>Sucursales</h1><div class="suave">Cada sucursal con sus empleados y su tableta. En “Hoy” puedes ver una sola.</div></div><button class="btn chico" id="b-suc">+ Agregar sucursal</button></div>
    <div class="tabla">${cs.length ? `<table><thead><tr><th>Sucursal</th><th>Empleados</th><th>Tabletas</th><th></th></tr></thead><tbody>${cs.map((c) => `<tr>
      <td><b>${esc(c.nombre)}</b>${c.domicilio ? `<small class="suave" style="display:block">${esc(c.domicilio)}</small>` : ''}</td>
      <td>${emps.filter((e) => e.centro_id === c.id).length}</td><td>${ks.filter((k) => k.centro_id === c.id).length}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn sec chico" data-ed="${c.id}">Editar</button></td></tr>`).join('')}</tbody></table>`
      : '<div class="vacio">Si tienes una sola sucursal no necesitas nada aquí. Si tienes varias, agrégalas y asígnales empleados y tabletas.</div>'}</div>
    ${cs.length ? `<p class="suave" style="font-size:14px;margin:12px 4px">Sin sucursal: ${emps.filter((e) => !e.centro_id).length} empleados y ${ks.filter((k) => !k.centro_id).length} tabletas. Asígnalos al editarlos.</p>` : ''}`;
  const form = (c = {}) => {
    const m = modal(`<h2>${c.id ? 'Editar sucursal' : 'Nueva sucursal'}</h2>
      <label class="etiqueta">Nombre</label><input class="campo" id="c-n" value="${esc(c.nombre || '')}" placeholder="Ej. Sucursal Centro">
      <label class="etiqueta">Domicilio (opcional)</label><input class="campo" id="c-d" value="${esc(c.domicilio || '')}">
      <div class="acciones"><button class="btn" id="c-ok">Guardar</button><button class="btn sec" data-cerrar>Cancelar</button></div>
      ${c.id ? '<div class="acciones"><button class="btn peligro chico" id="c-del">Quitar sucursal</button></div>' : ''}`);
    $('#c-ok', m).onclick = async () => {
      const n = $('#c-n', m).value.trim(); if (!n) return aviso('Escribe el nombre', 'error');
      try { await Datos.guardarCentro({ id: c.id, nombre: n, domicilio: $('#c-d', m).value.trim() }); m.remove(); vistaSucursales(); } catch (x) { aviso(x.message, 'error'); }
    };
    $('#c-del', m)?.addEventListener('click', async () => {
      try { await Datos.borrarCentro(c.id); m.remove(); if (filtroCentro === c.id) { filtroCentro = ''; localStorage.removeItem('checa-filtro-centro'); } vistaSucursales(); } catch (x) { aviso(x.message, 'error'); }
    });
  };
  $('#b-suc').onclick = () => form();
  $$('[data-ed]', v).forEach((b) => b.onclick = () => form(cs.find((c) => c.id === b.dataset.ed)));
}

// ---------------------------------------------------------------------
// EMPLEADOS
// ---------------------------------------------------------------------
async function vistaEmpleados() {
  const v = $('#vista');
  const [emps, cels, centros] = await Promise.all([Datos.empleados(), Datos.celulares(), Datos.centros()]);
  const fotos = await Datos.fotos(cels.map((c) => c.foto_path));
  const celDe = Object.fromEntries(cels.map((c) => [c.empleado_id, c]));
  v.innerHTML = `<div class="cab"><div><h1>Empleados</h1><div class="suave">${emps.length} activos · cada uno usa la app con su propio celular</div></div><button class="btn chico" id="b-nuevo">+ Agregar empleado</button></div>
    <div class="tabla">${emps.length ? `<table><thead><tr><th>Empleado</th><th class="oculto-movil">Horario</th><th>Celular</th><th></th></tr></thead><tbody>${emps.map((e) => {
      const c = celDe[e.id], f = c && fotos[c.foto_path];
      return `<tr>
        <td><div class="persona">${f ? `<img class="avatar" src="${esc(f)}" alt="">` : `<span class="avatar">${esc(iniciales(e.nombre))}</span>`}<div><b>${esc(e.nombre)}</b><small>#${esc(e.numero_checador)}${e.puesto ? ' · ' + esc(e.puesto) : ''}${e.modo_checada === 'casa' ? ' · <b style="color:#16A34A">Home office</b>' : e.modo_checada === 'ruta' ? ' · <b style="color:#2563EB">En ruta</b>' : ''}</small></div></div></td>
        <td class="oculto-movil">${resumenHorario(e)}${e.centro_id ? `<small class="suave" style="display:block">${esc(centros.find((c) => c.id === e.centro_id)?.nombre || '')}</small>` : ''}</td>
        <td>${c ? `<span class="pildora verde">Ligado</span><small class="suave" style="display:block;margin-top:4px">desde ${new Date(c.creado_en).toLocaleDateString('es-MX')}</small>` : '<span class="pildora gris">Sin celular</span>'}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn chico" data-inv="${e.id}">${c ? 'Nueva invitación' : 'Invitar'}</button> <button class="btn sec chico" data-edit="${e.id}">Editar</button></td></tr>`;
    }).join('')}</tbody></table>` : '<div class="vacio">Agrega a tu primer empleado para mandarle su invitación.</div>'}</div>
    <p class="suave" style="font-size:14px;margin-top:14px">Usa el mismo número que tiene en el checador K30: así sus checadas de huella y de celular salen juntas.</p>`;
  $('#b-nuevo').onclick = () => formEmpleado({}, null, centros);
  $$('[data-edit]', v).forEach((b) => b.onclick = () => formEmpleado(emps.find((e) => e.id === b.dataset.edit), celDe[b.dataset.edit], centros));
  $$('[data-inv]', v).forEach((b) => b.onclick = () => invitar(emps.find((e) => e.id === b.dataset.inv), !!celDe[b.dataset.inv]));
}

function resumenHorario(e) {
  const h = e.horario;
  if (!h || !Object.keys(h).length) return e.hora_entrada ? `Entra ${esc(String(e.hora_entrada).slice(0, 5))} <span class="suave">(±${e.tolerancia_min ?? 10} min)</span>` : '<span class="suave">Sin horario</span>';
  const grupos = [];
  [1, 2, 3, 4, 5, 6, 0].forEach((d) => {
    const t = h[d] ? `${h[d].e}–${h[d].s || '?'}` : null;
    const g = grupos[grupos.length - 1];
    if (g && g.t === t) g.dias.push(d); else grupos.push({ t, dias: [d] });
  });
  return grupos.filter((g) => g.t).map((g) => `${DIAS_CORTOS[g.dias[0]]}${g.dias.length > 1 ? '–' + DIAS_CORTOS[g.dias[g.dias.length - 1]] : ''} ${g.t}`).join('<br>') + ` <span class="suave">(±${e.tolerancia_min ?? 10})</span>`;
}

function formEmpleado(e = {}, cel, centros = []) {
  const he = e.hora_entrada ? String(e.hora_entrada).slice(0, 5) : null;
  const h0 = e.horario && Object.keys(e.horario).length ? e.horario
    : Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, he && d !== 0 ? { e: he, s: '' } : null]));
  const m = modal(`<h2>${e.id ? 'Editar empleado' : 'Agregar empleado'}</h2>
    <label class="etiqueta">Nombre completo</label><input class="campo" id="f-nombre" value="${esc(e.nombre || '')}">
    <div class="rejilla">
      <div><label class="etiqueta">Número de empleado</label><input class="campo" id="f-num" inputmode="numeric" value="${esc(e.numero_checador || '')}" placeholder="Igual que en el K30"></div>
      <div><label class="etiqueta">Puesto</label><input class="campo" id="f-puesto" value="${esc(e.puesto || '')}"></div>
      <div><label class="etiqueta">WhatsApp (10 dígitos)</label><input class="campo" id="f-tel" inputmode="tel" value="${esc(e.telefono || '')}" placeholder="Para avisarle si no llega"></div>
      <div><label class="etiqueta">Tolerancia (min)</label><input class="campo" id="f-tol" type="number" min="0" max="120" value="${esc(e.tolerancia_min ?? 10)}"></div>
    </div>
    ${centros.length ? `<label class="etiqueta">Sucursal</label><select class="campo" id="f-centro"><option value="">Sin sucursal</option>${centros.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select>` : ''}
    <label class="etiqueta">Horario por día <span style="font-weight:400">(si la salida es antes que la entrada, es turno de noche)</span></label>
    <div class="semana" id="f-semana">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="dia-h ${h0[d] ? '' : 'descansa'}" data-d="${d}">
      <label><input type="checkbox" ${h0[d] ? 'checked' : ''}> ${DIAS_CORTOS[d]}</label>
      <input class="campo" type="time" data-e value="${esc(h0[d]?.e || '')}"><input class="campo" type="time" data-s value="${esc(h0[d]?.s || '')}"></div>`).join('')}</div>
    <div class="acciones" style="margin-top:8px"><button class="btn sec chico" id="f-copiar">Copiar el lunes a los demás días marcados</button><button class="btn sec chico" id="f-sinh">Sin horario</button></div>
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
  if ($('#f-centro', m)) $('#f-centro', m).value = e.centro_id || '';
  $$('.dia-h', m).forEach((f) => { $('input[type=checkbox]', f).onchange = (x) => f.classList.toggle('descansa', !x.target.checked); });
  $('#f-copiar', m).onclick = () => {
    const lun = $('.dia-h[data-d="1"]', m);
    $$('.dia-h', m).forEach((f) => { if ($('input[type=checkbox]', f).checked) { $('[data-e]', f).value = $('[data-e]', lun).value; $('[data-s]', f).value = $('[data-s]', lun).value; } });
  };
  $('#f-sinh', m).onclick = () => $$('.dia-h', m).forEach((f) => { $('input[type=checkbox]', f).checked = false; f.classList.add('descansa'); });
  const leerHorario = () => {
    const h = {}; let alguno = false;
    for (const f of $$('.dia-h', m)) {
      const on = $('input[type=checkbox]', f).checked, en = $('[data-e]', f).value, sa = $('[data-s]', f).value;
      if (on && !en) throw new Error(`Falta la hora de entrada del ${DIAS[f.dataset.d]}`);
      h[f.dataset.d] = on ? { e: en, s: sa || null } : null; if (on) alguno = true;
    }
    return alguno ? h : null;
  };
  $('#f-ok', m).onclick = async () => {
    let horario; try { horario = leerHorario(); } catch (x) { return aviso(x.message, 'error'); }
    const tel = $('#f-tel', m).value.replace(/\D/g, '');
    if (tel && tel.length < 10) return aviso('El WhatsApp lleva 10 dígitos', 'error');
    const hoyT = horario ? (horario[1] || Object.values(horario).find(Boolean)) : null;
    const d = { modo_checada: $('#f-modo', m).value, borrar_casa: !!$('#f-casa', m)?.checked, id: e.id, nombre: $('#f-nombre', m).value.trim(), numero_checador: $('#f-num', m).value.trim(), puesto: $('#f-puesto', m).value.trim(), horario, hora_entrada: hoyT?.e || null, telefono: tel || null, centro_id: $('#f-centro', m)?.value || null, tolerancia_min: Number($('#f-tol', m).value) || 0 };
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

async function formTableta() {
  let pos = null;
  const centros = await Datos.centros();
  const m = modal(`<h2>Agregar tableta</h2>
    <label class="etiqueta">Nombre</label><input class="campo" id="t-nombre" value="Entrada principal">
    ${centros.length ? `<label class="etiqueta">Sucursal</label><select class="campo" id="t-centro"><option value="">Sin sucursal</option>${centros.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select>` : ''}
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
    const k = { nombre: $('#t-nombre', m).value.trim() || 'Entrada', lat: pos?.lat ?? null, lng: pos?.lng ?? null, radio_m: Number($('#t-radio', m).value) || 150, centro_id: $('#t-centro', m)?.value || null };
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
