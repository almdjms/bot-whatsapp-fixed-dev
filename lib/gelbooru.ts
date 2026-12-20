// lib/gelbooru.ts
// Reescrito por apply-patch-v35.mjs
import axios from 'axios';

// ============================================================
// Credenciales: process.env tiene prioridad, luego globalThis
// (index.ts las inyecta en globalThis al arrancar)
// ============================================================
function getGelbooruCreds() {
  const apiKey =
    process.env.GELBOORU_API_KEY ||
    (globalThis as any).__GELBOORU_API_KEY ||
    '';
  const userId =
    process.env.GELBOORU_USER_ID ||
    (globalThis as any).__GELBOORU_USER_ID ||
    '';
  return { apiKey: String(apiKey), userId: String(userId) };
}

// ============================================================
// isSafePost: acepta cualquier post con URL usable y sin
// contenido explícito. Si el post no tiene rating, se acepta.
// ============================================================
function isSafePost(post: any): boolean {
  if (!post || typeof post !== 'object') return false;

  const rating = String(post.rating || '').toLowerCase().trim();
  // RATING_FILTER_V1: solo se rechaza explicit por defecto
  if (rating === 'e' || rating === 'explicit') {
    return false;
  }

  // Debe tener al menos una URL usable
  const urls = [post.file_url, post.sample_url, post.preview_url, post.source];
  return urls.some(u => typeof u === 'string' && u.length > 10);
}

// ============================================================
// getGelbooruApiImageCandidates
// Devuelve array de URLs (file_url, sample_url, preview_url)
// Orden aleatorio. Sin fallback a Danbooru.
// ============================================================
export async function getGelbooruApiImageCandidates(name: string, opts?: { allowExplicit?: boolean }): Promise<string[] | null> {
  const tag = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

  if (!tag) return null;

  const { apiKey, userId } = getGelbooruCreds();

  try {
    const params: Record<string, any> = {
      page: 'dapi',
      s: 'post',
      q: 'index',
      json: 1,
      tags: tag,
      limit: 50
    };

    if (apiKey && userId) {
      params.api_key = apiKey;
      params.user_id = userId;
    }

    const response = await axios.get(
      'https://gelbooru.com/index.php',
      {
        timeout: 15000,
        params,
        headers: { 'User-Agent': 'BotWhatsApp/1.0' }
      }
    );

    const posts = Array.isArray(response.data)
      ? response.data
      : Array.isArray(response.data?.post)
        ? response.data.post
        : [];

    console.log(
      '[GELBOORU API] tag:', tag,
      '| status:', response.status,
      '| posts:', posts.length,
      '| auth:', apiKey && userId ? 'yes' : 'no'
    );

    if (!posts.length) return null;

    const filtered = (opts && opts.allowExplicit) ? posts : posts.filter(isSafePost);

    if (filtered.length !== posts.length) {
      console.log(
        '[GELBOORU API] filtrados:', posts.length, '->', filtered.length
      );
    }

    const urls: string[] = [];
    for (const item of filtered) {
      for (const candidate of [item.file_url, item.sample_url, item.preview_url]) {
        if (typeof candidate === 'string' && candidate.length > 10) {
          urls.push(candidate);
        }
      }
    }

    if (!urls.length) {
      console.log('[GELBOORU API] posts exist but no usable URLs');
      return null;
    }

    // Shuffle
    for (let i = urls.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [urls[i], urls[j]] = [urls[j], urls[i]];
    }

    return urls;
  } catch (error: any) {
    const status = error?.response?.status;
    console.error(
      '[GELBOORU API] error:',
      status ? ('HTTP ' + status) : (error?.message || error)
    );
    return null;
  }
}

export async function getGelbooruApiImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name, opts);
  return candidates?.[0] || null;
}

// ============================================================
// downloadImage
// ============================================================
export async function downloadImage(
  imageUrl: string,
  referer: string = 'https://gelbooru.com/'
): Promise<{ buffer: Buffer; mimetype: string } | null> {
  if (!imageUrl) return null;

  try {
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 20000,
      maxContentLength: 15 * 1024 * 1024,
      headers: {
        // DANBOORU_UA_FIX_V1: UA de aplicación real (Cloudflare bloquea UAs genéricos)
        'User-Agent': 'MioHaimiyaBot/1.0 (by maysoulblaze; +https://danbooru.donmai.us/)',
        Referer: referer,
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      }
    });

    const contentType = String(response.headers['content-type'] || '')
      .split(';')[0]
      .toLowerCase();

    const buffer = Buffer.from(response.data);

    const isImageContent =
      contentType.startsWith('image/') ||
      (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
      (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
      (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'RIFF') ||
      (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'GIF8');

    const mimetype =
      contentType.startsWith('image/') ? contentType
      : (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ? 'image/jpeg'
      : (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ? 'image/png'
      : (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'RIFF') ? 'image/webp'
      : (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'GIF8') ? 'image/gif'
      : '';

    if (!buffer.length || !isImageContent || !mimetype) {
      console.warn(
        '[DOWNLOAD] no es imagen válida | content-type:', contentType || '(vacío)',
        '| bytes:', buffer.length,
        '| url:', imageUrl.slice(0, 100)
      );
      return null;
    }

    return { buffer, mimetype };
  } catch (error: any) {
    const status = error?.response?.status;
    console.warn(
      '[DOWNLOAD] error:', status ? ('HTTP ' + status) : (error?.message || error),
      '| url:', imageUrl.slice(0, 100)
    );
    return null;
  }
}

export async function downloadGelbooruImage(imageUrl: string) {
  return downloadImage(imageUrl, 'https://gelbooru.com/');
}

export async function downloadDanbooruImage(imageUrl: string) {
  // DANBOORU_UA_FIX_V1: intento 1 con UA de aplicación
  const first = await downloadImage(imageUrl, 'https://danbooru.donmai.us/');
  if (first && first.buffer && first.buffer.length) return first;

  // DANBOORU_UA_FIX_V1: intento 2 con UA de navegador (por si Cloudflare cambia)
  console.log('[DOWNLOAD] Reintentando con UA de navegador...');
  try {
    const axios = (await import('axios')).default;
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 20000,
      maxContentLength: 15 * 1024 * 1024,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: 'https://danbooru.donmai.us/',
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });

    const contentType = String(response.headers['content-type'] || '').split(';')[0].toLowerCase();
    const buffer = Buffer.from(response.data);

    const isImage =
      contentType.startsWith('image/') ||
      (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) ||
      (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'RIFF') ||
      (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'GIF8');

    if (!isImage || !buffer.length) {
      console.warn('[DOWNLOAD] Fallback UA navegador también falló | url:', imageUrl.slice(0, 100));
      return null;
    }

    const mimetype =
      contentType.startsWith('image/') ? contentType
      : (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ? 'image/jpeg'
      : (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50) ? 'image/png'
      : (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'RIFF') ? 'image/webp'
      : (buffer.length >= 4 && buffer.subarray(0, 4).toString() === 'GIF8') ? 'image/gif'
      : 'image/jpeg';

    console.log('[DOWNLOAD] ✅ Fallback UA navegador OK | bytes:', buffer.length);
    return { buffer, mimetype };
  } catch (error: any) {
    const status = error?.response?.status;
    console.warn('[DOWNLOAD] Fallback UA navegador error:', status ? ('HTTP ' + status) : (error?.message || error));
    return null;
  }
}

// ============================================================
// getGelbooruImage: compatibilidad. Gelbooru primero, Danbooru
// como fallback (aquí SÍ es correcto, porque el nombre lo indica).
// ============================================================
export async function getGelbooruImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name, opts);
  if (candidates && candidates.length) return candidates[0];
  return getDanbooruImage(name, opts);
}

export async function getDanbooruImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {
  const tag = String(name || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (!tag) return null;
  try {
    const res = await axios.get('https://danbooru.donmai.us/posts.json', {
      timeout: 15000,
      params: { tags: tag, limit: 50 },
      headers: { 'User-Agent': 'BotWhatsApp/1.0' }
    });
    const posts = Array.isArray(res.data) ? res.data : [];
    if (!posts.length) return null;

    const valid = posts.filter((p: any) => {
      const ext = String(p?.file_ext || '').toLowerCase();
      if (ext === 'mp4' || ext === 'webm' || ext === 'zip') return false;
      if (!p.file_url && !p.large_file_url) return false;
      return true;
    });
    if (!valid.length) return null;
    const __safe = (opts && opts.allowExplicit)
      ? valid
      : valid.filter((p: any) => {
          const r = String(p?.rating || '').toLowerCase().trim();
          return r !== 'e' && r !== 'explicit';
        });
    if (!__safe.length) return null;
    const pick = __safe[Math.floor(Math.random() * __safe.length)];
    return pick.large_file_url || pick.file_url || null;
  } catch (error: any) {
    console.error('[DANBOORU] error:', error?.message || error);
    return null;
  }
}

export async function searchDanbooruTags(query: string): Promise<any[]> {
  try {
    const clean = String(query || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!clean) return [];

    const exactUrl = 'https://danbooru.donmai.us/tags.json?search[name]=' + encodeURIComponent(clean);
    const exactRes = await axios.get(exactUrl, { timeout: 10000 });
    const exactTags = exactRes.data || [];
    if (exactTags.length) return exactTags;

    const searchUrl = 'https://danbooru.donmai.us/tags.json?search[name_matches]=*' + encodeURIComponent(clean) + '*&limit=10';
    const searchRes = await axios.get(searchUrl, { timeout: 10000 });
    return searchRes.data || [];
  } catch {
    return [];
  }
}
