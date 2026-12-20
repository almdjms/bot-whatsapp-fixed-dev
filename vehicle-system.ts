// @ts-nocheck
import fs from 'fs';
import path from 'path';

export const CARS_FILE = './cars.json';
export const CAR_IMAGES = './GACHA_CARS';
export const CAR_SERIES = './CAR_SERIES';

export let carsCache = [];
export const carMap = new Map();

export function migrateCarRecords(records) {
  let changed = false;

  for (const car of records) {
    if (!car || typeof car !== 'object') continue;

    if (Object.hasOwn(car, 'chance')) {
      delete car.chance;
      changed = true;
    }

    if (Object.hasOwn(car, 'accelerationCv')) {
      delete car.accelerationCv;
      changed = true;
    }

    const acceleration = Number(car.acceleration);
    const normalizedAcceleration =
      Number.isFinite(acceleration) && acceleration > 0
        ? acceleration
        : null;
    if (car.acceleration !== normalizedAcceleration) {
      car.acceleration = normalizedAcceleration;
      changed = true;
    }
  }

  return { records, changed };
}

export function loadCars() {
  if (!fs.existsSync(CARS_FILE)) {
    fs.writeFileSync(CARS_FILE, '[]');
  }

  try {
    carsCache = JSON.parse(fs.readFileSync(CARS_FILE, 'utf8'));
  } catch {
    carsCache = [];
  }

  const migration = migrateCarRecords(carsCache);
  carsCache = migration.records;

  carMap.clear();

  for (const car of carsCache) {
    carMap.set(car.key, car);
  }

  if (migration.changed) {
    saveCars();
    console.log('[CARS] Campos antiguos de autos migrados; aceleraciones desconocidas quedan pendientes.');
  }
}

export function saveCars() {
  fs.writeFileSync(
    CARS_FILE,
    JSON.stringify(carsCache, null, 2)
  );
}

export function getRandomCar(predicate = () => true) {

  loadCars();

  const candidates = carsCache.filter(predicate);

  if (!candidates.length)
    return null;

  return candidates[
    Math.floor(Math.random() * candidates.length)
  ];

}

export function getRandomCarImage(images, random = Math.random) {
  const availableImages = Array.isArray(images)
    ? images.filter(image => typeof image === 'string' && image.length > 0)
    : [];

  if (!availableImages.length) return null;

  const index = Math.min(
    availableImages.length - 1,
    Math.max(0, Math.floor(random() * availableImages.length))
  );
  return availableImages[index];
}

export async function handleCleanImgV(
  sock,
  msg,
  personaje,
  rareza,
  precio,
  velocidad,
  nombreCarro,
  acceleration,
  images,
  sender
) {

  loadCars();

  const accelerationValue =
    typeof acceleration === 'number'
      ? acceleration
      : /^\d+(?:\.\d+)?$/.test(String(acceleration || '').trim())
        ? Number(acceleration)
        : NaN;

  if (!Number.isFinite(accelerationValue) || accelerationValue <= 0) {
    return sock.sendMessage(
      msg.key.remoteJid,
      {
        text: 'La aceleración debe ser un número mayor que 0.'
      },
      {
        quoted: msg
      }
    );
  }

  if (!Array.isArray(images) || images.length === 0) {
    return sock.sendMessage(
      msg.key.remoteJid,
      {
        text: 'No recibí imágenes válidas para guardar el vehículo.'
      },
      {
        quoted: msg
      }
    );
  }

  const key = nombreCarro
    .toLowerCase()
    .replace(/[^\w]/g, "_");

  const rarities = [
    "Comun",
    "Raro",
    "Epico",
    "Legendario",
    "Mitico",
    "Mod"
  ];

  if (!rarities.includes(rareza)) {
    return sock.sendMessage(
      msg.key.remoteJid,
      {
        text: "Rareza inválida."
      },
      {
        quoted: msg
      }
    );
  }

  const car = {
    id:
      carsCache.length
        ? Math.max(...carsCache.map(c => c.id || 0)) + 1
        : 1,

    key,
    personaje,
    carName: nombreCarro,
    rarity: rareza,
    price: Number(precio),
    speed: Number(velocidad),
    acceleration: accelerationValue,
    creator: sender,
    createdAt: Date.now(),
    claimedBy: {},
    images: []
  };

  const folder = path.join(
    CAR_IMAGES,
    personaje.toLowerCase(),
    key
  );
  fs.mkdirSync(folder, { recursive: true });

  const existingCar = carsCache.find(
    savedCar =>
        String(savedCar.personaje || '').toLowerCase() === personaje.toLowerCase() &&
        savedCar.key === key
  );
  const targetCar = existingCar || car;
  const existingImages = Array.isArray(targetCar.images)
    ? [...targetCar.images]
    : [];
  const newImagePaths = [];
  let nextImageNumber = 1;

  try {
    for (const image of images) {
        if (!Buffer.isBuffer(image) || image.length === 0) {
          throw new TypeError('El álbum contiene una imagen vacía o inválida.');
        }

        let file;
        do {
          file = path.join(folder, `img_${nextImageNumber++}.jpg`);
        } while (fs.existsSync(file));

        fs.writeFileSync(file, image, { flag: 'wx' });
        newImagePaths.push(file);
    }
  } catch (error) {
    for (const file of newImagePaths) {
        fs.rmSync(file, { force: true });
    }
    throw error;
  }

  Object.assign(targetCar, {
    key,
    personaje,
    carName: nombreCarro,
    rarity: rareza,
    price: Number(precio),
    speed: Number(velocidad),
    acceleration: accelerationValue,
    creator: existingCar?.creator || sender,
    createdAt: existingCar?.createdAt || Date.now(),
    claimedBy: existingCar?.claimedBy || {},
    images: [...existingImages, ...newImagePaths]
  });

  if (!existingCar) carsCache.push(targetCar);
  carMap.set(key, targetCar);

  saveCars();

const creatorName =
global.db?.users?.[sender]?.name ||
sender.split("@")[0];

return sock.sendMessage(
  msg.key.remoteJid,
  {
    text:
`âœ… Vehículo creado

◈ *Nombre* » \`${personaje}\`
âœ¦ *Car Name* » \`${nombreCarro}\`
â™§ *Velocidad* » \`${velocidad} KM/H\`
â€ *Aceleración* » \`${targetCar.acceleration}\`
â—‹ *Imágenes locales* » \`Sí\`

â–¡ *ID* » \`${targetCar.id}\`
â™¡ *Rareza* » \`${rareza}\`
â˜† *Precio* » \`${Number(precio).toLocaleString()}\`
â™¡ *Imágenes guardadas* » \`${targetCar.images.length}\`
â˜… *Creador* » \`${creatorName}\``
  },
  {
    quoted: msg
  }
);

}
