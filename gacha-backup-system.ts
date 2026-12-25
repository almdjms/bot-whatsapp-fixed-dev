// @ts-nocheck
import fs from "fs";
import path from "path";

// â”â”â”â”â”â”â” RUTAS GACHA MULTIPLATAFORMA â”â”â”â”â”â”â”
// Windows: usa ./characters.json
// Android: usa /storage/emulated/0/gacha/characters.json

const ANDROID_GACHA_PATH = "/storage/emulated/0/gacha";
const WINDOWS_GACHA_PATH = ".";

const ANDROID_CHARACTERS_FILE =
  path.join(ANDROID_GACHA_PATH, "characters.json");

const WINDOWS_CHARACTERS_FILE =
  path.join(WINDOWS_GACHA_PATH, "characters.json");

const GACHA_PATH =
  fs.existsSync(WINDOWS_CHARACTERS_FILE)
    ? WINDOWS_GACHA_PATH
    : ANDROID_GACHA_PATH;

const CHARACTERS_FILE =
  fs.existsSync(WINDOWS_CHARACTERS_FILE)
    ? WINDOWS_CHARACTERS_FILE
    : ANDROID_CHARACTERS_FILE;

const BACKUP_DIR = path.join(GACHA_PATH, "backups");

if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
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
