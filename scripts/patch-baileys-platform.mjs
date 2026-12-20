import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const baileysEntry = fileURLToPath(import.meta.resolve('@whiskeysockets/baileys'));
const validateConnectionPath = path.join(
  path.dirname(baileysEntry),
  'Utils',
  'validate-connection.js'
);
const source = await readFile(validateConnectionPath, 'utf8');
const webPlatform = ': proto.ClientPayload.UserAgent.Platform.WEB,';
const macPlatform = ': proto.ClientPayload.UserAgent.Platform.MACOS,';

if (source.includes(macPlatform)) {
  console.log('Baileys ya anuncia la plataforma MACOS.');
} else {
  const occurrences = source.split(webPlatform).length - 1;
  if (occurrences !== 1) {
    throw new Error(
      `No se encontró exactamente una plataforma WEB para ajustar en ${validateConnectionPath} (encontradas: ${occurrences}).`
    );
  }

  await writeFile(
    validateConnectionPath,
    source.replace(webPlatform, macPlatform),
    'utf8'
  );
  console.log('Baileys ajustado para anunciar la plataforma MACOS requerida al vincular.');
}
