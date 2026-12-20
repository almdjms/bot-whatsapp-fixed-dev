// @ts-nocheck
export const CAR_DRAW_COOLDOWN_MS = 10 * 60 * 1000;

export function getCooldownRemainingMs(lastUsedAt, now = Date.now()) {
  const timestamp = Number(lastUsedAt);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return 0;
  return Math.min(
    CAR_DRAW_COOLDOWN_MS,
    Math.max(0, CAR_DRAW_COOLDOWN_MS - (now - timestamp))
  );
}

export function tryStartCooldown(cooldowns, now = Date.now()) {
  const remainingMs = getCooldownRemainingMs(cooldowns?.cn, now);
  if (remainingMs > 0) return { allowed: false, remainingMs };
  cooldowns.cn = now;
  return { allowed: true, remainingMs: 0 };
}

export function formatCooldown(remainingMs) {
  const totalSeconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

export function chargeEconomy(economy, price) {
  const cost = Number(price);
  const coins = Number(economy?.coins);
  const bank = Number(economy?.bank);

  if (
    !economy ||
    !Number.isSafeInteger(cost) ||
    cost < 0 ||
    !Number.isSafeInteger(coins) ||
    coins < 0 ||
    !Number.isSafeInteger(bank) ||
    bank < 0 ||
    coins + bank < cost
  ) {
    return null;
  }

  const fromCoins = Math.min(coins, cost);
  const fromBank = cost - fromCoins;
  economy.coins = coins - fromCoins;
  economy.bank = bank - fromBank;
  return { fromCoins, fromBank };
}

export function claimCar(car, groupId, sender, economy) {
  if (!car || !groupId || !sender) {
    return { status: 'invalid' };
  }

  const currentClaim = car.claimedBy?.[groupId];
  if (currentClaim) {
    const owner =
      typeof currentClaim === 'string'
        ? currentClaim
        : currentClaim.user;
    return { status: 'already-claimed', owner };
  }

  const payment = chargeEconomy(economy, car.price);
  if (!payment) return { status: 'insufficient-funds' };

  if (!car.claimedBy || typeof car.claimedBy !== 'object') {
    car.claimedBy = {};
  }
  car.claimedBy[groupId] = sender;
  return { status: 'claimed', payment };
}

export function getGroupOwnedCars(cars, groupId, sender) {
  return cars.filter(car => {
    const claim = car?.claimedBy?.[groupId];
    const owner = typeof claim === 'string' ? claim : claim?.user;
    return String(owner || '') === sender;
  });
}

export function paginateCars(cars, requestedPage, pageSize = 10) {
  const pageCount = Math.max(1, Math.ceil(cars.length / pageSize));
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
    return { valid: false, pageCount, page: null, cars: [] };
  }
  if (requestedPage > pageCount) {
    return { valid: false, pageCount, page: requestedPage, cars: [] };
  }
  const start = (requestedPage - 1) * pageSize;
  return {
    valid: true,
    pageCount,
    page: requestedPage,
    cars: cars.slice(start, start + pageSize)
  };
}

export function createKeyedLock() {
  const queues = new Map();

  return async function withLock(key, callback) {
    const previous = queues.get(key) || Promise.resolve();
    let release;
    const current = new Promise(resolve => {
      release = resolve;
    });
    queues.set(key, current);
    await previous;

    try {
      return await callback();
    } finally {
      if (queues.get(key) === current) queues.delete(key);
      release();
    }
  };
}

export function appendPendingAlbumImages(
  pendingAlbums,
  messages,
  { isImage, isBanned, now = Date.now, ttlMs = 300_000 }
) {
  const added = [];
  const imageGroups = new Map();
  const albumMarkers = new Map();

  const getAlbumMessage = message => {
    let content = message;
    while (content) {
      if (content.albumMessage) return content.albumMessage;
      content =
        content.ephemeralMessage?.message ||
        content.viewOnceMessage?.message ||
        content.viewOnceMessageV2?.message ||
        content.documentWithCaptionMessage?.message;
    }
    return null;
  };

  for (const msg of messages) {
    if (!msg?.message || msg.key?.fromMe) continue;

    const sender =
      msg.key?.participant ||
      msg.participant ||
      msg.key?.remoteJid;
    const jid = msg.key?.remoteJid;
    if (!sender || !jid) continue;

    const groupKey = `${jid}\u0000${sender}`;
    if (isImage(msg.message) && !isBanned(sender)) {
      const group = imageGroups.get(groupKey) || [];
      group.push(msg);
      imageGroups.set(groupKey, group);
    }

    const expectedImageCount = Number(
      getAlbumMessage(msg.message)?.expectedImageCount
    );
    if (Number.isSafeInteger(expectedImageCount) && expectedImageCount > 1) {
      const markers = albumMarkers.get(groupKey) || [];
      markers.push({
        id: msg.key?.id,
        expectedImageCount
      });
      albumMarkers.set(groupKey, markers);
    }
  }

  const albumIds = new Map();
  for (const [groupKey, markers] of albumMarkers) {
    const images = imageGroups.get(groupKey) || [];
    const matchingMarkers = markers.filter(
      marker => marker.expectedImageCount === images.length
    );
    if (matchingMarkers.length !== 1 || !matchingMarkers[0].id) continue;
    albumIds.set(groupKey, {
      id: matchingMarkers[0].id,
      expectedImageCount: matchingMarkers[0].expectedImageCount
    });
  }

  for (const msg of messages) {
    if (
      !msg?.message ||
      msg.key?.fromMe ||
      !isImage(msg.message)
    ) {
      continue;
    }

    const sender =
      msg.key?.participant ||
      msg.participant ||
      msg.key?.remoteJid;

    if (!sender || isBanned(sender)) continue;

    const timestamp = now();
    const pending = pendingAlbums[sender] || [];
    const fresh = pending.filter(
      entry => timestamp - entry.time < ttlMs
    );
    const uniqueId = msg.key?.id;
    const existingEntry =
      uniqueId &&
      fresh.find(entry => entry.msg?.key?.id === uniqueId);
    const isDuplicate = Boolean(existingEntry);

    if (!isDuplicate) {
      const groupKey = `${msg.key?.remoteJid}\u0000${sender}`;
      const album = albumIds.get(groupKey);
      const entry = {
        msg,
        time: timestamp,
        ...(album
          ? {
              albumId: album.id,
              albumExpectedImageCount: album.expectedImageCount
            }
          : {})
      };
      fresh.push(entry);
      added.push({ sender, msg });
    } else {
      const groupKey = `${msg.key?.remoteJid}\u0000${sender}`;
      const album = albumIds.get(groupKey);
      if (album && existingEntry) {
        existingEntry.albumId = album.id;
        existingEntry.albumExpectedImageCount = album.expectedImageCount;
      }
    }

    pendingAlbums[sender] = fresh;
  }

  return added;
}

export function selectQuotedAlbumImages(
  pendingAlbums,
  {
    quotedId,
    groupId,
    participant,
    albumQuote = false,
    now = Date.now,
    ttlMs = 300_000
  }
) {
  const entries = Object.values(pendingAlbums)
    .flat()
    .filter(entry =>
      now() - entry.time < ttlMs &&
      entry.msg?.key?.remoteJid === groupId &&
      (!participant ||
        (entry.msg?.key?.participant || entry.msg?.participant) === participant)
    );
  const quotedEntry = entries.find(
    entry => entry.msg?.key?.id === quotedId
  );
  const albumId = albumQuote ? quotedId : quotedEntry?.albumId;

  return albumId
    ? entries.filter(entry => entry.albumId === albumId)
    : [];
}
