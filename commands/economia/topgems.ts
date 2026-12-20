// commands/economia/topgems.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleTopGems(ctx: BotContext) {
  const { db } = ctx as any;

  return async function handleTopGems(sock: any, msg: any, args: string[]) {
    const page = parseInt(args[0]) || 1;
    const perPage = 10;
    const ranking: any[] = [];

    for (const [id, u] of Object.entries(db.users || {})) {
      const user = u as any;
      if (!user || typeof user !== 'object') continue;
      const total = Number(user.gems) || 0;
      if (total <= 0) continue;
      ranking.push({ id, name: user.name || 'Usuario', total });
    }

    ranking.sort((a, b) => b.total - a.total);

    if (!ranking.length) {
      return sock.sendMessage(msg.key.remoteJid, {
        text: '◈ Ningún usuario tiene gemas todavía.',
      }, { quoted: msg });
    }

    const pages = Math.max(1, Math.ceil(ranking.length / perPage));
    const slice = ranking.slice((page - 1) * perPage, page * perPage);

    if (!slice.length) {
      return sock.sendMessage(msg.key.remoteJid, { text: '◈ Página vacía.' }, { quoted: msg });
    }

    let text = `💎 Top Usuarios con más Gemas (global)\n\n`;
    slice.forEach((u, i) => {
      text += `☆ ${(page - 1) * perPage + i + 1} » ${u.name}\n✤ 💎 Gemas \`${u.total.toLocaleString()}\`\n\n`;
    });
    text += ` Página \`${page}/${pages}\``;

    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  };
}
