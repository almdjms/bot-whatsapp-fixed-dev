// commands/gacha/topwaifu.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleTopWaifu(ctx: BotContext) {
  const { db } = ctx as any;

  return async function handleTopWaifu(sock: any, msg: any, args: string[]) {
    const page = Math.max(1, Number(args[0]) || 1);
    const perPage = 10;
    const chatId = msg.key.remoteJid;
    const ranking: any[] = [];

    for (const [id, u] of Object.entries(db.users || {})) {
      const user = u as any;
      if (!user.waifu) continue;
      const groupLigues = user.waifu.groupLigues?.[chatId] || {};
      const ligueEntries = Object.values(groupLigues);
      const ligues = ligueEntries.length;
      if (ligues <= 0) continue;

      const total = ligueEntries.reduce((sum: number, ligue: any) => sum + (Number(ligue?.love) || 0), 0);
      const max = Math.max(...ligueEntries.map((ligue: any) => Number(ligue?.love || 0)));

      ranking.push({
        id,
        name: user.name || id.split('@')[0],
        total,
        max,
        ligues,
      });
    }

    ranking.sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return b.ligues - a.ligues;
    });

    if (!ranking.length) {
      return sock.sendMessage(msg.key.remoteJid, {
        text: '♯ ɴᴏ ʜᴀʏ ʟɪɢᴜᴇs ᴇɴ ᴇsᴛᴇ ɢʀᴜᴘᴏ\n　⁀➷ ᴜsᴀ ʟɪɢᴜᴇ `Personaje`',
      }, { quoted: msg });
    }

    const pages = Math.max(1, Math.ceil(ranking.length / perPage));
    const safePage = Math.min(page, pages);
    const slice = ranking.slice((safePage - 1) * perPage, safePage * perPage);

    let text = `✧₊˚⊹♡ 㬏 ᴡᴀɪғᴜ ᴛᴏᴘ ” ʀᴀɴᴋɪɴɢ ᴅᴇ ʟɪɢᴜᴇs ♡⊹˚₊✧\n\n　　✧ ᴘáɢɪɴᴀ ${safePage}/${pages} ✧\n\n`;

    let pos = (safePage - 1) * perPage + 1;
    for (const user of slice) {
      let medal = '🏅';
      if (pos === 1) medal = '🥇';
      else if (pos === 2) medal = '🥈';
      else if (pos === 3) medal = '🥉';

      const percent = Math.min(100, user.max);
      const filled = Math.max(0, Math.min(10, Math.round(percent / 10)));
      const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);

      text += `♯ ${pos}. ${medal} ${user.name}\n　⁀➷ ᴛᴏᴛᴀʟ: ${user.total}% ⋆ ʟɪɢᴜᴇs: ${user.ligues} ⋆ ᴍáx: ${user.max}%\n　　[${bar}]\n\n`;
      pos++;
    }

    text += `　　✧ ᴘáɢɪɴᴀ ${safePage}/${pages} ⋆ ᴜsᴀ /topwaifu ${Math.min(safePage + 1, pages)} ✧`;

    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  };
}
