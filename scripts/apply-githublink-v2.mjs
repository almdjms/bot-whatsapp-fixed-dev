// scripts/apply-githublink-v2.mjs
// Reemplaza handleGithubLink viejo (solo texto) por la version nueva:
//  - Imagen OG de GitHub + URL en caption (descarga con fetch -> buffer).
//  - Permiso: owner principal o secondary owner con rango Sr. Owner.
// Idempotente por version marker GITHUBLINK_V2. Backup.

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

const REPO_URL = 'https://github.com/almdjms/bot-whatsapp-fixed-dev';
const OG_IMAGE = 'https://opengraph.githubassets.com/1/almdjms/bot-whatsapp-fixed-dev';

// ── 1) Reemplazar la función vieja (desde 'async function handleGithubLink' hasta el '}' de cierre)
const fnStart = 'async function handleGithubLink(sock, msg, jid) {';
const fnEnd = '  }, { quoted: msg });\n}';

const sIdx = src.indexOf(fnStart);
if (sIdx === -1) {
  log.push('[func] start no encontrado');
} else {
  const eIdx = src.indexOf(fnEnd, sIdx);
  if (eIdx === -1) {
    log.push('[func] end no encontrado');
  } else {
    const oldBlock = src.slice(sIdx, eIdx + fnEnd.length);
    if (oldBlock.includes('GITHUBLINK_V2')) {
      log.push('[func] ya aplicado');
    } else {
      const newBlock = `// GITHUBLINK_V2: imagen GitHub + URL, permiso owner/Sr. Owner
async function handleGithubLink(sock, msg, jid, sender) {
  // Permitido: owner principal o secondary owner con rango Sr. Owner
  let __allowed = (typeof isMainOwnerId === 'function' && isMainOwnerId(sender));
  if (!__allowed && typeof isSecondaryOwnerId === 'function' && isSecondaryOwnerId(sender)) {
    let __rank = '';
    try { __rank = (typeof __getSecondaryRank === 'function') ? __getSecondaryRank(sender) : ''; } catch {}
    const __rankKey = (typeof __normalizeRankKey === 'function')
      ? __normalizeRankKey(__rank)
      : String(__rank || '').toLowerCase().replace(/[^a-z]/g, '');
    if (__rankKey === 'srowner') __allowed = true;
  }
  if (!__allowed) {
    await sock.sendMessage(jid, { text: '❌ Solo el owner principal o un Sr. Owner pueden usar /githublink.' }, { quoted: msg });
    return;
  }

  const repoUrl = '${REPO_URL}';
  const ogImage = '${OG_IMAGE}';
  const caption = '📦 *Repositorio del bot:*\\n' + repoUrl;

  try {
    const res = await fetch(ogImage);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error('buffer vacío');
    await sock.sendMessage(jid, { image: buf, caption }, { quoted: msg });
  } catch (e) {
    console.log('[GITHUBLINK] fallo imagen, enviando texto:', e?.message || e);
    await sock.sendMessage(jid, { text: caption }, { quoted: msg });
  }
}`;
      src = src.slice(0, sIdx) + newBlock + src.slice(eIdx + fnEnd.length);
      changed++;
      log.push('[func] reemplazada');
    }
  }
}

// ── 2) Actualizar case 'githublink' para pasar sender
const caseOld = `case 'githublink': await handleGithubLink(sock, msg, jid); break;`;
const caseNew = `case 'githublink': await handleGithubLink(sock, msg, jid, sender); break;`;
if (src.includes(caseNew)) {
  log.push('[case] ya aplicado');
} else if (src.includes(caseOld)) {
  src = src.replace(caseOld, caseNew);
  changed++;
  log.push('[case] ok');
} else {
  log.push('[case] anchor no encontrado');
}

console.log(log.join('\n'));

if (changed > 0) {
  try {
    const backup = file + '.bak-' + Date.now();
    fs.copyFileSync(file, backup);
    fs.writeFileSync(file, eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src, 'utf8');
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