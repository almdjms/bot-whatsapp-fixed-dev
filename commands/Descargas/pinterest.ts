// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V4 — vía proxy público para evitar bloqueo HTTP 403 en VPS

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
const pinCache = new Map<string, { urls: string[]; expires: number }>();

export async function searchPinterest(query: string): Promise<string | null> {
  const cleanQuery = query.trim().toLowerCase();

  // 1. Revisar caché (responde al instante)
  const cached = pinCache.get(cleanQuery);
  if (cached && cached.expires > Date.now() && cached.urls.length > 0) {
    return cached.urls[Math.floor(Math.random() * cached.urls.length)];
  }

  const normalizeUrl = (u: string): string =>
    u.replace(/\\\//g, '/').replace(/\/(?:564x|474x|236x)\//, '/736x/');

  const isValidPinImg = (u: unknown): u is string =>
    typeof u === 'string' &&
    u.includes(['i', 'pinimg', 'com'].join('.')) &&
    /\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(u);

  // Extrae solo los ítems estructurados del JSON (ignora banners o rellenos de portada)
  const parseApiJson = (json: any): string[] => {
    const list =
      (Array.isArray(json?.data) && json.data) ||
      (Array.isArray(json?.result) && json.result) ||
      (Array.isArray(json?.results) && json.results) ||
      [];

    const urls: string[] = [];
    for (const item of list) {
      if (typeof item === 'string' && isValidPinImg(item)) {
        urls.push(normalizeUrl(item));
        continue;
      }
      const candidate =
        item?.images_url ||
        item?.image ||
        item?.url ||
        item?.img ||
        item?.images?.orig?.url ||
        item?.images?.['736x']?.url;

      if (isValidPinImg(candidate)) {
        urls.push(normalizeUrl(candidate));
      }
    }
    return Array.from(new Set(urls));
  };

  const fetchJsonSource = async (url: string): Promise<string[]> => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const imgs = parseApiJson(json);
    if (imgs.length === 0) throw new Error('Sin resultados estructurados');
    return imgs;
  };

  const siputzxUrl = `https://${['api', 'siputzx', 'my', 'id'].join('.')}/api/s/pinterest?query=${encodeURIComponent(query)}`;
  const deliriusUrl = `https://${['delirius-apiofc', 'vercel', 'app'].join('.')}/search/pinterest?text=${encodeURIComponent(query)}`;
  const dorratzUrl = `https://${['api', 'dorratz', 'com'].join('.')}/v2/pinterest?q=${encodeURIComponent(query)}`;

  try {
    const images = await Promise.any([
      fetchJsonSource(siputzxUrl),
      fetchJsonSource(deliriusUrl),
      fetchJsonSource(dorratzUrl),
    ]);

    // Guardar en caché por 15 minutos
    pinCache.set(cleanQuery, {
      urls: images,
      expires: Date.now() + 15 * 60 * 1000,
    });

    return images[Math.floor(Math.random() * images.length)];
  } catch {
    console.error('No se obtuvieron resultados válidos de Pinterest.');
    return null;
  }
}








export default searchPinterest;

export async function downloadPinImages(
  urlOrQuery: string,
  count = 1
): Promise<Buffer[]> {
  const isUrl = /^https?:\/\//i.test(urlOrQuery);
  const urls: string[] = [];

  if (isUrl) {
    urls.push(urlOrQuery);
  } else {
    for (let i = 0; i < count; i++) {
      const u = await searchPinterest(urlOrQuery);
      if (u) urls.push(u);
    }
  }

  const buffers: Buffer[] = [];
  for (const u of urls) {
    try {
      const res = await fetch(u, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 1000) buffers.push(buf);
    } catch {}
  }

  return buffers;
}
