// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  appendPendingAlbumImages,
  CAR_DRAW_COOLDOWN_MS,
  chargeEconomy,
  claimCar,
  createKeyedLock,
  formatCooldown,
  getCooldownRemainingMs,
  getGroupOwnedCars,
  paginateCars,
  selectQuotedAlbumImages,
  tryStartCooldown
} from './car-system-utils.js';
import {
  getRandomCarImage,
  handleCleanImgV,
  loadCars,
  migrateCarRecords
} from './vehicle-system.js';

const groupA = 'group-a@g.us';
const groupB = 'group-b@g.us';
const userA = 'user-a@s.whatsapp.net';
const userB = 'user-b@s.whatsapp.net';

test('uses coins first and covers the remaining purchase price with the bank', () => {
  const economy = { coins: 70, bank: 50 };
  const payment = chargeEconomy(economy, 100);

  assert.deepEqual(payment, { fromCoins: 70, fromBank: 30 });
  assert.deepEqual(economy, { coins: 0, bank: 20 });

  const insufficient = { coins: 2, bank: 3 };
  assert.equal(chargeEconomy(insufficient, 6), null);
  assert.deepEqual(insufficient, { coins: 2, bank: 3 });
  assert.equal(chargeEconomy({ coins: -1, bank: 50 }, 10), null);
});

test('charges a car only once and never claims it without sufficient funds', () => {
  const car = { price: 100, claimedBy: {} };
  const economy = { coins: 80, bank: 50 };
  const bought = claimCar(car, groupA, userA, economy);
  assert.equal(bought.status, 'claimed');
  assert.deepEqual(bought.payment, { fromCoins: 80, fromBank: 20 });
  assert.equal(car.claimedBy[groupA], userA);
  assert.deepEqual(economy, { coins: 0, bank: 30 });

  const repeated = claimCar(car, groupA, userB, { coins: 1000, bank: 0 });
  assert.equal(repeated.status, 'already-claimed');
  assert.equal(economy.coins, 0);

  const unavailable = { price: 101, claimedBy: {} };
  const poorEconomy = { coins: 100, bank: 0 };
  assert.equal(claimCar(unavailable, groupB, userA, poorEconomy).status, 'insufficient-funds');
  assert.deepEqual(unavailable.claimedBy, {});
  assert.deepEqual(poorEconomy, { coins: 100, bank: 0 });
});

test('calculates a persistent ten-minute cooldown and formats remaining time', () => {
  const usedAt = 1_000_000;
  assert.equal(getCooldownRemainingMs(usedAt, usedAt), CAR_DRAW_COOLDOWN_MS);
  assert.equal(formatCooldown(CAR_DRAW_COOLDOWN_MS), '10m 0s');
  assert.equal(formatCooldown(7 * 60_000 + 24_100), '7m 25s');
  assert.equal(formatCooldown(64_000), '1m 4s');
  assert.equal(formatCooldown(44_001), '45s');
  assert.equal(getCooldownRemainingMs(usedAt, usedAt + CAR_DRAW_COOLDOWN_MS), 0);
  assert.equal(getCooldownRemainingMs(0, usedAt), 0);
});

test('blocks simultaneous CN uses and keeps cooldown timestamps scoped', async () => {
  const withLock = createKeyedLock();
  const cooldownByGroupUser = {};
  const use = key =>
    withLock(key, async () => {
      const cooldowns = cooldownByGroupUser[key] || { cn: 0 };
      cooldownByGroupUser[key] = cooldowns;
      return tryStartCooldown(cooldowns, 5_000_000);
    });

  const simultaneous = await Promise.all([
    use(`${groupA}:${userA}`),
    use(`${groupA}:${userA}`)
  ]);
  assert.equal(simultaneous.filter(result => result.allowed).length, 1);
  assert.equal(simultaneous.filter(result => !result.allowed).length, 1);
  assert.equal((await use(`${groupA}:${userB}`)).allowed, true);
  assert.equal((await use(`${groupB}:${userA}`)).allowed, true);

  const persistedTimestamp = cooldownByGroupUser[`${groupA}:${userA}`].cn;
  assert.equal(getCooldownRemainingMs(persistedTimestamp, 5_000_001), CAR_DRAW_COOLDOWN_MS - 1);
});

test('scopes claimed inventory by both group and owner and paginates ten sorted cars', () => {
  const cars = Array.from({ length: 21 }, (_, index) => ({
    id: index + 1,
    speed: 100 + index,
    carName: `Car ${index + 1}`,
    claimedBy: { [groupA]: userA }
  }));
  cars.push({
    id: 99,
    speed: 999,
    carName: 'Private other car',
    claimedBy: { [groupA]: userB }
  });
  cars.push({
    id: 100,
    speed: 998,
    carName: 'Other group car',
    claimedBy: { [groupB]: userA }
  });

  const owned = getGroupOwnedCars(cars, groupA, userA)
    .sort((first, second) => second.speed - first.speed);
  assert.equal(owned.length, 21);
  assert.equal(owned[0].carName, 'Car 21');
  assert.equal(owned.at(-1).carName, 'Car 1');
  assert.equal(paginateCars(owned, 1).cars.length, 10);
  assert.equal(paginateCars(owned, 2).cars.length, 10);
  assert.equal(paginateCars(owned, 3).cars.length, 1);
  assert.equal(paginateCars(owned.slice(0, 10), 1).pageCount, 1);
  assert.equal(paginateCars(owned, 4).valid, false);
  assert.equal(paginateCars(owned, 0).valid, false);
  assert.equal(getGroupOwnedCars(cars, groupB, userA).length, 1);
  assert.equal(getGroupOwnedCars(cars, groupA, userB).length, 1);
});

test('serializes concurrent operations sharing a key while allowing other keys', async () => {
  const withLock = createKeyedLock();
  const operations = [];
  const economy = { coins: 100, bank: 0 };
  const results = [];
  const spend = amount =>
    withLock('group:user', async () => {
      await new Promise(resolve => setImmediate(resolve));
      const payment = chargeEconomy(economy, amount);
      if (payment) operations.push(amount);
      results.push(payment);
    });

  await Promise.all([spend(70), spend(50)]);
  assert.equal(operations.length, 1);
  assert.equal(results.filter(Boolean).length, 1);
  assert.ok(economy.coins >= 0);

  const isolated = [];
  await Promise.all([
    withLock('group:user-a', async () => isolated.push('a')),
    withLock('group:user-b', async () => isolated.push('b'))
  ]);
  assert.deepEqual(new Set(isolated), new Set(['a', 'b']));
});

test('collects every album message once and expires stale images', () => {
  const pending = {};
  const batch = [1, 2, 3].map(number => ({
    key: {
      id: `image-${number}`,
      participant: userA,
      remoteJid: groupA
    },
    message: { imageMessage: { number } }
  }));
  let now = 10_000;
  const options = {
    now: () => now,
    isImage: message => Boolean(message.imageMessage),
    isBanned: () => false
  };

  const added = appendPendingAlbumImages(pending, batch, options);
  assert.equal(added.length, 3);
  assert.equal(pending[userA].length, 3);
  assert.equal(appendPendingAlbumImages(pending, batch, options).length, 0);

  now += 301_000;
  appendPendingAlbumImages(pending, [{
    key: { id: 'image-4', participant: userA, remoteJid: groupA },
    message: { imageMessage: {} }
  }], options);
  assert.deepEqual(pending[userA].map(entry => entry.msg.key.id), ['image-4']);
});

test('marks only images from a complete, explicitly announced album', () => {
  const pending = {};
  const albumMessages = [
    {
      key: { id: 'album-marker', participant: userA, remoteJid: groupA },
      message: { albumMessage: { expectedImageCount: 2 } }
    },
    ...[1, 2].map(number => ({
      key: {
        id: `album-image-${number}`,
        participant: userA,
        remoteJid: groupA
      },
      message: { imageMessage: { number } }
    }))
  ];
  const options = {
    isImage: message => Boolean(message.imageMessage),
    isBanned: () => false,
    now: () => 20_000
  };

  appendPendingAlbumImages(pending, albumMessages, options);
  assert.deepEqual(
    pending[userA].map(entry => entry.albumId),
    ['album-marker', 'album-marker']
  );
  assert.ok(
    pending[userA].every(entry => entry.albumExpectedImageCount === 2)
  );

  appendPendingAlbumImages(pending, [{
    key: { id: 'unrelated-image', participant: userA, remoteJid: groupA },
    message: { imageMessage: {} }
  }], options);
  assert.equal(pending[userA][2].albumId, undefined);

  const lateMarkerPending = {};
  appendPendingAlbumImages(
    lateMarkerPending,
    albumMessages.filter(message => message.message.imageMessage),
    options
  );
  appendPendingAlbumImages(lateMarkerPending, albumMessages, options);
  assert.deepEqual(
    lateMarkerPending[userA].map(entry => entry.albumId),
    ['album-marker', 'album-marker']
  );
});

test('resolves quoted album images only for the quoted group, sender, and album', () => {
  const albumEntry = (id, albumId, remoteJid, participant = userA) => ({
    msg: {
      key: { id, participant, remoteJid },
      message: { imageMessage: {} }
    },
    albumId,
    albumExpectedImageCount: 2,
    time: 50_000
  });
  const pending = {
    [userA]: [
      albumEntry('image-a1', 'album-a', groupA),
      albumEntry('image-a2', 'album-a', groupA),
      albumEntry('image-b1', 'album-b', groupA),
      albumEntry('image-other-group', 'album-a', groupB),
      albumEntry('image-other-sender', 'album-a', groupA, userB)
    ]
  };
  const options = {
    quotedId: 'image-a1',
    groupId: groupA,
    participant: userA,
    now: () => 50_001
  };

  assert.deepEqual(
    selectQuotedAlbumImages(pending, options).map(entry => entry.msg.key.id),
    ['image-a1', 'image-a2']
  );
  assert.deepEqual(
    selectQuotedAlbumImages(pending, {
      ...options,
      quotedId: 'album-a',
      albumQuote: true
    }).map(entry => entry.msg.key.id),
    ['image-a1', 'image-a2']
  );
  assert.deepEqual(
    selectQuotedAlbumImages(pending, { ...options, quotedId: 'missing' }),
    []
  );
});

test('migrates old chance data without inventing acceleration or losing claims', () => {
  const records = [{
    id: 1,
    carName: 'Toyota 86',
    speed: 221,
    price: 25_000,
    chance: '70%',
    claimedBy: { [groupA]: userA },
    images: ['one.jpg']
  }, {
    id: 2,
    carName: 'Existing acceleration',
    acceleration: '273',
    chance: '10%'
  }];

  const migration = migrateCarRecords(records);
  assert.equal(migration.changed, true);
  assert.equal(records[0].chance, undefined);
  assert.equal(records[0].acceleration, null);
  assert.equal(records[0].claimedBy[groupA], userA);
  assert.deepEqual(records[0].images, ['one.jpg']);
  assert.equal(records[1].chance, undefined);
  assert.equal(records[1].acceleration, 273);
});

test('loadCars persists the migration and leaves legacy acceleration unregistered', async t => {
  const originalCwd = process.cwd();
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'mavis-car-migration-')
  );
  t.after(() => {
    process.chdir(originalCwd);
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });
  process.chdir(temporaryDirectory);

  fs.writeFileSync('cars.json', JSON.stringify([{
    id: 3,
    carName: 'Legacy car',
    speed: 140,
    chance: '25%',
    accelerationCv: 273,
    claimedBy: { [groupA]: userA },
    images: ['legacy.jpg']
  }]));

  loadCars();
  const migrated = JSON.parse(fs.readFileSync('cars.json', 'utf8'))[0];
  assert.equal(migrated.chance, undefined);
  assert.equal(migrated.accelerationCv, undefined);
  assert.equal(migrated.acceleration, null);
  assert.equal(migrated.claimedBy[groupA], userA);
  assert.deepEqual(migrated.images, ['legacy.jpg']);
});

test('randomly selects from all saved car images and returns null for none', () => {
  const images = ['first.jpg', 'second.jpg', 'third.jpg'];
  assert.equal(getRandomCarImage(images, () => 0), 'first.jpg');
  assert.equal(getRandomCarImage(images, () => 0.67), 'third.jpg');
  assert.equal(getRandomCarImage([], () => 0.5), null);
  assert.equal(getRandomCarImage(null, () => 0.5), null);
});

test('cleanimgv stores all album images and appends images without losing claims', async t => {
  const originalCwd = process.cwd();
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'mavis-car-images-')
  );
  t.after(() => {
    process.chdir(originalCwd);
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });
  process.chdir(temporaryDirectory);

  const sock = {
    async sendMessage() {
      return { key: { id: 'ok' } };
    }
  };
  const msg = { key: { remoteJid: groupA } };
  const sender = userA;

  await handleCleanImgV(
    sock, msg, 'Nazuna', 'Raro', 25_000, 221, 'Toyota 86', 273,
    [Buffer.from('image-1'), Buffer.from('image-2')], sender
  );

  let savedCars = JSON.parse(fs.readFileSync('cars.json', 'utf8'));
  assert.equal(savedCars.length, 1);
  assert.equal(savedCars[0].images.length, 2);
  assert.equal(savedCars[0].acceleration, 273);
  assert.equal(savedCars[0].chance, undefined);

  savedCars[0].claimedBy[groupA] = userA;
  fs.writeFileSync('cars.json', JSON.stringify(savedCars));

  await handleCleanImgV(
    sock, msg, 'Nazuna', 'Raro', 26_000, 222, 'Toyota 86', 280,
    [Buffer.from('image-3')], userB
  );

  savedCars = JSON.parse(fs.readFileSync('cars.json', 'utf8'));
  assert.equal(savedCars.length, 1);
  assert.equal(savedCars[0].images.length, 3);
  assert.equal(savedCars[0].acceleration, 280);
  assert.equal(savedCars[0].claimedBy[groupA], userA);
  assert.equal(savedCars[0].price, 26_000);
  assert.equal(savedCars[0].speed, 222);
});

test('cleanimgv rejects invalid acceleration without storing the car', async t => {
  const originalCwd = process.cwd();
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'mavis-car-invalid-')
  );
  t.after(() => {
    process.chdir(originalCwd);
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });
  process.chdir(temporaryDirectory);

  const replies = [];
  await handleCleanImgV(
    { async sendMessage(jid, content) { replies.push(content.text); } },
    { key: { remoteJid: groupA } },
    'Nazuna',
    'Raro',
    25_000,
    221,
    'Toyota 86',
    '70%',
    [Buffer.from('image')],
    userA
  );

  assert.match(replies[0], /aceleración debe ser un número/i);
  assert.equal(fs.existsSync('cars.json'), true);
  assert.deepEqual(JSON.parse(fs.readFileSync('cars.json', 'utf8')), []);
});
