// commands/economia/daily.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleDaily(ctx: BotContext) {
  const {
    db, saveDB, initUser, getGroupEconomy, getBotCurrency,
    t, tRaw,
    getChileDayKey, shiftDayKey, getUserLastDailyDay, getMsUntilChileMidnight,
  } = ctx as any;

  return async function handleDaily(sock: any, msg: any, groupId: string, sender: string) {
    const user = initUser(sender);
    const eco = getGroupEconomy(groupId, sender);
    const now = Date.now();

    const today = getChileDayKey(now);
    const lastDay = getUserLastDailyDay(user);

    if (lastDay === today) {
      const w = Math.ceil(getMsUntilChileMidnight(now) / 1000);
      const h = Math.floor(w / 3600);
      const m = Math.floor((w % 3600) / 60);
      const s = w % 60;
      return sock.sendMessage(
        msg.key.remoteJid,
        { text: tRaw(sender, 'daily.cooldown', { hours: h, minutes: m, seconds: s }) },
        { quoted: msg }
      );
    }

    if (lastDay !== shiftDayKey(today, -1)) user.dailyStreak = 0;
    user.dailyStreak = Math.min((user.dailyStreak || 0) + 1, 364);

    const earned = user.dailyStreak * 100000;
    eco.coins = (eco.coins || 0) + earned;

    user.lastDailyGlobal = now;
    user.lastDailyDay = today;
    user.lastDailyGroupId = groupId;
    saveDB();

    const nextDay = Math.min(user.dailyStreak + 1, 364);
    const nextReward = nextDay * 100000;

    let text = t(sender, 'daily.success', {
      earned: earned.toLocaleString(),
      streak: user.dailyStreak,
      next: nextDay,
      nextReward: nextReward.toLocaleString(),
      currency: getBotCurrency(sock),
    });

    if (user.dailyStreak >= 364) text += t(sender, 'daily.limit');

    await sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
  };
}
