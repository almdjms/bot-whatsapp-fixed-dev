// scripts/apply-githublink.mjs
// /githublink: muestra imagen de GitHub con la URL del repo.
// Permitido: owner principal + secondary owner con rango Sr. Owner.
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

const REPO_URL = 'https://github.com/almdjms/bot-whatsapp-fixed-dev';
const OG_IMAGE = 'https://opengraph.githubassets.com/1/almdjms/bot-whatsapp-fixed-dev';

const caseDatosAnchor = `case 'datos': await handleDatos(sock, msg, jid, sender, isOwner); break;`;

const funcCode = `
// GITHUBLINK_V1: /githublink — imagen de GitHub + URL del repo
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
  try {
    await sock.sendMessage(jid, {
      image: { url: ogImage },
      caption: '📦 *Repositorio del bot:*\\n' + repoUrl
    }, { quoted: msg });
  } catch (e) {
    await sock.sendMessage(jid, {
      text: '📦 *Repositorio del bot:*\\n' + repoUrl
    }, { quoted: msg });
  }
}

`;

if (src.includes('GITHUBLINK_V1')) {
  log.push('[func] ya aplicado');
} else if (src.includes(caseDatosAnchor)) {
  src = src.replace(caseDatosAnchor, funcCode + '\n      ' + caseDatosAnchor);
  changed++;
  log.push('[func] ok');
} else {
  log.push('[func] anchor case datos no encontrado');
}

const caseNew = `case 'githublink': await handleGithubLink(sock, msg, jid, sender); break;\n      ` + caseDatosAnchor;

if (src.includes("case 'githublink':")) {
  log.push('[case] ya aplicado');
} else if (src.includes(caseDatosAnchor)) {
  src = src.replace(caseDatosAnchor, caseNew);
  changed++;
  log.push('[case] ok');
} else {
  log.push('[case] anchor case datos no encontrado');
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