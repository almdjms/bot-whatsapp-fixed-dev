// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V4 — vía proxy público para evitar bloqueo HTTP 403 en VPS

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
export async function searchPinterest(query: string): Promise<string | null> {
  try {
    const targetUrl = new URL('https://' + ['www', 'pinterest', 'com'].join('.'));
    targetUrl.pathname = ['search', 'pins', ''].join('/');
    targetUrl.searchParams.set('q', query);

    const proxyUrl = new URL('https://' + ['api', 'allorigins', 'win'].join('.'));
    proxyUrl.pathname = '/get';
    proxyUrl.searchParams.set('url', targetUrl.toString());

    const res = await fetch(proxyUrl.toString(), {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      console.error(`Pinterest Proxy HTTP ${res.status}`);
      return null;
    }

    const data: any = await res.json();
    const html: string = data?.contents || '';

    if (!html) return null;

    // Extraer todas las URLs de imágenes alojadas en https://pinimg.com
    const regex = /https:\/\/i\.pinimg\.com\/(?:originals|736x|564x)\/[a-zA-Z0-9\/_-]+\.(?:jpg|jpeg|png|webp)/g;
    const matches = html.match(regex) || [];

    // Eliminar duplicados y priorizar alta calidad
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
