// scripts/apply-fan-name-fix.mjs
// Corrige el nombre del fan en el aviso de primer fan:
//  - db.users[sender].name || pushName || msg.pushName || número
// Aplica en reclamo (17109) y vote (17202).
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

// ── Reclamo (character.creator)
const oldReclamo = "const __fanName = (db.users?.[sender]?.name) || String(sender).split('@')[0];";
const newReclamo = "const __fanName = (db.users?.[sender]?.name) || (db.users?.[sender]?.pushName) || (msg && msg.pushName) || String(sender).split('@')[0];";

if (src.includes("const __fanName = (db.users?.[sender]?.name) || (db.users?.[sender]?.pushName)")) {
  log.push('[reclamo] ya aplicado');
} else if (src.includes(oldReclamo)) {
  src = src.replace(oldReclamo, newReclamo);
  changed++;
  log.push('[reclamo] ok');
} else {
  log.push('[reclamo] anchor no encontrado');
}

// ── Vote (char.creator) — el hook del vote usa db.users?.[sender]?.name también
// Busca la línea del vote
const voteOld = "const __fanName = (db.users?.[sender]?.name) || String(sender).split('@')[0];";
// Si el reclamo ya se reemplazó, la línea del vote sigue igual (mismo texto),
// así que replace global con contador:
const before = src.split(voteOld).length - 1;
if (before > 0) {
  src = src.split(voteOld).join(newReclamo);
  changed += before;
  log.push('[vote] ok x' + before);
} else {
  log.push('[vote] no quedan coincidencias (ya reemplazado o no existe)');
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