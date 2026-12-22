// @ts-nocheck
export const PREMIUM_COSTS = Object.freeze({
  bpremium: 50_000_000,
  xpremium: 100_000_000
});

export function hasXPremium(user) {
  return user?.xpremium === true;
}

export function hasBPremium(user, now = Date.now()) {
  return Number(user?.bpremiumUntil || 0) > now;
}

export function hasAnyPremium(user, now = Date.now()) {
  return hasXPremium(user) || hasBPremium(user, now);
}

export function purchasePremium(user, type, now = Date.now()) {
  const price = PREMIUM_COSTS[type];
  if (!user || !price) {
    return { status: 'invalid', price: price || 0, balance: 0 };
  }

  if (type === 'bpremium' && hasXPremium(user)) {
    return { status: 'has-xpremium', price, balance: Number(user.gems) || 0 };
  }
  if (type === 'xpremium' && hasXPremium(user)) {
    return { status: 'has-xpremium', price, balance: Number(user.gems) || 0 };
  }
  if (type === 'bpremium' && hasBPremium(user, now)) {
    return { status: 'has-bpremium', price, balance: Number(user.gems) || 0 };
  }

  const balance = Number(user.gems);
  if (!Number.isSafeInteger(balance) || balance < 0 || balance < price) {
    return { status: 'insufficient-gems', price, balance: Number.isFinite(balance) ? balance : 0 };
  }

  user.gems = balance - price;
  if (type === 'xpremium') {
    user.xpremium = true;
    user.bpremiumUntil = 0;
  } else {
    user.bpremiumUntil = now + 24 * 60 * 60 * 1000;
  }

  return {
    status: 'purchased',
    price,
    balance: user.gems,
    expiresAt: type === 'bpremium' ? user.bpremiumUntil : null
  };
}
