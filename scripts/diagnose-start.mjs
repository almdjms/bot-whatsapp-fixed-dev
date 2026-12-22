
import fs from 'node:fs';

const logFile = '/tmp/mavis-startup.log';

function log(...args) {
  const message = args.map(value =>
    value instanceof Error ? value.stack || value.message : String(value)
  ).join(' ');

  console.log(message);
  fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${message}\n`);
}

log('[STARTUP-DIAG] El archivo de diagnóstico comenzó.');
log(`[STARTUP-DIAG] Node: ${process.version}`);
log(`[STARTUP-DIAG] Directorio: ${process.cwd()}`);

process.on('uncaughtException', err => {
  log('[STARTUP-ERROR] Excepción no capturada:', err);
});

process.on('unhandledRejection', err => {
  log('[STARTUP-ERROR] Promesa rechazada:', err);
});

try {
  log('[STARTUP-DIAG] Importando dist/index.js');
  await import('../dist/index.js');
  log('[STARTUP-DIAG] Importación completada.');
} catch (err) {
  log('[STARTUP-ERROR] Falló la importación:', err);
  process.exitCode = 1;
}
