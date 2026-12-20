// scripts/apply-staff-fan-rwp-fix.mjs
// 1) Aviso al staff de su primer fan (cuando fans pasa de 0 a 1),
//    en UN solo grupo con /events on donde esté el staff.
// 2) /rwp falla por falta de imagen -> guarda fallo; cuando /addimg
//    agrega imagen a ese personaje, avisa (citando el /rwp fallido)
//    a cada usuario/grupo que falló con ese personaje.
// Idempotente. Backup de index.ts antes de escribir.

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

// ═════════════════════════════════════════════════════════════
// A) Helper: avisar primer fan en UN grupo con events on
//    donde esté el staff.
// ═════════════════════════════════════════════════════════════
const fanHelper = [
  "",
  "// STAFF_FIRST_FAN_NOTIFY_V1",
  "async function __notifyStaffFirstFan(sock, staffId, fanId, fanName) {",
  "  try {",
  "    const groups = (typeof db !== 'undefined' && db && db.groups) ? db.groups : {};",
  "    const candidates = [];",
  "    for (const gid of Object.keys(groups)) {",
  "      const g = groups[gid];",
  "      if (!g) continue;",
  "      const eventsOn = !!(g.events || g.eventsOn || g.events2);",
  "      if (!eventsOn) continue;",
  "      candidates.push(gid);",
  "    }",
  "    if (!candidates.length) {",
  "      console.log('[STAFF-FAN] sin grupos con events on para avisar primer fan');",
  "      return;",
  "    }",
  "    const staffMention = '@' + String(staffId).split('@')[0];",
  "    const text = '>\\u2A2A< \\u00A1 ' + staffMention + ' tu primer fan !\\n> *' + (fanName || String(fanId).split('@')[0]) + '*';",
  "    let sent = false;",
  "    for (const gid of candidates) {",
  "      try {",
  "        const meta = await sock.groupMetadata(gid);",
  "        const ids = (meta.participants || []).map(p => p && (p.id || p.jid || p.lid)).filter(Boolean);",
  "        const inGroup = ids.some(id => id === staffId || String(id).split('@')[0] === String(staffId).split('@')[0]);",
  "        if (!inGroup) continue;",
  "        await sock.sendMessage(gid, { text, mentions: [staffId] });",
  "        sent = true;",
  "        break;",
  "      } catch (e) {",
  "        console.log('[STAFF-FAN] error en grupo', gid, e?.message || e);",
  "      }",
  "    }",
  "    if (!sent) {",
  "      console.log('[STAFF-FAN] el staff no está en ningún grupo con events on; aviso omitido');",
  "    }",
  "  } catch (e) {",
  "    console.error('[STAFF-FAN] error general:', e?.message || e);",
  "  }",
  "}",
  "",
].join('\n');

// Insertar helper antes de "async function handleEvents("
const anchorEventsFn = "async function handleEvents(";
if (src.includes('__notifyStaffFirstFan')) {
  log.push('[fan-helper] ya aplicado');
} else if (src.includes(anchorEventsFn)) {
  src = src.replace(anchorEventsFn, fanHelper + '\n' + anchorEventsFn);
  changed++;
  log.push('[fan-helper] ok');
} else {
  log.push('[fan-helper] anchor handleEvents no encontrado');
}

// ═════════════════════════════════════════════════════════════
// B) fans++ : insertar aviso de primer fan tras cada incremento
// ═════════════════════════════════════════════════════════════
const fanAnchor = [
  "      claimed[character.id].push(sender);",
  "      db.staffStats[character.creator].fans++;",
  "    }",
].join('\n');

const fanInsert = [
  "      claimed[character.id].push(sender);",
  "      db.staffStats[character.creator].fans++;",
  "      if (db.staffStats[character.creator].fans === 1) {",
  "        const __fanName = (db.users?.[sender]?.name) || String(sender).split('@')[0];",
  "        void __notifyStaffFirstFan(sock, character.creator, sender, __fanName);",
  "      }",
  "    }",
].join('\n');

if (src.includes('__notifyStaffFirstFan(sock, character.creator')) {
  log.push('[fan-hook] ya aplicado');
} else {
  const parts = src.split(fanAnchor);
  const count = parts.length - 1;
  if (count >= 1) {
    src = parts.join(fanInsert);
    changed += count;
    log.push('[fan-hook] ok x' + count);
  } else {
    log.push('[fan-hook] anchor no encontrado');
  }
}

// ═════════════════════════════════════════════════════════════
// C) handleRwp: guardar fallo de imagen (cuando !imageData)
// ═════════════════════════════════════════════════════════════
const rwpAnchor = [
  "    if (!imageData) {",
  "      try {",
  "        await notifyEvents(",
  "          sock,",
  "          \"\\u274C Error de imagen (/rwp)\\n\\nPersonaje: \" + target.name + \"\\nID: \" + target.id + \"\\nSolicitado por: @\" + String(sender).split(\"@\")[0],",
  "          [sender]",
  "        );",
  "      } catch (e) {}",
  "      return sock.sendMessage(jid, { text: t(sender, 'rwp.image_error', { id: target.id }) }, { quoted: msg });",
  "    }",
].join('\n');

const rwpInsert = [
  "    if (!imageData) {",
  "      try {",
  "        await notifyEvents(",
  "          sock,",
  "          \"\\u274C Error de imagen (/rwp)\\n\\nPersonaje: \" + target.name + \"\\nID: \" + target.id + \"\\nSolicitado por: @\" + String(sender).split(\"@\")[0],",
  "          [sender]",
  "        );",
  "      } catch (e) {}",
  "      // RWP_FAIL_TRACK_V1: guardar fallo para avisar cuando se arregle con /addimg",
  "      try {",
  "        db.rwpFailed ??= {};",
  "        db.rwpFailed[target.id] ??= [];",
  "        const __already = db.rwpFailed[target.id].some(f => f && f.sender === sender && f.groupId === groupId);",
  "        if (!__already) {",
  "          db.rwpFailed[target.id].push({",
  "            groupId: groupId,",
  "            sender: sender,",
  "            name: target.name,",
  "            at: Date.now(),",
  "            quotedMsg: msg",
  "          });",
  "          saveDB();",
  "        }",
  "      } catch (e) { console.log('[RWP-FAIL] error guardando fallo:', e?.message || e); }",
  "      return sock.sendMessage(jid, { text: t(sender, 'rwp.image_error', { id: target.id }) }, { quoted: msg });",
  "    }",
].join('\n');

if (src.includes('RWP_FAIL_TRACK_V1')) {
  log.push('[rwp-fail] ya aplicado');
} else if (src.includes(rwpAnchor)) {
  src = src.replace(rwpAnchor, rwpInsert);
  changed++;
  log.push('[rwp-fail] ok');
} else {
  log.push('[rwp-fail] anchor no encontrado');
}

// ═════════════════════════════════════════════════════════════
// D) handleAddImg: tras guardar imagen, avisar a los que fallaron
// ═════════════════════════════════════════════════════════════
const addImgAnchor = [
  "  const total = getCharacterImages(character.key).length;",
].join('\n');

const addImgInsert = [
  "  // RWP_FIX_NOTIFY_V1: si este personaje tenía fallos de /rwp, avisar",
  "  if (added > 0 && db.rwpFailed && Array.isArray(db.rwpFailed[character.id]) && db.rwpFailed[character.id].length) {",
  "    const __fails = db.rwpFailed[character.id];",
  "    for (const f of __fails) {",
  "      try {",
  "        await sock.sendMessage(",
  "          f.groupId,",
  "          {",
  "            text: '\\u270E *El Staff arreglo el error intenta de nuevo.*\\n> */rwp ' + character.name + '*'",
  "          },",
  "          f.quotedMsg ? { quoted: f.quotedMsg } : undefined",
  "        );",
  "      } catch (e) { console.log('[RWP-FIX] error avisando:', e?.message || e); }",
  "    }",
  "    delete db.rwpFailed[character.id];",
  "    saveDB();",
  "  }",
  "",
  "  const total = getCharacterImages(character.key).length;",
].join('\n');

if (src.includes('RWP_FIX_NOTIFY_V1')) {
  log.push('[addimg-fix] ya aplicado');
} else if (src.includes(addImgAnchor)) {
  src = src.replace(addImgAnchor, addImgInsert);
  changed++;
  log.push('[addimg-fix] ok');
} else {
  log.push('[addimg-fix] anchor total no encontrado');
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