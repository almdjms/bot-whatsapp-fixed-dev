// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V4 — vía proxy público para evitar bloqueo HTTP 403 en VPS

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
export async function searchPinterest(query: string): Promise<string | null> {
  try {
    const imgHost = ['i', 'pinimg', 'com'].join('\\.');
    const regex = new RegExp(
      `https://${imgHost}/(?:originals|1200x|736x|564x|474x|236x)/[a-zA-Z0-9/_-]+\\.(?:jpg|jpeg|png|webp)`,
      'g'
    );

    // 1. Intentar con Bing Imágenes (desescapando JSON)
    const bingUrl = new URL('https://' + ['www', 'bing', 'com'].join('.'));
    bingUrl.pathname = ['images', 'async'].join('/');
    bingUrl.searchParams.set('q', `site:pinterest.com ${query}`);
    bingUrl.searchParams.set('first', '1');
    bingUrl.searchParams.set('count', '35');

    const res = await fetch(bingUrl.toString(), {
      headers: { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9' },
      signal: AbortSignal.timeout(10000),
    });

    let matches: string[] = [];
    if (res.ok) {
      const html = (await res.text()).replace(/\\\//g, '/').replace(/&amp;/g, '&');
      matches = html.match(regex) || [];
    }

    // 2. Respaldo con DuckDuckGo Imágenes si Bing no devolvió coincidencias
    if (matches.length === 0) {
      const ddgBase = 'https://' + ['duckduckgo', 'com'].join('.');
      const tokenRes = await fetch(`${ddgBase}/?q=${encodeURIComponent(`site:pinterest.com ${query}`)}`, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(10000),
      });
      const tokenHtml = await tokenRes.text();
      const vqdMatch = tokenHtml.match(/vqd=["']?([^"'&]+)["']?/);

      if (vqdMatch?.[1]) {
        const ddgApi = new URL(ddgBase);
        ddgApi.pathname = '/i.js';
        ddgApi.searchParams.set('l', 'wt-wt');
        ddgApi.searchParams.set('o', 'json');
        ddgApi.searchParams.set('q', `site:pinterest.com ${query}`);
        ddgApi.searchParams.set('vqd', vqdMatch[1]);

        const ddgRes = await fetch(ddgApi.toString(), {
          headers: { 'User-Agent': UA, 'Referer': ddgBase },
          signal: AbortSignal.timeout(10000),
        });
        if (ddgRes.ok) {
          const ddgText = (await ddgRes.text()).replace(/\\\//g, '/');
          matches = ddgText.match(regex) || [];
        }
      }
    }

    const uniqueImages = Array.from(new Set(matches)).map((url) =>
      url.replace(/\/(?:564x|474x|236x)\//, '/736x/')
    );

    if (uniqueImages.length === 0) return null;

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
