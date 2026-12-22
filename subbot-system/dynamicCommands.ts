// @ts-nocheck
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

let lastVersion = 0;
let cachedHandleCommand = null;
let loadingPromise = null;

export async function getHandleCommand() {

  // Reutilizar SIEMPRE el handleCommand de la instancia principal.
  // Re-importar index.js con ?v= creaba una segunda copia completa del bot
  // (segunda conexion, segunda db, segundos timers).
  if (typeof globalThis.__MAIN_HANDLE_COMMAND === "function") {
    return globalThis.__MAIN_HANDLE_COMMAND;
  }

  const commandFile =
    path.resolve(
      process.cwd(),
      "index.js"
    );

  let version;

  try {
    const stat =
      await fs.promises.stat(commandFile);

    version = stat.mtimeMs;

  } catch(e) {
    console.error(
      "âŒ No se pudo comprobar index.js:",
      e?.message || e
    );
    throw e;
  }

  if (
    cachedHandleCommand &&
    version === lastVersion
  ) {
    return cachedHandleCommand;
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {

    try {

      console.log(
        "ðŸ”„ CARGANDO handleCommand:",
        new Date(version).toLocaleString()
      );

      const url =
        pathToFileURL(commandFile).href;

      const loaded =
        await import(url);

      if (
        typeof loaded.handleCommand !==
        "function"
      ) {
        throw new Error(
          "index.js no exporta handleCommand"
        );
      }

      cachedHandleCommand =
        loaded.handleCommand;

      lastVersion = version;

      console.log(
        "âœ… handleCommand cargado."
      );

      return cachedHandleCommand;

    } finally {
      loadingPromise = null;
    }

  })();

  return loadingPromise;
}
