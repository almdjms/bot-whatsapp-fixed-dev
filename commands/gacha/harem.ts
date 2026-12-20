import type { BotContext } from '../../lib/context.js';

export function createHandleHarem(ctx: BotContext) {
  const { db, saveDB, t, liveCharValue, liveCharName, characterKeyMap } = ctx as any;

  return async function handleHarem(sock: any, msg: any, groupId: string, sender: string, args: string[], mentioned: string[]) {
    if (!Array.isArray(mentioned)) mentioned = [];
    if (!mentioned.length) {
      mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    }
    
    const target = mentioned.length ? mentioned[0] : sender;
    const harem = db.groups[groupId]?.harems?.[target] || [];

    // Auto-limpieza de harems desincronizados
    let cleaned = false;
    for (let i = harem.length - 1; i >= 0; i--) {
      const h = harem[i];
      if (!h || !h.key) { harem.splice(i, 1); cleaned = true; continue; }
      const c = characterKeyMap.get(h.key);
      if (!c) continue;
      const owner = c.claimedBy?.[groupId]?.user;
      if (!owner || owner !== target) { harem.splice(i, 1); cleaned = true; }
    }
    if (cleaned) { try { saveDB(); } catch {} }

    if (!harem.length) {
      return sock.sendMessage(msg.key.remoteJid, { text: t(sender, 'harem.empty') }, { quoted: msg });
    }

    const page = parseInt((args || []).find(a => /^\d+$/.test(a)) as any) || 1;
    const perPage = 20;
    const sorted = [...harem].sort((a: any, b: any) => liveCharValue(b) - liveCharValue(a));
    const total = sorted.length;
    const pages = Math.ceil(total / perPage);
    const slice = sorted.slice((page - 1) * perPage, page * perPage);

    // ==========================================
    // CÁLCULOS AUTOMÁTICOS DE LOS DATOS
    // ==========================================
    let totalCoinsGen = 0;
    let totalValue = 0;
    
    for (const char of harem) {
      const original = characterKeyMap.get(char.key);
      totalCoinsGen += Number(original?.coinGen || 0);
      totalValue += Number(liveCharValue(char) || 0);
    }

    // Formatear ganancia (Ej: 21.4M/h gems, 500K/h gems, etc.)
    let gainStr = '';
    if (totalCoinsGen >= 1000000000) {
      gainStr = (totalCoinsGen / 1000000000).toFixed(1).replace(/\.0$/, '') + 'B';
    } else if (totalCoinsGen >= 1000000) {
      gainStr = (totalCoinsGen / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    } else if (totalCoinsGen >= 1000) {
      gainStr = (totalCoinsGen / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    } else {
      gainStr = totalCoinsGen.toString();
    }
    gainStr += '/h gems';

    // Formatear valor total con puntos como separador de miles
    const totalValueStr = totalValue.toLocaleString('es-ES').replace(/,/g, '.');

    const username = db.users[target]?.name || 'Usuario';

    // ==========================================
    // NUEVO DISEÑO DEL MENSAJE
    // ==========================================
    let txt = `*ᯓ★  ${username}  ◌Ⳋ𝅄*\n`;
    txt += `> ✿ Pᥱɾsoᥒᥲjᥱs » \`${harem.length}\`\n`;
    txt += `> ✿ Gᥲᥒᥲᥒᥴιᥲ » \`${gainStr}\`\n`;
    txt += `> ✿ En total  » \`${total}\` pjs\n`;
    txt += `> ✿ Valor total  » \`${totalValueStr}\`\n\n`;

    // Lista de personajes con paginación
    slice.forEach((c: any) => {
      const val = Number(liveCharValue(c) || 0).toLocaleString('es-ES').replace(/,/g, '.');
      txt += `» *${liveCharName(c)}* (${val})\n`;
    });

    txt += `\n> ❀ _Pᥲɡιᥒᥲ *${page}* Ꮷᥱ *${pages}*_`;

    await sock.sendMessage(msg.key.remoteJid, { text: txt }, { quoted: msg });
  };
}