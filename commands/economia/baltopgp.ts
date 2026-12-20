// commands/economia/baltopgp.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleBaltopgp(ctx: BotContext) {
  const { db, getBotCurrency, getGroupEconomy, characterKeyMap } = ctx as any;

  return async function handleBaltopgp(sock: any, msg: any, args: string[]) {
    const _bgpCur = getBotCurrency(sock);
    const groupId = msg.key.remoteJid;
    const group = db.groups[groupId];
    if (!group) return;

    const users: any[] = [];
    for (const userId of Object.keys(group.harems || {})) {
      const eco = getGroupEconomy(groupId, userId);
      let gen = 0;
      const harem = group.harems[userId] || [];
      for (const char of harem) {
        const original = characterKeyMap.get(char.key);
        gen += Number(original?.coinGen || 0);
      }
      users.push({
        id: userId,
        name: db.users?.[userId]?.name || 'Usuario',
        coins: (eco.coins || 0) + (eco.bank || 0),
        gen,
      });
    }

    users.sort((a, b) => b.coins - a.coins);

    const page = parseInt(args[0]) || 1;
    const perPage = 10;
    const pages = Math.max(1, Math.ceil(users.length / perPage));
    const slice = users.slice((page - 1) * perPage, page * perPage);

    let text = `Top Usuarios con más ${_bgpCur} (grupo)\n\n`;
    slice.forEach((u, i) => {
      text += `☆ ${(page - 1) * perPage + i + 1} » ${u.name}\n✤ ${_bgpCur} \`${u.coins.toLocaleString()}\`\n`;
    });
    text += `\n Página \`${page}/${pages}\``;

    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  };
}
