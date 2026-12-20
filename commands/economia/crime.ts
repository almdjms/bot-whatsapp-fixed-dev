// commands/economia/crime.ts
import { buildXmasText } from './xmas-templates.js';

interface CrimeContext {
  getGroupCooldowns: (groupId: string, sender: string) => any;
  getGroupEconomy: (groupId: string, sender: string) => any;
  getBotCurrency: (sock: any) => string;
  saveDB: () => void;
  t: (sender: string, key: string, vars?: any) => string;
}

export async function handleCrime(
  sock: any,
  msg: any,
  groupId: string,
  sender: string,
  ctx: CrimeContext
) {
  const { getGroupCooldowns, getGroupEconomy, getBotCurrency, saveDB, t } = ctx;
  const cooldowns = getGroupCooldowns(groupId, sender);
  const eco = getGroupEconomy(groupId, sender);
  const now = Date.now();

  if (now - cooldowns.crime < 300000) {
    const w = Math.ceil((300000 - (now - cooldowns.crime)) / 1000);
    return sock.sendMessage(msg.key.remoteJid, {
      text: t(sender, 'crime.cooldown', {
        minutes: Math.floor(w / 60),
        seconds: w % 60
      })
    }, { quoted: msg });
  }

  const earned = Math.floor(Math.random() * 50000) + 50000;
  eco.coins = (eco.coins || 0) + earned;
  cooldowns.crime = now;
  saveDB();

  const originalText = t(sender, 'crime.success', {
    earned: earned.toLocaleString(),
    currency: getBotCurrency(sock)
  });

  const finalText = buildXmasText('crime', true, earned, eco.coins, originalText);

  await sock.sendMessage(msg.key.remoteJid, { text: finalText }, { quoted: msg });
}