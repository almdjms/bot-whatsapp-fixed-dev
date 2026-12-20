// commands/economia/baltop.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleBaltop(ctx: BotContext) {
  const { db, getBotCurrency } = ctx as any;

  return async function handleBaltop(sock: any, msg: any, args: string[]) {
    const _btCur = getBotCurrency(sock);
    const page = parseInt(args[0]) || 1;
    const perPage = 10;
    const ranking: any[] = [];

    for (const [id, u] of Object.entries(db.users || {})) {
      const user = u as any;
      let total = 0;
      for (const groupId in (db.groups || {})) {
        const eco = db.groups[groupId]?.economy?.[id];
        if (!eco) continue;
        total += (eco.coins || 0) + (eco.bank || 0);
      }
      ranking.push({ id, name: user.name || 'Usuario', total });
    }

    ranking.sort((a, b) => b.total - a.total);
    const pages = Math.max(1, Math.ceil(ranking.length / perPage));
    const slice = ranking.slice((page - 1) * perPage, page * perPage);

    if (!slice.length) {
      return sock.sendMessage(msg.key.remoteJid, { text: ' Página vacía.' }, { quoted: msg });
    }

    let text = `Top Usuarios con más ${_btCur} (global)\n\n`;
    slice.forEach((u, i) => {
      text += `☆ ${(page - 1) * perPage + i + 1} » ${u.name}\n✤ ${_btCur} \`${u.total.toLocaleString()}\`\n\n`;
    });
    text += ` Página \`${page}/${pages}\``;

    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  };
}
