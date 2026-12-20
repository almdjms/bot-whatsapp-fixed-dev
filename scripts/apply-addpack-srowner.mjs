// scripts/apply-addpack-srowner.mjs
// Permite a owner secundario con rango "Sr. Owner" usar /addpack.
// Idempotente. Backup de index.ts.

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

// Guard actual dentro de handleAddPack
const anchorOld = [
  "async function handleAddPack(sock, msg, sender, args) {",
  "  const jid = msg.key.remoteJid;",
  "",
  "  if (!isMainOwnerId(sender)) {",
].join('\n');

// Nuevo guard: principal OR secundario con rango Sr. Owner
const guardNew = [
  "async function handleAddPack(sock, msg, sender, args) {",
  "  const jid = msg.key.remoteJid;",
  "",
  "  // ADD_PACK_SROWNER_V1: owner principal o secondary owner con rango Sr. Owner",
  "  let __addPackAllowed = isMainOwnerId(sender);",
  "  if (!__addPackAllowed && isSecondaryOwnerId(sender)) {",
  "    let __addPackRank = '';",
  "    try {",
  "      __addPackRank = typeof __getSecondaryRank === 'function' ? __getSecondaryRank(sender) : '';",
  "    } catch {}",
  "    const __addPackRankKey = (typeof __normalizeRankKey === 'function') ? __normalizeRankKey(__addPackRank) : String(__addPackRank || '').toLowerCase().replace(/[^a-z]/g, '');",
  "    if (__addPackRankKey === 'srowner') __addPackAllowed = true;",
  "  }",
  "  if (!__addPackAllowed) {",
].join('\n');

if (src.includes('ADD_PACK_SROWNER_V1')) {
  log.push('[guard] ya aplicado');
} else if (src.includes(anchorOld)) {
  src = src.replace(anchorOld, guardNew);
  changed++;
  log.push('[guard] ok');
} else {
  log.push('[guard] anchor no encontrado');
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