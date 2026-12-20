// scripts/apply-kpop-vender-kjs.mjs  (v2 robusta: sin backticks ni emojis crudos)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'index.ts');

if (!fs.existsSync(file)) { console.error('index.ts no encontrado:', file); process.exit(1); }

const raw = fs.readFileSync(file, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let src = raw.replace(/\r\n/g, '\n');
let changed = 0;
const log = [];

const anchorReset = "      case 'resetkpop':";

const funcs = [
  "",
  "// ============================================================",
  "// KPOP_VENDER_V1 - /kpopvender y /kjs",
  "// ============================================================",
  "function __kpopNormalize(s) {",
  "  return String(s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').trim();",
  "}",
  "",
  "function __kpopResolveTarget(sock, msg, sender) {",
  "  const ctx =",
  "    msg?.message?.extendedTextMessage?.contextInfo ||",
  "    msg?.message?.imageMessage?.contextInfo ||",
  "    msg?.message?.videoMessage?.contextInfo ||",
  "    msg?.message?.conversation?.contextInfo ||",
  "    null;",
  "  const mentioned = Array.isArray(ctx?.mentionedJid) ? ctx.mentionedJid : [];",
  "  const quoted = ctx?.participant || null;",
  "  return mentioned[0] || quoted || sender;",
  "}",
  "",
  "function __kpopEnsureUser(userId) {",
  "  db.kpopUsers ??= {};",
  "  if (!db.kpopUsers[userId]) {",
  "    db.kpopUsers[userId] = { kps: 1000, jps: 0, collection: {} };",
  "  }",
  "  const u = db.kpopUsers[userId];",
  "  if (typeof u.kps !== 'number') u.kps = 1000;",
  "  if (typeof u.jps !== 'number') u.jps = 0;",
  "  if (!u.collection || typeof u.collection !== 'object') u.collection = {};",
  "  if (typeof u.spentKps !== 'number') u.spentKps = 0;",
  "  if (typeof u.spentJps !== 'number') u.spentJps = 0;",
  "  if (typeof u.earnedKps !== 'number') u.earnedKps = 0;",
  "  if (typeof u.earnedJps !== 'number') u.earnedJps = 0;",
  "  return u;",
  "}",
  "",
  "function __kpopFormatNum(val) {",
  "  const n = Number(val) || 0;",
  "  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\\.0$/, '') + 'B';",
  "  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\\.0$/, '') + 'M';",
  "  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\\.0$/, '') + 'k';",
  "  return n.toString();",
  "}",
  "",
  "async function handleKpopVender(sock, msg, sender, args) {",
  "  const jid = msg.key.remoteJid;",
  "  const rawArgs = args.join(' ').trim();",
  "  if (!rawArgs) {",
  "    return sock.sendMessage(jid, {",
  "      text: '\\u25C8 Uso:\\n/kpopvender <personaje> / <rareza>\\n/kpopvender <personaje> / <rareza> / <cantidad>'",
  "    }, { quoted: msg });",
  "  }",
  "  const parts = rawArgs.split('/').map(x => x.trim()).filter(Boolean);",
  "  if (parts.length < 2 || parts.length > 3) {",
  "    return sock.sendMessage(jid, {",
  "      text: '\\u274C Formato invalido. Usa: /kpopvender <personaje> / <rareza> [/ <cantidad>]'",
  "    }, { quoted: msg });",
  "  }",
  "  const nombre = parts[0];",
  "  const rarezaRaw = parts[1];",
  "  const cantidadRaw = parts[2];",
  "  const rarezaNorm = __kpopNormalize(rarezaRaw);",
  "  let cantidad = 1;",
  "  if (cantidadRaw !== undefined) {",
  "    if (!/^\\d+$/.test(cantidadRaw) || Number(cantidadRaw) <= 0) {",
  "      return sock.sendMessage(jid, { text: '\\u274C La cantidad debe ser un numero entero mayor que 0.' }, { quoted: msg });",
  "    }",
  "    cantidad = Number(cantidadRaw);",
  "  }",
  "  const kpopUser = __kpopEnsureUser(sender);",
  "  const cards = db.kpopCards || [];",
  "  const card = cards.find(c =>",
  "    __kpopNormalize(c.name) === __kpopNormalize(nombre) &&",
  "    __kpopNormalize(c.rarity) === rarezaNorm",
  "  );",
  "  if (!card) {",
  "    return sock.sendMessage(jid, {",
  "      text: '\\u274C No existe la carta *' + nombre + '* de rareza *' + rarezaRaw + '*.'",
  "    }, { quoted: msg });",
  "  }",
  "  const copies = kpopUser.collection[card.id];",
  "  if (!copies || copies.length < cantidad) {",
  "    return sock.sendMessage(jid, {",
  "      text: '\\u274C No tienes ' + cantidad + ' copia(s) de *' + card.name + '* (' + card.rarity + '). Tienes: ' + (copies ? copies.length : 0) + '.'",
  "    }, { quoted: msg });",
  "  }",
  "  const basePrice = Number(card.price) || 0;",
  "  let ganancia = 0;",
  "  const vendidas = copies.splice(0, cantidad);",
  "  for (const copy of vendidas) {",
  "    ganancia += copy && copy.isSigned ? basePrice * 10 : basePrice;",
  "  }",
  "  kpopUser.kps += ganancia;",
  "  kpopUser.earnedKps += ganancia;",
  "  const text =",
  "    '*\\u05B4 \\u08E9 \\u02D6 \\u08E9 Vendiste: \\u273F \\u05B4 \\u05C4*\\n' +",
  "    '> `' + card.name + '` `' + card.rarity + '` `' + (card.group || '') + '` `x' + cantidad + '`\\n\\n' +",
  "    '*\\u2730 Ganaste: ' + ganancia.toLocaleString('es-ES') + ' KPS*';",
  "  await sock.sendMessage(jid, { text }, { quoted: msg });",
  "}",
  "",
  "async function handleKjs(sock, msg, sender, args) {",
  "  const jid = msg.key.remoteJid;",
  "  const target = __kpopResolveTarget(sock, msg, sender);",
  "  const u = __kpopEnsureUser(target);",
  "  const text =",
  "    '*\\uAAF2\\u2741 KPS: ' + __kpopFormatNum(u.kps) + '*\\n' +",
  "    '*\\uAAF2\\u2741 JPS: ' + __kpopFormatNum(u.jps) + '*\\n\\n' +",
  "    '> Has gastado: *' + __kpopFormatNum(u.spentKps) + ' KPS*\\n' +",
  "    '> Has gastado: *' + __kpopFormatNum(u.spentJps) + ' JPS*\\n' +",
  "    '> Has ganado: *' + __kpopFormatNum(u.earnedKps) + ' KPS*\\n' +",
  "    '> Has ganado: *' + __kpopFormatNum(u.earnedJps) + ' JPS*';",
  "  await sock.sendMessage(jid, { text }, { quoted: msg });",
  "}",
  "",
].join('\n');

if (src.includes('handleKpopVender')) {
  log.push('[funcs] ya aplicado');
} else if (src.includes(anchorReset)) {
  src = src.replace(anchorReset, funcs + '\n' + anchorReset);
  changed++;
  log.push('[funcs] ok');
} else {
  log.push('[funcs] anchor resetkpop no encontrado');
}

const cases = [
  "      case 'kpopvender': {",
  "        await handleKpopVender(sock, msg, sender, args);",
  "        break;",
  "      }",
  "",
  "      case 'kjs': {",
  "        await handleKjs(sock, msg, sender, args);",
  "        break;",
  "      }",
  "",
  "",
].join('\n');

if (src.includes("case 'kpopvender':")) {
  log.push('[cases] ya aplicado');
} else if (src.includes(anchorReset)) {
  src = src.replace(anchorReset, cases + anchorReset);
  changed++;
  log.push('[cases] ok');
} else {
  log.push('[cases] anchor resetkpop no encontrado');
}

console.log(log.join('\n'));

if (changed > 0) {
  try {
    const backup = file + '.bak-' + Date.now();
    fs.copyFileSync(file, backup);
    const out = eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src;
    fs.writeFileSync(file, out, 'utf8');
    console.log('\nCambios aplicados:', changed);
    console.log('Backup:', backup);
    console.log('Siguiente: npm run build && npm start');
  } catch (err) {
    console.error('Error escribiendo:', err?.message || err);
    process.exit(1);
  }
} else {
  console.log('\nSin cambios que aplicar.');
}