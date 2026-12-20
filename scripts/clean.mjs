// scripts/clean.mjs
// Borra el directorio dist/ antes de compilar.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.join(process.cwd(), 'dist');

try {
  if (fs.existsSync(dist)) {
    fs.rmSync(dist, { recursive: true, force: true });
    console.log('[clean] dist/ borrado');
  } else {
    console.log('[clean] dist/ no existe, nada que borrar');
  }
} catch (e) {
  console.error('[clean] Error:', e?.message || e);
  process.exit(1);
}