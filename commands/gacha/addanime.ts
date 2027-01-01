// commands/gacha/addanime.ts
// /addanime <nombre>: sugerir una serie para el gacha
import fs from 'fs';
import path from 'path';

const ESPERA_MS = 5 * 60 * 1000;
const LIMITE_MS = 60 * 60 * 1000;
const REVISION_MS = 30 * 1000;
const ARCHIVO = path.join(process.cwd(), 'data', 'addanime.json');

type Deps = {
  getSeries: () => Iterable<any>;
  getCharacters: () => any[];
  getSockets: () => any[];
};

const limpiar = (v: any) => String(v || '').normalize('NFC').trim();
const numero = (s: any) => String(s?.user?.id || '').split(/[:@]/)[0];

function leer() {
  if (!fs.existsSync(ARCHIVO)) return { pendientes: [] as any[], esperas: {} as Record<string, number> };
  try {
    const d = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));
    return { pendientes: d.pendientes || [], esperas: d.esperas || {} };
  } catch (e: any) {
    // se guarda el archivo dañado antes de empezar de nuevo
    console.error('[ADDANIME] addanime.json dañado:', e?.message || e);
    fs.copyFileSync(ARCHIVO, ARCHIVO + '.danado-' + Date.now());
    return { pendientes: [] as any[], esperas: {} as Record<string, number> };
  }
}

export function createAddAnime(deps: Deps) {
  const datos = leer();

  function guardar() {
    fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true });
    fs.writeFileSync(ARCHIVO + '.tmp', JSON.stringify(datos, null, 2));
    fs.renameSync(ARCHIVO + '.tmp', ARCHIVO);
  }

  // Nombres de series que ya tienen personajes en el gacha
  function nombresGacha(): Set<string> {
    const nombres = new Set<string>();
    for (const s of deps.getSeries()) {
      if (s?.characters?.size) nombres.add(limpiar(s.name));
    }
    for (const c of deps.getCharacters() || []) {
      if (c?.anime) nombres.add(limpiar(c.anime));
    }
    return nombres;
  }

  // Envía con el mismo bot que recibió el comando; si no puede, prueba con otro
  async function avisar(p: any, texto: string) {
    const socks = deps.getSockets().filter((s: any) => s?.user);
    socks.sort((a: any, b: any) => Number(numero(b) === p.bot) - Number(numero(a) === p.bot));
    for (const s of socks) {
      try {
        // mención oculta: va en "mentions" pero sin @ en el texto
        await s.sendMessage(p.jid, { text: texto, mentions: [p.sender] });
        return true;
      } catch (e: any) {
        console.error('[ADDANIME] No se pudo avisar:', e?.message || e);
      }
    }
    return false;
  }

  let revisando = false;

  async function revisar() {
    if (revisando || !datos.pendientes.length) return;
    revisando = true;
    try {
      const nombres = nombresGacha();
      for (const p of [...datos.pendientes]) {
        const agregado = nombres.has(p.nombre); // exacto: Re:Zero ≠ re:zero
        const vencido = Date.now() - p.fecha >= LIMITE_MS;
        if (!agregado && !vencido) continue;

        const texto = agregado
          ? `ᯓᡣ𐭩 *¡ Se agregó lo que sugeriste correctamente !*\n> \`${p.nombre}\``
          : `*˖᯽ ݁˖ Lo sentimos, tu sugerencia de \`${p.nombre}\` no fue valida para ser agregada o no se encontro informacion sobre ello*.\n\n` +
            `> Recuerda que debes poner el nombre exacto de la serie.\n> Re:Zero ✅️\n> re:zero ❌️`;

        const enviado = await avisar(p, texto);
        // si no se pudo enviar se reintenta, como máximo durante 24 horas
        if (enviado || Date.now() - p.fecha > 24 * LIMITE_MS) {
          datos.pendientes.splice(datos.pendientes.indexOf(p), 1);
          guardar();
        }
      }
    } catch (e: any) {
      console.error('[ADDANIME] Error revisando:', e?.message || e);
    } finally {
      revisando = false;
    }
  }

  setInterval(revisar, REVISION_MS);

  return async function handleAddAnime(sock: any, msg: any, args: string[], jid: string, sender: string) {
    const responder = (text: string) => sock.sendMessage(jid, { text }, { quoted: msg });
    const nombre = limpiar(args.join(' ').replace(/[`\r\n]/g, ' '));

    if (!nombre) return responder('Usa: */addanime nombre de la serie*\n> Ejemplo: /addanime Re:Zero');
    if (nombre.length > 80) return responder('Ese nombre es demasiado largo.');

    const existente = [...nombresGacha()].find((n) => n.toLowerCase() === nombre.toLowerCase());
    if (existente) return responder(`*ᥫ᭡️ El anime \`${existente}\` ya existe en el gacha.*`);

    const ahora = Date.now();
    const restante = ESPERA_MS - (ahora - (datos.esperas[sender] || 0));
    if (restante > 0) {
      const total = Math.ceil(restante / 1000);
      const m = Math.floor(total / 60);
      const s = total % 60;
      const tiempo = m ? `${m}m ${s}s` : `${s}s`;
      return responder(`𑄝੭ *Tienes que esperar \`${tiempo}\` para volver sugerir otro anime.*`);
    }

    datos.esperas[sender] = ahora;
    datos.pendientes.push({ nombre, jid, sender, bot: numero(sock), fecha: ahora });
    guardar();

    return responder(
      `*ᥫ᭡️ Gracias por sugerir el anime \`${nombre}\`*\n` +
      `> Te avisaremos cuando se lo agrege, si no se te avisa dentro de *1 hora* significa que esa sugerencia no fue valida.`
    );
  };
}
