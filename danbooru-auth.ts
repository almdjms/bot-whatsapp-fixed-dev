// @ts-nocheck
import fs from 'fs';
import path from 'path';
import readline from 'readline';

const CONFIG_FILE = path.join(process.cwd(), 'danbooru-config.json');

export function getDanbooruCredentials() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const d = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (d && d.login && d.api_key) return { login: String(d.login), api_key: String(d.api_key) };
    }
  } catch (e) {}
  return null;
}

function saveDanbooruCredentials(login, api_key) {
  try {
    fs.writeFileSync(CONFIG_FILE,
      JSON.stringify({ login, api_key, savedAt: new Date().toISOString() }, null, 2), 'utf8');
    return true;
  } catch (e) { return false; }
}

export async function validateDanbooruCredentials(login, api_key) {
  try {
    const url = 'https://danbooru.donmai.us/profile.json?login=' + encodeURIComponent(login) + '&api_key=' + encodeURIComponent(api_key);
    const res = await fetch(url, { headers: { 'User-Agent': 'MioHaimiyaBot/1.0', 'Accept': 'application/json' } });
    if (res.status === 401 || res.status === 403) return { valid: false, reason: 'auth_failed', status: res.status };
    if (!res.ok) return { valid: false, reason: 'http_' + res.status, status: res.status };
    const data = await res.json();
    if (data && (data.id || data.name)) return { valid: true, user: { id: data.id, name: data.name } };
    return { valid: false, reason: 'empty_response' };
  } catch (e) { return { valid: false, reason: 'network_error' }; }
}

function ask(q) { return new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(String(a || '').trim()); }); }); }

// ============================================================
// MODO SIN VALIDACION
// Si existe danbooru-config.json, lo usa directo.
// Solo pregunta si el archivo no existe.
// ============================================================
export async function ensureDanbooruCredentials(constants = {}) {
  // 1) Si hay archivo, usarlo SIN validar
  const fc = getDanbooruCredentials();
  if (fc) {
    console.log('[DANBOORU] Credenciales cargadas de danbooru-config.json');
    console.log('[DANBOORU] login: ' + fc.login);
    console.log('[DANBOORU] api_key: ' + fc.api_key.slice(0, 8) + '...' + fc.api_key.slice(-4) + ' (' + fc.api_key.length + ' chars)');
    return fc;
  }

  // 2) Constantes del codigo
  const cL = String(constants.login || '').trim();
  const cK = String(constants.api_key || '').trim();
  if (cL && cK) {
    console.log('[DANBOORU] Usando credenciales del codigo');
    saveDanbooruCredentials(cL, cK);
    return { login: cL, api_key: cK };
  }

  // 3) Preguntar si no hay nada
  console.log('');
  console.log('========================================');
  console.log('  CONFIGURACION DE DANBOORU');
  console.log('========================================');
  console.log('Login = NOMBRE DE USUARIO (NO email)');
  console.log('API key: https://danbooru.donmai.us/api_keys');
  console.log('');

  for (let i = 1; i <= 5; i++) {
    const login = await ask('Usuario (login): ');
    const api_key = await ask('API Key: ');
    if (!login || !api_key) { console.log('X Vacio'); continue; }
    saveDanbooruCredentials(login, api_key);
    console.log('[DANBOORU] Guardado: ' + login + ' / ' + api_key.length + ' chars');
    return { login, api_key };
  }
  console.log('AVISO: sin Danbooru');
  return null;
}