// @ts-nocheck
/**
 * lib/msg-store.js  Â·  generado por aplicar-fix.mjs
 *
 * Guarda los mensajes que envía y recibe el bot para poder responder a los
 * "retry receipts" de WhatsApp. Cuando un destinatario no logra descifrar un
 * mensaje, WhatsApp pide el reenvío; si el bot no puede devolver el contenido
 * original, el mensaje queda congelado en "Esperando este mensaje".
 */

import fs from 'fs';
import path from 'path';

const MAX_MENSAJES = 2000;
const INTERVALO_GUARDADO = 15000;
const RUTA = path.join(process.cwd(), 'store', 'messages.json');

const cache = new Map();
let sucio = false;
let temporizador = null;

const clave = (jid, id) => jid + '|' + id;

function cargar() {
  try {
    if (!fs.existsSync(RUTA)) return;
    const datos = JSON.parse(fs.readFileSync(RUTA, 'utf8'));
    for (const [k, v] of Object.entries(datos)) cache.set(k, v);
    console.log('[msg-store] ' + cache.size + ' mensajes restaurados');
  } catch (e) {
    console.warn('[msg-store] no se pudo cargar:', e.message);
  }
}

function programarGuardado() {
  sucio = true;
  if (temporizador) return;
  temporizador = setTimeout(guardar, INTERVALO_GUARDADO);
  if (temporizador.unref) temporizador.unref();
}

function guardar() {
  temporizador = null;
  if (!sucio) return;
  sucio = false;
  try {
    fs.mkdirSync(path.dirname(RUTA), { recursive: true });
    const tmp = RUTA + '.tmp';
    fs.writeFile(tmp, JSON.stringify(Object.fromEntries(cache)), (err) => {
      if (err) return console.warn('[msg-store] escritura:', err.message);
      fs.rename(tmp, RUTA, (e) => e && console.warn('[msg-store] rename:', e.message));
    });
  } catch (e) {
    console.warn('[msg-store] guardar:', e.message);
  }
}

function recortar() {
  while (cache.size > MAX_MENSAJES) cache.delete(cache.keys().next().value);
}

export function guardarMensaje(msg) {
  if (!msg?.key?.id || !msg.message || !msg.key.remoteJid) return;
  cache.set(clave(msg.key.remoteJid, msg.key.id), msg.message);
  recortar();
  programarGuardado();
}

/** Handler que se pasa a makeWASocket({ getMessage }). */
export async function getMessage(key) {
  if (!key?.remoteJid || !key?.id) return undefined;
  const encontrado = cache.get(clave(key.remoteJid, key.id));
  if (encontrado) return encontrado;
  return { conversation: '' };
}

/** Engancha el store al socket. Llamar una vez tras crear el sock. */
export function bind(sock) {
  if (sock.__msgStoreBound) return sock;
  sock.__msgStoreBound = true;

  sock.ev.on('messages.upsert', ({ messages }) => {
    for (const m of (messages || [])) guardarMensaje(m);
  });

  sock.ev.on('messages.update', (updates) => {
    for (const u of (updates || [])) {
      if (u?.update?.message) guardarMensaje({ key: u.key, message: u.update.message });
    }
  });

  const enviarOriginal = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, contenido, opciones) => {
    const resultado = await enviarOriginal(jid, contenido, opciones);
    if (resultado) guardarMensaje(resultado);
    return resultado;
  };

  console.log('[msg-store] enganchado al socket');
  return sock;
}

export { cache };

cargar();
process.on('exit', guardar);
process.on('SIGINT', () => { guardar(); process.exit(0); });
process.on('SIGTERM', () => { guardar(); process.exit(0); });
