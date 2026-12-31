// Checa · app del empleado
'use strict';

const LLAVE_CEL = 'checa-celular-v1';
let cel = null;            // { token, empresa, empleado, numero }
let pin = null;            // PIN de esta sesión (sólo en memoria / sessionStorage)
let perfil = null;         // respuesta de "entrar"
let historial = [];
let qrPendiente = null;    // QR que llegó por la URL (cámara normal del celular)
let instalar = null;
const ICONO_COMIDA = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 21V3c-2 1-3.5 3.5-3.5 7 0 1.5 1 2.5 3.5 2.5"/></svg>';
let accionPrincipal = 0, ultimoEstado = 0;  // 0 entrada, 1 salida, 2 sale a comer, 3 regresa de comer

// ---------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------
function mostrar(id) {
  $$('.pantalla').forEach((p) => { p.hidden = p.id !== id; });
  window.scrollTo(0, 0);
}
function cargando(txt) { $('#cargando').hidden = !txt; if (txt) $('#cargando-txt').textContent = txt; }

function iniciar() {
  Actualizador.iniciar();
  $('#banda-demo').hidden = !MODO_DEMO;
  $('#caja-demo').hidden = !MODO_DEMO;
  $('#m-version').textContent = `Versión ${CHECA_VERSION}. Cuando hay una nueva se instala sola.`;
  if (window.Capacitor?.isNativePlatform?.()) $('#m-instalar').closest('.fila').hidden = true;
  else if (/iPhone|iPad|iPod/.test(navigator.userAgent)) $('#m-instalar').textContent = 'En Safari toca Compartir (el cuadro con flecha) y luego "Agregar a inicio".';
  else if (/Android/.test(navigator.userAgent)) { $('#m-instalar').textContent = 'Descarga la app para Android o agrégala a tu pantalla de inicio.'; $('#b-apk').hidden = false; }

  const u = new URL(location.href);
  const inv = u.searchParams.get('inv');
  const q = u.searchParams.get('q');
  if (inv || q) history.replaceState(null, '', u.pathname);
  if (q && leerQr('q=' + q)) qrPendiente = leerQr('q=' + q).texto;

  try { cel = JSON.parse(localStorage.getItem(LLAVE_CEL)); } catch { cel = null; }
  pin = sessionStorage.getItem('checa-pin');

  if (inv && (!cel || confirm('Este celular ya tiene una cuenta. ¿Cambiarla por la de esta invitación?'))) {
    return abrirInvitacion(inv);
  }
  if (!cel) return mostrar('p-bienvenida');
  if (pin) return entrar(pin, true);
  pedirPin();
}

// ---------------------------------------------------------------------
// Teclado de PIN reutilizable
// ---------------------------------------------------------------------
function teclado(cont, puntos, alCompletar) {
  let valor = '';
  const dibujar = () => $$('i', puntos).forEach((p, i) => p.classList.toggle('lleno', i < valor.length));
  cont.innerHTML = '';
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].forEach((k) => {
    const b = document.createElement('button');
    b.textContent = k;
    if (!k) b.className = 'vacio';
    if (k === '⌫') b.className = 'borrar';
    b.onclick = () => {
      if (!k) return;
      if (navigator.vibrate) navigator.vibrate(10);
      if (k === '⌫') valor = valor.slice(0, -1);
      else if (valor.length < 4) valor += k;
      dibujar();
      if (valor.length === 4) { const v = valor; setTimeout(() => alCompletar(v), 120); }
    };
    cont.appendChild(b);
  });
  dibujar();
  return {
    limpiar(error) {
      valor = ''; dibujar();
      if (error) { puntos.classList.add('error'); setTimeout(() => puntos.classList.remove('error'), 400); }
    },
  };
}

// ---------------------------------------------------------------------
// Invitación y registro
// ---------------------------------------------------------------------
function codigoDe(texto) {
  const t = String(texto || '').trim();
  const m = /[?&]inv=([A-Za-z0-9]{12})/.exec(t) || /^([A-Za-z0-9]{12})$/.exec(t);
  return m ? m[1].toUpperCase() : null;
}

async function abrirInvitacion(codigo, nombreDemo) {
  cargando('Revisando invitación…');
  try {
    const info = codigo === 'DEMO' ? { empleado: nombreDemo, empresa: Demo.leer().empresa, pedir_selfie: Demo.leer().pedir_selfie !== false } : await api('invitacion', { codigo });
    cargando();
    registro(codigo, info, nombreDemo);
  } catch (e) {
    cargando();
    mostrar('p-bienvenida');
    aviso(e.message, 'error');
  }
}

function registro(codigo, info, nombreDemo) {
  mostrar('p-registro');
  $('#reg-paso-1').hidden = false; $('#reg-paso-2').hidden = true;
  $('#reg-hola').textContent = `Hola, ${String(info.empleado || '').split(' ')[0]}`;
  $('#reg-empresa').textContent = `Vas a registrar tu celular para checar en ${info.empresa}.`;
  const conSelfie = info.pedir_selfie !== false;
  $('#b-reg-selfie').textContent = conSelfie ? 'Tomar selfie' : 'Continuar';
  $('#reg-selfie-fila').hidden = !conSelfie;
  $('#b-reg-selfie').onclick = async () => {
    let foto = { grande: null, chica: null };
    if (conSelfie) {
      try { foto = await tomarSelfie('Selfie de registro', 'Mira a la cámara, con buena luz'); }
      catch (e) { if (e.message !== 'cancelado') aviso(e.message, 'error'); return; }
    }
    $('#reg-foto').src = foto.chica || 'iconos/icono.svg';
    $('#reg-paso-1').hidden = true; $('#reg-paso-2').hidden = false;
    let primero = null;
    const t = teclado($('#reg-teclado'), $('#reg-puntos'), async (v) => {
      if (!primero) {
        if (/^(\d)\1{3}$/.test(v) || v === '1234') { aviso('Ese PIN es muy fácil. Elige otro.', 'error'); t.limpiar(true); return; }
        primero = v; t.limpiar();
        $('#reg-pin-titulo').textContent = 'Repite tu PIN'; $('#reg-pin-sub').textContent = 'Para confirmar';
        return;
      }
      if (v !== primero) {
        primero = null; t.limpiar(true);
        $('#reg-pin-titulo').textContent = 'No coincide, crea tu PIN otra vez'; $('#reg-pin-sub').textContent = '4 números que sólo tú sepas';
        return;
      }
      cargando('Registrando tu celular…');
      try {
        const r = await api('registrar', { codigo, pin: v, foto: foto.grande, foto_chica: foto.chica, equipo: navigator.userAgent, nombre: nombreDemo });
        cel = { token: r.token, empresa: r.empresa, empleado: r.empleado, numero: r.numero };
        localStorage.setItem(LLAVE_CEL, JSON.stringify(cel));
        cargando();
        await entrar(v);
        aviso('¡Listo! Ya puedes checar con este celular.');
      } catch (e) {
        cargando(); aviso(e.message, 'error');
        primero = null; t.limpiar(true);
        $('#reg-pin-titulo').textContent = 'Crea tu PIN';
      }
    });
  };
}

// ---------------------------------------------------------------------
// Entrar con PIN
// ---------------------------------------------------------------------
let tecladoPin;
function pedirPin() {
  mostrar('p-pin');
  $('#pin-hola').textContent = `Hola, ${String(cel.empleado || '').split(' ')[0]}`;
  $('#pin-empresa').textContent = `${cel.empresa} · escribe tu PIN`;
  tecladoPin = teclado($('#pin-teclado'), $('#pin-puntos'), (v) => entrar(v));
}

async function entrar(v, silencioso) {
  if (!silencioso) cargando('Entrando…');
  try {
    perfil = await api('entrar', { token: cel.token, pin: v });
    pin = v; sessionStorage.setItem('checa-pin', v);
    cel.empresa = perfil.empresa; cel.empleado = perfil.empleado;
    localStorage.setItem(LLAVE_CEL, JSON.stringify(cel));
    cargando();
    mostrar('p-app');
    pintarInicio();
    cargarHistorial();
    if (qrPendiente) { const q = qrPendiente; qrPendiente = null; checar(q, accionPrincipal); }
  } catch (e) {
    cargando();
    sessionStorage.removeItem('checa-pin'); pin = null;
    if (e.sinRed && perfil) { mostrar('p-app'); pintarInicio(); return; }
    if (e.status === 401 && /activo/.test(e.message)) {
      localStorage.removeItem(LLAVE_CEL); cel = null; mostrar('p-bienvenida'); aviso(e.message, 'error'); return;
    }
    if ($('#p-pin').hidden) pedirPin();
    tecladoPin?.limpiar(true);
    aviso(e.message, 'error');
  }
}

// Al volver después de 5 minutos fuera, pide el PIN otra vez
let ocultoDesde = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { ocultoDesde = Date.now(); return; }
  if (cel && pin && ocultoDesde && Date.now() - ocultoDesde > 5 * 60 * 1000 && !Actualizador.ocupado) {
    pin = null; sessionStorage.removeItem('checa-pin'); pedirPin();
  } else if (cel && pin && !$('#p-app').hidden) { cargarHistorial(); }
});

// ---------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------
function checadasDeHoy() {
  const hoy = claveDia(new Date());
  return historial.filter((c) => claveDia(c.ocurrido_en) === hoy).sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
}
function trabajadoHoy(lista) {
  let total = 0, desde = null;
  for (const c of lista) {
    if (esEntrada(c.tipo)) { if (desde == null) desde = new Date(c.ocurrido_en); }
    else if (desde != null) { total += new Date(c.ocurrido_en) - desde; desde = null; }
  }
  return { total, desde };
}

function pintarInicio() {
  const nombre = String(perfil?.empleado || cel.empleado || '').split(' ')[0];
  $('#a-empresa').textContent = perfil?.empresa || cel.empresa;
  $('#a-hola').textContent = `Hola, ${nombre}`;
  $('#a-fecha').textContent = fechaLarga(new Date());
  const ult = perfil?.ultima;
  const reciente = ult && Date.now() - new Date(ult.ocurrido_en) < 16 * 3600e3;
  const enComida = reciente && ult.tipo === 'inicio_descanso';
  const adentro = reciente && esEntrada(ult.tipo);
  $('#a-estado').className = 'estado' + (adentro ? ' adentro' : enComida ? ' comida' : '');
  $('#a-estado').textContent = enComida ? `En comida desde las ${hora(ult.ocurrido_en)}`
    : adentro ? `Adentro desde las ${hora(ult.ocurrido_en)}`
    : (ult ? `Fuera · última salida ${hora(ult.ocurrido_en)}` : 'Aún no checas hoy');
  // Botón principal y secundario según dónde estás
  const acciones = enComida ? [[3, 'Regresar de comer', 'comida'], [1, 'Registrar salida (ya no regreso)']]
    : adentro ? [[1, 'Registrar salida', 'salida'], [2, 'Salir a comer']]
    : [[0, 'Registrar entrada', '']];
  accionPrincipal = acciones[0][0];
  const remoto = perfil?.modo && perfil.modo !== 'qr';
  $('#b-checar-sub').textContent = remoto ? (perfil.modo === 'casa' ? 'Home office · con selfie y ubicación' : 'En ruta · con selfie y ubicación') : 'Escanea el QR de la pantalla de la entrada';
  $('#b-checar').className = 'boton-checar ' + acciones[0][2];
  $('#b-checar-txt').textContent = acciones[0][1];
  $('#b-checar-2').hidden = !acciones[1];
  if (acciones[1]) { $('#b-checar-2').innerHTML = (acciones[1][0] === 2 ? ICONO_COMIDA : '') + esc(acciones[1][1]); $('#b-checar-2').onclick = () => checar(null, acciones[1][0]); }

  const hoy = checadasDeHoy();
  $('#a-hoy').innerHTML = `<h2 class="seccion" style="margin:0 0 12px">Hoy</h2>` + (hoy.length
    ? hoy.map((c) => `<div class="fila"><div class="ic ${c.tipo.includes('descanso') ? 'morado' : esEntrada(c.tipo) ? 'verde' : 'naranja'}">${c.tipo.includes('descanso') ? ICONO_COMIDA : esEntrada(c.tipo) ? '↘' : '↗'}</div>
        <div class="txt"><b>${esc(NOMBRE_TIPO[c.tipo] || c.tipo)}</b><small>${c.revisar ? 'En revisión por ubicación' : perfil?.pedir_selfie === false ? 'Con QR' : 'Con QR y selfie'}</small></div>
        <div class="der">${hora(c.ocurrido_en)}</div></div>`).join('')
    : `<p class="suave" style="margin:0">Todavía no hay checadas hoy.</p>`);

  const he = perfil?.hora_entrada;
  $('#a-turno').innerHTML = `<div class="fila"><div class="ic">📅</div><div class="txt"><b>Turno</b><small>${he ? `Entrada a las ${esc(String(he).slice(0, 5))}` : 'Sin horario asignado'}</small></div></div>`;
  relojTick();
}

function relojTick() {
  const hoy = checadasDeHoy();
  const { total, desde } = trabajadoHoy(hoy);
  const ms = total + (desde ? Date.now() - desde : 0);
  if (desde) {
    const s = Math.floor(ms / 1000);
    $('#a-reloj').textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
    $('#a-reloj').title = 'Tiempo trabajado hoy';
  } else {
    $('#a-reloj').textContent = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
}
setInterval(() => { if (perfil && !$('#p-app').hidden) relojTick(); }, 1000);

async function cargarHistorial() {
  try {
    const r = await api('historial', { token: cel.token, pin, dias: 31 });
    historial = r.checadas || [];
    if (historial[0]) perfil.ultima = { tipo: historial[0].tipo, ocurrido_en: historial[0].ocurrido_en };
    pintarInicio(); pintarHistorial();
  } catch { }
}

function pintarHistorial() {
  const dias = {};
  historial.forEach((c) => { (dias[claveDia(c.ocurrido_en)] ||= []).push(c); });
  const claves = Object.keys(dias).sort().reverse();
  $('#h-lista').innerHTML = claves.length ? claves.map((k) => {
    const l = dias[k].sort((a, b) => a.ocurrido_en.localeCompare(b.ocurrido_en));
    const { total, desde } = trabajadoHoy(l);
    const t = total + (desde && k === claveDia(new Date()) ? Date.now() - desde : 0);
    return `<div class="dia"><div class="dia-cab"><b>${fechaLarga(l[0].ocurrido_en)}</b><span class="suave">${t ? duracion(t) : ''}</span></div>
      <div class="marcas">${l.map((c) => `<span class="marca ${c.tipo.includes('descanso') ? 'com' : esEntrada(c.tipo) ? '' : 'sal'} ${c.revisar ? 'rev' : ''}">${esc(NOMBRE_TIPO[c.tipo] || c.tipo)} ${hora(c.ocurrido_en)}</span>`).join('')}</div></div>`;
  }).join('') : `<div class="tarjeta suave">Aún no tienes checadas.</div>`;
}

function pintarMas() {
  $('#m-datos').innerHTML = `
    <div class="fila"><div class="ic">👤</div><div class="txt"><b>${esc(perfil?.empleado || cel.empleado)}</b><small>${esc(perfil?.puesto || 'Empleado')}</small></div></div>
    <div class="fila"><div class="ic">🏢</div><div class="txt"><b>${esc(perfil?.empresa || cel.empresa)}</b><small>Número de empleado: ${esc(perfil?.numero || cel.numero || '—')}</small></div></div>`;
}

$$('.barra button').forEach((b) => b.onclick = () => {
  $$('.barra button').forEach((x) => x.classList.toggle('activo', x === b));
  ['inicio', 'historial', 'mas'].forEach((t) => { $('#tab-' + t).hidden = t !== b.dataset.tab; });
  if (b.dataset.tab === 'historial') pintarHistorial();
  if (b.dataset.tab === 'mas') pintarMas();
  window.scrollTo(0, 0);
});

// ---------------------------------------------------------------------
// Cámara: QR y selfie
// ---------------------------------------------------------------------
let flujo = null, cancelarCam = null;
async function abrirCamara(modo) {
  const cam = $('#camara');
  cam.hidden = false; cam.classList.toggle('selfie', modo === 'selfie');
  $('#cam-marco').className = modo === 'selfie' ? 'marco-cara' : 'marco-qr';
  $('#cam-marco').innerHTML = modo === 'selfie' ? '<div class="cuenta" id="cuenta"></div>' : '<div class="linea"></div>';
  try {
    flujo = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: modo === 'selfie' ? { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }
                               : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    cerrarCamara();
    throw new Error(e && e.name === 'NotAllowedError'
      ? 'Necesitas dar permiso de cámara. Revisa los permisos del navegador para este sitio.'
      : 'No se pudo abrir la cámara.');
  }
  const v = $('#video'); v.srcObject = flujo;
  await v.play().catch(() => { });
  await new Promise((r) => (v.videoWidth ? r() : v.addEventListener('loadedmetadata', r, { once: true })));
  return v;
}
function cerrarCamara() {
  if (flujo) flujo.getTracks().forEach((t) => t.stop());
  flujo = null; $('#video').srcObject = null; $('#camara').hidden = true;
}
$('#b-cam-cancelar').onclick = () => { cerrarCamara(); cancelarCam && cancelarCam(); };

// Lee QR con BarcodeDetector (Android) o jsQR (iPhone y demás). acepta(texto) decide si sirve.
async function escanear(titulo, sub, acepta) {
  $('#cam-titulo').textContent = titulo; $('#cam-sub').textContent = sub;
  const v = await abrirCamara('qr');
  return new Promise((resolve, reject) => {
    let vivo = true, ultimoAviso = 0;
    cancelarCam = () => { vivo = false; reject(new Error('cancelado')); };
    const lienzo = $('#lienzo'), ctx = lienzo.getContext('2d', { willReadFrequently: true });
    let detector = null;
    if ('BarcodeDetector' in window) { try { detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch { } }
    const ciclo = async () => {
      if (!vivo || !flujo) return;
      let texto = null;
      try {
        if (detector) {
          const r = await detector.detect(v); texto = r[0]?.rawValue || null;
        } else if (window.jsQR) {
          const lado = Math.min(v.videoWidth, v.videoHeight), escala = Math.min(1, 640 / lado);
          const w = Math.round(lado * escala);
          lienzo.width = w; lienzo.height = w;
          ctx.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, w, w);
          const img = ctx.getImageData(0, 0, w, w);
          texto = window.jsQR(img.data, w, w, { inversionAttempts: 'dontInvert' })?.data || null;
        }
      } catch { }
      if (texto) {
        const ok = acepta(texto);
        if (ok) {
          vivo = false; cancelarCam = null;
          if (navigator.vibrate) navigator.vibrate(60);
          cerrarCamara(); resolve(ok); return;
        }
        if (Date.now() - ultimoAviso > 2500) { ultimoAviso = Date.now(); aviso('Ese QR no es el de la entrada'); }
      }
      setTimeout(ciclo, detector ? 120 : 180);
    };
    ciclo();
  });
}

// Selfie con cuenta regresiva. Regresa { grande: base64 JPEG ~640px, chica: dataURL ~200px }
async function tomarSelfie(titulo, sub) {
  $('#cam-titulo').textContent = titulo; $('#cam-sub').textContent = sub;
  const v = await abrirCamara('selfie');
  return new Promise((resolve, reject) => {
    let vivo = true;
    cancelarCam = () => { vivo = false; reject(new Error('cancelado')); };
    let n = 3;
    const paso = () => {
      if (!vivo) return;
      if (n > 0) { $('#cuenta').textContent = n--; setTimeout(paso, 800); return; }
      $('#cuenta').textContent = '';
      const capturar = (ancho, calidad) => {
        const lado = Math.min(v.videoWidth, v.videoHeight * 0.75);
        const alto = lado / 0.75;
        const c = document.createElement('canvas'); c.width = ancho; c.height = Math.round(ancho / 0.75);
        const x = c.getContext('2d');
        x.translate(c.width, 0); x.scale(-1, 1);   // igual que se ve en pantalla
        x.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - alto) / 2, lado, alto, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', calidad);
      };
      const grande = capturar(600, 0.78), chica = capturar(180, 0.6);
      $('#destello').classList.add('on'); setTimeout(() => $('#destello').classList.remove('on'), 60);
      vivo = false; cancelarCam = null; cerrarCamara();
      resolve({ grande: grande.split(',')[1], chica });
    };
    paso();
  });
}

function ubicacion() {
  return new Promise((r) => {
    if (!navigator.geolocation) return r(null);
    navigator.geolocation.getCurrentPosition(
      (p) => r({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      () => r(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
  });
}

// ---------------------------------------------------------------------
// Checar
// ---------------------------------------------------------------------
async function checar(qrYa, estado = accionPrincipal) {
  ultimoEstado = estado;
  Actualizador.ocupado = true;
  const gps = ubicacion();
  try {
    const remoto = perfil?.modo && perfil.modo !== 'qr' && !qrYa;
    const qr = remoto ? null : (qrYa || await escanear('Escanea el QR', 'Apunta a la pantalla de la entrada', (t) => leerQr(t)?.texto));
    const foto = perfil?.pedir_selfie === false && !remoto ? { grande: null, chica: null } : await tomarSelfie(remoto ? 'Tómate una selfie' : 'Ahora una selfie', 'Mira a la cámara');
    cargando('Registrando…');
    const pos = await Promise.race([gps, pausa(8000).then(() => null)]);
    const r = await api('checar', { token: cel.token, pin, qr, estado, foto: foto.grande, foto_chica: foto.chica, lat: pos?.lat, lng: pos?.lng, precision: pos?.precision });
    cargando();
    resultado(r);
    cargarHistorial();
  } catch (e) {
    cargando(); cerrarCamara();
    if (e.message !== 'cancelado') error(e);
  } finally {
    Actualizador.libre();
  }
}
$('#b-checar').onclick = () => checar(null, accionPrincipal);

function resultado(r) {
  const salida = !esEntrada(r.tipo);
  const el = $('#resultado'); el.hidden = false;
  el.className = 'resultado' + (r.tipo.includes('descanso') ? ' comida' : salida ? ' salida' : '');
  $('#r-icono').innerHTML = '<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  $('#r-titulo').textContent = r.tipo === 'inicio_descanso' ? '¡Buen provecho!' : r.tipo === 'fin_descanso' ? 'Regreso de comer registrado' : `${NOMBRE_TIPO[r.tipo] || 'Checada'} registrada`;
  $('#r-hora').textContent = r.hora;
  $('#r-sub').textContent = `${r.empleado} · ${r.lugar || ''}`;
  const notas = [];
  if (r.sin_gps) notas.push('No se pudo leer tu ubicación. Tu encargado la revisará. Activa la ubicación para la próxima.');
  else if (r.fuera_de_zona) notas.push(r.modo === 'casa' ? `Estás a ${r.distancia_m} m de tu casa registrada. Tu encargado la revisará.` : `Tu ubicación salió a ${r.distancia_m} m de la entrada. Tu encargado la revisará.`);
  else if (r.modo === 'casa' && r.distancia_m === 0 && r.tipo === 'entrada') notas.push('Guardamos esta ubicación como tu casa para home office.');
  if (r.nueva === false) notas.push('Esta checada ya estaba registrada.');
  $('#r-nota').hidden = !notas.length; $('#r-nota').textContent = notas.join(' ');
  $('#b-r-listo').textContent = 'Listo';
  $('#b-r-listo').onclick = () => { el.hidden = true; };
  if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
  clearTimeout(resultado._t);
  if (!notas.length) resultado._t = setTimeout(() => { el.hidden = true; }, 6000);
}

function error(e) {
  clearTimeout(resultado._t);
  const el = $('#resultado'); el.hidden = false; el.className = 'resultado error';
  $('#r-icono').innerHTML = '<svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  $('#r-titulo').textContent = 'No se registró';
  $('#r-hora').textContent = '';
  $('#r-sub').textContent = e.message;
  $('#r-nota').hidden = true;
  $('#b-r-listo').textContent = e.status === 409 || /QR/.test(e.message) ? 'Escanear otra vez' : 'Cerrar';
  $('#b-r-listo').onclick = () => { el.hidden = true; if (e.status === 409 || /QR/.test(e.message)) checar(null, ultimoEstado); };
}

// ---------------------------------------------------------------------
// Botones de bienvenida y "Más"
// ---------------------------------------------------------------------
$('#b-escanear-inv').onclick = async () => {
  try {
    const codigo = await escanear('Escanea tu invitación', 'El QR que te mostró tu encargado', codigoDe);
    abrirInvitacion(codigo);
  } catch (e) { if (e.message !== 'cancelado') aviso(e.message, 'error'); }
};
$('#b-codigo').onclick = () => {
  const c = codigoDe($('#i-codigo').value.replace(/\s/g, ''));
  if (!c) return aviso('El código tiene 12 letras y números', 'error');
  abrirInvitacion(c);
};
$('#b-demo').onclick = () => abrirInvitacion('DEMO', 'Yo (demostración)');
$('#b-salir').onclick = () => {
  if (!confirm('¿Quitar tu cuenta de este celular? Para volver a usarlo necesitarás una invitación nueva.')) return;
  localStorage.removeItem(LLAVE_CEL); sessionStorage.removeItem('checa-pin');
  cel = null; pin = null; perfil = null; historial = [];
  mostrar('p-bienvenida');
};

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); instalar = e;
  $('#b-instalar').hidden = false; $('#m-instalar').textContent = 'Queda como app, con su icono.';
});
$('#b-instalar').onclick = async () => { if (!instalar) return; instalar.prompt(); await instalar.userChoice; instalar = null; $('#b-instalar').hidden = true; };

iniciar();
