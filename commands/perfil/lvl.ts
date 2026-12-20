// commands/perfil/lvl.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleLvl(ctx: BotContext) {
  const { db, initUser, xpForLevel } = ctx as any;

  return async function handleLvl(
    sock: any,
    jid: string,
    msg: any,
    sender: string,
    explicitTarget: string | null = null
  ) {
    // LVL_QUOTED_TARGET_V13 (modular)

    const __sameId = (a: any, b: any) => {
      if (!a || !b) return false;
      const x = String(a).trim().toLowerCase();
      const y = String(b).trim().toLowerCase();
      if (x === y) return true;
      const xn = x.split('@')[0].split(':')[0].replace(/\D/g, '');
      const yn = y.split('@')[0].split(':')[0].replace(/\D/g, '');
      return !!xn && xn === yn;
    };

    let __lvlTargetUser: string | null =
      explicitTarget && !__sameId(explicitTarget, sender)
        ? explicitTarget
        : null;

    if (!__lvlTargetUser) {
      const __lCtx =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo ||
        msg.message?.documentMessage?.contextInfo ||
        null;

      const __cands: string[] = [];
      const __push = (v: any) => {
        if (!v) return;
        const s = String(v).trim();
        if (!s || s.endsWith('@g.us')) return;
        if (!__cands.includes(s)) __cands.push(s);
      };
      __push(__lCtx?.participant);
      __push(__lCtx?.participantPn);
      __push(__lCtx?.participantAlt);
      if (Array.isArray(__lCtx?.mentionedJid) && __lCtx.mentionedJid.length) {
        __push(__lCtx.mentionedJid[0]);
      }

      const __expanded: string[] = [];
      for (const __c of __cands) {
        __expanded.push(__c);
        if (__c.toLowerCase().endsWith('@lid')) {
          const __mapped =
            (db.missionLidToJid && db.missionLidToJid[__c]) ||
            null;
          if (__mapped) __expanded.push(__mapped);
        } else {
          for (const [__lid, __phone] of Object.entries(
            db.missionLidToJid || {}
          )) {
            if (String(__phone).toLowerCase() === __c.toLowerCase()) {
              __expanded.push(__lid);
              break;
            }
          }
        }
      }

      for (const __c of __expanded) {
        if (!__c || __sameId(__c, sender)) continue;
        if (db.users && db.users[__c]) {
          __lvlTargetUser = __c;
          break;
        }
      }
      if (!__lvlTargetUser) {
        for (const __c of __expanded) {
          if (__c && !__sameId(__c, sender)) {
            __lvlTargetUser = __c;
            break;
          }
        }
      }

      console.log(
        '[LVL-MODULAR-DIAG] target=', __lvlTargetUser,
        '| cands=', JSON.stringify(__cands),
        '| expanded=', JSON.stringify(__expanded),
        '| sender=', sender
      );
    }

    if (!__lvlTargetUser) {
      __lvlTargetUser = sender;
    }

    const user = initUser(
      __lvlTargetUser,
      __sameId(__lvlTargetUser, sender) ? msg.pushName : undefined
    );

    if (!user) {
      return sock.sendMessage(
        jid,
        { text: '❌ No pude cargar los datos del usuario.' },
        { quoted: msg }
      );
    }

    const xp = user.xp || 0;
    const level = user.level || 1;
    const currentLevelXp = xpForLevel(level);
    const nextLevelXp = xpForLevel(level + 1);
    const xpInLevel = Math.max(0, xp - currentLevelXp);
    const xpNeeded = Math.max(1, nextLevelXp - currentLevelXp);
    const progress = Math.max(0, Math.floor((xpInLevel / xpNeeded) * 100));

    const topOrden = Object.entries(db.users || {}).sort((a: any, b: any) => {
      const la = a[1].level || 0;
      const lb = b[1].level || 0;
      if (lb !== la) return lb - la;
      return (b[1].xp || 0) - (a[1].xp || 0);
    });
    const rankLvl =
      topOrden.findIndex(([id]: any) => __sameId(id, __lvlTargetUser)) + 1;
    const topPageLvl = Math.max(1, Math.ceil(rankLvl / 10));

    const nf = (n: any) => Number(n || 0).toLocaleString('en-US');
    const estiloNombre = (s: any) =>
      [...String(s || 'Usuario')]
        .map(c => {
          const n = c.charCodeAt(0);
          if (n >= 65 && n <= 90)
            return String.fromCodePoint(0x1D468 + n - 65);
          if (n >= 97 && n <= 122)
            return String.fromCodePoint(0x1D482 + n - 97);
          return c;
        })
        .join('');

        // LVL_ASCII_APPLYLANG_V24
    let text;

    {
      const __rawText =
        "➩ `" + estiloNombre(user.name) + " ও`\n\n" +
        "✶ Level ➛ `" + level + "`\n" +
        "∞ Experience ➛ `" + nf(xp) + "`\n" +
        "✧ Progress ➛ `" + nf(xpInLevel) + " ↹ " + nf(xpNeeded) + " (" + progress + "%)`\n" +
        "≛ Rank ➛ `" + rankLvl + "/top " + topPageLvl + "`\n\n" +
        "⚘ Total commands `" + nf(user.totalCommands) + "`";

      try {
        const __lang = typeof ctx.getUserLanguage === 'function'
          ? ctx.getUserLanguage(sender)
          : 'ES';

        const __style = typeof ctx.applyLangStyle === 'function'
          ? ctx.applyLangStyle
          : null;

        text = __style ? __style(__rawText, __lang) : __rawText;
      } catch (e) {
        console.error('[LVL] applyLangStyle error:', e?.message || e);
        text = __rawText;
      }
    }

    await sock.sendMessage(jid, { text }, { quoted: msg });
  };
}

