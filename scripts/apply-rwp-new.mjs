// scripts/apply-rwp-new.mjs
// Reemplaza la lógica de rwpFailed por una versión simple y garantizada.
// - En handleRwp: guarda fallo en db.rwpFailed[key] cuando !imageData.
// - En handleAddImg: avisa si added > 0 y hay fallo para character.key.
// Idempotente. Backup de index.ts.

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
const log = [];

function replaceBetween(startAnchor, endAnchor, newText, label) {
  const s = src.indexOf(startAnchor);
  if (s === -1) { log.push(`[${label}] start no encontrado`); return; }
  const e = src.indexOf(endAnchor, s);
  if (e === -1) { log.push(`[${label}] end no encontrado`); return; }
  const old = src.slice(s, e);
  if (old.includes('RWP_NEW_V1')) { log.push(`[${label}] ya aplicado`); return; }
  src = src.slice(0, s) + newText + src.slice(e);
  changed++;
  log.push(`[${label}] reemplazado`);
}

// ── 1) handleRwp: reemplazar el bloque V3 de guardado por el nuevo
const rwpStart = "// RWP_FAIL_TRACK_V3: guardar fallo SIEMPRE (por id y key)";
const rwpEnd = "return sock.sendMessage(jid, { text: t(sender, 'rwp.image_error', { id: target.id }) }, { quoted: msg });";

const rwpNew = `// RWP_NEW_V1: guardar fallo por key SIEMPRE que !imageData
      try {
        db.rwpFailed ??= {};
        const __key = String(target.key || target.id || '');
        if (__key) {
          db.rwpFailed[__key] ??= [];
          const __already = db.rwpFailed[__key].some(f => f && f.sender === sender && f.groupId === groupId);
          if (!__already) {
            db.rwpFailed[__key].push({
              groupId: groupId,
              sender: sender,
              name: target.name,
              at: Date.now(),
              quotedMsg: msg
            });
          }
          console.log('[RWP-FAIL-NEW] key=', __key, 'sender=', sender, 'group=', groupId, 'total=', db.rwpFailed[__key].length);
          saveDB();
        }
      } catch (e) { console.log('[RWP-FAIL-NEW] error:', e?.message || e); }
      `;

replaceBetween(rwpStart, rwpEnd, rwpNew, 'rwp-fail');

// ── 2) handleAddImg: reemplazar el bloque V3 de aviso por el nuevo
const addStart = "// RWP_FIX_NOTIFY_V3: si este personaje tenía fallos de /rwp, avisar (key o id)";
const addEnd = "  const total = getCharacterImages(character.key).length;";

const addNew = `// RWP_NEW_V1: avisar si se agregó imagen local y hay fallo para esta key
  try {
    if (added > 0) {
      const __key = String(character.key || character.id || '');
      const __fails = (db.rwpFailed && __key && Array.isArray(db.rwpFailed[__key])) ? db.rwpFailed[__key] : [];
      console.log('[RWP-FIX-NEW] key=', __key, 'added=', added, 'fails=', __fails.length);
      if (__fails.length) {
        for (const f of __fails) {
          try {
            await sock.sendMessage(
              f.groupId,
              { text: '\\u270E *El Staff arreglo el error intenta de nuevo.*\\n> */rwp ' + character.name + '*' },
              f.quotedMsg ? { quoted: f.quotedMsg } : undefined
            );
          } catch (e) { console.log('[RWP-FIX-NEW] error avisando:', e?.message || e); }
        }
        delete db.rwpFailed[__key];
        saveDB();
      }
    }
  } catch (e) { console.log('[RWP-FIX-NEW] error:', e?.message || e); }
  `;

replaceBetween(addStart, addEnd, addNew, 'addimg-fix');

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