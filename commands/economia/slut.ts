// commands/economia/slut.ts
import { buildXmasText } from './xmas-templates.js';

interface SlutContext {
  getGroupCooldowns: (groupId: string, sender: string) => any;
  getGroupEconomy: (groupId: string, sender: string) => any;
  getBotCurrency: (sock: any) => string;
  saveDB: () => void;
  t: (sender: string, key: string, vars?: any) => string;
}

export async function handleSlut(
  sock: any,
  msg: any,
  groupId: string,
  sender: string,
  ctx: SlutContext
) {
  const { getGroupCooldowns, getGroupEconomy, getBotCurrency, saveDB, t } = ctx;
  const cooldowns = getGroupCooldowns(groupId, sender);
  const eco = getGroupEconomy(groupId, sender);
  const now = Date.now();

  if (now - cooldowns.slut < 240000) {
    const w = Math.ceil((240000 - (now - cooldowns.slut)) / 1000);
    return sock.sendMessage(msg.key.remoteJid, {
      text: t(sender, 'slut.cooldown', {
        minutes: Math.floor(w / 60),
        seconds: w % 60
      })
    }, { quoted: msg });
  }

  const earned = Math.floor(Math.random() * 5000) + 10000;
  eco.coins = (eco.coins || 0) + earned;
  cooldowns.slut = now;
  saveDB();

  const originalText = t(sender, 'slut.success', {
    earned: earned.toLocaleString(),
    currency: getBotCurrency(sock)
  });

  const finalText = buildXmasText('slut', true, earned, eco.coins, originalText);

  await sock.sendMessage(msg.key.remoteJid, { text: finalText }, { quoted: msg });
}