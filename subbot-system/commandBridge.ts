// @ts-nocheck
function formatCommandError(error) {
  const raw = error?.stack || error?.message || String(error);
  return String(raw)
    .split("\n")
    .map(x => x.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join("\n");
}

async function reportCommandError(sock, jid, error) {
  if (!sock || !jid) return;
  try {
    await sock.sendMessage(jid, {
      text: "[Error comando]\n*" + formatCommandError(error) + "*"
    });
  } catch (e) {
    console.log("âš ï¸ ERROR ENVIANDO REPORTE:", e?.message || e);
  }
}

import { buildContext } from "./contextAdapter.js";
import { getHandleCommand } from "./dynamicCommands.js";

/* ============================================================
 * COMMAND CLAIM SYSTEM v1
 * ------------------------------------------------------------
 *  1. Sin primary → subbot actual se auto-promociona (con jitter).
 *  2. Con primary válido → solo ese responde. Si no reclama
 *     el mensaje en 5 s, otro subbot toma control y se
 *     auto-promociona.
 *  3. Primary que apunta a subbot no registrado → se limpia.
 * ============================================================ */

const PRIMARY_CLAIM_TIMEOUT_MS = 5000;
const CLAIM_TTL_MS = 60000;
const CLAIM_STORE_MAX = 1000;
const PRIMARY_RACE_JITTER_MS = 50;

function getClaimStore() {
  globalThis.__MAVIS_COMMAND_CLAIMS ??= new Map();
  return globalThis.__MAVIS_COMMAND_CLAIMS;
}

function cleanupClaimStore() {
  const store = getClaimStore();
  const now = Date.now();
  for (const [msgId, entry] of store) {
    if (!entry || (now - (entry.timestamp || 0)) > CLAIM_TTL_MS) {
      store.delete(msgId);
    }
  }
}

function tryClaim(msgId, botNumber) {
  if (!msgId) return false;
  const store = getClaimStore();
  if (store.has(msgId)) return false;
  if (store.size > CLAIM_STORE_MAX) cleanupClaimStore();
  store.set(msgId, { bot: botNumber, timestamp: Date.now() });
  return true;
}

function isClaimed(msgId) {
  if (!msgId) return false;
  return getClaimStore().has(msgId);
}

function normalizePrimaryJid(value) {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/:.*(?=@)/, "")
    .replace(/@c\.us$/i, "@s.whatsapp.net");
}

function getNumber(jid) {
  return normalizePrimaryJid(jid).replace(/@.*$/, "");
}

function isSubBotRegistered(db, jid) {
  const number = getNumber(jid);
  if (!number) return false;

  // MAIN_BOT_AS_VALID_PRIMARY_V1
  // El bot principal (index.js) no está en db.subBots,
  // pero es un primary válido. Sin esto el subbot
  // limpia el primary y se autoasigna.
  try {
    const mainSock = globalThis.MAIN_BOT_SOCK;
    if (mainSock?.user?.id) {
      const mainNumber = getNumber(normalizePrimaryJid(mainSock.user.id));
      if (mainNumber && mainNumber === number) return true;
    }
  } catch (e) {}

  return Object.keys(db.subBots || {}).some(
    phone => getNumber(phone + "@s.whatsapp.net") === number
  );
}

// PRIMARY_ONLINE_CHECK_V1
// Verifica si el primary del grupo es el bot principal (index.js)
// y está conectado. En ese caso el subbot NO debe intentar
// tomar control bajo ninguna circunstancia.
function isPrimaryOnlineMainBot(primaryNumber) {
  if (!primaryNumber) return false;

  const mainSock = globalThis.MAIN_BOT_SOCK;
  if (!mainSock?.user?.id) return false;

  const mainNumber = getNumber(
    normalizePrimaryJid(mainSock.user.id)
  );

  if (!mainNumber) return false;

  return mainNumber === primaryNumber;
}

function getRegisteredNumbers(db) {
  const numbers = [];
  if (!db?.subBots) return numbers;

  for (const key of Object.keys(db.subBots)) {
    const n = getNumber(normalizePrimaryJid(key));
    if (n && !numbers.includes(n)) numbers.push(n);
  }

  for (const value of Object.values(db.subBots)) {
    if (typeof value === "string") {
      const n = getNumber(normalizePrimaryJid(value));
      if (n && !numbers.includes(n)) numbers.push(n);
    } else if (value && typeof value === "object") {
      const candidates = [value.jid, value.phone, value.id, value.number, value.user];
      for (const candidate of candidates) {
        if (typeof candidate !== "string") continue;
        const n = getNumber(normalizePrimaryJid(candidate));
        if (n && !numbers.includes(n)) numbers.push(n);
      }
    }
  }

  return numbers;
}

export async function commandBridge({
  sock,
  msg,
  db,
  saveDB,
  fromSub = false
}) {

  if (!msg?.message) return;

  const body =
    msg.message.conversation ||
    msg.message.extendedTextMessage?.text ||
    "";

  if (!body.startsWith("/")) return;

  const jid = msg.key.remoteJid;
  const sender = msg.key.participant || jid;
  const args = body.trim().split(/\s+/);
  const command = args.shift().slice(1).toLowerCase();
  const msgId = msg.key?.id;

  if (command !== "setprimary") {

    db.primaryBots ??= {};
    db.subBots ??= {};

    const currentBot = normalizePrimaryJid(sock.user?.id);
    const currentNumber = getNumber(currentBot);

    if (!currentNumber) {
      console.log("âš ï¸ PRIMARY: socket sin identidad:", jid);
      return;
    }

    let primaryNumber = null;
    const existingPrimary = db.primaryBots[jid];

    if (existingPrimary) {
      primaryNumber = getNumber(normalizePrimaryJid(existingPrimary));

      if (!primaryNumber || !isSubBotRegistered(db, primaryNumber)) {
        console.log(
          "ðŸ§¹ PRIMARY INVÃLIDO (no registrado):",
          primaryNumber || "(vacío)",
          "→ limpiando → GRUPO:", jid
        );
        delete db.primaryBots[jid];
        saveDB();
        primaryNumber = null;
      }
    }

    if (primaryNumber) {

      if (primaryNumber === currentNumber) {

        // PRIMARY_AUTHORIZED_V2
        // El subbot que ES el primary del grupo reclama
        // INMEDIATAMENTE el mensaje, sin consultar el claim
        // del main bot. Así nunca queda bloqueado por un claim
        // previo (aunque sea del main bot).
        if (msgId) {
          globalThis.__MAVIS_COMMAND_CLAIMS ??= new Map();
          const __claims = globalThis.__MAVIS_COMMAND_CLAIMS;
          const __now = Date.now();
          for (const [__id, __entry] of __claims) {
            if (!__entry || (__now - (__entry.timestamp || 0)) > 60000) {
              __claims.delete(__id);
            }
          }
          // Si el mensaje ya fue reclamado por OTRO bot distinto
          // a este primary, respetarlo.
          const __existing = __claims.get(msgId);
          if (__existing && __existing.bot !== currentNumber) {
            console.log(
              "â›” PRIMARY YA RECLAMADO POR OTRO BOT:",
              currentNumber, "→ GRUPO:", jid,
              "| claim de:", __existing.bot
            );
            return;
          }
          if (!__existing) {
            __claims.set(msgId, { bot: currentNumber, timestamp: __now });
            console.log(
              "✓ CLAIM: subbot primary reclamó mensaje:",
              msgId, "| bot:", currentNumber, "| grupo:", jid
            );
          }
        }

        console.log(
          "âœ… PRIMARY AUTORIZADO:",
          currentNumber,
          "→ GRUPO:", jid,
          "→ TIPO:", fromSub ? "SUBBOT" : "PRINCIPAL"
        );

      } else {

        if (!msgId) {
          console.log(
            "â›” PRIMARY IGNORADO (sin msgId):",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        if (isClaimed(msgId)) {
          console.log(
            "â›” PRIMARY IGNORADO (ya reclamado):",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        // PRIMARY_ONLINE_CHECK_V1
        // Si el primary es el bot principal y está conectado,
        // el subbot NO espera ni toma control.
        if (isPrimaryOnlineMainBot(primaryNumber)) {
          console.log(
            "â›” PRIMARY ES MAIN BOT ONLINE. SUBBOT NO TOMA CONTROL:",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        console.log(
          "â³ Esperando " + (PRIMARY_CLAIM_TIMEOUT_MS / 1000) +
          "s al primary " + primaryNumber +
          " antes de tomar control:", currentNumber,
          "→ GRUPO:", jid
        );

        await new Promise(r => setTimeout(r, PRIMARY_CLAIM_TIMEOUT_MS));

        if (isClaimed(msgId)) {
          console.log(
            "â›” PRIMARY IGNORADO (primary respondió):",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        if (!isSubBotRegistered(db, currentNumber)) {
          console.log(
            "â›” NO PUEDO TOMAR CONTROL (no registrado):",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        if (!tryClaim(msgId, currentNumber)) {
          return;
        }

        console.log(
          "âš ï¸ PRIMARY NO RESPONDIÃ“ en " +
          (PRIMARY_CLAIM_TIMEOUT_MS / 1000) + "s. REASIGNANDO:",
          primaryNumber, "→", currentNumber,
          "→ GRUPO:", jid
        );

        db.primaryBots[jid] = currentNumber + "@s.whatsapp.net";
        saveDB();
      }

    } else {

      if (fromSub) {

        if (!isSubBotRegistered(db, currentNumber)) {
          console.log(
            "âš ï¸ PRIMARY NO ASIGNADO: subbot no registrado:",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        await new Promise(r => setTimeout(
          r,
          Math.floor(Math.random() * PRIMARY_RACE_JITTER_MS)
        ));

        if (msgId && !tryClaim(msgId, currentNumber)) {
          console.log(
            "â›” RACE PERDIDA (otro subbot ya reclamó):",
            currentNumber, "→ GRUPO:", jid
          );
          return;
        }

        db.primaryBots[jid] = currentNumber + "@s.whatsapp.net";
        saveDB();

        console.log(
          "ðŸŸ¢ PRIMARY AUTOMÃTICO ASIGNADO:",
          currentNumber, "→ GRUPO:", jid
        );

      } else {

        const registeredNumbers = getRegisteredNumbers(db);

        if (registeredNumbers.length === 0) {
          console.log(
            "âš ï¸ PRIMARY NO ASIGNADO: db.subBots vacío",
            "→ GRUPO:", jid
          );
          return;
        }

        const selectedNumber =
          registeredNumbers[
            Math.floor(Math.random() * registeredNumbers.length)
          ];

        db.primaryBots[jid] = selectedNumber + "@s.whatsapp.net";
        saveDB();

        console.log(
          "ðŸŸ¢ PRIMARY AUTOMÃTICO (aleatorio):",
          selectedNumber, "→ GRUPO:", jid
        );

        if (currentNumber !== selectedNumber) {
          return;
        }
      }
    }
  }

  const ctx = {
    sock,
    msg,
    body,
    jid,
    chat: jid,
    sender,
    command,
    args,
    db,
    saveDB,
    fromSub
  };

  console.log(`CMD ${fromSub ? "SUB" : "MAIN"}:`, command);

  try {

    const handleCommand = await getHandleCommand();

    try {

      await handleCommand(buildContext(ctx));

    } catch (error) {

      console.error(
        "âŒ ERROR PROCESANDO COMANDO SUBBOT:",
        error?.stack || error?.message || error
      );

      try {

        const raw = error?.stack || error?.message || String(error);
        const errorText = String(raw)
          .split("\n")
          .map(x => x.trim())
          .filter(Boolean)
          .slice(0, 3)
          .join("\n");

        await sock.sendMessage(
          jid,
          { text: "[Error comando]\n*" + errorText + "*" },
          { quoted: msg }
        );

      } catch (sendError) {
        console.error(
          "âŒ ERROR ENVIANDO REPORTE SUBBOT:",
          sendError?.message || sendError
        );
      }
    }

  } catch (error) {

    console.error(
      "âŒ ERROR PROCESANDO COMANDO SUBBOT:",
      error?.message || error
    );

    try {

      const raw = error?.stack || error?.message || String(error);
      const lines = String(raw)
        .split(/\r?\n/)
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, 3);

      await sock.sendMessage(jid, {
        text: "[Error comando]\n" + lines.join("\n")
      });

    } catch (reportError) {
      console.error(
        "âš ï¸ ERROR ENVIANDO ERROR AL GRUPO:",
        reportError?.message || reportError
      );
    }
  }
}