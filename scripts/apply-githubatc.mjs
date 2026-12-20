// scripts/apply-githubatc.mjs
// Añade /githubatc: git add -u + git commit + git push desde WhatsApp.
// Solo owner principal. Idempotente. Backup.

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

// ── 1) Función handleGithubAtc (antes de handleDatos o de reloadw) ──
const funcAnchor = `case 'reloadw': await handleReloadW(sock, msg, jid, sender); break;`;

const funcCode = `
// GITHUBATC_V1: /githubatc [mensaje] — git add -u + commit + push
async function handleGithubAtc(sock, msg, jid, sender, args) {
  if (!isMainOwnerId(sender)) {
    await sock.sendMessage(jid, { text: '❌ Solo el owner principal puede usar /githubatc.' }, { quoted: msg });
    return;
  }
  const { execFile } = await import('child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const cwd = process.cwd();
  const commitMsg = (args && args.join(' ').trim()) || ('Actualización desde WhatsApp ' + new Date().toISOString());

  async function __run(cmd, args2) {
    try {
      const { stdout, stderr } = await execFileAsync(cmd, args2, { cwd, timeout: 60000, windowsHide: true });
      return { ok: true, out: (stdout || '').trim(), err: (stderr || '').trim() };
    } catch (e) {
      return { ok: false, out: (e.stdout || '').toString().trim(), err: (e.stderr || e.message || '').toString().trim() };
    }
  }

  const add = await __run('git', ['add', '-u']);
  if (!add.ok) {
    await sock.sendMessage(jid, { text: '❌ git add falló:\\n' + (add.err || add.out || 'sin detalle').slice(0, 500) }, { quoted: msg });
    return;
  }

  const commit = await __run('git', ['commit', '-m', commitMsg]);
  const nothing = /nothing to commit|no changes added/i.test((commit.out || '') + ' ' + (commit.err || ''));
  if (nothing) {
    await sock.sendMessage(jid, { text: 'ℹ️ No hay cambios para subir (working tree limpio).' }, { quoted: msg });
    return;
  }
  if (!commit.ok) {
    await sock.sendMessage(jid, { text: '❌ git commit falló:\\n' + (commit.err || commit.out || 'sin detalle').slice(0, 500) }, { quoted: msg });
    return;
  }

  const push = await __run('git', ['push']);
  if (!push.ok) {
    await sock.sendMessage(jid, { text: '❌ git push falló:\\n' + (push.err || push.out || 'sin detalle').slice(0, 500) }, { quoted: msg });
    return;
  }

  const out = (push.out || push.err || '').trim();
  await sock.sendMessage(jid, {
    text: '✅ Push a GitHub hecho.\\n\\nCommit: ' + commitMsg + (out ? ('\\n\\n' + out.slice(0, 400)) : '')
  }, { quoted: msg });
}

`;

// Insertar la función justo antes de "case 'datos':"
const caseDatosAnchor = `case 'datos': await handleDatos(sock, msg, jid, sender, isOwner); break;`;

if (src.includes('GITHUBATC_V1')) {
  log.push('[func] ya aplicado');
} else if (src.includes(caseDatosAnchor)) {
  src = src.replace(caseDatosAnchor, funcCode + '\n      ' + caseDatosAnchor);
  changed++;
  log.push('[func] ok');
} else {
  log.push('[func] anchor case datos no encontrado');
}

// ── 2) Registrar case 'githubatc' ──
const caseAnchor = `case 'datos': await handleDatos(sock, msg, jid, sender, isOwner); break;`;
const caseNew = `case 'githubatc': await handleGithubAtc(sock, msg, jid, sender, args); break;\n      ` + caseAnchor;

if (src.includes("case 'githubatc':")) {
  log.push('[case] ya aplicado');
} else if (src.includes(caseAnchor)) {
  src = src.replace(caseAnchor, caseNew);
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