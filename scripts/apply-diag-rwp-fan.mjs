// scripts/apply-diag-rwp-fan.mjs
// Añade logs de diagnóstico a:
//  - fans++ (reclamo y vote): aviso primer fan
//  - handleRwp fallo: guardado en rwpFailed
//  - handleAddImg: aviso cuando se arregla
// Solo logs. Idempotente. Backup de index.ts.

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

function insertAfter(anchor, insertText, label) {
  if (src.includes(insertText.split('\n')[0])) {
    log.push(`[${label}] ya aplicado`);
    return;
  }
  if (!src.includes(anchor)) {
    log.push(`[${label}] anchor no encontrado`);
    return;
  }
  src = src.replace(anchor, anchor + '\n' + insertText);
  changed++;
  log.push(`[${label}] ok`);
}

// ── 1) Diagnóstico en fans++ (reclamo): tras el incremento
const fanAnchorReclamo = "      db.staffStats[character.creator].fans++;";
const fanDiagReclamo = [
  "      console.log('[DIAG-FAN] reclamo fans++ staff=', character.creator, 'fans=', db.staffStats[character.creator].fans, 'fan=', sender);",
].join('\n');
insertAfter(fanAnchorReclamo, fanDiagReclamo, 'diag-fan-reclamo');

// ── 2) Diagnóstico en fans++ (vote)
const fanAnchorVote = "      db.staffStats[char.creator].fans++;";
const fanDiagVote = [
  "      console.log('[DIAG-FAN] vote fans++ staff=', char.creator, 'fans=', db.staffStats[char.creator].fans, 'fan=', sender);",
].join('\n');
insertAfter(fanAnchorVote, fanDiagVote, 'diag-fan-vote');

// ── 3) Diagnóstico en handleRwp fallo: dentro de RWP_FAIL_TRACK_V1
const rwpDiagAnchor = "      // RWP_FAIL_TRACK_V1: guardar fallo para avisar cuando se arregle con /addimg";
const rwpDiag = [
  "      console.log('[DIAG-RWP] fallo imagen detectado target.id=', target.id, 'target.key=', target.key, 'sender=', sender, 'groupId=', groupId);",
].join('\n');
insertAfter(rwpDiagAnchor, rwpDiag, 'diag-rwp-fail');

// ── 4) Diagnóstico en handleAddImg: antes del if de RWP_FIX_NOTIFY_V1
const addDiagAnchor = "  // RWP_FIX_NOTIFY_V1: si este personaje tenía fallos de /rwp, avisar";
const addDiag = [
  "  console.log('[DIAG-ADDIMG] added=', added, 'character.id=', character.id, 'character.key=', character.key, 'rwpFailedKeys=', db.rwpFailed ? Object.keys(db.rwpFailed) : 'undefined');",
].join('\n');
insertAfter(addDiagAnchor, addDiag, 'diag-addimg');

// ── 5) Diagnóstico en notifyStaffFirstFan: log de grupos candidatos
const fanHelperAnchor = "async function __notifyStaffFirstFan(sock, staffId, fanId, fanName) {";
const fanHelperDiag = [
  "  console.log('[DIAG-FAN-HELPER] staffId=', staffId, 'fanId=', fanId, 'fanName=', fanName);",
].join('\n');
insertAfter(fanHelperAnchor, fanHelperDiag, 'diag-fan-helper');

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