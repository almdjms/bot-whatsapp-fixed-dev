// @ts-nocheck
import fs from "fs";
import { commandBridge } from "./commandBridge.js";
import { DisconnectReason } from "@whiskeysockets/baileys";
import { removeRegistryEntry } from "./registry.js";
import { sendPairingQr } from "./pairing.js";

const ACTIVE_FILE = "./subbot-system/active.json";

function saveActive(data) {
  fs.mkdirSync("./subbot-system", { recursive: true });

  fs.writeFileSync(
    ACTIVE_FILE,
    JSON.stringify(data, null, 2)
  );
}

export function registerEvents({
  subSock,
  sock,
  jid,
  phone,
  folder,
  db,
  saveDB,
  saveCreds,
  reconnectSubBot,
  initialPairing,
  cleanupFailedPairing,
  pairingMethod = "code",
  ownerUser = "",
  pairingConfirmationPending = false,
  onPairingComplete = () => {}
}) {

  /*
   * ============================================================
   * ESTADO DEL SOCKET
   * ============================================================
   *
   * readyAt:
   *   Momento en que este socket quedÃƒÂ³ realmente conectado.
   *
   * acceptMessages:
   *   Permite bloquear cualquier mensaje que llegue durante
   *   el arranque/reconexiÃƒÂ³n.
   */

  let readyAt = Date.now();
  let acceptMessages = false;
  let closed = false;
  let sessionLinked =
    !initialPairing;
  let qrSent = false;

  const deliverQr = qr => {
    if (
      pairingMethod !== "qr" ||
      !initialPairing ||
      !qr ||
      qrSent
    ) {
      return;
    }

    qrSent = true;
    sendPairingQr({
      sock,
      jid,
      phone,
      sender: ownerUser || phone + "@s.whatsapp.net",
      role: db.subBots?.[phone]?.role || "Sub",
      qr
    }).catch(error => {
        console.log(
          "ERROR ENVIANDO QR DE VINCULACION:",
          phone,
          error?.message || error
        );
      });
  };

  if (subSock.__latestQr) {
    deliverQr(subSock.__latestQr);
  }

  /*
   * ============================================================
   * MENSAJES
   * ============================================================
   *
   * IMPORTANTE:
   *
   * Solo procesamos "notify".
   *
   * "append" puede contener mensajes histÃƒÂ³ricos/sincronizados.
   * No queremos que un subbot reciÃƒÂ©n conectado ejecute comandos
   * antiguos.
   */

  subSock.ev.on("messages.upsert", ({ messages, type }) => {

    if (closed) return;

    if (type !== "notify") {
      return;
    }

    if (!acceptMessages) {
      return;
    }

    if (!Array.isArray(messages)) {
      return;
    }

    const now = Date.now();

    for (const msg of messages) {

      if (!msg?.message) {
        continue;
      }

      /*
       * Evitar mensajes antiguos que hayan quedado pendientes
       * inmediatamente antes de que el socket quedara listo.
       */

      let messageTime = 0;

      try {

        if (msg.messageTimestamp) {
          messageTime =
            Number(msg.messageTimestamp) * 1000;
        }

      } catch {
        messageTime = 0;
      }

      if (
        messageTime > 0 &&
        messageTime < readyAt - 2000
      ) {
        continue;
      }

      /*
       * Nunca bloquear messages.upsert esperando el comando.
       */

        try {
          const messageJid = msg?.key?.remoteJid;

          if (
            typeof messageJid === "string" &&
            messageJid.endsWith("@g.us")
          ) {
            /*
             * FIX "active is not defined":
             * 'active' solo existe dentro de connection.update.
             * Aqui leemos active.json desde disco, modificamos
             * y guardamos de forma segura.
             */
            let _activeData = {};
            try {
              if (fs.existsSync(ACTIVE_FILE)) {
                _activeData = JSON.parse(
                  fs.readFileSync(ACTIVE_FILE, "utf8")
                ) || {};
              }
            } catch (e) {}

            _activeData[phone] ??= {};
            _activeData[phone].groups ??= [];

            if (
              Array.isArray(_activeData[phone].groups) &&
              !_activeData[phone].groups.includes(messageJid)
            ) {
              _activeData[phone].groups.push(messageJid);
              try { saveActive(_activeData); } catch (e) {}
            }
          }
        } catch (e) {
          console.log(
            "ERROR REGISTRANDO GRUPO DEL SUBBOT:",
            phone,
            e?.message || e
          );
        }

      Promise.resolve(
        commandBridge({
          sock: subSock,
          msg,
          db,
          saveDB,
          fromSub: true
        })
      ).catch(err => {

        console.log(
          "ERROR PROCESANDO COMANDO SUBBOT:",
          phone,
          err?.message || err
        );

      });

    }

  });

  /*
   * ============================================================
   * CREDENCIALES
   * ============================================================
   *
   * Guardado protegido.
   *
   * Si la sesiÃƒÂ³n fue eliminada por un logout, no intentamos
   * escribir sobre una carpeta inexistente.
   */

  subSock.ev.on("creds.update", async (...args) => {

    if (closed) return;

    try {

      if (!folder || !fs.existsSync(folder)) {
        return;
      }

      await saveCreds(...args);

    } catch (e) {

      /*
       * ENOENT durante un cierre ya no debe tumbar el flujo.
       */

      if (e?.code === "ENOENT") {
        return;
      }

      console.log(
        "ERROR saveCreds:",
        phone,
        e?.message || e
      );

    }

  });

  /*
   * ============================================================
   * CONEXION
   * ============================================================
   */

  subSock.ev.on("connection.update", async update => {

    const {
      connection,
      lastDisconnect,
      qr
    } = update;

    if (qr) {
      subSock.__latestQr = qr;
      deliverQr(qr);
    }

    if (connection) {

      console.log(
        "SUBBOT:",
        phone,
        "->",
        connection
      );

    }

    /*
     * ==========================================================
     * OPEN
     * ==========================================================
     */

    if (connection === "open") {
      sessionLinked = true;
      subSock.__latestQr = "";

      /*
       * El contador de reintentos SOLO se resetea si la conexion
       * se mantiene estable 60s. Asi evitamos un loop lento cuando
       * el socket abre y muere rapidamente varias veces.
       */
      globalThis.SUBBOT_RETRY_COUNT ??= new Map();
      const _resetKey = String(phone);
      setTimeout(() => {
        if (!closed) {
          globalThis.SUBBOT_RETRY_COUNT.delete(_resetKey);
          console.log("[SUBBOT] contador de reintentos reseteado:", _resetKey);
        }
      }, 60000);

      /*
       * El socket queda listo AHORA.
       *
       * Desde este momento aceptamos ÃƒÂºnicamente mensajes
       * nuevos.
       */

      readyAt = Date.now();
      acceptMessages = true;

      globalThis.SUBBOT_SOCKETS ??= new Map();

      globalThis.SUBBOT_SOCKETS.set(
        String(phone),
        subSock
      );

      console.log(
        "SUBBOT SOCKET REGISTRADO:",
        phone
      );

      console.log(
        "SUBBOT READY:",
        phone,
        "-> mensajes nuevos solamente"
      );

      /*
       * ActualizaciÃƒÂ³n de estado local.
       *
       * NO hacemos groupFetchAllParticipating() aquÃƒÂ­ antes
       * de habilitar mensajes.
       */

      db.subBots ??= {};

      db.subBots[phone] ??= {
        owner: jid,
        folder,
        created: Date.now()
      };

      db.subBots[phone].folder = folder;
      db.subBots[phone].status = "online";
      db.subBots[phone].lastConnection = Date.now();

      saveDB();

      if (pairingConfirmationPending && ownerUser) {
        sock.sendMessage(jid, {
          text: `@${ownerUser.split("@")[0]} vinculaste correctamente un sub bot.`,
          mentions: [ownerUser]
        }).catch(error => {
          console.log(
            "ERROR ENVIANDO CONFIRMACION DE VINCULACION:",
            phone,
            error?.message || error
          );
        });
        onPairingComplete();
      }

      /*
       * IMPORTANTE:
       *
       * Un subbot NO se convierte automÃƒ¡ticamente en
       * primaryBot de ningÃƒÂºn grupo.
       *
       * No modificamos db.primaryBots aquÃƒÂ­.
       */

      /*
       * active.json se actualiza sin bloquear el arranque.
       */

      setImmediate(async () => {

        let active = {};

        try {

          if (fs.existsSync(ACTIVE_FILE)) {

            active = JSON.parse(
              fs.readFileSync(
                ACTIVE_FILE,
                "utf8"
              )
            );

          }

        } catch (e) {

          console.log(
            "ERROR LEYENDO ACTIVE:",
            phone,
            e?.message || e
          );

        }

        active[phone] = {
          ownerUser:
            db.subBots?.[phone]?.ownerUser || "",

          name:
            db.subBots?.[phone]?.name || "Mavis",

          role:
            db.subBots?.[phone]?.role || "Sub",

          jid:
            subSock.user?.id ||
            phone + "@s.whatsapp.net",

          online: true,

          owner:
            db.subBots?.[phone]?.owner || jid,

          groups:
            Array.isArray(active[phone]?.groups)
              ? active[phone].groups
              : []
        };


        try {

          saveActive(active);

        } catch (e) {

          console.log(
            "ERROR GUARDANDO ACTIVE:",
            phone,
            e?.message || e
          );

        }

      });

      /*
       * Aviso al dueÃƒÂ±o.
       *
       * TambiÃƒÂ©n se ejecuta despuÃƒÂ©s de marcar READY.
       */


      return;
    }

    /*
     * ==========================================================
     * CLOSE
     * ==========================================================
     */

    if (connection === "close") {

      /*
       * Bloquear inmediatamente mensajes del socket muerto.
       */

      closed = true;
      acceptMessages = false;

      try {
        globalThis.SUBBOT_SOCKETS?.delete(
          String(phone)
        );
      } catch (e) {
        console.log(
          "ERROR ELIMINANDO SOCKET SUBBOT:",
          phone,
          e?.message || e
        );
      }

      const status =
        lastDisconnect?.error?.output?.statusCode;



      console.log(
        "SUBBOT CERRADO:",
        phone,
        "Codigo:",
        status,
        "Error:",
        lastDisconnect?.error?.message || "sin mensaje"
      );

      const logoutRequested =
        subSock?.__logoutRequested === true ||
        globalThis.SUBBOT_LOGGING_OUT?.has(
          String(phone)
        );

      if(logoutRequested){
        console.log(
          "LOGOUT INTENCIONAL DETECTADO:",
          phone
        );

        try{
          globalThis.SUBBOT_SOCKETS?.delete(
            String(phone)
          );
        }catch(e){
          console.log(
            "ERROR ELIMINANDO SOCKET DE LOGOUT:",
            phone,
            e?.message || e
          );
        }

        try{
          globalThis.SUBBOT_LOGGING_OUT?.delete(
            String(phone)
          );
        }catch(e){
          console.log(
            "ERROR LIMPIANDO MARCA DE LOGOUT:",
            phone,
            e?.message || e
          );
        }

        return;
      }

      /*
       * ========================================================
       * RESTART REQUIRED
       * ========================================================
       */

      if (
        status === 515 ||
        status === DisconnectReason.restartRequired
      ) {

        console.log(
          "REINICIO REQUERIDO:",
          phone
        );

        try {

          await reconnectSubBot();

        } catch (e) {

          console.log(
            "ERROR RECREANDO SUBBOT:",
            phone,
            e?.message || e
          );

        }

        return;
      }

if (
        initialPairing &&
        !sessionLinked
      ) {

        console.log(
          "VINCULACION FALLIDA:",
          phone,
          "Codigo:",
          status
        );

        if (
          pairingMethod === "qr" &&
          status === DisconnectReason.timedOut
        ) {
          console.log(
            "QR DE VINCULACION CADUCADO; NO SE ENVIARA OTRO QR:",
            phone
          );

          if (db.subBots?.[phone]) {
            db.subBots[phone].status = "pairing_expired";
            db.subBots[phone].lastConnection = Date.now();
            saveDB();
          }

          if (qrSent) {
            await sock.sendMessage(jid, {
              text:
                `El QR de @${ownerUser.split("@")[0]} caducó y no se envió otro. ` +
                "Vuelve a ejecutar /codeqr si quieres iniciar una nueva vinculación.",
              mentions: ownerUser ? [ownerUser] : []
            });
          }

          return;
        }

        try {

          if (typeof cleanupFailedPairing === "function") {
            cleanupFailedPairing();
          } else {
            console.log(
              "NO SE PUEDE LIMPIAR LA VINCULACION FALLIDA: FALTA cleanupFailedPairing",
              phone
            );
          }

        } catch (e) {

          console.log(
            "ERROR LIMPIANDO VINCULACION:",
            phone,
            e?.message || e
          );

        }

        return;
      }

      /*
       * ========================================================
       * LOGOUT DEFINITIVO
       * ========================================================
       */

      /*
       * ========================================================
       * SESION CORRUPTA (500) - badSession
       * ========================================================
       *
       * 500 normalmente indica credenciales corruptas.
       * Tras 3 reintentos del backoff, tratar como logout.
       */

      if (
        (status === 500 || status === DisconnectReason.badSession) &&
        (globalThis.SUBBOT_RETRY_COUNT?.get(String(phone)) || 0) >= 3
      ) {
        console.log("[SUBBOT] SESION CORRUPTA 500 -> limpieza total:", phone);

        try {
          let _active = {};
          if (fs.existsSync(ACTIVE_FILE)) {
            _active = JSON.parse(fs.readFileSync(ACTIVE_FILE, "utf8"));
          }
          if (_active[phone]) {
            delete _active[phone];
            saveActive(_active);
          }
        } catch (e) { }

        try {
          if (folder && fs.existsSync(folder)) {
            fs.rmSync(folder, { recursive: true, force: true });
            console.log("[SUBBOT] carpeta eliminada (500):", phone);
          }
        } catch (e) { }

        removeRegistryEntry(phone);
        globalThis.SUBBOT_RETRY_COUNT?.delete(String(phone));

        if (db.subBots?.[phone]) {
          delete db.subBots[phone];
          saveDB();
        }

        return;
      }

      if (
        status === 401 ||
        status === DisconnectReason.loggedOut
      ) {

        /*
         * Solo en logout definitivo eliminamos la sesiÃƒÂ³n.
         */

        if (sock && sock.sendMessage && jid) {

          try {

            await sock.sendMessage(
              jid,
              {
                text:
                  "@" +
                  jid.split("@")[0] +
                  " Cerrando sesion...",

                mentions: [jid]
              }
            );

          } catch (e) {

            console.log(
              "ERROR ENVIANDO LOGOUT:",
              e?.message || e
            );

          }

        }

        try {

          let active = {};

          if (fs.existsSync(ACTIVE_FILE)) {

            active = JSON.parse(
              fs.readFileSync(
                ACTIVE_FILE,
                "utf8"
              )
            );

          }

          if (active[phone]) {

            delete active[phone];

            saveActive(active);

          }

        } catch (e) {

          console.log(
            "ERROR LIMPIANDO ACTIVE:",
            phone,
            e?.message || e
          );

        }

        /*
         * Solo aquÃƒÂ­ se elimina la sesiÃƒÂ³n.
         */

        try {

          if (
            folder &&
            fs.existsSync(folder)
          ) {

            fs.rmSync(
              folder,
              {
                recursive: true,
                force: true
              }
            );

            console.log(
              "SESION ELIMINADA:",
              phone
            );

          }

        } catch (e) {

          console.log(
            "ERROR ELIMINANDO SESION:",
            phone,
            e?.message || e
          );

        }

        removeRegistryEntry(phone);

        if (db.subBots?.[phone]) {

          delete db.subBots[phone];

          saveDB();

        }

        return;
      }

      /*
       * ========================================================
       * CONFLICTO DE SESION (440) - connectionReplaced
       * ========================================================
       *
       * Otra instancia/ventana/dispositivo tomo esta sesion.
       *
       * NO reconectar. Reintentar aqui crea un ping-pong infinito
       * entre dos clientes peleando por el mismo socket.
       */

      if (status === 440 || status === DisconnectReason.connectionReplaced) {
        console.log("[SUBBOT] CONFLICTO 440:", phone, "-> NO se reconecta");

        if (db.subBots?.[phone]) {
          db.subBots[phone].status = "conflict";
          db.subBots[phone].lastConflict = Date.now();
          saveDB();
        }

        globalThis.SUBBOT_RETRY_COUNT?.delete(String(phone));

        if (sock && jid && ownerUser) {
          try {
            await sock.sendMessage(jid, {
              text:
                "El subbot @" + ownerUser.split("@")[0] + " fue reemplazado por otra sesion.\n\n" +
                "Esto ocurre cuando el mismo numero esta abierto en WhatsApp Web u otra instancia del bot.\n\n" +
                "Cierra la otra sesion y ejecuta /code nuevamente.",
              mentions: [ownerUser]
            });
          } catch (e) { }
        }

        return;
      }

      /*
       * Otros cierres:
       *
       * NO borrar sesiÃƒÂ³n.
       * El reconector puede reutilizarla.
       */


      try {

        await reconnectSubBot();

      } catch (e) {

        console.log(
          "ERROR RECONEXION AUTOMATICA:",
          phone,
          e?.message || e
        );

      }


      }


  });

}
