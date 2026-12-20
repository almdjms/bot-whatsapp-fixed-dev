// commands/multimedia/sticker.ts
// Comando /s — forward nativo si ya es sticker (preserva audio)
import type { BotContext } from '../../lib/context.js';

export function createHandleSticker(ctx: BotContext) {
  return async (sock: any, msg: any, args: string[], jid: string, sender: string) => {
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
    const quoted = ctxInfo?.quotedMessage;

    if (!quoted) {
      return sock.sendMessage(jid, {
        text: '⚠️ Responde a un sticker o imagen para convertirla.'
      }, { quoted: msg });
    }

    // Si ya es sticker → forward nativo (preserva audio y metadatos)
    if (quoted.stickerMessage) {
      return sock.sendMessage(jid, {
        forward: {
          key: {
            remoteJid: jid,
            fromMe: false,
            id: ctxInfo.stanzaId,
            participant: ctxInfo.participant
          },
          message: quoted
        }
      }, { quoted: msg });
    }

    return sock.sendMessage(jid, {
      text: '⚠️ Por ahora solo reenvío stickers. Para videos usa /saudio.'
    }, { quoted: msg });
  };
}
