// scripts/apply-rwp-steal.mjs
// Ajusta el robo de /rw y /rwp:
//  - Ventana total 40s (20s protección + 20s robo).
//  - Aviso de robo cuando un usuario distinto al invocador reclama en la ventana de robo.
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

// ── 1) Cambiar 30000 por 40000 en el bloque de expiración de /c
const oldExpire = `  if (elapsed > 30000) {
    economy.lastClaim = null;
    saveDB();
    return sock.sendMessage(
      jid,
      {
        text:
          '〩 𝘕𝘰 𝘩𝘢𝘺 𝘯𝘪𝘯𝘨𝘶𝘯 𝘱𝘦𝘳𝘴𝘰𝘯𝘢𝘫𝘦 𝘱𝘦𝘯𝘥𝘪𝘦𝘯𝘵𝘦.\\n' +
          '> 𝘏𝘢𝘻 𝘱𝘳𝘪𝘮𝘦𝘳𝘰 \`/𝘳𝘸\`.'
      },
      { quoted: msg }
    );
  }`;

const newExpire = `  if (elapsed > 40000) {
    economy.lastClaim = null;
    saveDB();
    return sock.sendMessage(
      jid,
      {
        text:
          '〩 𝘕𝘰 𝘩𝘢𝘺 𝘯𝘪𝘯𝘨𝘶𝘯 𝘱𝘦𝘳𝘴𝘰𝘯𝘢𝘫𝘦 𝘱𝘦𝘯𝘥𝘪𝘦𝘯𝘵𝘦.\\n' +
          '> 𝘏𝘢𝘻 𝘱𝘳𝘪𝘮𝘦𝘳𝘰 \`/𝘳𝘸\`.'
      },
      { quoted: msg }
    );
  }`;

if (src.includes('if (elapsed > 40000)')) {
  log.push('[expire] ya aplicado');
} else if (src.includes(oldExpire)) {
  src = src.replace(oldExpire, newExpire);
  changed++;
  log.push('[expire] 30000 -> 40000 ok');
} else {
  log.push('[expire] anchor no encontrado');
}

// ── 2) Detectar robo y avisar
// El robo es: sender !== lc.invoker && elapsed >= 20000 && elapsed <= 40000
// Insertar justo antes de "const character = characterKeyMap.get(lc.key);"
const stealAnchor = `  const character = characterKeyMap.get(lc.key);`;

const stealInsert = `  const isSteal = sender !== lc.invoker && elapsed >= 20000 && elapsed <= 40000;
  let stealNotice = null;
  if (isSteal) {
    try {
      const __victimId = lc.invoker;
      const __victimName = db.users?.[__victimId]?.name || String(__victimId || '').split('@')[0] || 'Usuario';
      const __thiefId = sender;
      const __thiefName = db.users?.[__thiefId]?.name || String(__thiefId || '').split('@')[0] || 'Usuario';
      stealNotice =
        '⚔️ *ROBO DE PERSONAJE*\\n' +
        '> \`' + __thiefName + '\` robó a \`' + lc.name + '\` de \`' + __victimName + '\`';
    } catch (e) {}
  }

  const character = characterKeyMap.get(lc.key);`;

if (src.includes('const isSteal = sender !== lc.invoker')) {
  log.push('[steal-detect] ya aplicado');
} else if (src.includes(stealAnchor)) {
  src = src.replace(stealAnchor, stealInsert);
  changed++;
  log.push('[steal-detect] ok');
} else {
  log.push('[steal-detect] anchor no encontrado');
}

// ── 3) Enviar el aviso de robo antes del mensaje de claim
// Insertar justo antes de "let claimText ="
const claimAnchor = `  let claimText =`;

const claimInsert = `  if (stealNotice) {
    try { await sock.sendMessage(jid, { text: stealNotice }, { quoted: msg }); } catch (e) {}
  }

  let claimText =`;

if (src.includes('if (stealNotice) {')) {
  log.push('[steal-notice] ya aplicado');
} else if (src.includes(claimAnchor)) {
  src = src.replace(claimAnchor, claimInsert);
  changed++;
  log.push('[steal-notice] ok');
} else {
  log.push('[steal-notice] anchor no encontrado');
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