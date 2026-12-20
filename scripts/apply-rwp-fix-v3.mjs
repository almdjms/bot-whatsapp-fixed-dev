// scripts/apply-rwp-fix-v3.mjs
// Guarda fallo de /rwp SIEMPRE que se devuelva rwp.image_error (por key e id).
// En /addimg, si added > 0 y existe fallo por key o id, avisa y limpia.
// Idempotente. Backup.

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

// ── 1) Reemplazar todo el bloque actual de guardado (RWP_FAIL_TRACK_V1)
//     por una versión que guarda SIEMPRE bajo id y key, con await saveDB()
const startMarker = "// RWP_FAIL_TRACK_V1: guardar fallo para avisar cuando se arregle con /addimg";
const endMarker = "return sock.sendMessage(jid, { text: t(sender, 'rwp.image_error'";

const sIdx = src.indexOf(startMarker);
if (sIdx === -1) {
  log.push('[rwp-save] start no encontrado');
} else {
  const eIdx = src.indexOf(endMarker, sIdx);
  if (eIdx === -1) {
    log.push('[rwp-save] end no encontrado');
  } else {
    const oldBlock = src.slice(sIdx, eIdx);
    if (oldBlock.includes('RWP_FAIL_TRACK_V3')) {
      log.push('[rwp-save] ya aplicado');
    } else {
      const newBlock = [
        "// RWP_FAIL_TRACK_V3: guardar fallo SIEMPRE (por id y key)",
        "      try {",
        "        db.rwpFailed ??= {};",
        "        const __rwpKeys = [String(target.id), String(target.key || '')].filter(Boolean);",
        "        const __entry = {",
        "          groupId: groupId,",
        "          sender: sender,",
        "          name: target.name,",
        "          at: Date.now(),",
        "          quotedMsg: msg",
        "        };",
        "        for (const k of __rwpKeys) {",
        "          db.rwpFailed[k] ??= [];",
        "          const __already = db.rwpFailed[k].some(f => f && f.sender === sender && f.groupId === groupId);",
        "          if (!__already) db.rwpFailed[k].push(__entry);",
        "        }",
        "        console.log('[RWP-FAIL-V3] guardado para', __rwpKeys.join(','), '| sender=', sender, '| group=', groupId);",
        "        await saveDB();",
        "      } catch (e) { console.log('[RWP-FAIL-V3] error guardando:', e?.message || e); }",
        "      ",
      ].join('\n');
      src = src.slice(0, sIdx) + newBlock + src.slice(eIdx);
      changed++;
      log.push('[rwp-save] ok');
    }
  }
}

// ── 2) Reemplazar el bloque de aviso en /addimg por versión key+id
const addStart = "// RWP_FIX_NOTIFY_V1: si este personaje tenía fallos de /rwp, avisar";
const addEnd = "  const total = getCharacterImages(character.key).length;";

const aIdx = src.indexOf(addStart);
if (aIdx === -1) {
  log.push('[addimg-fix] start no encontrado');
} else {
  const aeIdx = src.indexOf(addEnd, aIdx);
  if (aeIdx === -1) {
    log.push('[addimg-fix] end no encontrado');
  } else {
    const oldAdd = src.slice(aIdx, aeIdx);
    if (oldAdd.includes('RWP_FIX_NOTIFY_V3')) {
      log.push('[addimg-fix] ya aplicado');
    } else {
      const newAdd = [
        "// RWP_FIX_NOTIFY_V3: si este personaje tenía fallos de /rwp, avisar (key o id)",
        "  try {",
        "    const __rwpFindKeys = [String(character.id), String(character.key || '')].filter(Boolean);",
        "    const __rwpFailsAll = [];",
        "    if (db.rwpFailed) {",
        "      for (const k of __rwpFindKeys) {",
        "        if (Array.isArray(db.rwpFailed[k])) __rwpFailsAll.push(...db.rwpFailed[k]);",
        "      }",
        "    }",
        "    const __seen = new Set();",
        "    const __unique = [];",
        "    for (const f of __rwpFailsAll) {",
        "      const sig = String(f && f.sender) + '@' + String(f && f.groupId);",
        "      if (__seen.has(sig)) continue;",
        "      __seen.add(sig);",
        "      __unique.push(f);",
        "    }",
        "    console.log('[RWP-FIX-V3] added=', added, 'keys=', __rwpFindKeys.join(','), 'falls=', __unique.length);",
        "    if (added > 0 && __unique.length) {",
        "      for (const f of __unique) {",
        "        try {",
        "          await sock.sendMessage(",
        "            f.groupId,",
        "            { text: '\\u270E *El Staff arreglo el error intenta de nuevo.*\\n> */rwp ' + character.name + '*' },",
        "            f.quotedMsg ? { quoted: f.quotedMsg } : undefined",
        "          );",
        "        } catch (e) { console.log('[RWP-FIX-V3] error avisando:', e?.message || e); }",
        "      }",
        "      for (const k of __rwpFindKeys) { try { delete db.rwpFailed[k]; } catch {} }",
        "      await saveDB();",
        "    }",
        "  } catch (e) { console.log('[RWP-FIX-V3] error general:', e?.message || e); }",
        "",
      ].join('\n');
      src = src.slice(0, aIdx) + newAdd + src.slice(aeIdx);
      changed++;
      log.push('[addimg-fix] ok');
    }
  }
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