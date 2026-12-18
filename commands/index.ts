// commands/index.ts
// Registro central de comandos migrados a módulos.
// El switch gigante de index.ts consulta este mapa ANTES de su propio switch.
// Si el comando no está aquí, cae al switch original (cero regresión).

import type { BotContext } from '../lib/context.js';
import { createHandleRw } from './gacha/rw.js';
import { createHandleRwp } from './gacha/rwp.js';
import { createHandleHarem } from './gacha/harem.js';
import { createHandleWinfo } from './gacha/winfo.js';
import { createHandleSell } from './gacha/sell.js';
import { createHandleWork } from './economia/work.js';
import { createHandleDaily } from './economia/daily.js';
import { createHandleBaltop } from './economia/baltop.js';
import { createHandleBaltopgp } from './economia/baltopgp.js';
import { createHandleTopGems } from './economia/topgems.js';
import { createHandleTopWaifu } from './gacha/topwaifu.js';
import { createHandleLvl } from './perfil/lvl.js';
import { createHandleTopken } from './economia/topken.js';
import { createHandleSticker } from './multimedia/sticker.js';
import { Client } from '@gradio/client'; // HD_API_CASCADE_V1

export interface CommandCtx {
  sock: any;
  msg: any;
  jid: string;
  sender: string;
  args: string[];
  command: string;
  groupId: string;
}

export type CommandHandler = (c: CommandCtx) => Promise<any> | any;

export function buildCommandMap(ctx: BotContext): Record<string, CommandHandler> {
  const handleRw = createHandleRw(ctx);
  const handleRwp = createHandleRwp(ctx);

  const handleHarem = createHandleHarem(ctx);
  const handleWinfo = createHandleWinfo(ctx);
  const handleSell = createHandleSell(ctx);
  const handleWork = createHandleWork(ctx);
  const handleDaily = createHandleDaily(ctx);
  const handleBaltop = createHandleBaltop(ctx);
  const handleBaltopgp = createHandleBaltopgp(ctx);
  const handleTopGems = createHandleTopGems(ctx);
  const handleTopWaifu = createHandleTopWaifu(ctx);
  const handleLvl = createHandleLvl(ctx);
const handleTopken = createHandleTopken(ctx);
const handleSticker = createHandleSticker(ctx);

  const map: Record<string, CommandHandler> = {
    // gacha
    rw:  (c) => handleRw(c.sock, c.msg, c.groupId, c.sender),
    rwp: (c) => handleRwp(c.sock, c.msg, c.args, c.groupId, c.sender),
    harem: (c) => handleHarem(c.sock, c.msg, c.groupId, c.sender, c.args, []),
    winfo: (c) => handleWinfo(c.sock, c.msg, c.args.join(' '), c.groupId),
    sell:  (c) => handleSell(c.sock, c.msg, c.args, c.groupId, c.sender),
    topwaifu: (c) => handleTopWaifu(c.sock, c.msg, c.args),

    // economía
    work:  (c) => handleWork(c.sock, c.msg, c.groupId, c.sender),
    w:     (c) => handleWork(c.sock, c.msg, c.groupId, c.sender),  // alias
    daily: (c) => handleDaily(c.sock, c.msg, c.groupId, c.sender),
    baltop: (c) => handleBaltop(c.sock, c.msg, c.args),
    baltopgp: (c) => handleBaltopgp(c.sock, c.msg, c.args),
    topgems: (c) => handleTopGems(c.sock, c.msg, c.args),

    // perfil
    lvl:    (c) => handleLvl(c.sock, c.jid, c.msg, c.sender),
    level:  (c) => handleLvl(c.sock, c.jid, c.msg, c.sender),  // alias
topken: (c) => handleTopken(c.sock, c.msg, c.args, c.jid, c.sender),
s: (c) => handleSticker(c.sock, c.msg, c.args, c.jid, c.sender),
  };

  return map;
}

export async function runModularCommand(
  ctx: BotContext,
  commandCtx: CommandCtx
): Promise<boolean> {
  const map = buildCommandMap(ctx);
  const handler = map[commandCtx.command];
  if (!handler) return false; // no está migrado → el switch original lo maneja

  console.log('[MODULAR] Ejecutando:', commandCtx.command);   
  try {
    await handler(commandCtx);
  } catch (error) {
    console.error(
      '[MODULAR] Error ejecutando comando',
      commandCtx.command,
      error instanceof Error ? error.stack || error.message : error
    );

    try {
      await commandCtx.sock.sendMessage(
        commandCtx.jid,
        { text: '❌ Ocurrió un error al ejecutar el comando. Inténtalo de nuevo.' },
        { quoted: commandCtx.msg }
      );
    } catch (sendError) {
      console.error(
        '[MODULAR] No se pudo notificar el error del comando',
        commandCtx.command,
        sendError instanceof Error ? sendError.message : sendError
      );
    }
  }
  return true;
}
