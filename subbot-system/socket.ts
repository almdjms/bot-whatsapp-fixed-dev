// @ts-nocheck
import makeWASocket, {
  fetchLatestWaWebVersion,
  Browsers
} from "@whiskeysockets/baileys";

import P from "pino";

export async function createSocket(state) {

  const { version, isLatest, error } =
    await fetchLatestWaWebVersion();

  if (!isLatest) {
    throw new Error(
      "No se pudo consultar la versión actual de WhatsApp Web; se cancela la conexión para evitar el rechazo 405. " +
      (error?.message || "sin detalle")
    );
  }
  console.log("VERSIÓN ACTUAL DE WHATSAPP WEB:", version.join("."));

  const sock = makeWASocket({
    version,
    auth: state,
    logger: P({ level: "silent" }),
    browser: Browsers.macOS("Chrome"),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    connectTimeoutMs: 120000,
    defaultQueryTimeoutMs: 60000,
    keepAliveIntervalMs: 10000,
    retryRequestDelayMs: 1000,
    qrTimeout: 60000,
    emitOwnEvents: false,
    generateHighQualityLinkPreview: false
  });

  sock.ev.on("connection.update", update => {

    const {
      connection,
      lastDisconnect,
      qr,
      isNewLogin
    } = update;

    if (connection) {
      console.log(
        "SOCKET SUBBOT:",
        connection
      );
    }

    if (lastDisconnect) {
      console.log(
        "SOCKET ERROR:",
        lastDisconnect.error?.message ||
        "sin mensaje"
      );
    }

    if (qr) {
      sock.__latestQr = qr;
      console.log(
        "PAIRING QR RECIBIDO:",
        qr.length,
        "caracteres"
      );
    }

    if (isNewLogin) {
      console.log(
        "PAIRING SUCCESS: NUEVO LOGIN"
      );
    }

  });

  return sock;
}
