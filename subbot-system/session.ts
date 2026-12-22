// @ts-nocheck
import fs from "fs";
import path from "path";

import {
  useMultiFileAuthState
} from "@whiskeysockets/baileys";

import {
  SESSIONS_DIR
} from "./constants.js";

export function getSessionFolder(phone) {

  const key = String(phone || '').replace(/\D/g, '');
  if (!key || key.length < 8 || key.length > 15) {
    throw new Error('Número de subbot inválido');
  }

  return path.join(
    SESSIONS_DIR,
    "sub_" + key
  );

}

export function createSessionFolder(phone) {

  const folder =
    getSessionFolder(phone);

  fs.mkdirSync(
    folder,
    {
      recursive: true
    }
  );

  return folder;

}

export async function loadSession(phone) {

  const folder =
    createSessionFolder(phone);

  /*
   * Baileys controla los archivos internos de autenticación.
   *
   * La carpeta se garantiza antes de inicializar el estado.
   */

  const auth =
    await useMultiFileAuthState(folder);

  /*
   * Garantía adicional para cualquier escritura posterior.
   */

  fs.mkdirSync(
    folder,
    {
      recursive: true
    }
  );

  return {
    folder,
    ...auth
  };

}

export function deleteSession(folder) {

  if (!folder) {
    return;
  }

  if (fs.existsSync(folder)) {

    fs.rmSync(
      folder,
      {
        recursive: true,
        force: true
      }
    );

  }

}
