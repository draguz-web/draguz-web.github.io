// Checa · código compartido por la app del empleado, la tablet de la entrada y el panel.
'use strict';

const CHECA_VERSION = '1.4.0';
const CFG = window.CHECA_CONFIG || {};
const MODO_DEMO = !(CFG.url && CFG.anonKey);

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function sha256Hex(texto) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
}
async function hmacHex(secreto, mensaje) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(mensaje)));
}
function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = hex(b); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const hora = (d) => new Date(d).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
const fechaLarga = (d) => { d = new Date(d); return `${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
const claveDia = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const duracion = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m`; };
const NOMBRE_TIPO = { entrada: 'Entrada', salida: 'Salida', inicio_descanso: 'Salida a comer', fin_descanso: 'Regreso de comer', entrada_extra: 'Entrada extra', salida_extra: 'Salida extra' };
const NOMBRE_SOLICITUD = { olvido: 'Olvidé checar', permiso: 'Permiso', vacaciones: 'Vacaciones', incapacidad: 'Incapacidad' };
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

// Horario del día: { e:'08:00', s:'17:00', noche:bool } · null = descansa · undefined = sin horario.
// horario = { "0".."6": {e,s} | null } (0 = domingo). Si no hay horario semanal, usa hora_entrada.
function turnoDe(emp, fecha = new Date()) {
  const h = emp?.horario;
  if (h && typeof h === 'object' && Object.keys(h).length) {
    const t = h[String(new Date(fecha).getDay())];
    if (!t || !t.e) return null;
    return { e: t.e, s: t.s || null, noche: !!(t.s && t.s < t.e) };
  }
  if (emp?.hora_entrada) return { e: String(emp.hora_entrada).slice(0, 5), s: null, noche: false };
  return undefined;
}
const enFecha = (dia, hhmm, sumaDias = 0) => { const d = new Date(dia); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + sumaDias); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m); return d; };
const esEntrada = (t) => ['entrada', 'fin_descanso', 'entrada_extra'].includes(t);

function aviso(texto, tipo = '') {
  let t = $('#aviso');
  if (!t) { t = document.createElement('div'); t.id = 'aviso'; document.body.appendChild(t); }
  t.textContent = texto; t.className = 'aviso visible ' + tipo;
  clearTimeout(aviso._t); aviso._t = setTimeout(() => t.classList.remove('visible'), 3500);
}

// ---------------------------------------------------------------------
// QR que cambia solo (igual que supabase/functions/_shared/qr.ts)
// ---------------------------------------------------------------------
const QR_VENTANA_S = 20;
const QR_VENTANAS_ACEPTADAS = 3;
const ventanaQr = (ms = Date.now()) => Math.floor(ms / 1000 / QR_VENTANA_S);
async function firmaQr(secreto, dispositivo, ventana) {
  return (await hmacHex(secreto, `${dispositivo.replace(/-/g, '').toLowerCase()}.${ventana}`)).slice(0, 16);
}
function leerQr(texto) {
  const m = /(?:^|[?&]q=)C1\.([0-9a-f]{32})\.(\d{1,12})\.([0-9a-f]{16})(?:$|&|#)/i.exec(String(texto || '').trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return { texto: `C1.${h}.${m[2]}.${m[3].toLowerCase()}`, dispositivo: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, ventana: Number(m[2]), firma: m[3].toLowerCase() };
}
const baseApp = () => location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

function distanciaM(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// ---------------------------------------------------------------------
// Modo demostración: "servidor" falso que vive en este navegador
// ---------------------------------------------------------------------
const DEMO_KIOSCO = { id: '00000000-0000-4000-8000-00000000c0de', secreto: 'demo-checa-no-usar-en-produccion', nombre: 'Entrada principal' };
const DEMO_LLAVE = 'checa-demo-v1';

const Demo = {
  leer() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DEMO_LLAVE)); } catch { }
    if (!d) {
      d = {
        empresa: 'Mi Empresa (demostración)',
        empleados: [
          { id: uuid(), nombre: 'Ana López', numero_checador: '7', puesto: 'Cajera', hora_entrada: '08:00', tolerancia_min: 10, activo: true },
          { id: uuid(), nombre: 'Luis Martínez', numero_checador: '12', puesto: 'Almacén', hora_entrada: '09:00', tolerancia_min: 10, activo: true },
        ],
        invitaciones: {}, celulares: [], checadas: [],
        kioscos: [{ id: DEMO_KIOSCO.id, nombre: DEMO_KIOSCO.nombre, lat: null, lng: null, radio_m: 150, activo: true }],
      };
      Demo.guardar(d);
    }
    return d;
  },
  guardar(d) {
    d.checadas = d.checadas.slice(-150);
    try { localStorage.setItem(DEMO_LLAVE, JSON.stringify(d)); }
    catch { d.checadas.forEach((c, i) => { if (i < d.checadas.length - 20) c.foto = null; }); localStorage.setItem(DEMO_LLAVE, JSON.stringify(d)); }
  },
  async validar(d, p) {
    const sha = await sha256Hex(String(p.token || ''));
    const c = d.celulares.find((x) => x.token_sha === sha && x.activo);
    if (!c) throw new Error('Este celular ya no está activo. Pide una invitación nueva.');
    if (c.pin !== await sha256Hex('pin:' + p.pin)) throw new Error('PIN incorrecto');
    const e = d.empleados.find((x) => x.id === c.empleado_id);
    return { c, e };
  },
  async api(accion, p) {
    await pausa(250);
    const d = Demo.leer();
    switch (accion) {
      case 'invitacion': {
        const inv = d.invitaciones[String(p.codigo).toUpperCase()];
        if (!inv) throw new Error('Esta invitación ya se usó o venció. Pide una nueva a tu encargado.');
        return { empresa: d.empresa, empleado: d.empleados.find((e) => e.id === inv).nombre, pedir_selfie: d.pedir_selfie !== false };
      }
      case 'registrar': {
        const codigo = String(p.codigo).toUpperCase();
        let empId = d.invitaciones[codigo];
        if (codigo === 'DEMO') {
          let e = d.empleados.find((x) => x.demo);
          if (!e) { e = { id: uuid(), nombre: p.nombre || 'Yo (demostración)', numero_checador: '99', puesto: 'Prueba', hora_entrada: null, tolerancia_min: 10, activo: true, demo: true }; d.empleados.push(e); }
          empId = e.id;
        }
        if (!empId) throw new Error('Esta invitación ya se usó o venció.');
        delete d.invitaciones[codigo];
        const token = hex(crypto.getRandomValues(new Uint8Array(32)));
        d.celulares.forEach((c) => { if (c.empleado_id === empId) c.activo = false; });
        d.celulares.push({ id: uuid(), empleado_id: empId, token_sha: await sha256Hex(token), pin: await sha256Hex('pin:' + p.pin), foto: p.foto_chica || null, equipo: p.equipo, activo: true, creado_en: new Date().toISOString() });
        Demo.guardar(d);
        const e = d.empleados.find((x) => x.id === empId);
        return { token, empresa: d.empresa, empleado: e.nombre, numero: e.numero_checador };
      }
      case 'entrar': {
        const { e } = await Demo.validar(d, p);
        const ult = d.checadas.filter((c) => c.empleado_id === e.id).sort((a, b) => b.ocurrido_en.localeCompare(a.ocurrido_en))[0];
        return { empresa: d.empresa, empleado: e.nombre, numero: e.numero_checador, puesto: e.puesto, hora_entrada: e.hora_entrada, horario: e.horario || null, pedir_selfie: d.pedir_selfie !== false, modo: e.modo_checada || 'qr', ultima: ult ? { tipo: ult.tipo, ocurrido_en: ult.ocurrido_en } : null };
      }
      case 'checar': {
        const { c, e } = await Demo.validar(d, p);
        const remoto = (e.modo_checada || 'qr') !== 'qr' && !p.qr;
        const conGps = Number.isFinite(p.lat) && Number.isFinite(p.lng);
        let k = { id: 'remoto', nombre: e.modo_checada === 'casa' ? 'Home office' : 'En ruta' }, dist = null, fuera = false;
        if (remoto) {
          if (!p.foto) throw new Error('Falta la selfie');
          if (!conGps) throw new Error('Activa la ubicación de tu celular para checar desde fuera.');
          if (e.modo_checada === 'casa') {
            if (e.casa_lat == null) { e.casa_lat = p.lat; e.casa_lng = p.lng; dist = 0; }
            else { dist = Math.round(distanciaM(p.lat, p.lng, e.casa_lat, e.casa_lng)); fuera = dist - Math.min(p.precision || 0, 200) > 200; }
          }
        } else {
          const q = leerQr(p.qr);
          if (!q) throw new Error('Ese código no es de la entrada');
          k = d.kioscos.find((x) => x.id === q.dispositivo && x.activo);
          if (!k || q.dispositivo !== DEMO_KIOSCO.id) throw new Error('Este QR no es de tu empresa');
          if (await firmaQr(DEMO_KIOSCO.secreto, q.dispositivo, q.ventana) !== q.firma) throw new Error('QR no válido');
          const actual = ventanaQr();
          if (q.ventana > actual + 1 || q.ventana <= actual - QR_VENTANAS_ACEPTADAS) throw new Error('El QR ya cambió. Escanéalo otra vez en la pantalla.');
          if (!p.foto && d.pedir_selfie !== false) throw new Error('Falta la selfie');
          dist = conGps && k.lat != null ? Math.round(distanciaM(p.lat, p.lng, k.lat, k.lng)) : null;
          fuera = dist != null && dist - Math.min(p.precision || 0, 200) > k.radio_m;
        }
        const ahora = new Date();
        const previa = d.checadas.filter((x) => x.empleado_id === e.id && ahora - new Date(x.ocurrido_en) < 16 * 3600e3)
          .sort((a, b) => b.ocurrido_en.localeCompare(a.ocurrido_en))[0];
        const tipo = [0, 1, 2, 3].includes(p.estado) ? ['entrada', 'salida', 'inicio_descanso', 'fin_descanso'][p.estado] : (previa && esEntrada(previa.tipo) ? 'salida' : 'entrada');
        d.checadas.push({ id: uuid(), empleado_id: e.id, numero_checador: e.numero_checador, tipo, ocurrido_en: ahora.toISOString(), origen: 'celular', metodo: 'qr', dispositivo_id: k.id, foto: p.foto_chica || null, crudo: { lat: conGps ? p.lat : null, lng: conGps ? p.lng : null, precision: p.precision ?? null, distancia_m: dist, fuera_de_zona: fuera, sin_gps: !conGps, revisar: !conGps || fuera, celular: c.id, modo: remoto ? e.modo_checada : 'qr' } });
        Demo.guardar(d);
        return { tipo, hora: hora(ahora), empleado: e.nombre, nueva: true, distancia_m: dist, fuera_de_zona: fuera, sin_gps: !conGps, lugar: k.nombre, modo: remoto ? e.modo_checada : 'qr' };
      }
      case 'historial': {
        const { e } = await Demo.validar(d, p);
        return { checadas: [...d.checadas, ...(d.ajustes || [])].filter((c) => c.empleado_id === e.id).sort((a, b) => b.ocurrido_en.localeCompare(a.ocurrido_en)).map((c) => ({ id: c.id, tipo: c.tipo, ocurrido_en: c.ocurrido_en, origen: c.origen, revisar: !!c.crudo?.revisar })) };
      }
      case 'solicitar': {
        const { e } = await Demo.validar(d, p);
        if (!NOMBRE_SOLICITUD[p.tipo] || !/^\d{4}-\d{2}-\d{2}$/.test(p.fecha || '')) throw new Error('Datos incompletos');
        if (p.fecha_fin && p.fecha_fin < p.fecha) throw new Error('Revisa las fechas');
        if (p.tipo === 'olvido' && (!p.hora || !p.tipo_checada)) throw new Error('Indica la hora y qué olvidaste checar');
        (d.solicitudes ||= []).push({ id: uuid(), empleado_id: e.id, tipo: p.tipo, fecha: p.fecha, fecha_fin: p.tipo === 'olvido' ? null : (p.fecha_fin || null), hora: p.tipo === 'olvido' ? p.hora : null, tipo_checada: p.tipo === 'olvido' ? p.tipo_checada : null, motivo: String(p.motivo || '').slice(0, 500), estado: 'pendiente', respuesta: null, creada_en: new Date().toISOString() });
        Demo.guardar(d);
        return { ok: true };
      }
      case 'mis_solicitudes': {
        const { e } = await Demo.validar(d, p);
        return { solicitudes: (d.solicitudes || []).filter((x) => x.empleado_id === e.id).sort((a, b) => b.creada_en.localeCompare(a.creada_en)).slice(0, 30) };
      }
      case 'kiosco':
        return { empresa: d.empresa, nombre: DEMO_KIOSCO.nombre, ahora: Date.now() };
    }
    throw new Error('Acción desconocida');
  },
};

// Llama a la API (servidor real o demostración). Lanza Error con un mensaje para el usuario.
async function api(accion, datos = {}) {
  if (MODO_DEMO) return Demo.api(accion, datos);
  let r;
  try {
    r = await fetch(`${CFG.url.replace(/\/$/, '')}/functions/v1/app-checador`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CFG.anonKey, Authorization: `Bearer ${CFG.anonKey}` },
      body: JSON.stringify({ accion, version: CHECA_VERSION, ...datos }),
    });
  } catch {
    const e = new Error('Sin conexión. Revisa tus datos o el Wi-Fi.'); e.sinRed = true; throw e;
  }
  let j = {};
  try { j = await r.json(); } catch { }
  if (!r.ok) { const e = new Error(j.error || `Error ${r.status}`); e.status = r.status; throw e; }
  return j;
}

// ---------------------------------------------------------------------
// Actualización automática: el service worker baja la versión nueva en cuanto
// hay internet y la app se recarga sola cuando no estás a medio checar.
// ---------------------------------------------------------------------
const Actualizador = {
  ocupado: false,          // true mientras se escanea o se toma la selfie
  pendiente: false,
  iniciar() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    const hayControl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      const revisar = () => reg.update().catch(() => { });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
      setInterval(revisar, 30 * 60 * 1000);
    }).catch(() => { });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hayControl) return;           // primera instalación: no hace falta recargar
      Actualizador.pendiente = true;
      Actualizador.intentar();
    });
  },
  intentar() {
    if (Actualizador.pendiente && !Actualizador.ocupado) { Actualizador.pendiente = false; location.reload(); }
  },
  libre() { Actualizador.ocupado = false; setTimeout(Actualizador.intentar, 1500); },
};
