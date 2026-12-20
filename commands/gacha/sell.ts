// commands/gacha/sell.ts
import type { BotContext } from '../../lib/context.js';

export function createHandleSell(ctx: BotContext) {
  const {
    db, saveDB, initUser, getGroupEconomy,
    liveCharValue, characterKeyMap, saveCharacters, global: _g,
  } = ctx as any;

  return async function handleSell(sock: any, msg: any, args: string[], groupId: string, sender: string) {
    const name = args.join(' ').toLowerCase();
    if (!name) {
      return sock.sendMessage(msg.key.remoteJid, { text: '◈ Uso: /sell [nombre]' }, { quoted: msg });
    }

    const harem = db.groups[groupId]?.harems?.[sender] || [];
    const idx = harem.findIndex((c: any) => c.name.toLowerCase().includes(name));
    if (idx === -1) {
      return sock.sendMessage(msg.key.remoteJid, { text: '◈ No tienes ese personaje.' }, { quoted: msg });
    }

    const character = harem.splice(idx, 1)[0];
    const eco = getGroupEconomy(groupId, sender);
    const sellValue = Math.floor(liveCharValue(character) * 1.5);
    eco.coins = (eco.coins || 0) + sellValue;

    const user = initUser(sender);
    const characterValue = Math.max(0, liveCharValue(character));

    let baseGems = 0;
    if (characterValue < 15000) {
      baseGems = Math.floor(characterValue / 2000) * 100000;
    } else if (characterValue <= 15000) {
      baseGems = 500000;
    } else if (characterValue <= 16000) {
      baseGems = 800000;
    } else if (characterValue <= 18000) {
      baseGems = 1000000;
    } else if (characterValue <= 19000) {
      baseGems = 2000000;
    } else if (characterValue <= 21000) {
      baseGems = 3000000;
    } else if (characterValue <= 23000) {
      baseGems = 4000000;
    } else if (characterValue <= 25000) {
      baseGems = 5000000;
    } else if (characterValue <= 27000) {
      baseGems = 6000000;
    } else if (characterValue <= 29000) {
      baseGems = 7000000;
    } else if (characterValue <= 31000) {
      baseGems = 8000000;
    } else if (characterValue <= 33000) {
      baseGems = 9000000;
    } else if (characterValue <= 35000) {
      baseGems = 10000000;
    } else {
      baseGems = 10000000 + Math.floor((characterValue - 34000) / 2000) * 1000000;
    }

    let rarityMultiplier = 1;
    switch ((character.rarity || '').toLowerCase()) {
      case 'mod': rarityMultiplier = 3; break;
      case 'mitico':
      case 'mítico': rarityMultiplier = 2; break;
      case 'legendario': rarityMultiplier = 1; break;
    }

    const gems = baseGems * rarityMultiplier;
    user.gems = (user.gems || 0) + gems;

    const char = characterKeyMap.get(character.key);
    if (char?.claimedBy?.[groupId]?.user === sender) {
      delete char.claimedBy[groupId];
      if ((globalThis as any).ownerIndex?.[groupId]?.[sender]) {
        (globalThis as any).ownerIndex[groupId][sender].delete(character.key);
      }
      saveCharacters();
    }

    saveDB();

    await sock.sendMessage(
      msg.key.remoteJid,
      {
        text:
`☆ Vendiste *${character.name}*

?? *Coins* » ¥${sellValue.toLocaleString()}
?? *Gemas* » ${gems.toLocaleString()}`
      },
      { quoted: msg }
    );
  };
}
