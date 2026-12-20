// commands/gacha/rw.ts
// /rw migrado a módulo (Fase 2)
import type { BotContext } from '../../lib/context.js';

export function createHandleRw(ctx: BotContext) {
  const {
    db,
    saveDB,
    initUser,
    getGroupEconomy,
    getGroupCooldowns,
    getCharacterMedia,
    getPremiumCooldown,
    rememberRwResultMessage,
    buildRwCaption,
    getCharacterCreatorName,
    getRandomCharacter,
    notifyEvents,
    t,
  } = ctx;

  return async function handleRw(
    sock: any,
    msg: any,
    groupId: string,
    sender: string
  ) {
    const jid = msg.key.remoteJid;
    const user = initUser(sender);

    if (!user) {
      return sock.sendMessage(jid, { text: 'No se pudo cargar tu cuenta.' }, { quoted: msg });
    }

    const groupCooldowns = getGroupCooldowns(groupId, sender);
    groupCooldowns.rw ??= 0;

    const BASE_CD = getPremiumCooldown(user);
    const economy = getGroupEconomy(groupId, sender);
    const reduction = Number(user?.cooldownReduction || 0);
    const finalCD = Math.max(30000, BASE_CD - reduction);
    const now = Date.now();

    if (now - groupCooldowns.rw < finalCD) {
      const w = Math.ceil((finalCD - (now - groupCooldowns.rw)) / 1000);
      return sock.sendMessage(
        jid,
        { text: t(sender, 'rw.cooldown', { minutes: Math.floor(w / 60), seconds: w % 60 }) },
        { quoted: msg }
      );
    }

    try {
      const failedCharacterKeys = new Set<string>();
      let character: any = null;
      let imageData: any = null;
      const maxAttempts = Math.min(Math.max(ctx.charactersCache.length, 1), 5);

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        character = getRandomCharacter(sender, groupId, failedCharacterKeys);
        if (!character) break;

        let mediaError = 'El personaje no devolvió una imagen válida.';
        try {
          imageData = await getCharacterMedia(character);
        } catch (error) {
          imageData = null;
          mediaError = error instanceof Error ? error.message : String(error);
          console.error(
            '[RW] Error obteniendo imagen',
            character.id,
            mediaError
          );
        }

        if (imageData && Buffer.isBuffer(imageData.image) && imageData.image.length > 0) {
          break;
        }

        const characterKey = String(character.key || character.id || '');
        if (characterKey) failedCharacterKeys.add(characterKey);

        try {
          await notifyEvents(
            (globalThis as any).MAIN_BOT_SOCK || sock,
            [
              '⚠️ /rw no pudo obtener la imagen del personaje.',
              `Personaje: ${character.name || '(sin nombre)'}`,
              `ID: ${character.id || '(sin ID)'}`,
              `Tag: ${character.tag || character.gelbooruTag || '(sin tag)'}`,
              `Detalle: ${mediaError}`,
              `Solicitante: ${sender}`,
              `Grupo: ${groupId}`,
            ].join('\n')
          );
        } catch (reportError) {
          console.error(
            '[RW] No se pudo enviar el reporte al grupo de eventos',
            reportError instanceof Error ? reportError.message : reportError
          );
        }
      }

      if (!character || !imageData || !Buffer.isBuffer(imageData.image) || imageData.image.length === 0) {
        return sock.sendMessage(
          jid,
          { text: 'No pude encontrar un personaje con imagen en este momento. Inténtalo de nuevo más tarde.' },
          { quoted: msg }
        );
      }

      const claimEntry = character.claimedBy?.[groupId];
      const alreadyClaimed = claimEntry ? claimEntry.user : null;

      groupCooldowns.rw = now;
      economy.lastClaim = {
        id: character.id,
        key: character.key,
        name: character.name,
        anime: character.anime,
        gender: character.gender,
        value: character.value,
        rarity: character.rarity,
        claimed: !!alreadyClaimed,
        claimedBy: alreadyClaimed,
        timestamp: now,
        invoker: sender,
      };
      saveDB();

      const creatorName = getCharacterCreatorName(character);
      const estadoTxt = alreadyClaimed
        ? (db.users?.[alreadyClaimed]?.name || alreadyClaimed.split('@')[0])
        : 'Libre';

      const cap = buildRwCaption(character, estadoTxt, creatorName, sender);

      const rwResult = await sock.sendMessage(
        jid,
        { ...imageData, caption: cap },
        { quoted: msg }
      );
      rememberRwResultMessage(jid, rwResult);

      const audio = db.characterAudios?.[character.key];
      if (audio && require('fs').existsSync(audio)) {
        const notice = await sock.sendMessage(
          jid,
          { text: t(sender, 'rw.audio_notice') },
          { quoted: msg }
        );
        rememberRwResultMessage(jid, notice);

        const audioMessage = await sock.sendMessage(
          jid,
          { audio: require('fs').readFileSync(audio), mimetype: 'audio/mpeg', ptt: false },
          { quoted: msg }
        );
        rememberRwResultMessage(jid, audioMessage);
      }
    } catch (e: any) {
      console.error(e?.stack || e);
      await sock.sendMessage(jid, { text: '● Error al buscar personaje.' }, { quoted: msg });
    }
  };
}
