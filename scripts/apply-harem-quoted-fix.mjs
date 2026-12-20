// scripts/apply-harem-quoted-fix.mjs
// Arregla /harem citando: leer contextInfo directo (conversation+cita)
// y, si target es @lid sin harem, resolver a JID/número.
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

const oldCtx = `    const __hCtx =
      msg.message?.extendedTextMessage?.contextInfo ||
      msg.message?.imageMessage?.contextInfo ||
      msg.message?.videoMessage?.contextInfo ||
      msg.message?.documentMessage?.contextInfo ||
      null;`;

const newCtx = `    const __hCtx =
      msg.message?.extendedTextMessage?.contextInfo ||
      msg.message?.imageMessage?.contextInfo ||
      msg.message?.videoMessage?.contextInfo ||
      msg.message?.documentMessage?.contextInfo ||
      msg.message?.contextInfo ||
      null;`;

if (src.includes('msg.message?.contextInfo ||')) {
  log.push('[ctx] ya aplicado');
} else if (src.includes(oldCtx)) {
  src = src.replace(oldCtx, newCtx);
  changed++;
  log.push('[ctx] ok');
} else {
  log.push('[ctx] anchor no encontrado');
}

// Fallback: si target es @lid y no hay harem, resolver a JID/número
const oldTarget = `  let target = __haremQuotedTarget || __haremMentionTarget || (mentioned.length ? mentioned[0] : null) || sender;
  const harem = db.groups[groupId]?.harems?.[target] || [];`;

const newTarget = `  let target = __haremQuotedTarget || __haremMentionTarget || (mentioned.length ? mentioned[0] : null) || sender;
  // HAREM_QUOTED_TARGET_V7: si target es @lid y no hay harem, intentar resolver
  if (target && String(target).endsWith('@lid') && !(db.groups[groupId]?.harems?.[target])) {
    try {
      const __resolved = (typeof resolveLid === 'function') ? resolveLid(target) : null;
      if (__resolved && db.groups[groupId]?.harems?.[__resolved]) target = __resolved;
      else {
        // probar por número (sin @)
        const __num = String(target).replace(/@.*$/, '');
        const __found = Object.keys(db.groups[groupId]?.harems || {}).find(k => String(k).replace(/@.*$/, '') === __num);
        if (__found) target = __found;
      }
    } catch {}
  }
  console.log('[HAREM TARGET]', target, '| quoted:', __haremQuotedTarget, '| mention:', __haremMentionTarget, '| mentioned0:', mentioned.length ? mentioned[0] : null, '| sender:', sender);
  const harem = db.groups[groupId]?.harems?.[target] || [];`;

if (src.includes('HAREM_QUOTED_TARGET_V7')) {
  log.push('[target] ya aplicado');
} else if (src.includes(oldTarget)) {
  src = src.replace(oldTarget, newTarget);
  changed++;
  log.push('[target] ok');
} else {
  log.push('[target] anchor no encontrado');
}

console.log(log.join('\n'));

if (changed > 0) {
  try {
    const backup = file + '.bak-' + Date.now();
    fs.copyFileSync(file, backup);
    fs.writeFileSync(file, eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src, 'utf8');
    console.log('Cambios:', changed, '| backup:', backup);
    console.log('Siguiente: npm run build && npm start');
  } catch (err) {
    console.error('Error escribiendo:', err?.message || err);
    process.exit(1);
  }
} else {
  console.log('Sin cambios');
}