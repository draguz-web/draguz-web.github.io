// Checa · pantalla de la entrada (tablet, TV o monitor). Dibuja un QR nuevo cada 20 s.
// No necesita internet para el QR: lo firma con el secreto de esta tableta.
'use strict';

const LLAVE_K = 'checa-kiosco-v1';
let kiosco = null;             // { id, secreto }
let desfase = 0;               // ms que hay que sumar al reloj de la tablet (hora del servidor)
let ventanaDibujada = null;

function config() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('k') && h.get('s')) {
    const k = { id: h.get('k'), secreto: h.get('s') };
    localStorage.setItem(LLAVE_K, JSON.stringify(k));
    history.replaceState(null, '', location.pathname);   // que el secreto no quede a la vista
    return k;
  }
  try { const k = JSON.parse(localStorage.getItem(LLAVE_K)); if (k?.id && k?.secreto) return k; } catch { }
  if (MODO_DEMO) return { id: DEMO_KIOSCO.id, secreto: DEMO_KIOSCO.secreto };
  return null;
}

const ahora = () => Date.now() + desfase;

async function dibujar() {
  const v = ventanaQr(ahora());
  const fraccion = ((ahora() / 1000) % QR_VENTANA_S) / QR_VENTANA_S;
  $('#k-barra').style.transform = `scaleX(${1 - fraccion})`;
  if (v === ventanaDibujada) return;
  ventanaDibujada = v;
  const firma = await firmaQr(kiosco.secreto, kiosco.id, v);
  const url = `${baseApp()}?q=C1.${kiosco.id.replace(/-/g, '')}.${v}.${firma}`;
  const qr = qrcode(0, 'M');
  qr.addData(url); qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}

function reloj() {
  const d = new Date(ahora());
  $('#k-reloj').textContent = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  $('#k-fecha').textContent = fechaLarga(d);
}

async function saludarServidor() {
  try {
    const v = ventanaQr(ahora());
    const antes = Date.now();
    const r = await api('kiosco', { dispositivo: kiosco.id, ventana: v, firma: await firmaQr(kiosco.secreto, kiosco.id, v) });
    const viaje = (Date.now() - antes) / 2;
    if (!MODO_DEMO && r.ahora) desfase = r.ahora + viaje - Date.now();
    $('#k-empresa').textContent = r.empresa || 'Checa';
    $('#k-lugar').textContent = r.nombre || 'Entrada';
    $('#k-estado').textContent = MODO_DEMO ? 'Demostración' : 'En línea';
    localStorage.setItem(LLAVE_K + '-nombres', JSON.stringify({ empresa: r.empresa, nombre: r.nombre }));
  } catch (e) {
    if (e.status === 401) { $('#k-error').hidden = false; $('#k-error p').textContent = e.message; localStorage.removeItem(LLAVE_K); return; }
    $('#k-estado').textContent = 'Sin internet (el QR sigue funcionando)';
    try { const n = JSON.parse(localStorage.getItem(LLAVE_K + '-nombres')); if (n) { $('#k-empresa').textContent = n.empresa; $('#k-lugar').textContent = n.nombre; } } catch { }
  }
}

// Mantener la pantalla encendida
let candado = null;
async function noApagar() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') candado = await navigator.wakeLock.request('screen'); } catch { }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { noApagar(); ventanaDibujada = null; } });

$('#b-full').onclick = () => { (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)?.call(document.documentElement); };

kiosco = config();
if (!kiosco) {
  $('#k-error').hidden = false;
} else {
  if (MODO_DEMO) $('#k-pie').textContent = 'Demostración · el código cambia cada 20 segundos';
  reloj(); dibujar(); saludarServidor(); noApagar();
  setInterval(() => { reloj(); dibujar(); }, 250);
  setInterval(saludarServidor, 10 * 60 * 1000);
  // Recarga diaria a las 3 a.m. para tomar versiones nuevas
  setInterval(() => { const d = new Date(); if (d.getHours() === 3 && d.getMinutes() === 0) location.reload(); }, 60 * 1000);
  Actualizador.iniciar();
}
