// @ts-nocheck
// TEMPORAL: quitar cuando se hayan tipado sus dependencias
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

// Recompensas por categoría
const SONG_REWARDS: Record<string, number> = {
  normal: 10_000_000,    // /song
  kpop: 50_000_000,      // /songk
  phonk: 120_000_000,    // /songp
  hardtekk: 100_000_000, // /songh
};

function getRewardForCategory(category: string | null): number {
  if (!category) return SONG_REWARDS.normal;
  return SONG_REWARDS[category] ?? SONG_REWARDS.normal;
}

function formatGemsReward(amount: number): string {
  if (amount >= 1_000_000) {
    const millones = amount / 1_000_000;
    return millones.toLocaleString('es-CL') + ' millones';
  }
  return amount.toLocaleString('es-CL');
}

const XP_BOOST_DURATION = 30 * 60 * 1000;
const LOSS_COOLDOWN = 60 * 60 * 1000;
const MAX_PROCESSED_MESSAGES = 5000;
const AUDIO_RESPONSE_TIMEOUT = 2 * 60 * 1000;
const AUDIO_TIMEOUT_CAPTION = 'El tiempo para responder el audio valido ha terminado.\\n> Intenta otra vez con /song.';

function buildStartCaption(category: string | null): string {
  const reward = getRewardForCategory(category);
  const rewardText = formatGemsReward(reward);
  return (
    '¡ Adιvιᥒᥲ ᥣᥲ ᥴᥲᥒᥴιoᥒ !\n' +
    '✮ rᥱᥴomρᥱsᥲ ' + rewardText + ' dᥱ gᥱmᥲs\n\n' +
    '> ✧ tιᥱᥒᥱs 3 oρortᥙᥒιdᥲdᥱs.'
  );
}

const AUDIO_TYPES = {
  'audio/mpeg': { extension: '.mp3', signature: isMpegAudio },
  'audio/mp3': { extension: '.mp3', signature: isMpegAudio },
  'audio/mp4': { extension: '.m4a', signature: isMp4 },
  'audio/aac': { extension: '.aac', signature: isAac },
  'audio/ogg': { extension: '.ogg', signature: isOgg },
  'audio/opus': { extension: '.ogg', signature: isOgg },
  'audio/wav': { extension: '.wav', signature: isWav },
  'audio/x-wav': { extension: '.wav', signature: isWav },
  'audio/flac': { extension: '.flac', signature: isFlac },
  'audio/webm': { extension: '.webm', signature: isWebm }
};

function isMpegAudio(buffer) {
  let offset = 0;
  if (buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'ID3') {
    const sizeBytes = buffer.subarray(6, 10);
    if (sizeBytes.some(byte => byte & 0x80)) return false;
    offset = 10 +
      (sizeBytes[0] << 21) +
      (sizeBytes[1] << 14) +
      (sizeBytes[2] << 7) +
      sizeBytes[3];
    if (buffer[5] & 0x10) offset += 10;
  }

  for (let index = offset; index + 4 <= buffer.length; index += 1) {
    const first = buffer[index];
    const second = buffer[index + 1];
    if (first !== 0xff || (second & 0xe0) !== 0xe0) continue;
    const version = (second >> 3) & 0x03;
    const layer = (second >> 1) & 0x03;
    const bitrateIndex = buffer[index + 2] >> 4;
    const sampleRateIndex = (buffer[index + 2] >> 2) & 0x03;
    if (
      version === 0x01 ||
      layer === 0 ||
      bitrateIndex === 0 ||
      bitrateIndex === 0x0f ||
      sampleRateIndex === 0x03
    ) {
      continue;
    }
    return true;
  }

  return false;
}

function isMp4(buffer) {
  return buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
}

function isAac(buffer) {
  return buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
}

function isOgg(buffer) {
  if (
    buffer.length < 28 ||
    buffer.toString('ascii', 0, 4) !== 'OggS' ||
    buffer[4] !== 0
  ) {
    return false;
  }
  return (
    buffer.includes(Buffer.from('OpusHead')) ||
    buffer.includes(Buffer.from('\x01vorbis'))
  );
}

function isWav(buffer) {
  if (
    buffer.length < 44 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WAVE' ||
    buffer.readUInt32LE(4) + 8 > buffer.length
  ) {
    return false;
  }

  let hasFormat = false;
  let hasAudioData = false;
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const chunkName = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > buffer.length) return false;

    if (chunkName === 'fmt ' && chunkSize >= 16) {
      const format = buffer.readUInt16LE(chunkStart);
      const channels = buffer.readUInt16LE(chunkStart + 2);
      const sampleRate = buffer.readUInt32LE(chunkStart + 4);
      hasFormat =
        [1, 3, 0xfffe].includes(format) &&
        channels > 0 &&
        sampleRate > 0;
    } else if (chunkName === 'data' && chunkSize > 0) {
      hasAudioData = true;
    }

    offset = chunkEnd + (chunkSize % 2);
  }

  return hasFormat && hasAudioData;
}

function isFlac(buffer) {
  return buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC';
}

function isWebm(buffer) {
  return buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 &&
    buffer[2] === 0xdf && buffer[3] === 0xa3;
}

function getContextInfo(msg) {
  const message = msg?.message || {};
  return (
    message.extendedTextMessage?.contextInfo ||
    message.imageMessage?.contextInfo ||
    message.videoMessage?.contextInfo ||
    message.audioMessage?.contextInfo ||
    message.documentMessage?.contextInfo ||
    null
  );
}

function unwrapMessage(message, mediaKey) {
  let content = message;

  for (let depth = 0; depth < 8 && content; depth += 1) {
    if (content[mediaKey]) return content;
    content =
      content.ephemeralMessage?.message ||
      content.viewOnceMessage?.message ||
      content.viewOnceMessageV2?.message ||
      content.documentWithCaptionMessage?.message;
  }

  return null;
}

function getAudioType(mimeType) {
  const suppliedMimeType = String(mimeType || '').trim().toLowerCase();
  const normalized = suppliedMimeType
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  return AUDIO_TYPES[normalized]
    ? { mimeType: suppliedMimeType, ...AUDIO_TYPES[normalized] }
    : null;
}

function normalizeAnswer(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function formatRemaining(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes} minuto(s) y ${seconds % 60} segundo(s)`;
}

function getSongGameState(db) {
  if (
    !db.songGame ||
    typeof db.songGame !== 'object' ||
    Array.isArray(db.songGame)
  ) {
    db.songGame = {};
  }
  for (const key of ['songs', 'activeGames', 'cooldowns']) {
    const value = db.songGame[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      db.songGame[key] = {};
    }
  }
  if (!Array.isArray(db.songGame.processedMessageIds)) {
    db.songGame.processedMessageIds = [];
  }
  return db.songGame;
}

function getActiveGameKey(jid, sender) {
  return `${jid}:${sender}`;
}

function resolveAsset(storageDirectory, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath) return null;
  const root = path.resolve(storageDirectory);
  const resolved = path.resolve(root, relativePath);
  if (!resolved.startsWith(`${root}${path.sep}`)) return null;
  return resolved;
}

export function createSongGame({
  db,
  saveDB,
  initUser,
  isMainOwnerId,
  downloadMediaMessage,
  storageDirectory,
  toBoldUnicode
}) {
  let blackImagePromise;
const pendingAudioIds = new Set();
const gameTimers = new Map();
// Mapa temporal: usuario → último ID de canción creado con /addsong
// Se borra automáticamente cuando se asocia el audio
const lastCreatedSongByUser = new Map();
  const initialState = getSongGameState(db);
  let removedIncompleteGames = false;
  const _initNow = Date.now();
  for (const [key, game] of Object.entries(initialState.activeGames)) {
    if (!game || game.status !== 'active' || !game.audioMessageId) {
      delete initialState.activeGames[key];
      removedIncompleteGames = true;
      continue;
    }
    const audioSentAt_ = Number(game.audioSentAt) || Number(game.startedAt) || 0; if (!audioSentAt_ || (_initNow - audioSentAt_) >= AUDIO_RESPONSE_TIMEOUT) {
      delete initialState.activeGames[key];
      removedIncompleteGames = true;
    }
  }
  if (removedIncompleteGames) saveDB();

  async function persist() {
    getSongGameState(db);
    await saveDB();
  }

  async function getBlackImage() {
    if (!blackImagePromise) {
      blackImagePromise = (async () => {
        await fs.promises.mkdir(storageDirectory, { recursive: true });
        const imagePath = path.join(storageDirectory, 'black.png');
        const buffer = await sharp({
          create: {
            width: 512,
            height: 512,
            channels: 3,
            background: '#000000'
          }
        }).png().toBuffer();
        await fs.promises.writeFile(imagePath, buffer);
        return buffer;
      })();
    }

    return blackImagePromise;
  }

  async function downloadQuotedMedia(sock, msg, mediaType, mediaKey) {
    const contextInfo = getContextInfo(msg);
    const quotedMessage = contextInfo?.quotedMessage;
    const unwrapped = unwrapMessage(quotedMessage, mediaKey);
    if (!contextInfo?.stanzaId || !unwrapped) return null;

    const quoted = {
      key: {
        remoteJid: msg.key.remoteJid,
        id: contextInfo.stanzaId,
        participant: contextInfo.participant || sock.user?.id
      },
      message: quotedMessage
    };
    const buffer = await downloadMediaMessage(quoted, 'buffer', {}, {
      reuploadRequest: sock.updateMediaMessage
    });

    if (!Buffer.isBuffer(buffer) || !buffer.length) return null;
    return { buffer, media: unwrapped[mediaKey] };
  }

  async function writeAsset(relativePath, buffer) {
    const fullPath = resolveAsset(storageDirectory, relativePath);
    if (!fullPath) throw new Error('Ruta de medio invalida.');
    await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
    const temporaryPath = `${fullPath}.${randomUUID()}.tmp`;

    try {
      await fs.promises.writeFile(temporaryPath, buffer, { flag: 'wx' });
      await fs.promises.rename(temporaryPath, fullPath);
    } finally {
      await fs.promises.rm(temporaryPath, { force: true });
    }
  }

  async function sendQuotedText(sock, msg, text) {
    return sock.sendMessage(
      msg.key.remoteJid,
      { text },
      { quoted: msg }
    );
  }

  function clearSongTimeout(activeGameKey) {
    const timer = gameTimers.get(activeGameKey);
    if (timer) {
      clearTimeout(timer);
      gameTimers.delete(activeGameKey);
    }
  }

  function armSongTimeout(sock, jid, sender, activeGameKey) {
    clearSongTimeout(activeGameKey);
    const timer = setTimeout(async () => {
      gameTimers.delete(activeGameKey);
      const state = getSongGameState(db);
      const game = state.activeGames[activeGameKey];
      if (!game || game.status !== 'active') return;
      const commandMsgKeyForQuote = game.commandMsgKey || null;
      delete state.activeGames[activeGameKey];
      try {
        await persist();
      } catch (error) {
        console.error('[SONG] Error persistiendo timeout:', error);
      }
      try {
        const quoteOptions = commandMsgKeyForQuote
          ? { quoted: { key: commandMsgKeyForQuote, message: {} } }
          : undefined;
        await sock.sendMessage(jid, {
          text: AUDIO_TIMEOUT_CAPTION,
          mentions: [sender]
        }, quoteOptions);
      } catch (error) {
        console.error('[SONG] Error enviando aviso de timeout:', error);
      }
    }, AUDIO_RESPONSE_TIMEOUT);
    gameTimers.set(activeGameKey, timer);
  }

  async function handleAddSong(sock, msg, args, sender, prefix = '/', category = 'kpop') {
    const raw = args.join(' ').trim();
    const separator = raw.indexOf('/');
    const title = separator < 0 ? '' : raw.slice(0, separator).trim();
    const artist = separator < 0 ? '' : raw.slice(separator + 1).trim();

    if (!title || !artist) {
      await sendQuotedText(
        sock,
        msg,
        "◈ Uso: " + prefix + " addsong Titulo / Artista (respondiendo a la portada)"
      );
      return;
    }

    let downloaded;
    try {
      downloaded = await downloadQuotedMedia(sock, msg, 'image', 'imageMessage');
    } catch (error) {
      console.error('[SONG] No se pudo descargar la portada citada:', error);
      await sendQuotedText(sock, msg, '◈ No pude descargar la portada citada.');
      return;
    }

    if (!downloaded) {
      await sendQuotedText(
        sock,
        msg,
        '◈ Debes responder a una imagen válida para registrar la portada.'
      );
      return;
    }

    let coverBuffer;
    try {
      const metadata = await sharp(downloaded.buffer).metadata();
      if (!metadata.width || !metadata.height) {
        throw new Error('La imagen no tiene dimensiones válidas.');
      }
      coverBuffer = await sharp(downloaded.buffer)
        .rotate()
        .jpeg({ quality: 90 })
        .toBuffer();
    } catch (error) {
      console.error('[SONG] Portada inválida:', error);
      await sendQuotedText(sock, msg, '◈ La portada citada no es una imagen válida.');
      return;
    }

    const id = randomUUID();
    const coverFile = `covers/${id}.jpg`;
    try {
      await writeAsset(coverFile, coverBuffer);
    } catch (error) {
      console.error('[SONG] No se pudo guardar la portada:', error);
      await sendQuotedText(sock, msg, '◈ No se pudo guardar la portada.');
      return;
    }

    const state = getSongGameState(db);
    state.songs[id] = {
      id,
      title,
      artist,
      category,
      coverFile,
      audioFile: null,
      audioMimeType: null,
      createdBy: sender,
      createdAt: Date.now()
    };
    await persist();

// Guardar el ID como "última canción creada" de este usuario
lastCreatedSongByUser.set(sender, id);

    await sendQuotedText(
      sock,
      msg,
      `Canción registrada correctamente.\n\n` +
      `Para agregar el audio, responde a un audio con:\n\n` +
      `${prefix}addsongaudio ${id}`
    );
  }

  async function handleAddSongAudio(sock, msg, args, prefix = '/') {
  const state = getSongGameState(db);
  
  // 1. Determinar qué ID usar:
  //    - Si pasaron un ID explícito, usarlo
  //    - Si no, usar el último ID creado por este usuario
  let id = String(args[0] || '').trim();
  const sender = msg.key.participant || msg.key.remoteJid;
  
  if (!id) {
    id = lastCreatedSongByUser.get(sender) || '';
  }
  
  if (!id) {
    await sendQuotedText(
      sock,
      msg,
      `◈ No hay ninguna canción reciente para asociar el audio.\n\n` +
      `> Primero crea una canción con:\n` +
      `${prefix}addsong Titulo / Artista\n\n` +
      `> Luego cita un audio y usa:\n` +
      `${prefix}addsongaudio`
    );
    return;
  }
  
  const song = state.songs[id];
  if (!song) {
    // El ID guardado ya no existe (fue borrado o reiniciado)
    lastCreatedSongByUser.delete(sender);
    await sendQuotedText(sock, msg, '◈ La canción referenciada ya no existe. Crea una nueva con /addsong.');
    return;
  }
  
  if (song.audioFile) {
    // Ya tiene audio, limpiar el ID guardado
    lastCreatedSongByUser.delete(sender);
    await sendQuotedText(sock, msg, `◈ «${song.title}» ya tiene un audio asociado.`);
    return;
  }
  
  if (pendingAudioIds.has(id)) {
    await sendQuotedText(sock, msg, '◈ Ya se está asociando un audio a esta canción.');
    return;
  }
  
  pendingAudioIds.add(id);
  try {
    const ok = await registerSongAudio(sock, msg, song, id, prefix);
    // Si se asoció correctamente, eliminar el ID guardado
    if (ok) {
      lastCreatedSongByUser.delete(sender);
    }
  } finally {
    pendingAudioIds.delete(id);
  }
}

async function registerSongAudio(sock, msg, song, id, prefix) {
  let downloaded;
  try {
    downloaded = await downloadQuotedMedia(sock, msg, 'audio', 'audioMessage');
  } catch (error) {
    console.error('[SONG] No se pudo descargar el audio citado:', error);
    await sendQuotedText(sock, msg, '◈ No pude descargar el audio citado.');
    return false;
  }
  
  const audioType = getAudioType(downloaded?.media?.mimetype);
  if (!downloaded || !audioType || !audioType.signature(downloaded.buffer)) {
    await sendQuotedText(
      sock,
      msg,
      `◈ Debes responder a un audio válido y reproducible de WhatsApp con ${prefix}addsongaudio.`
    );
    return false;
  }
  
  const audioFile = `audio/${id}${audioType.extension}`;
  try {
    await writeAsset(audioFile, downloaded.buffer);
  } catch (error) {
    console.error('[SONG] No se pudo guardar el audio:', error);
    await sendQuotedText(sock, msg, '◈ No se pudo guardar el audio.');
    return false;
  }
  
  song.audioFile = audioFile;
  song.audioMimeType = audioType.mimeType;
  song.audioSize = downloaded.buffer.length;
  song.audioAddedAt = Date.now();
  await persist();
  
  await sendQuotedText(
    sock,
    msg,
    `◈ Audio asociado correctamente a «${song.title}» — ${song.artist}.`
  );
  return true;
}

  async function getPlayableSongEntries(category = null) {
    const state = getSongGameState(db);
    const playable = [];

    for (const song of Object.values(state.songs)) {
      const songCategory = song?.category || 'normal';
      if (category && songCategory !== category) continue;

      if (!song?.title || !song.artist || !song.audioFile || !song.audioMimeType) {
        continue;
      }
      const coverPath = resolveAsset(storageDirectory, song.coverFile);
      const audioPath = resolveAsset(storageDirectory, song.audioFile);
      if (!coverPath || !audioPath) continue;

      try {
        const [coverStat, audioStat] = await Promise.all([
          fs.promises.stat(coverPath),
          fs.promises.stat(audioPath)
        ]);
        if (!coverStat.isFile() || !coverStat.size || !audioStat.isFile() || !audioStat.size) {
          continue;
        }
        playable.push({ song, coverPath, audioPath });
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
    }

    return playable;
  }

  async function validatePlayableEntry(entry) {
    const [coverBuffer, audioBuffer] = await Promise.all([
      fs.promises.readFile(entry.coverPath),
      fs.promises.readFile(entry.audioPath)
    ]);
    const metadata = await sharp(coverBuffer).metadata();
    const audioType = getAudioType(entry.song.audioMimeType);

    if (
      !metadata.width ||
      !metadata.height ||
      !audioType ||
      !audioType.signature(audioBuffer)
    ) {
      return null;
    }

    return { coverBuffer, audioBuffer };
  }

  async function handleSong(sock, msg, jid, sender, category = null) {
    const state = getSongGameState(db);
    const activeGameKey = getActiveGameKey(jid, sender);
    const activeGame = state.activeGames[activeGameKey];

    if (activeGame) {
      await sendQuotedText(sock, msg, '◈ Ya tienes una partida activa.');
      return;
    }

    const cooldownExpiresAt = Number(state.cooldowns[activeGameKey] || 0);
    if (!isMainOwnerId(sender) && Date.now() < cooldownExpiresAt) {
      await sendQuotedText(
        sock,
        msg,
        `⏳ Espera ${formatRemaining(cooldownExpiresAt - Date.now())} para volver a jugar.`
      );
      return;
    }

    state.activeGames[activeGameKey] = {
      sender,
      jid,
      attemptsUsed: 0,
      status: 'selecting',
      startedAt: Date.now(),
      audioMessageId: null,
      commandMsgKey: msg && msg.key ? {
        remoteJid: msg.key.remoteJid,
        id: msg.key.id,
        fromMe: false,
        participant: msg.key.participant || undefined
      } : null
    };
    await persist();

    let entries;
    try {
      entries = await getPlayableSongEntries(category);
    } catch (error) {
      delete state.activeGames[activeGameKey];
      await persist();
      console.error('[SONG] Error leyendo canciones disponibles:', error);
      await sendQuotedText(sock, msg, '◈ No se pudieron comprobar las canciones registradas.');
      return;
    }

    while (entries.length) {
      const selectedIndex = Math.floor(Math.random() * entries.length);
      const [entry] = entries.splice(selectedIndex, 1);
      let media;
      try {
        media = await validatePlayableEntry(entry);
      } catch (error) {
        console.error('[SONG] Medio de canción inválido:', entry.song.id, error);
      }
      if (media) {
        Object.assign(state.activeGames[activeGameKey], {
          songId: entry.song.id,
          status: 'starting',
          audioMessageId: null
        });
        await persist();

        try {
         const blackImage = await getBlackImage();
await sock.sendMessage(
  jid,
  { image: blackImage, mimetype: 'image/png', caption: buildStartCaption(category) },
  { quoted: msg }
);

          const audioMessage = await sock.sendMessage(
            jid,
            { audio: media.audioBuffer, mimetype: entry.song.audioMimeType, ptt: false },
            { quoted: msg }
          );

          const game = state.activeGames[activeGameKey];
          if (!game || !audioMessage?.key?.id) {
            throw new Error('WhatsApp no devolvió el identificador del audio enviado.');
          }
          game.audioMessageId = audioMessage.key.id;
          game.status = 'active';
          game.audioSentAt = Date.now();
          await persist();
          armSongTimeout(sock, jid, sender, activeGameKey);
        } catch (error) {
          clearSongTimeout(activeGameKey);
          delete state.activeGames[activeGameKey];
          await persist();
          console.error('[SONG] No se pudo iniciar la partida:', error);
          await sendQuotedText(sock, msg, '◈ No se pudo enviar el audio; la partida no quedó activa.');
        }
        return;
      }
    }

    delete state.activeGames[activeGameKey];
    await persist();
    await sendQuotedText(
      sock,
      msg,
      '◈ No hay canciones completas disponibles. Registra una portada y asocia su audio.'
    );
  }

  async function revealSong(sock, jid, msg, song, coverPath, caption) {
    const coverBuffer = await fs.promises.readFile(coverPath);
    await sock.sendMessage(
      jid,
      { image: coverBuffer, mimetype: 'image/jpeg', caption },
      { quoted: msg }
    );
  }

  async function handleGuess(sock, msg, { body, jid, sender, isCmd }) {
    if (isCmd || !String(body || '').trim()) return false;
    const state = getSongGameState(db);
    const contextInfo = getContextInfo(msg);
    const quotedId = contextInfo?.stanzaId;
    if (!quotedId || !msg.key?.id) return false;

    const activeGameKey = getActiveGameKey(jid, sender);
    const game = state.activeGames[activeGameKey];
    if (
      !game ||
      game.status !== 'active' ||
      (game.audioMessageId !== quotedId &&
        game.commandMsgKey?.id !== quotedId &&
        game.commandMsgId !== quotedId)
    ) {
      return false;
    }

    const processedMessageId = `${jid}:${msg.key.id}`;
    if (state.processedMessageIds.includes(processedMessageId)) return true;
    state.processedMessageIds.push(processedMessageId);
    if (state.processedMessageIds.length > MAX_PROCESSED_MESSAGES) {
      state.processedMessageIds.splice(
        0,
        state.processedMessageIds.length - MAX_PROCESSED_MESSAGES
      );
    }

    const song = state.songs[game.songId];
    const coverPath = resolveAsset(storageDirectory, song?.coverFile);
    if (!song || !coverPath) {
      clearSongTimeout(activeGameKey);
      delete state.activeGames[activeGameKey];
      await persist();
      await sendQuotedText(sock, msg, '◈ La partida se cerro porque faltan sus archivos.');
      return true;
    }

    if (normalizeAnswer(body) === normalizeAnswer(song.title)) {
      const user = initUser(sender);
      if (!user) {
        clearSongTimeout(activeGameKey);
        delete state.activeGames[activeGameKey];
        await persist();
        await sendQuotedText(sock, msg, '◈ No pude identificar tu cuenta para entregar la recompensa.');
        return true;
      }

     clearSongTimeout(activeGameKey);
delete state.activeGames[activeGameKey];
const songCategory = song.category || 'normal';
const rewardAmount = getRewardForCategory(songCategory);
user.gems = (Number(user.gems) || 0) + rewardAmount;
user.songXpBoostExpiresAt = Date.now() + XP_BOOST_DURATION;
user.songCorrectAnswers = (Number(user.songCorrectAnswers) || 0) + 1;
await persist();
const boldTitle = toBoldUnicode(song.title);
const rewardText = formatGemsReward(rewardAmount);
await sendQuotedText(
  sock,
  msg,
  `ⵑ 𝐀𝐝𝐢𝐯𝐢𝐧𝐚𝐬𝐭𝐞, 𝐥𝐚 𝐜𝐚𝐧𝐜𝐢𝐨𝐧 𝐞𝐫𝐚 ` + boldTitle + ` ⵑ\n` +
  'ღ `' + rewardText + ' 𝐝𝐞 𝐠𝐞𝐦𝐚𝐬`\n' +
  'ღ `𝐮𝐧 𝐱𝟸 𝐝𝐞 𝐱𝐩 𝐩𝐨𝐫 𝟹𝟶 𝐦𝐢𝐧𝐮𝐭𝐨𝐬`'
);
      await revealSong(
        sock,
        jid,
        msg,
        song,
        coverPath,
        `♡ ${song.title}\n♡ ${song.artist}`
      );
      return true;
    }

    game.attemptsUsed += 1;
    if (game.attemptsUsed < 3) {
      await persist();
      const remaining = 3 - game.attemptsUsed;
      await sendQuotedText(
        sock,
        msg,
        `❀ ιᥒᥴorrᥱᥴto, tᥱ qᥙᥱdᥲᥒ ${remaining} oρortᥙᥒιdᥲdᥱs.`
      );
      return true;
    }

    clearSongTimeout(activeGameKey);
    delete state.activeGames[activeGameKey];
    state.cooldowns[activeGameKey] = Date.now() + LOSS_COOLDOWN;
    await persist();
    await revealSong(
      sock,
      jid,
      msg,
      song,
      coverPath,
        "✧ Pᥱrdιstᥱ, ᥱrᥲ `${song.title}`\n\n" +
        '> vᥙᥱᥣvᥱ ιᥒtᥱᥒtᥲrᥣo ᥱᥒ 1 horᥲ.'
    );
    return true;
  }

  function applyXpMultiplier(user, xpGain, now = Date.now()) {
    const expiresAt = Number(user.songXpBoostExpiresAt || 0);
    if (expiresAt <= now) {
      if (expiresAt) user.songXpBoostExpiresAt = 0;
      return xpGain;
    }
    return xpGain * 2;
  }

  return {
    handleAddSong,
    handleAddSongAudio,
    handleSong,
    handleGuess,
    applyXpMultiplier
  };
}
