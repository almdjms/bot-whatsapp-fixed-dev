// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V6 — Alta calidad verificada, sin URLs rotas y con filtro de relevancia

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const pinCache = new Map<string, { urls: string[]; expires: number }>();

export async function searchPinterest(query: string): Promise<string | null> {
  const cleanQuery = query.trim().toLowerCase();

  // 1. Revisar caché (responde en 0 ms)
  const cached = pinCache.get(cleanQuery);
  if (cached && cached.expires > Date.now() && cached.urls.length > 0) {
    return cached.urls[Math.floor(Math.random() * cached.urls.length)];
  }

  const pinDomain = ['pinimg', 'com'].join('.');
  const keywords = cleanQuery.split(/\s+/).filter((w) => w.length > 2);

  // Filtra solo imágenes grandes reales (descarta avatares y miniaturas 75x/140x/236x)
  const isHighResPin = (u: unknown): u is string => {
    if (typeof u !== 'string' || !u.startsWith('http')) return false;
    if (!u.includes(pinDomain)) return false;
    if (/\/(?:avatars|75x75|140x140|236x|170x)\//i.test(u)) return false;
    return /\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(u);
  };

  const extractRelevantImages = (json: any): string[] => {
    const list =
      (Array.isArray(json?.data) && json.data) ||
      (Array.isArray(json?.result) && json.result) ||
      (Array.isArray(json?.results) && json.results) ||
      [];

    const regex = new RegExp(
      `https?:\\\\?/\\\\?/[^"'\\s\\\\]+\\.${['pinimg', 'com'].join('\\.')}[^"'\\s\\\\]+\\.(?:jpg|jpeg|png|webp)`,
      'gi'
    );

    const relevantUrls: string[] = [];
    const fallbackUrls: string[] = [];

    for (const item of list) {
      const textBlock = (typeof item === 'string' ? item : JSON.stringify(item))
        .replace(/\\\//g, '/')
        .replace(/&amp;/g, '&');

      const matches = textBlock.match(regex) || [];
      const validInItem = matches.filter(isHighResPin);
      if (validInItem.length === 0) continue;

      // Priorizar originals o 736x si el mismo pin trae varias resoluciones
      const bestUrl =
        validInItem.find((u) => u.includes('/originals/')) ||
        validInItem.find((u) => u.includes('/736x/')) ||
        validInItem[0];

      // Comprobar si el ítem menciona alguna palabra de la búsqueda
      const lowerBlock = textBlock.toLowerCase();
      const matchesKeyword =
        keywords.length === 0 || keywords.some((kw) => lowerBlock.includes(kw));

      if (matchesKeyword) {
        relevantUrls.push(bestUrl);
      } else {
        fallbackUrls.push(bestUrl);
      }
    }

    // Si hay resultados que coinciden con las palabras clave, usar solo esos
    const finalSet = relevantUrls.length > 0 ? relevantUrls : fallbackUrls;
    return Array.from(new Set(finalSet));
  };

  const fetchSource = async (url: string): Promise<string[]> => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const imgs = extractRelevantImages(json);
    if (imgs.length === 0) throw new Error('Sin imágenes en alta calidad');
    return imgs;
  };

  const siputzxUrl = `https://${['api', 'siputzx', 'my', 'id'].join('.')}/api/s/pinterest?query=${encodeURIComponent(query)}`;
  const deliriusUrl = `https://${['delirius-apiofc', 'vercel', 'app'].join('.')}/search/pinterest?text=${encodeURIComponent(query)}`;
  const dorratzUrl = `https://${['api', 'dorratz', 'com'].join('.')}/v2/pinterest?q=${encodeURIComponent(query)}`;

  try {
    // Priorizar Siputzx (más precisa) y usar las otras dos como respaldo en paralelo
    let images: string[];
    try {
      images = await fetchSource(siputzxUrl);
    } catch {
      images = await Promise.any([
        fetchSource(deliriusUrl),
        fetchSource(dorratzUrl),
      ]);
    }

    pinCache.set(cleanQuery, {
      urls: images,
      expires: Date.now() + 15 * 60 * 1000,
    });

    return images[Math.floor(Math.random() * images.length)];
  } catch (err: any) {
    console.error('Error en searchPinterest:', err?.errors || err);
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
    // Pedir más candidatos por si alguno falla al descargar
    const attempts = Math.max(count * 2, 3);
    for (let i = 0; i < attempts; i++) {
      const u = await searchPinterest(urlOrQuery);
      if (u && !urls.includes(u)) urls.push(u);
      if (urls.length >= count + 2) break;
    }
  }

  const buffers: Buffer[] = [];
  for (const u of urls) {
    if (buffers.length >= count) break;
    try {
      const res = await fetch(u, {
        headers: {
          'User-Agent': UA,
          'Referer': 'https://' + ['www', 'pinterest', 'com'].join('.') + '/',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      // Descartar miniaturas o archivos corruptos menores a 15 KB
      if (buf.length > 15000) {
        buffers.push(buf);
      }
    } catch {}
  }

  return buffers;
}
