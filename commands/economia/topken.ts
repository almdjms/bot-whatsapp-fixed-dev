// commands/economia/topken.ts
// Comando /topken — ranking paginado de cofres abiertos SIN menciones
import type { BotContext } from '../../lib/context.js';

export function createHandleTopken(ctx: BotContext) {
  const { db } = ctx;
  return async (sock: any, msg: any, args: string[], jid: string, sender: string) => {
    const pageArg = args[0] ? parseInt(args[0]) : 1;
    const itemsPerPage = 10;

    const usersArray = Object.entries(db.users || {}).map(([userJid, data]: [string, any]) => ({
      jid: userJid,
      name: data?.name || 'Usuario Desconocido',
      cofres: Number(data?.cofresAbiertos) || 0
    }));

    const filteredUsers = usersArray.filter((u: any) => u.cofres > 0);

    if (filteredUsers.length === 0) {
      return sock.sendMessage(jid, {
        text: '📭 No hay datos de cofres abiertos registrados aún.'
      }, { quoted: msg });
    }

    filteredUsers.sort((a: any, b: any) => b.cofres - a.cofres);

    const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
    const currentPage = Math.max(1, Math.min(pageArg || 1, totalPages));
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const pageUsers = filteredUsers.slice(startIndex, endIndex);

    let message = '🏆 *TOP COFRES ABIERTOS* 🏆\n';
    message += '📄 Página ' + currentPage + '/' + totalPages + '\n\n';

    pageUsers.forEach((user: any, index: number) => {
      const rank = startIndex + index + 1;
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank + '.';
      message += medal + ' ' + user.name + ': ' + user.cofres + ' cofres\n';
    });

    message += '\n> Usa /topken [número] para ver otra página.';

    return sock.sendMessage(jid, { text: message }, { quoted: msg });
  };
}
