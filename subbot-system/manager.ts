// @ts-nocheck
import fs from "fs";

import {
  MAX_SUBBOTS
} from "./constants.js";

import {
  loadSession,
  createSessionFolder,
  deleteSession
} from "./session.js";

import {
  createSocket
} from "./socket.js";

import {
  hasPairingSuccess,
  sendPairingCode
} from "./pairing.js";

import {
  registerEvents
} from "./events.js";

import {
  loadSubBots
} from "./loader.js";

import {
  saveRegistryEntry,
  removeRegistryEntry
} from "./registry.js";

export {
  loadSubBots
};

export async function createSubBot({
  sock,
  jid,
  phone,
  sender,
  pairingMethod = "code",
  role = "Sub",
  ownerUser = sender,
  db,
  saveDB
}) {

  db.subBots ??= {};
  const phoneKey = String(phone).replace(/\D/g, "");
  globalThis.SUBBOT_CREATING ??= new Set();
  const creating = globalThis.SUBBOT_CREATING;

  if (db.subBots[phoneKey] || creating.has(phoneKey)) {
    await sock.sendMessage(
      jid,
      {
        text: "⚠️ Ya existe una vinculación o creación en curso para ese número."
      }
    );
    return null;
  }

  if (Object.keys(db.subBots).length + creating.size >= MAX_SUBBOTS) {
    await sock.sendMessage(
      jid,
      {
        text: `❌ Límite máximo de ${MAX_SUBBOTS} subbots alcanzado.`
      }
    );
    return null;
  }

  creating.add(phoneKey);

  try {
  console.log("CREANDO SUBBOT:", phone);

  createSessionFolder(phone);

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

  let currentSock = null;
  let pairingCleaned = false;

  const cleanupFailedPairing = () => {

    if (pairingCleaned) {
      return;
    }

    pairingCleaned = true;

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

    console.log(
      "LIMPIANDO VINCULACION FALLIDA:",
      phone
    );

    try {

      let active = {};

      if (fs.existsSync("./subbot-system/active.json")) {

        active = JSON.parse(
          fs.readFileSync(
            "./subbot-system/active.json",
            "utf8"
          )
        );

      }

      if (active[phone]) {

        delete active[phone];

        fs.writeFileSync(
          "./subbot-system/active.json",
          JSON.stringify(active, null, 2)
        );

      }

    } catch (e) {

      console.log(
        "ERROR LIMPIANDO ACTIVE:",
        phone,
        e?.message || e
      );

    }

    try {

      deleteSession(folder);

      console.log(
        "SESION FALLIDA ELIMINADA:",
        phone
      );

    } catch (e) {

      console.log(
        "ERROR ELIMINANDO SESION FALLIDA:",
        phone,
        e?.message || e
      );

    }

    if (db.subBots?.[phone]) {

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

    }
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
        "â­ï¸ RECONEXIÃ“N YA EN CURSO:",
        phone
      );
      return currentSock;
    }

    reconnecting = true;
    globalThis.SUBBOT_RECONNECTING.add(String(phone));

    try {
      globalThis.SUBBOT_RETRY_COUNT ??= new Map();
      const retryKey = String(phone);
      const attempts =
        (globalThis.SUBBOT_RETRY_COUNT.get(retryKey) || 0) + 1;
      globalThis.SUBBOT_RETRY_COUNT.set(retryKey, attempts);

      if (attempts > 10) {
        if (db.subBots?.[phone]) {
          db.subBots[phone].status = "failed";
          db.subBots[phone].lastFailure = Date.now();
          saveDB();
        }
        console.log("[SUBBOT] DEMASIADOS INTENTOS, PAUSANDO:", retryKey);
        return currentSock;
      }

      const retryDelay =
        Math.min(3000 * Math.pow(2, attempts - 1), 60000);
      await new Promise(resolve => setTimeout(resolve, retryDelay));

      console.log(
        "ðŸ”„ RECREANDO SOCKET SUBBOT:",
        phone
      );

      createSessionFolder(phone);

      const {
        state: newState,
        saveCreds: newSaveCreds,
        folder: newFolder
      } = await loadSession(phone);
      const pairingAccepted =
        hasPairingSuccess(newState.creds);

      const newSock =
        await createSocket(newState);



      // ==================================================
      // IDENTIDAD REAL DEL SUBBOT AL RECONCONECTAR
      // ==================================================

      newSock.__subBotPhone =
        String(phone).replace(/\D/g, "");

      currentSock = newSock;

      if (db.subBots?.[phone]) {
        db.subBots[phone].folder = newFolder;
        db.subBots[phone].status = "connecting";
        db.subBots[phone].lastConnection = Date.now();
        saveDB();
      }

      registerEvents({
        subSock: newSock,
        sock,
        jid,
        phone,
        folder: newFolder,
        db,
        saveDB,
        saveCreds: newSaveCreds,
        reconnectSubBot,
        initialPairing:
          !newState.creds.registered &&
          !pairingAccepted,
        cleanupFailedPairing,
        pairingMethod,
        ownerUser,
        pairingConfirmationPending,
        onPairingComplete
});

if (
  initialPairing &&
  !newState.creds.registered &&
  !pairingAccepted &&
  pairingMethod === "code"
) {

  try {

    await sendPairingCode({
      sock,
      subSock: newSock,
      jid,
      phone,
      role,
      sender
    });

  } catch (e) {

    cleanupFailedPairing();

    throw e;

  }

}

      console.log(
        "âœ… SOCKET SUBBOT RECREADO:",
        phone
      );

      return newSock;

    } catch(e) {

      console.log(
        "âŒ ERROR RECREANDO SUBBOT:",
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

  db.subBots[phone] = {
    ownerUser:
      ownerUser ||
      db.subBots?.[phone]?.ownerUser ||
      sender,
    owner: jid,
    folder,
    name:
      db.subBots?.[phone]?.name || "Mavis",
    role:
      role ||
      db.subBots?.[phone]?.role ||
      "Sub",
    pairingMethod,
    status: "connecting",
    lastConnection: Date.now()
  };

  saveDB();

  saveRegistryEntry(phone, {
      ownerUser:
        db.subBots[phone].ownerUser || "",
      owner:
        db.subBots[phone].owner || "",
      name:
        db.subBots[phone].name || "Mavis",
      role:
        db.subBots[phone].role || "Sub",
      pairingMethod,
      folder
    });

    let subSock;
    try {
      subSock = await createSocket(state);
    } catch (error) {
      removeRegistryEntry(phone);
      delete db.subBots[phone];
      saveDB();
      throw error;
    }



  // ==================================================
  // IDENTIDAD REAL DEL SUBBOT
  // ==================================================
  // sock.user.id puede ser @lid.
  // phone es el número real de esta sesión.
  // ==================================================

  subSock.__subBotPhone =
    String(phone).replace(/\D/g, "");

  currentSock = subSock;

  registerEvents({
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
    pairingMethod,
    ownerUser,
    pairingConfirmationPending,
    onPairingComplete
});

    if (
      !state.creds.registered &&
      !hasPairingSuccess(state.creds) &&
      pairingMethod === "code"
    ) {

    try {

      await sendPairingCode({
        sock,
        subSock,
        jid,
        phone,
        role,
        sender
      });

    } catch (e) {

      cleanupFailedPairing();

      throw e;

    }

  }

  return subSock;
  } finally {
    creating.delete(phoneKey);
  }
}
