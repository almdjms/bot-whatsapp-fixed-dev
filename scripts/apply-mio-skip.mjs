// scripts/apply-mio-skip.mjs
// Aplica la mejora de Mio Haimiya:
// 1) Skip temprano en mioProcessSeries si no hay faltantes (aunque local < count).
// 2) Log en mioRunCycle cuando una serie se salta por no tener faltantes.
// Idempotente. Hace backup de index.ts antes de escribir.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'index.ts');

if (!fs.existsSync(file)) {
  console.error('❌ No se encontró index.ts en:', file);
  process.exit(1);
}

const raw = fs.readFileSync(file, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let src = raw.replace(/\r\n/g, '\n');

let changed = 0;
const results = [];

// ── 1) Skip en mioProcessSeries ──
const anchorSkip = [
  '  const missing = chars.filter(function (c) {',
  '    return !have.has(mioNorm(c.name)) && !characterMap.has(String(c.name).toLowerCase());',
  '  });',
  '  res.existentes = chars.length - missing.length;',
].join('\n');

const skipBlock = [
  '  const missing = chars.filter(function (c) {',
  '    return !have.has(mioNorm(c.name)) && !characterMap.has(String(c.name).toLowerCase());',
  '  });',
  '',
  '  // ── SKIP si no falta ninguno pese a local < count ──',
  '  if (!missing.length) {',
  "    console.log('[MIO] serie sin faltantes, saltando:', pick.name, '| local:', have.size, '| count:', pick.count, '| externos:', chars.length);",
  '    return {',
  '      serie: pick.name,',
  '      total: chars.length,',
  '      existentes: chars.length,',
  '      creados: 0,',
  '      pendientes: 0,',
  '      fallos: 0,',
  '      truncado: false,',
  '      saltada: true',
  '    };',
  '  }',
  '',
  '  res.existentes = chars.length - missing.length;',
].join('\n');

if (src.includes('serie sin faltantes, saltando')) {
  results.push('[skip] ya aplicado (sin cambios)');
} else if (src.includes(anchorSkip)) {
  src = src.replace(anchorSkip, skipBlock);
  changed++;
  results.push('[skip] ✓ insertado');
} else {
  results.push('[skip] ❌ anchor no encontrado');
}

// ── 2) Log en mioRunCycle ──
const anchorLog = [
  '      const r = await mioProcessSeries(sock, st, pick);',
  '      report.push(r);',
].join('\n');

const logBlock = [
  '      const r = await mioProcessSeries(sock, st, pick);',
  '      if (r && r.saltada) {',
  "        console.log('[MIO] serie saltada (sin faltantes):', pick.name);",
  '      } else {',
  '        report.push(r);',
  '      }',
].join('\n');

if (src.includes('serie saltada (sin faltantes)')) {
  results.push('[log] ya aplicado (sin cambios)');
} else {
  const parts = src.split(anchorLog);
  const count = parts.length - 1;
  if (count === 2) {
    src = parts.join(logBlock);
    changed += 2;
    results.push('[log] ✓ insertado en 2 sitios');
  } else if (count === 0) {
    results.push('[log] ❌ anchor no encontrado');
  } else {
    results.push(`[log] ❌ esperaba 2 coincidencias, encontré ${count}`);
  }
}

// ── Resultado ──
console.log(results.join('\n'));

if (changed > 0) {
  try {
    const backup = file + '.bak-' + Date.now();
    fs.copyFileSync(file, backup);
    const out = eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src;
    fs.writeFileSync(file, out, 'utf8');
    console.log('');
    console.log('✓ cambios aplicados:', changed);
    console.log('  backup:', backup);
    console.log('');
    console.log('Siguiente paso:');
    console.log('  npm run build');
    console.log('  npm start');
  } catch (err) {
    console.error('❌ Error escribiendo:', err?.message || err);
    process.exit(1);
  }
} else {
  console.log('');
  console.log('Sin cambios que aplicar.');
}