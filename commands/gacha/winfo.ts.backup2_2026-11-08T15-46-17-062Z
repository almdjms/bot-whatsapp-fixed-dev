// commands/gacha/winfo.ts
import type { BotContext } from '../../lib/context.js';


// WINFO_CALCULAR_PROBABILIDAD_V1: fórmula compartida con index.ts
function calcularProbabilidad(valor: number): number {
  const inicial = 60;
  const minimo = 0.1;
  const valorInicial = 50;
  const valorLimite = 18000;
  const progreso = (valor - valorInicial) / (valorLimite - valorInicial);
  return Math.max(minimo, inicial - progreso * (inicial - minimo));
}

export function createHandleWinfo(ctx: BotContext) {
  const { db, findCharacter, getCharacterMedia, getCharacterCreatorName, t } = ctx as any;

  const __fmt = (val: any) => {
    const n = Number(val) || 0;
    const abs = Math.abs(n);
    const trimTrailing = (s: string) => s.replace(/\.?0+$/, '');
    if (abs >= 1e15) return trimTrailing((n / 1e15).toFixed(2)) + 'Q';
    if (abs >= 1e12) return trimTrailing((n / 1e12).toFixed(2)) + 'T';
    if (abs >= 1e9) return trimTrailing((n / 1e9).toFixed(2)) + 'B';
    if (abs >= 1e6) return trimTrailing((n / 1e6).toFixed(2)) + 'M';
    return Math.floor(n).toLocaleString('en-US');
  };

  return async function handleWinfo(sock: any, msg: any, query: string, groupId: string) {
    const sender = msg.key.participant || msg.key.remoteJid;

    if (!query) {
      return sock.sendMessage(msg.key.remoteJid, { text: t(sender, 'winfo.usage') }, { quoted: msg });
    }

    const char = findCharacter(query.toLowerCase().trim());
    if (!char) {
      return sock.sendMessage(msg.key.remoteJid, { text: t(sender, 'winfo.not_found') }, { quoted: msg });
    }

    const owner = char.claimedBy?.[groupId]?.user || null;
    const estado = owner ? (db.users?.[owner]?.name || owner.split('@')[0]) : 'Libre';
    const creatorName = getCharacterCreatorName(char);
    const coinsg = char.coinGen || 0;
    const oddsLine = char.displayOdds
      ? `\n◈ *Probabilidad* » \`1 en ${Number(char.displayOdds).toLocaleString('en-US')}\``
      : '';

    const cap = `\u2727 *Nombre* » \`${char.name}\`\n\u273F *Anime* » \`${char.anime}\`\n\uD83D\uDF1A *Género* » \`${char.gender || 'Desconocido'}\`\n\u265B *Estado* » \`${estado}\`\n$ *Coinsg* » \`${__fmt(coinsg)} /hora\`\n\n\u2730 *Rareza* » \`${char.rarity || 'Comun'}\`\n\u272F *Valor* » \`${__fmt(char.value)}\`\n\u225B *Chance* » \`${calcularProbabilidad(Number(char.value) || 0).toFixed(2)}%\`\n> \u2605 *Creador* » \`${creatorName}\`${oddsLine}`;

    try {
      const imageData = await getCharacterMedia(char);
      if (imageData) {
        return sock.sendMessage(msg.key.remoteJid, { ...imageData, caption: cap }, { quoted: msg });
      }
    } catch (e) { console.log('WINFO IMG ERROR:', e); }

    return sock.sendMessage(msg.key.remoteJid, { text: cap }, { quoted: msg });
  };
}
