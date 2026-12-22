// @ts-nocheck
import fs from "fs";
import { SESSIONS_DIR } from "./constants.js";
import { deleteSession, loadSession } from "./session.js";
import { createSocket } from "./socket.js";
import { registerEvents } from "./events.js";
import {
  hasPairingSuccess,
  sendPairingCode
} from "./pairing.js";
import {
  getRegistry,
  removeRegistryEntry,
  saveRegistryEntry
} from "./registry.js";

export async function loadSubBots({
  sock = null,
  db,
  saveDB
}) {

  if (!fs.existsSync(SESSIONS_DIR)) {
    return;
  }

  db.subBots ??= {};

  const registry =
    getRegistry();

  for (const phone of Object.keys(registry)) {

    if (!db.subBots[phone]) {

      const saved =
        registry[phone] || {};

      db.subBots[phone] = {
        ownerUser:
          saved.ownerUser || "",
        owner:
          saved.owner || "",
        folder:
          saved.folder ||
          `${SESSIONS_DIR}/sub_${phone}`,
        name:
          saved.name || "Mavis",
        role:
          saved.role || "Sub",
        status:
          "connecting",
        lastConnection:
          Date.now()
      };

      console.log(
        "RESTAURANDO SUBBOT DESDE REGISTRY:",
        phone
      );

      saveDB();

    }

    try {

      const data =
        db.subBots[phone];
      const pairingMethod =
        data.pairingMethod ||
        registry[phone]?.pairingMethod ||
        "code";
      const ownerUser =
        data.ownerUser ||
        registry[phone]?.ownerUser ||
        "";

      let currentSock = null;
      let pairingCleaned = false;
      const cleanupFailedPairing = () => {
        if (pairingCleaned) return;
        pairingCleaned = true;

        console.log("LIMPIANDO VINCULACION FALLIDA:", phone);

        globalThis.SUBBOT_SOCKETS?.delete(String(phone));
        if (currentSock) {
          currentSock.__logoutRequested = true;
          globalThis.SUBBOT_LOGGING_OUT ??= new Set();
          globalThis.SUBBOT_LOGGING_OUT.add(String(phone));
          currentSock.end(new Error("Vinculación de subbot fallida")).catch(error => {
            console.log(
              "ERROR CERRANDO SOCKET DE VINCULACION FALLIDA:",
              phone,
              error?.message || error
            );
          });
        }

        try {
          deleteSession(data.folder || `${SESSIONS_DIR}/sub_${phone}`);
        } catch (error) {
          console.log(
            "ERROR ELIMINANDO SESION DE VINCULACION FALLIDA:",
            phone,
            error?.message || error
          );
        }

        try {
          removeRegistryEntry(phone);
        } catch (error) {
          console.log(
            "ERROR ELIMINANDO SUBBOT DEL REGISTRY:",
            phone,
            error?.message || error
          );
        }

        delete db.subBots[phone];
        try {
          saveDB();
        } catch (error) {
          console.log(
            "ERROR GUARDANDO LIMPIEZA DE SUBBOT:",
            phone,
            error?.message || error
          );
        }

        const activeFile = "./subbot-system/active.json";
        try {
          if (fs.existsSync(activeFile)) {
            const active = JSON.parse(
              fs.readFileSync(activeFile, "utf8")
            );

            if (active[phone]) {
              delete active[phone];
              fs.writeFileSync(
                activeFile,
                JSON.stringify(active, null, 2)
              );
            }
          }
        } catch (error) {
          console.log(
            "ERROR LIMPIANDO ACTIVE DE SUBBOT:",
            phone,
            error?.message || error
          );
        }
      };

      console.log(
        "CARGANDO SUBBOT:",
        phone
      );

      const {
        state,
        saveCreds,
        folder
      } = await loadSession(phone);
      const initialPairing =
        !state.creds.registered &&
        !hasPairingSuccess(state.creds);
      let pairingConfirmationPending = initialPairing;
      const onPairingComplete = () => {
        pairingConfirmationPending = false;
      };

      let reconnecting = false;
      globalThis.SUBBOT_RECONNECTING ??= new Set();

      const reconnectSubBot = async () => {

        if (!db.subBots?.[phone]) {
          return null;
        }

        if (
          reconnecting ||
          globalThis.SUBBOT_RECONNECTING.has(String(phone))
        ) {

          console.log(
            "RECONEXION YA EN CURSO:",
            phone
          );

          return currentSock;
        }

        reconnecting = true;
        globalThis.SUBBOT_RECONNECTING.add(String(phone));

        try {

            /*
             * Backoff exponencial.
             * 3s, 6s, 12s, 24s, 48s, 60s (max).
             */
            globalThis.SUBBOT_RETRY_COUNT ??= new Map();
            const _retryKey = String(phone);
            const _attempts = (globalThis.SUBBOT_RETRY_COUNT.get(_retryKey) || 0) + 1;
            globalThis.SUBBOT_RETRY_COUNT.set(_retryKey, _attempts);

            if (_attempts > 10) {
              console.log("[SUBBOT] DEMASIADOS INTENTOS, ABORTANDO:", _retryKey);
              if (db.subBots?.[_retryKey]) {
                db.subBots[_retryKey].status = "failed";
                db.subBots[_retryKey].lastFailure = Date.now();
                saveDB();
              }
              reconnecting = false;
              globalThis.SUBBOT_RECONNECTING.delete(String(phone));
              return currentSock;
            }

            const _delay = Math.min(3000 * Math.pow(2, _attempts - 1), 60000);
            console.log("[SUBBOT] backoff " + (_delay/1000) + "s (intento " + _attempts + "):", _retryKey);

            await new Promise(
              resolve => setTimeout(resolve, _delay)
            );

          console.log(
            "RECREANDO SOCKET SUBBOT:",
            phone
          );

          const {
            state: newState,
            saveCreds: newSaveCreds,
            folder: newFolder
          } = await loadSession(phone);
          const newInitialPairing =
            !newState.creds.registered &&
            !hasPairingSuccess(newState.creds);

          const newSock =
            await createSocket(newState);

          newSock.__subBotPhone =
            String(phone).replace(/\D/g, "");

          currentSock = newSock;

          if (db.subBots?.[phone]) {

            db.subBots[phone].folder =
              newFolder;

            db.subBots[phone].status =
              "connecting";

            db.subBots[phone].lastConnection =
              Date.now();

            saveDB();

          }

          registerEvents({
            subSock: newSock,
            sock,
            jid: data.owner,
            phone,
            folder: newFolder,
            db,
            saveDB,
            saveCreds: newSaveCreds,
            reconnectSubBot,
            initialPairing: newInitialPairing,
            pairingMethod,
            ownerUser,
            cleanupFailedPairing,
            pairingConfirmationPending,
            onPairingComplete
          });

          if (newInitialPairing && pairingMethod === "code") {
            try {
              await sendPairingCode({
                sock,
                subSock: newSock,
                jid: data.owner,
                phone,
                role: data.role || "Sub",
                sender: ownerUser
              });
            } catch (error) {
              cleanupFailedPairing();
              throw error;
            }
          }

        saveRegistryEntry(phone, {
          ownerUser:
            data.ownerUser || "",
          owner:
            data.owner || "",
          name:
            data.name || "Mavis",
          role:
            data.role || "Sub",
          pairingMethod:
            pairingMethod,
          folder:
            newFolder
        });


          console.log(
            "SOCKET SUBBOT RECREADO:",
            phone
          );

          return newSock;

        } catch (e) {

          console.log(
            "ERROR RECREANDO SUBBOT:",
            phone,
            e?.message || e
          );

          if (
            db.subBots?.[phone] &&
            (globalThis.SUBBOT_RETRY_COUNT?.get(String(phone)) || 0) < 10
          ) {
            setTimeout(() => {
              if (!db.subBots?.[phone]) return;
              reconnectSubBot().catch(retryError => {
                console.log(
                  "ERROR EN NUEVO INTENTO DE SUBBOT:",
                  phone,
                  retryError?.message || retryError
                );
              });
            }, 0);
          }

          throw e;

        } finally {

          reconnecting = false;
          globalThis.SUBBOT_RECONNECTING.delete(String(phone));

        }

      };

      globalThis.SUBBOT_SOCKETS ??= new Map();
      globalThis.SUBBOT_RECONNECTING ??= new Set();

      const existingSock =
        globalThis.SUBBOT_SOCKETS.get(String(phone));

      if (
        existingSock &&
        existingSock !== currentSock
      ) {
        console.log(
          "SUBBOT YA CARGADO, OMITIENDO DUPLICADO:",
          phone
        );
        continue;
      }

      if (
        globalThis.SUBBOT_RECONNECTING.has(String(phone))
      ) {
        console.log(
          "SUBBOT EN RECONEXION, OMITIENDO CARGA DUPLICADA:",
          phone
        );
        continue;
      }

      let subSock;
      try {
        subSock = await createSocket(state);
      } catch (error) {
        setTimeout(() => {
          if (!db.subBots?.[phone]) return;
          reconnectSubBot().catch(retryError => {
            console.log(
              "ERROR EN NUEVO INTENTO DE SUBBOT:",
              phone,
              retryError?.message || retryError
            );
          });
        }, 0);
        throw error;
      }

      subSock.__subBotPhone =
        String(phone).replace(/\D/g, "");

      currentSock = subSock;

      globalThis.SUBBOT_SOCKETS.set(
        String(phone),
        subSock
      );

      registerEvents({
        subSock,
        sock,
        jid: data.owner,
        phone,
        folder,
        db,
        saveDB,
        saveCreds,
        reconnectSubBot,
        initialPairing,
        pairingMethod,
        ownerUser,
        cleanupFailedPairing,
        pairingConfirmationPending,
        onPairingComplete
      });

      if (initialPairing && pairingMethod === "code") {
        try {
        await sendPairingCode({
          sock,
          subSock,
          jid: data.owner,
          phone,
          role: data.role || "Sub",
          sender: ownerUser
        });
        } catch (error) {
        cleanupFailedPairing();
        throw error;
        }
      }

        saveRegistryEntry(phone, {
          ownerUser:
            data.ownerUser || "",
          owner:
            data.owner || "",
          name:
            data.name || "Mavis",
          role:
            data.role || "Sub",
          pairingMethod:
            pairingMethod,
          folder
        });


      if (db.subBots?.[phone]) {

        db.subBots[phone].status =
          "connecting";

        db.subBots[phone].lastConnection =
          Date.now();

        saveDB();

      }

    } catch (e) {

      console.log(
        "ERROR CARGANDO SUBBOT:",
        phone,
        e?.message || e
      );

      const ownerJid =
        db.subBots?.[phone]?.owner ||
        registry[phone]?.owner;

      if (sock && ownerJid) {
        try {
          await sock.sendMessage(ownerJid, {
            text: `❌ No se pudo cargar el subbot ${phone}: ${e?.message || e}`
          });
        } catch (notificationError) {
          console.log(
            "ERROR NOTIFICANDO CARGA FALLIDA DEL SUBBOT:",
            phone,
            notificationError?.message || notificationError
          );
        }
      }

    }

  }

}
