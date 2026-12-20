// scripts/apply-rating-filter.mjs
// Filtra explicit por defecto en Gelbooru/Danbooru; /gelbooru y /danbooru permiten explicit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const gelb = path.join(root, 'lib', 'gelbooru.ts');
const index = path.join(root, 'index.ts');

let changed = 0;
const log = [];

function readNorm(f) {
  const raw = fs.readFileSync(f, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { src: raw.replace(/\r\n/g, '\n'), eol };
}
function writeNorm(f, src, eol, backupTag) {
  const backup = f + '.bak-' + Date.now();
  fs.copyFileSync(f, backup);
  fs.writeFileSync(f, eol === '\r\n' ? src.replace(/\n/g, '\r\n') : src, 'utf8');
  console.log('Backup:', backup);
}

// ── GELBOORU.TS ──
{
  const { src: raw, eol } = readNorm(gelb);
  let src = raw;

  // 1) isSafePost: solo explicit
  const isSafeOld = `  const rating = String(post.rating || '').toLowerCase().trim();
  if (rating === 'e' || rating === 'explicit' || rating === 'q' || rating === 'questionable') {
    return false;
  }`;
  const isSafeNew = `  const rating = String(post.rating || '').toLowerCase().trim();
  // RATING_FILTER_V1: solo se rechaza explicit por defecto
  if (rating === 'e' || rating === 'explicit') {
    return false;
  }`;
  if (src.includes('RATING_FILTER_V1')) log.push('[isSafePost] ya aplicado');
  else if (src.includes(isSafeOld)) { src = src.replace(isSafeOld, isSafeNew); changed++; log.push('[isSafePost] ok'); }
  else log.push('[isSafePost] anchor no encontrado');

  // 2) getGelbooruApiImageCandidates con opts
  const candSigOld = `export async function getGelbooruApiImageCandidates(name: string): Promise<string[] | null> {`;
  const candSigNew = `export async function getGelbooruApiImageCandidates(name: string, opts?: { allowExplicit?: boolean }): Promise<string[] | null> {`;
  if (src.includes('opts?: { allowExplicit?: boolean }') && src.includes('getGelbooruApiImageCandidates(name: string, opts')) log.push('[cand-sig] ya aplicado');
  else if (src.includes(candSigOld)) { src = src.replace(candSigOld, candSigNew); changed++; log.push('[cand-sig] ok'); }
  else log.push('[cand-sig] anchor no encontrado');

  const candFilterOld = `    const filtered = posts.filter(isSafePost);`;
  const candFilterNew = `    const filtered = (opts && opts.allowExplicit) ? posts : posts.filter(isSafePost);`;
  if (src.includes('(opts && opts.allowExplicit) ? posts : posts.filter(isSafePost)')) log.push('[cand-filter] ya aplicado');
  else if (src.includes(candFilterOld)) { src = src.replace(candFilterOld, candFilterNew); changed++; log.push('[cand-filter] ok'); }
  else log.push('[cand-filter] anchor no encontrado');

  // 3) getGelbooruApiImage con opts
  const apiImgOld = `export async function getGelbooruApiImage(name: string): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name);`;
  const apiImgNew = `export async function getGelbooruApiImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name, opts);`;
  if (src.includes('getGelbooruApiImageCandidates(name, opts)')) log.push('[api-img] ya aplicado');
  else if (src.includes(apiImgOld)) { src = src.replace(apiImgOld, apiImgNew); changed++; log.push('[api-img] ok'); }
  else log.push('[api-img] anchor no encontrado');

  // 4) getGelbooruImage con opts
  const gelImgOld = `export async function getGelbooruImage(name: string): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name);
  if (candidates && candidates.length) return candidates[0];
  return getDanbooruImage(name);`;
  const gelImgNew = `export async function getGelbooruImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {
  const candidates = await getGelbooruApiImageCandidates(name, opts);
  if (candidates && candidates.length) return candidates[0];
  return getDanbooruImage(name, opts);`;
  if (src.includes('getDanbooruImage(name, opts)')) log.push('[gel-img] ya aplicado');
  else if (src.includes(gelImgOld)) { src = src.replace(gelImgOld, gelImgNew); changed++; log.push('[gel-img] ok'); }
  else log.push('[gel-img] anchor no encontrado');

  // 5) getDanbooruImage con opts
  const danSigOld = `export async function getDanbooruImage(name: string): Promise<string | null> {`;
  const danSigNew = `export async function getDanbooruImage(name: string, opts?: { allowExplicit?: boolean }): Promise<string | null> {`;
  if (src.includes('getDanbooruImage(name: string, opts')) log.push('[dan-sig] ya aplicado');
  else if (src.includes(danSigOld)) { src = src.replace(danSigOld, danSigNew); changed++; log.push('[dan-sig] ok'); }
  else log.push('[dan-sig] anchor no encontrado');

  const danPickOld = `    if (!valid.length) return null;
    const pick = valid[Math.floor(Math.random() * valid.length)];
    return pick.large_file_url || pick.file_url || null;`;
  const danPickNew = `    if (!valid.length) return null;
    const __safe = (opts && opts.allowExplicit)
      ? valid
      : valid.filter((p: any) => {
          const r = String(p?.rating || '').toLowerCase().trim();
          return r !== 'e' && r !== 'explicit';
        });
    if (!__safe.length) return null;
    const pick = __safe[Math.floor(Math.random() * __safe.length)];
    return pick.large_file_url || pick.file_url || null;`;
  if (src.includes('const __safe = (opts && opts.allowExplicit)')) log.push('[dan-pick] ya aplicado');
  else if (src.includes(danPickOld)) { src = src.replace(danPickOld, danPickNew); changed++; log.push('[dan-pick] ok'); }
  else log.push('[dan-pick] anchor no encontrado');

  if (src !== raw) writeNorm(gelb, src, eol);
}

// ── INDEX.TS: /danbooru y /gelbooru allowExplicit ──
{
  const { src: raw, eol } = readNorm(index);
  let src = raw;

  const danOld = `  const imgUrl =
    await getDanbooruImage(personaje);`;
  const danNew = `  const imgUrl =
    await getDanbooruImage(personaje, { allowExplicit: true });`;
  if (src.includes('getDanbooruImage(personaje, { allowExplicit: true })')) log.push('[dan-cmd] ya aplicado');
  else if (src.includes(danOld)) { src = src.replace(danOld, danNew); changed++; log.push('[dan-cmd] ok'); }
  else log.push('[dan-cmd] anchor no encontrado');

  const gelOld = `  const imageUrls =
    await getGelbooruApiImageCandidates(query);`;
  const gelNew = `  const imageUrls =
    await getGelbooruApiImageCandidates(query, { allowExplicit: true });`;
  if (src.includes('getGelbooruApiImageCandidates(query, { allowExplicit: true })')) log.push('[gel-cmd] ya aplicado');
  else if (src.includes(gelOld)) { src = src.replace(gelOld, gelNew); changed++; log.push('[gel-cmd] ok'); }
  else log.push('[gel-cmd] anchor no encontrado');

  // getDanbooruImageWithAuth con opts (fallback en getCharacterMedia y wainfo)
  const authSigOld = `async function getDanbooruImageWithAuth(tag) {`;
  const authSigNew = `async function getDanbooruImageWithAuth(tag, opts?: { allowExplicit?: boolean }) {`;
  if (src.includes('getDanbooruImageWithAuth(tag, opts')) log.push('[auth-sig] ya aplicado');
  else if (src.includes(authSigOld)) { src = src.replace(authSigOld, authSigNew); changed++; log.push('[auth-sig] ok'); }
  else log.push('[auth-sig] anchor no encontrado');

  const authFilterOld = `    const valid = posts.filter(p => p && p.file_url && !['mp4','webm'].includes(String(p.file_ext||'').toLowerCase()));
    if (!valid.length) return null;
    const pick = valid[Math.floor(Math.random() * valid.length)];`;
  const authFilterNew = `    const valid = posts.filter(p => p && p.file_url && !['mp4','webm'].includes(String(p.file_ext||'').toLowerCase()));
    if (!valid.length) return null;
    const __safe = (opts && opts.allowExplicit)
      ? valid
      : valid.filter((p: any) => {
          const r = String(p?.rating || '').toLowerCase().trim();
          return r !== 'e' && r !== 'explicit';
        });
    if (!__safe.length) return null;
    const pick = __safe[Math.floor(Math.random() * __safe.length)];`;
  if (src.includes('const __safe = (opts && opts.allowExplicit)') && src.includes('getDanbooruImageWithAuth(tag, opts')) log.push('[auth-filter] ya aplicado');
  else if (src.includes(authFilterOld)) { src = src.replace(authFilterOld, authFilterNew); changed++; log.push('[auth-filter] ok'); }
  else log.push('[auth-filter] anchor no encontrado');

  if (src !== raw) writeNorm(index, src, eol);
}

console.log(log.join('\n'));
console.log(changed > 0
  ? `\nCambios aplicados: ${changed}\nSiguiente: npm run build && npm start`
  : '\nSin cambios que aplicar.');