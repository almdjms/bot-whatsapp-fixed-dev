// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V4 — vía proxy público para evitar bloqueo HTTP 403 en VPS

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
const pinCache = new Map<string, { urls: string[]; expires: number }>();

export async function searchPinterest(query: string): Promise<string | null> {
  const cleanQuery = query.trim().toLowerCase();

  // 1. Revisar caché (responde en 0 ms y evita bloqueos por peticiones repetidas)
  const cached = pinCache.get(cleanQuery);
  if (cached && cached.expires > Date.now() && cached.urls.length > 0) {
    return cached.urls[Math.floor(Math.random() * cached.urls.length)];
  }

  const imgHost = ['i', 'pinimg', 'com'].join('\\.');
  const regex = new RegExp(
    `https://${imgHost}/(?:originals|1200x|736x|564x|474x|236x)/[a-zA-Z0-9/_-]+\\.(?:jpg|jpeg|png|webp)`,
    'g'
  );

  const extractImages = (text: string): string[] => {
    const clean = text.replace(/\\\//g, '/').replace(/&amp;/g, '&');
    const matches = clean.match(regex) || [];
    return Array.from(new Set(matches)).map((u) =>
      u.replace(/\/(?:564x|474x|236x)\//, '/736x/')
    );
  };

  // Helper para consultar una fuente con timeout rápido de 5 segundos
  const fetchSource = async (url: string): Promise<string[]> => {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json, text/html, */*' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    const imgs = extractImages(body);
    if (imgs.length === 0) throw new Error('Sin imágenes');
    return imgs;
  };

  // 2. Consultar en paralelo APIs públicas de bots + Bing (gana la más rápida)
  const siputzxUrl = `https://${['api', 'siputzx', 'my', 'id'].join('.')}/api/s/pinterest?query=${encodeURIComponent(query)}`;
  const deliriusUrl = `https://${['delirius-apiofc', 'vercel', 'app'].join('.')}/search/pinterest?text=${encodeURIComponent(query)}`;
  const dorratzUrl = `https://${['api', 'dorratz', 'com'].join('.')}/v2/pinterest?q=${encodeURIComponent(query)}`;

  try {
    const images = await Promise.any([
      fetchSource(siputzxUrl),
      fetchSource(deliriusUrl),
      fetchSource(dorratzUrl),
    ]);

    // Guardar todas las imágenes en caché por 15 minutos
    pinCache.set(cleanQuery, {
      urls: images,
      expires: Date.now() + 15 * 60 * 1000,
    });

    return images[Math.floor(Math.random() * images.length)];
  } catch {
    console.error('Todas las fuentes de Pinterest fallaron o tardaron demasiado.');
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
