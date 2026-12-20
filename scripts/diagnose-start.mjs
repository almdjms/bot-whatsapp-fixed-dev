process.on('uncaughtException', (err) => {
  console.error('[STARTUP-ERROR] Excepción no capturada:', err?.stack || err);
});

process.on('unhandledRejection', (err) => {
  console.error('[STARTUP-ERROR] Promesa rechazada:', err?.stack || err);
});

console.log('[STARTUP-DIAG] Iniciando importación de dist/index.js');

try {
  await import('../dist/index.js');
  console.log('[STARTUP-DIAG] Importación completada');
} catch (err) {
  console.error('[STARTUP-ERROR] Falló la importación:', err?.stack || err);
  process.exitCode = 1;
}
