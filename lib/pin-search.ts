// @ts-nocheck
import axios from 'axios';

const MAX_RESULTS = 7;
const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const BLOCKED_TERMS = /\b(?:nsfw|nude|nudity|porn|hentai|explicit|18\+|loli|shota|gore)\b/i;
const IMAGE_URL = /^https?:\/\/.+\.(?:jpg|jpeg|png|webp)(?:\?.*)?$/i;

function cleanQuery(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function tagsFor(query) {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map(tag => tag.replace(/[^a-z0-9_:-]/g, ''))
    .filter(Boolean)
    .filter(tag => !BLOCKED_TERMS.test(tag))
    .join('_');
}

function uniqueUrls(results) {
  return [...new Set(results)]
    .filter(url => IMAGE_URL.test(url))
    .filter(url => !/(?:favicon|logo|sprite|avatar|icon)/i.test(url))
    .slice(0, MAX_RESULTS * 3);
}

async function searchDanbooru(tags) {
  const response = await axios.get(
    `https://danbooru.donmai.us/posts.json?tags=${encodeURIComponent(`${tags} rating:safe`)}&limit=25`,
    { timeout: 12000 }
  );

  return Array.isArray(response.data)
    ? response.data.map(post =>
      post.file_url || post.large_file_url || post.preview_file_url
    )
    : [];
}

async function searchGelbooru(tags) {
  const response = await axios.get(
    `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1&limit=25&tags=${encodeURIComponent(`${tags} rating:safe`)}`,
    {
      timeout: 12000,
      headers: { 'User-Agent': 'BotWhatsApp/1.0' }
    }
  );

  const posts =
    Array.isArray(response.data)
      ? response.data
      : response.data?.post || [];

  return posts.map(post =>
    post.file_url || post.sample_url || post.preview_url
  );
}

async function searchZerochan(query) {
  const response = await axios.get(
    `https://www.zerochan.net/search?q=${encodeURIComponent(query)}`,
    {
      timeout: 12000,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    }
  );

  return [
    ...String(response.data).matchAll(
      /https?:\/\/static\.zerochan\.net\/[^"'\\\s]+/gi
    )
  ].map(match => match[0]);
}

async function searchGoogle(query) {
  const response = await axios.get(
    `https://www.google.com/search?tbm=isch&safe=active&q=${encodeURIComponent(query)}`,
    {
      timeout: 12000,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      }
    }
  );

  return [
    ...String(response.data).matchAll(
      /https?:\/\/[^"'\\\s]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\\\s]*)?/gi
    )
  ].map(match => match[0].replace(/\\u003d/g, '='));
}

export async function searchPinImages(rawQuery) {
  const query = cleanQuery(rawQuery);

  if (!query || BLOCKED_TERMS.test(query)) {
    return { query, urls: [] };
  }

  const tags = tagsFor(query);
  const searches = await Promise.allSettled([
    searchDanbooru(tags),
    searchGelbooru(tags),
    searchZerochan(query),
    searchGoogle(`${query} anime illustration`)
  ]);

  const urls = uniqueUrls(
    searches.flatMap(result =>
      result.status === 'fulfilled' ? result.value : []
    )
  );

  return {
    query,
    urls
  };
}

export async function downloadPinImages(urls) {
  const images = [];

  for (const url of urls) {
    if (images.length >= MAX_RESULTS) break;

    try {
      let response;

      try {
        response = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 15000,
          maxContentLength: MAX_DOWNLOAD_BYTES
        });
      } catch (error) {
        if (error.response?.status !== 403) throw error;

        response = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 15000,
          maxContentLength: MAX_DOWNLOAD_BYTES,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
      }

      const contentType =
        String(response.headers['content-type'] || '')
          .split(';')[0]
          .toLowerCase();

      if (!contentType.startsWith('image/')) continue;

      images.push({
        buffer: Buffer.from(response.data),
        contentType
      });
    } catch (error) {
      console.warn('PIN image unavailable:', error?.message || error);
    }
  }

  return images;
}
