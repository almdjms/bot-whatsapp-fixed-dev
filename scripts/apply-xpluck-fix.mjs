// scripts/apply-xpluck-fix.mjs
// Hace que /xpluck (suerte del grupo) afecte a getRandomCharacter.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'index.ts');

if (!fs.existsSync(file)) { console.error('index.ts no encontrado'); process.exit(1); }

const raw = fs.readFileSync(file, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let src = raw.replace(/\r\n/g, '\n');
let changed = 0;

const oldBlock = `  const user = initUser(sender);
  let best: any = null;
  const __rolls = Number(user?.rwLuckMultiplier) >= 2 ? 2 : 1;`;

const newBlock = `  const user = initUser(sender);
  let best: any = null;
  // XPLUCK_FIX_V1: la suerte del grupo (/xpluck) tambien aplica a /rw
  const __userRolls = Number(user?.rwLuckMultiplier) >= 2 ? 2 : 1;
  const __groupLuck = (typeof getGroupLuck === 'function')
    ? Math.max(1, Math.floor(Number(getGroupLuck(groupId)) || 1))
    : 1;
  const __rolls = Math.max(__userRolls, __groupLuck);`;

if (src.includes('XPLUCK_FIX_V1')) {
  console.log('[xpluck-fix] ya aplicado');
} else if (src.includes(oldBlock)) {
  src = src.replace(oldBlock, newBlock);
  changed++;
  console.log('[xpluck-fix] ok');
} else {
  console.log('[xpluck-fix] anchor no encontrado');
}

if (changed > 0) {
  const backup = file + '.bak-' + Date.now();
  fs.copyFileSync(file, backup);
  fs.writeFileSync(file, eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src, 'utf8');
  console.log('Cambios:', changed, '| backup:', backup);
  console.log('Siguiente: npm run build && npm start');
} else {
  console.log('Sin cambios');
}