// commands/Descargas/pinterest.ts
// PINTEREST_SCRAPER_V3 — scrapea el buscador interno de Pinterest

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
export async function searchPinterest(query: string): Promise<string | null> {
  try {
    // 1. Obtener cookies iniciales
    const initRes = await fetch('https://pinterest.com', {
      headers: { 'User-Agent': UA },
    });

    const rawCookies: string[] =
      typeof (initRes.headers as any).getSetCookie === 'function'
        ? (initRes.headers as any).getSetCookie()
        : (initRes.headers.get('set-cookie') || '').split(/,(?=[^;]+=)/);

    const cookiePairs = rawCookies
      .map((c: string) => c.split(';')[0].trim())
      .filter(Boolean);

    const cookies = cookiePairs.join('; ');

    // Extraer csrftoken si existe para evitar rechazo de Pinterest
    const csrfCookie = cookiePairs.find((c) => c.startsWith('csrftoken='));
    const csrfToken = csrfCookie ? csrfCookie.split('=')[1] : '';

    // 2. Armar la URL de forma segura con URLSearchParams
       const sourcePath = `/search/pins/?q=${encodeURIComponent(query)}`;
    const searchUrl = new URL('https://www.pinterest.com');
    searchUrl.pathname = ['resource', 'BaseSearchResource', 'get', ''].join('/');

    searchUrl.searchParams.set('source_url', sourcePath);
    searchUrl.searchParams.set(
      'data',
      JSON.stringify({
        options: { query, scope: 'pins', rs: 'typed' },
        context: {},
      })
    );

    // 3. Consultar el buscador interno
    const res = await fetch(searchUrl.toString(), {
      headers: {
        'User-Agent': UA,
        'X-Requested-With': 'XMLHttpRequest',
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-Source-Url': sourcePath,
        ...(csrfToken ? { 'X-CSRFToken': csrfToken } : {}),
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Cookie': cookies,
      },
    });

    if (!res.ok) {
      console.error(`Pinterest HTTP ${res.status}`);
      return null;
    }

    const json: any = await res.json();
    const results = json?.resource_response?.data?.results || [];

    // 4. Filtrar URLs válidas en máxima calidad
    const images: string[] = [];
    for (const item of results) {
      const imgUrl =
        item?.images?.orig?.url ||
        item?.images?.['736x']?.url ||
        item?.images?.['474x']?.url;
      if (imgUrl && typeof imgUrl === 'string') images.push(imgUrl);
    }

    if (images.length === 0) return null;

    // 5. Una imagen aleatoria
    return images[Math.floor(Math.random() * images.length)];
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
