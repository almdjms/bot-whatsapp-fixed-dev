// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V4 — vía proxy público para evitar bloqueo HTTP 403 en VPS

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
export async function searchPinterest(query: string): Promise<string | null> {
  try {
    // Buscar en Bing Imágenes restringido únicamente a Pinterest
    const bingUrl = new URL('https://' + ['www', 'bing', 'com'].join('.'));
    bingUrl.pathname = ['images', 'async'].join('/');
    bingUrl.searchParams.set('q', `site:pinterest.com ${query}`);
    bingUrl.searchParams.set('first', '1');
    bingUrl.searchParams.set('count', '35');

    const res = await fetch(bingUrl.toString(), {
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'es-ES,es;q=0.9',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.error(`Bing Pinterest HTTP ${res.status}`);
      return null;
    }

    const html = await res.text();

    // Extraer enlaces directos de imágenes de Pinterest (https://pinimg.com) en el HTML
    const imgHost = ['i', 'pinimg', 'com'].join('\\.');
    const regex = new RegExp(
      `https://${imgHost}/(?:originals|736x|564x|474x|236x)/[a-zA-Z0-9/_-]+\\.(?:jpg|jpeg|png|webp)`,
      'g'
    );
    const matches = html.match(regex) || [];

    // Eliminar duplicados y subir todas las resoluciones a 736x
    const uniqueImages = Array.from(new Set(matches)).map((url) =>
      url.replace(/\/(?:564x|474x|236x)\//, '/736x/')
    );

    if (uniqueImages.length === 0) return null;

    // Devolver una imagen aleatoria
    return uniqueImages[Math.floor(Math.random() * uniqueImages.length)];
  } catch (error: any) {
    console.error('Error en searchPinterest:', error?.message || error);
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
