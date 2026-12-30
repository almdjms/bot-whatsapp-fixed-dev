// @ts-nocheck
import fs from "fs";
import path from "path";

// â”â”â”â”â”â”â” RUTAS GACHA MULTIPLATAFORMA â”â”â”â”â”â”â”
// Windows: usa ./characters.json
// Android: usa /storage/emulated/0/gacha/characters.json

let GACHA_PATH = process.env.GACHA_PATH
  ? path.resolve(process.env.GACHA_PATH)
  : process.cwd();

let CHARACTERS_FILE = path.join(
  GACHA_PATH,
  "characters.json"
);

let BACKUP_DIR = path.join(
  GACHA_PATH,
  "backups"
);

export function configurarRutaGacha(directorio) {
  if (typeof directorio !== "string" || !directorio.trim()) {
    throw new Error("Ruta Gacha no válida.");
  }

  GACHA_PATH = path.resolve(directorio);
  CHARACTERS_FILE = path.join(
    GACHA_PATH,
    "characters.json"
  );
  BACKUP_DIR = path.join(
    GACHA_PATH,
    "backups"
  );

  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  console.log("[GACHA BACKUP] Ruta configurada:", CHARACTERS_FILE);
}


export function contarPersonajes() {
  try {
    const data = JSON.parse(
      fs.readFileSync(CHARACTERS_FILE, "utf8")
    );

    return Array.isArray(data)
      ? data.length
      : 0;

  } catch {
    return 0;
  }
}


async function enviarAviso(sock, db, owner, texto) {

  try {

    const destino =
      db.suggestLogs ||
      owner;

    if (!destino) return;

    await sock.sendMessage(
      destino,
      {
        text: texto
      }
    );

  } catch(e) {
    console.log(
      "◈ Error enviando aviso backup:",
      e.message
    );
  }

}



export async function crearCopia(sock, db, owner) {

  const cantidad = contarPersonajes();

  if (!cantidad) {
    return null;
  }


  const fecha = new Date()
    .toISOString()
    .replace(/[:.]/g,"-");


  const destino = path.join(
    BACKUP_DIR,
    `characters-${fecha}.json`
  );


  fs.copyFileSync(
    CHARACTERS_FILE,
    destino
  );


  const peso =
    (fs.statSync(destino).size / 1024 / 1024)
    .toFixed(2);


  await enviarAviso(
    sock,
    db,
    owner,
`â˜† COPIA DE SEGURIDAD CREADA â˜†

â–¡ Personajes: ${cantidad}
â–¡ Peso: ${peso} MB
â–¡ Fecha: ${new Date().toLocaleString()}`
  );


  console.log(
    `â˜† Copia creada: ${cantidad}`
  );


  return destino;
}




export function restaurarCopia(nombre) {
  if (
    typeof nombre !== "string" ||
    !/^characters-[\w.-]+\.json$/.test(nombre) ||
    path.basename(nombre) !== nombre
  ) {
    throw new Error("Nombre de copia no válido.");
  }

  const rutaCopia = path.resolve(BACKUP_DIR, nombre);

  if (path.dirname(rutaCopia) !== path.resolve(BACKUP_DIR)) {
    throw new Error("La ruta de la copia no es válida.");
  }

  if (!fs.existsSync(rutaCopia)) {
    throw new Error("La copia seleccionada no existe.");
  }

  const contenido = fs.readFileSync(rutaCopia, "utf8");
  const datos = JSON.parse(contenido);

  if (!Array.isArray(datos)) {
    throw new Error("La copia no contiene una lista válida de personajes.");
  }

  const directorio = path.dirname(CHARACTERS_FILE);
  const temporal = path.join(
    directorio,
    `.characters-restcopia-${Date.now()}.tmp`
  );

  const respaldo = CHARACTERS_FILE +
    `.before-restcopia-${Date.now()}.bak`;

  let respaldoCreado = false;

  try {
    if (fs.existsSync(CHARACTERS_FILE)) {
      fs.copyFileSync(CHARACTERS_FILE, respaldo);
      respaldoCreado = true;
    }

    fs.writeFileSync(temporal, contenido, "utf8");

    const comprobacion = JSON.parse(
      fs.readFileSync(temporal, "utf8")
    );

    if (!Array.isArray(comprobacion)) {
      throw new Error("El archivo temporal no es válido.");
    }

    fs.copyFileSync(temporal, CHARACTERS_FILE);

    const restaurados = JSON.parse(
      fs.readFileSync(CHARACTERS_FILE, "utf8")
    );

    if (!Array.isArray(restaurados)) {
      throw new Error("Falló la verificación final.");
    }

    return {
      cantidad: restaurados.length,
      peso: fs.statSync(CHARACTERS_FILE).size,
      respaldo: respaldoCreado ? respaldo : null
    };
  } catch (error) {
    if (respaldoCreado) {
      try {
        fs.copyFileSync(respaldo, CHARACTERS_FILE);
      } catch (rollbackError) {
        throw new Error(
          `${error.message}. Falló también la recuperación: ${rollbackError.message}`
        );
      }
    }

    throw error;
  } finally {
    if (fs.existsSync(temporal)) {
      fs.unlinkSync(temporal);
    }
  }
}

export function eliminarCopia(nombre) {
  if (
    typeof nombre !== "string" ||
    !/^characters-[\w.-]+\.json$/.test(nombre) ||
    path.basename(nombre) !== nombre
  ) {
    throw new Error("Nombre de copia no válido.");
  }

  const directorioBackups = path.resolve(BACKUP_DIR);
  const ruta = path.resolve(directorioBackups, nombre);

  if (path.dirname(ruta) !== directorioBackups) {
    throw new Error("Ruta de copia no válida.");
  }

  if (!fs.existsSync(ruta)) {
    return false;
  }

  fs.unlinkSync(ruta);
  return true;
}
export function restaurarMayor() {

  const archivos =
    fs.readdirSync(BACKUP_DIR)
    .filter(f=>f.endsWith(".json"));


  let mejor=null;
  let cantidadMayor=0;


  for (const archivo of archivos){

    try {

      const ruta =
        path.join(
          BACKUP_DIR,
          archivo
        );

      const data =
        JSON.parse(
          fs.readFileSync(ruta,"utf8")
        );


      if(
        Array.isArray(data) &&
        data.length > cantidadMayor
      ){
        cantidadMayor=data.length;
        mejor=ruta;
      }

    } catch {}

  }


  if(!mejor)
    return null;


  fs.copyFileSync(
    mejor,
    CHARACTERS_FILE
  );


  return cantidadMayor;

}



export function listarCopias(){

 return fs.readdirSync(BACKUP_DIR)
 .filter(f=>f.endsWith(".json"))
 .map(f=>{

   const ruta =
    path.join(BACKUP_DIR,f);

   const stat =
    fs.statSync(ruta);


   let cantidad=0;

   try{
    cantidad =
    JSON.parse(
     fs.readFileSync(ruta,"utf8")
    ).length;
   }catch{}


   return {
    nombre:f,
    fecha:stat.birthtime,
    peso:stat.size,
    cantidad
   };


 })
 .sort(
  (a,b)=>b.fecha-a.fecha
 );

}



export function iniciarBackupAutomatico(sock, db, owner){

 setInterval(
  ()=>{
   crearCopia(sock,db,owner);
  },
  12*60*60*1000
 );

 console.log(
  "â˜† Backup automático conectado"
 );

}
