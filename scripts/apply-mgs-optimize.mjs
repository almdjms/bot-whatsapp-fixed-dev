// scripts/apply-mgs-optimize.mjs
// Optimiza /mgs:
//  - Lee GACHA_IMAGES UNA sola vez (antes: readdirSync por personaje).
//  - Filtra SOLO por imagen local (no por tag).
//  - Reemplaza el bloque activo (MGS_BEFORE_SWITCH_V1, ~39518).
//  - Deja un solo manejador; el case 'mgs' del switch queda neutralizado (break).
// Idempotente. Backup de index.ts.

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

// ─────────────────────────────────────────────
// 1) Reemplazar el bloque activo MGS_BEFORE_SWITCH_V1
// ─────────────────────────────────────────────
const startMarker = "if (isCmd && command === 'mgs') {";
const endMarker = "// CLEARCACHEAUDIO_V1: borrar caché de /ytaudio";

const startIdx = src.indexOf(startMarker);
if (startIdx === -1) {
  log.push('[mgs-block] no encontrado start');
} else {
  const endIdx = src.indexOf(endMarker, startIdx);
  if (endIdx === -1) {
    log.push('[mgs-block] no encontrado end');
  } else {
    const blockOld = src.slice(startIdx, endIdx);
    if (blockOld.includes('MGS_OPT_V1')) {
      log.push('[mgs-block] ya aplicado');
    } else {
      const blockNew = [
        "if (isCmd && command === 'mgs') {",
        "  // MGS_OPT_V1: lectura unica de disco, filtro solo por imagen local",
        "  console.log('[MGS] ejecutado por:', sender);",
        "  if (!isOwner) {",
        "    await sock.sendMessage(jid, { text: 'Solo los owners pueden usar este comando.' }, { quoted: msg });",
        "    return;",
        "  }",
        "  loadCharactersCache();",
        "  // Una sola lectura de GACHA_IMAGES -> Set de keys con imagen",
        "  const __keysWithImage = new Set();",
        "  try {",
        "    if (fs.existsSync(GACHA_IMAGES)) {",
        "      const __files = fs.readdirSync(GACHA_IMAGES);",
        "      for (const __f of __files) {",
        "        const __m = __f.match(/^(.+?)_\\d+\\.(?:jpg|jpeg|png|webp|gif)$/i);",
        "        if (__m) __keysWithImage.add(__m[1]);",
        "      }",
        "    }",
        "  } catch (e) { console.log('[MGS] error leyendo GACHA_IMAGES:', e?.message || e); }",
        "  const sinImagen = [];",
        "  for (const character of charactersCache) {",
        "    if (!character || !character.key) continue;",
        "    if (__keysWithImage.has(character.key)) continue;",
        "    sinImagen.push(character);",
        "  }",
        "  console.log('[MGS] personajes sin imagen local:', sinImagen.length);",
        "  if (!sinImagen.length) {",
        "    await sock.sendMessage(jid, { text: '✓ No hay personajes sin imagen local.' }, { quoted: msg });",
        "    return;",
        "  }",
        "  sinImagen.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));",
        "  let text = 'MGS - SIN IMAGEN\\nTotal: ' + sinImagen.length + '\\n\\n';",
        "  for (const c of sinImagen) {",
        "    const line = '- ' + c.name + ' (ID ' + (c.id || '?') + ') | ' + (c.anime || 'sin serie') + '\\n';",
        "    if ((text + line).length > 3500) {",
        "      await sock.sendMessage(jid, { text });",
        "      text = '';",
        "    }",
        "    text += line;",
        "  }",
        "  if (text.trim()) {",
        "    await sock.sendMessage(jid, { text });",
        "  }",
        "  return;",
        "}",
        "",
        "",
      ].join('\n');
      src = src.slice(0, startIdx) + blockNew + src.slice(endIdx);
      changed++;
      log.push('[mgs-block] reemplazado');
    }
  }
}

// ─────────────────────────────────────────────
// 2) Neutralizar el case 'mgs' del switch (duplicado)
// ─────────────────────────────────────────────
const caseAnchor = [
  "  case 'mgs': {",
  "    // MGS_COMMAND_V1",
].join('\n');

const caseNeutral = [
  "  case 'mgs': {",
  "    // MGS_COMMAND_V1 — neutralizado: ya se maneja antes del switch (MGS_OPT_V1)",
  "    break;",
  "  }",
  "",
  "  case 'mgs_legacy_disabled': {",
  "    // MGS_COMMAND_V1",
].join('\n');

if (src.includes("case 'mgs_legacy_disabled'")) {
  log.push('[mgs-case] ya aplicado');
} else if (src.includes(caseAnchor)) {
  src = src.replace(caseAnchor, caseNeutral);
  changed++;
  log.push('[mgs-case] neutralizado');
} else {
  log.push('[mgs-case] anchor no encontrado');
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