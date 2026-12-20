// commands/gacha/rwp.ts
// RWP_GARANTIZADO_V2: entrega 100% el personaje solicitado, cooldown 1h por (sender+grupo), lock
import type { BotContext } from '../../lib/context.js';
import { RWP_COOLDOWN_MS } from '../../lib/cooldowns.js';
import { createKeyedLock } from '../../car-system-utils.js';

export function createHandleRwp(ctx: BotContext) {
  const {
    db,
    saveDB,
    initUser,
    getGroupEconomy,
    getGroupCooldowns,
    hasXPremium,
    rememberRwResultMessage,
    buildRwCaption,
    getCharacterCreatorName,
    rwMediaRetry,
    notifyEvents,
    t,
    charactersCache,
    loadCharactersCache,
    loadSeries,
  } = ctx as any;

  const rwpLock = createKeyedLock();

  return async function handleRwp(
    sock: any,
    msg: any,
    args: string[],
    groupId: string,
    sender: string
  ) {
    const jid = msg.key.remoteJid;
    const user = initUser(sender);

    if (!hasXPremium(user) && !(Number(user?.freeRwp) > 0)) {
      return sock.sendMessage(
        jid,
        { text: t(sender, 'rwp.xpremium_required') },
        { quoted: msg }
      );
    }

    const nameArgs =
      args.length > 1 && /^\d+%?$/.test(String(args[0]))
        ? args.slice(1)
        : args;

    const charName = nameArgs.join(' ').trim();

    if (!charName) {
      return sock.sendMessage(
        jid,
        { text: t(sender, 'rwp.usage', { chance: 100 }) },
        { quoted: msg }
      );
    }

    if (!charactersCache.length) {
      loadCharactersCache?.();
      loadSeries?.();
    }

    const needle = charName.toLowerCase();
    const target =
      charactersCache.find((c: any) => String(c.name || '').toLowerCase() === needle) ||
      charactersCache.find((c: any) => String(c.name || '').toLowerCase().includes(needle));

    if (!target) {
      return sock.sendMessage(
        jid,
        { text: t(sender, 'rwp.not_found') },
        { quoted: msg }
      );
    }

    return rwpLock(`${sender}:${groupId}`, async () => {
      const _rwpCooldowns = getGroupCooldowns(groupId, sender);
      _rwpCooldowns.rwp ??= 0;

      const now = Date.now();
      const elapsed = now - _rwpCooldowns.rwp;

      const isFree = Number(user?.freeRwp) > 0;
      if (!isFree && !hasXPremium(user)) {
        return sock.sendMessage(jid, { text: t(sender, 'rwp.xpremium_required') }, { quoted: msg });
      }
      const cooldown = Math.max(0, RWP_COOLDOWN_MS - (user?.tokenObtenido ? 20 * 60 * 1000 : 0));

      if (!isFree && elapsed < cooldown) {
        const remaining = cooldown - elapsed;
        const h = Math.floor(remaining / 3600000);
        const m = Math.floor((remaining % 3600000) / 60000);
        const s = Math.floor((remaining % 60000) / 1000);
        return sock.sendMessage(
          jid,
          { text: `\u23F3 Espera ${h}h ${m}m ${s}s para volver a usar /rwp en este grupo.` },
          { quoted: msg }
        );
      }

      const imageData = await rwMediaRetry(target, 3);

      if (!imageData) {
        // AVISOS-V2: guardar el fallo para avisar desde /addimg
        try {
          db.rwpFailed ??= {};
          const __key = String(target.key || target.id || '');
          if (__key) {
            const __list = (db.rwpFailed[__key] || []).filter((f: any) => !(f.sender === sender && f.groupId === groupId));
            __list.push({
              groupId, sender, name: target.name, at: Date.now(),
              quoted: {
                key: { remoteJid: msg.key.remoteJid, id: msg.key.id, fromMe: !!msg.key.fromMe, participant: msg.key.participant },
                message: { conversation: '/rwp ' + target.name }
              }
            });
            db.rwpFailed[__key] = __list;
            saveDB();
            console.log('[RWP-FAIL-NEW][AVISOS-V2] key=', __key, 'group=', groupId, 'total=', __list.length);
          }
        } catch (e: any) { console.log('[RWP-FAIL-NEW] error:', e?.message || e); }
        try {
          await notifyEvents(
            sock,
            '\u274C Error de imagen (/rwp)\n\nPersonaje: ' +
              target.name +
              '\nID: ' +
              target.id +
              '\nSolicitado por: @' +
              String(sender).split('@')[0],
            [sender]
          );
        } catch (e) {}

        return sock.sendMessage(
          jid,
          { text: t(sender, 'rwp.image_error', { id: target.id }) },
          { quoted: msg }
        );
      }

      const claimEntry = target.claimedBy?.[groupId];
      const alreadyClaimed = claimEntry ? claimEntry.user : null;

      const economy = getGroupEconomy(groupId, sender);
      economy.lastClaim = {
        id: target.id,
        key: target.key,
        name: target.name,
        anime: target.anime,
        gender: target.gender,
        value: target.value,
        rarity: target.rarity,
        claimed: !!alreadyClaimed,
        claimedBy: alreadyClaimed,
        timestamp: now,
        invoker: sender,
      };
      saveDB();

      const creatorName = getCharacterCreatorName(target);
      const estadoTxt = alreadyClaimed
        ? (db.users?.[alreadyClaimed]?.name || alreadyClaimed.split('@')[0])
        : 'Libre';

      let rwpResult;
      try {
        rwpResult = await sock.sendMessage(
          jid,
          {
            ...imageData,
            caption: buildRwCaption(target, estadoTxt, creatorName, sender) +
              (isFree ? '\n> /rwp gratis restantes: ' + (Number(user.freeRwp) - 1) : ''),
          },
          { quoted: msg }
        );
      } catch (sendError: any) {
        console.error('[RWP] Error enviando respuesta:', sendError?.message || sendError);
        economy.lastClaim = null;
        saveDB();
        return;
      }

      // COFRE_FIX_V1: un uso gratis no activa la espera
      if (isFree) user.freeRwp = Math.max(0, Number(user.freeRwp) - 1);
      else _rwpCooldowns.rwp = Date.now();
      user.lastRwp = Date.now();

      try {
        const __trackU = initUser(sender);
        if (__trackU) {
          __trackU.rwpUsed = (Number(__trackU.rwpUsed) || 0) + 1;
          db.stats.rwpUsed = (Number(db.stats.rwpUsed) || 0) + 1;
        }
      } catch (e) {}

      saveDB();
      rememberRwResultMessage(jid, rwpResult);
    });
  };
}
