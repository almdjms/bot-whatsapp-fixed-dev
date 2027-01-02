// commands/pinterest.ts
// PINTEREST_SCRAPER_V1 — scrapea el buscador interno de Pinterest
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
/** Devuelve UNA url de imagen aleatoria de Pinterest, o null */
export async function searchPinterest(query) {
    try {
        // 1. Cookies de sesión iniciales
        const initRes = await fetch('https://pinterest.com', {
            headers: { 'User-Agent': UA },
        });
        // getSetCookie() no está en todos los runtimes/tipos → fallback
        const rawCookies = typeof initRes.headers.getSetCookie === 'function'
            ? initRes.headers.getSetCookie()
            : (initRes.headers.get('set-cookie') || '').split(/,(?=[^;]+=)/);
        const cookies = rawCookies
            .map((c) => c.split(';')[0])
            .filter(Boolean)
            .join('; ');
        // 2. Parámetros de búsqueda
        const data = JSON.stringify({
            options: { query, scope: 'pins', rs: 'typed' },
            context: {},
        });
        const sourceUrl = encodeURIComponent(`/search/pins/?q=${encodeURIComponent(query)}`);
        // ⚠️ FIX: faltaba el `$` antes de {sourceUrl}
        const url = `https://pinterest.com${sourceUrl}&data=${encodeURIComponent(data)}`;
        // 3. Consultar el buscador interno
        const res = await fetch(url, {
            headers: {
                'User-Agent': UA,
                'X-Requested-With': 'XMLHttpRequest',
                'Accept': 'application/json, text/javascript, */*; q=0.01',
                'Cookie': cookies,
            },
        });
        if (!res.ok)
            return null;
        const json = await res.json();
        const results = json?.resource_response?.data?.results || [];
        // 4. Filtrar URLs válidas en máxima calidad
        const images = [];
        for (const item of results) {
            const imgUrl = item?.images?.orig?.url ||
                item?.images?.['736x']?.url ||
                item?.images?.['474x']?.url;
            if (imgUrl && typeof imgUrl === 'string')
                images.push(imgUrl);
        }
        if (images.length === 0)
            return null;
        // 5. Una imagen aleatoria
        return images[Math.floor(Math.random() * images.length)];
    }
    catch (error) {
        console.error('Error en searchPinterest:', error?.message || error);
        return null;
    }
}
export default searchPinterest;
//# sourceMappingURL=pinterest.js.map