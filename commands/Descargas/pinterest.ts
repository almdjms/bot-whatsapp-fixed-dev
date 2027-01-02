// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V5 — APIs paralelas con extracción flexible y caché

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const pinCache = new Map<string, { urls: string[]; expires: number }>();

export async function searchPinterest(query: string): Promise<string | null> {
  const cleanQuery = query.trim().toLowerCase();

  // 1. Revisar caché (responde al instante)
  const cached = pinCache.get(cleanQuery);
  if (cached && cached.expires > Date.now() && cached.urls.length > 0) {
    return cached.urls[Math.floor(Math.random() * cached.urls.length)];
  }

  const pinDomain = ['pinimg', 'com'].join('.');

  const normalizeUrl = (u: string): string =>
    u.replace(/\\\//g, '/').replace(/\/(?:564x|474x|236x)\//, '/736x/');

  const isValidPinImg = (u: unknown): u is string =>
    typeof u === 'string' &&
    u.startsWith('http') &&
    u.includes(pinDomain) &&
    !u.includes('/avatars/') &&
    /\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(u);

  const parseApiJson = (json: any): string[] => {
    const list =
      (Array.isArray(json?.data) && json.data) ||
      (Array.isArray(json?.result) && json.result) ||
      (Array.isArray(json?.results) && json.results) ||
      [];

    const urls: string[] = [];
    const regex = new RegExp(
      `https?:\\\\?/\\\\?/[^"'\\s\\\\]+\\.${['pinimg', 'com'].join('\\.')}[^"'\\s\\\\]+\\.(?:jpg|jpeg|png|webp)`,
      'gi'
    );

    for (const item of list) {
      const textBlock = typeof item === 'string' ? item : JSON.stringify(item);
      const matches = textBlock.match(regex) || [];
      for (const m of matches) {
        const clean = normalizeUrl(m);
        if (isValidPinImg(clean)) urls.push(clean);
      }
    }
    return Array.from(new Set(urls));
  };

  const fetchJsonSource = async (url: string): Promise<string[]> => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' },
      signal: AbortSignal.timeout(9000),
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

    pinCache.set(cleanQuery, {
      urls: images,
      expires: Date.now() + 15 * 60 * 1000,
    });

    return images[Math.floor(Math.random() * images.length)];
  } catch (err: any) {
    console.error('Fallaron las APIs de Pinterest:', err?.errors || err);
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
