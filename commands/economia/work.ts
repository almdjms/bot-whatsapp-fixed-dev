// commands/economia/work.ts
// Handler modular para /work y /w con diseños navideños temporales

import { buildXmasText } from './xmas-templates.js';

interface WorkContext {
  getGroupCooldowns: (groupId: string, sender: string) => any;
  getGroupEconomy: (groupId: string, sender: string) => any;
  getBotCurrency: (sock: any) => string;
  saveDB: () => void;
  t: (sender: string, key: string, vars?: any) => string;
}

/**
 * Factory function que crea el handler de /work.
 * Acepta tanto un BotContext completo como un objeto con las funciones específicas.
 */
export function createHandleWork(ctx: any) {
  // Extraer las funciones del contexto (soporta ambos patrones)
  const getGroupCooldowns = ctx.getGroupCooldowns || ctx.economy?.getGroupCooldowns;
  const getGroupEconomy = ctx.getGroupEconomy || ctx.economy?.getGroupEconomy;
  const getBotCurrency = ctx.getBotCurrency || ctx.economy?.getBotCurrency;
  const saveDB = ctx.saveDB || ctx.db?.saveDB;
  const t = ctx.t || ctx.i18n?.t || ((sender: string, key: string, vars?: any) => {
    // Fallback: generar texto básico si no hay traductor
    if (key === 'w.cooldown' && vars) return `⏳ Espera ${vars.seconds}s para trabajar.`;
    if (key === 'w.success' && vars) return `☆ Hoy trabajaste durante varias horas y finalmente llegó tu merecido pago. Ganaste \`${vars.earned}\` ${vars.currency}.`;
    return key;
  });

  if (!getGroupCooldowns || !getGroupEconomy || !saveDB) {
    console.error('[WORK] Contexto incompleto. Faltan funciones requeridas.');
    console.error('[WORK] Disponible:', Object.keys(ctx));
  }

  return async function handleWork(sock: any, msg: any, groupId: string, sender: string) {
    if (!getGroupCooldowns || !getGroupEconomy || !saveDB) {
      return sock.sendMessage(msg.key.remoteJid, {
        text: '❌ Error interno: contexto de economía no disponible.'
      }, { quoted: msg });
    }

    const cooldowns = getGroupCooldowns(groupId, sender);
    const eco = getGroupEconomy(groupId, sender);
    const now = Date.now();

    // ── Cooldown de 15 segundos ──
    if (now - (cooldowns.work || 0) < 15000) {
      const w = Math.ceil((15000 - (now - (cooldowns.work || 0))) / 1000);
      return sock.sendMessage(msg.key.remoteJid, {
        text: t(sender, 'w.cooldown', { seconds: w })
      }, { quoted: msg });
    }

    // ── Calcular recompensa (lógica original) ──
    const earned = Math.floor(Math.random() * 500) + 100;
    eco.coins = (eco.coins || 0) + earned;
    cooldowns.work = now;
    saveDB();

    // ── Texto original (fallback para después del 01/01/2027) ──
    const currency = typeof getBotCurrency === 'function' ? getBotCurrency(sock) : 'monedas';
    const originalText = t(sender, 'w.success', {
      earned: earned.toLocaleString(),
      currency
    });

    // ── Aplicar diseño navideño si está activo ──
    const finalText = buildXmasText('work', true, earned, eco.coins, originalText);

    await sock.sendMessage(msg.key.remoteJid, { text: finalText }, { quoted: msg });
  };
}