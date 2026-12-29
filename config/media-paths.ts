import path from 'path';
import fs from 'fs';

function detectDefaultMediaPath(): string {
  if (process.platform === 'win32') {
    return path.join(process.cwd(), 'media-external');
  }

  return path.join(process.cwd(), 'media-external');
}

export const MEDIA_PATH: string =
  (process.env.MEDIA_PATH && process.env.MEDIA_PATH.trim()) ||
  detectDefaultMediaPath();

export const GACHA_IMAGES_PATH = path.join(MEDIA_PATH, 'gacha', 'images');
export const GACHA_VIDEOS_PATH = path.join(MEDIA_PATH, 'gacha', 'videos');
export const IMPORT_PATH = path.join(MEDIA_PATH, 'gacha', 'import');
export const SERIES_DIR = path.join(MEDIA_PATH, 'gacha', 'series');
export const PENDING_DIR = path.join(MEDIA_PATH, 'gacha', 'pending');
export const ACTIONS_PATH = path.join(MEDIA_PATH, 'actions');
export const TEMP_IMAGES_PATH = path.join(MEDIA_PATH, 'temp', 'images');
export const TEMP_VIDEO_PATH = path.join(MEDIA_PATH, 'temp', 'video');
export const AUDIO_CACHE_PATH = path.join(MEDIA_PATH, 'cache', 'audio');
export const VIDEO_CACHE_PATH = path.join(MEDIA_PATH, 'cache', 'video');
export const CAR_IMAGES_PATH = path.join(MEDIA_PATH, 'cars', 'images');
export const MANHWA_DIR = path.join(MEDIA_PATH, 'manhwa');
export const MANHWA_IMAGES_DIR = path.join(MANHWA_DIR, 'images');
export const TOKEN_IMAGES_DIR = path.join(MEDIA_PATH, 'tokens', 'images');
export const BANNERS_DIR = path.join(MEDIA_PATH, 'banners');
export const KPOP_CARDS_DIR = path.join(MEDIA_PATH, 'kpop', 'cards');
export const STICKERS_DIR = path.join(MEDIA_PATH, 'stickers');
export const GACHA_BACKUPS_DIR = path.join(MEDIA_PATH, 'gacha', 'backups');

export const ALL_MEDIA_DIRS: string[] = [
  GACHA_IMAGES_PATH,
  GACHA_VIDEOS_PATH,
  IMPORT_PATH,
  SERIES_DIR,
  PENDING_DIR,
  ACTIONS_PATH,
  TEMP_IMAGES_PATH,
  TEMP_VIDEO_PATH,
  AUDIO_CACHE_PATH,
  VIDEO_CACHE_PATH,
  CAR_IMAGES_PATH,
  MANHWA_DIR,
  MANHWA_IMAGES_DIR,
  TOKEN_IMAGES_DIR,
  BANNERS_DIR,
  KPOP_CARDS_DIR,
  STICKERS_DIR,
  GACHA_BACKUPS_DIR
];

export function ensureMediaDirectories(): void {
  for (const dir of ALL_MEDIA_DIRS) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log('[MEDIA-PATHS] Creada carpeta:', dir);
      }
    } catch (err: any) {
      console.error('[MEDIA-PATHS] Error creando carpeta:', dir, err?.message || err);
    }
  }

  console.log('[MEDIA-PATHS] Ruta base multimedia:', MEDIA_PATH);
  console.log('[MEDIA-PATHS] Total subcarpetas verificadas:', ALL_MEDIA_DIRS.length);
}
