// commands/economia/xmas-templates.ts
// Diseños navideños temporales para /work, /slut y /crime.
// Vigente hasta el 31/12/2026 (hora America/Santiago).
// Después de esa fecha, los comandos vuelven automáticamente a los diseños originales.

const XMAS_ECO_TZ = 'America/Santiago';
const XMAS_ECO_LAST_DAY = '2026-12-31';

function __xmasEcoChileDay(now = Date.now()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: XMAS_ECO_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(now));
  } catch {
    const d = new Date(now - 3 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }
}

export function isXmasEconomyActive(now = Date.now()): boolean {
  return __xmasEcoChileDay(now) <= XMAS_ECO_LAST_DAY;
}

export function fmtEcoNum(n: number): string {
  const v = Math.abs(Math.floor(Number(n) || 0));
  return v.toLocaleString('en-US').replace(/,/g, '.');
}

export const XMAS_WORK_TEMPLATES = {
  win: [
    'ꕤ 🎅 *Trabajaste en el taller de Santa y recibiste tu paga navideña.* `+{coins}`\n> Saldo *{balance}*',
    'ꕤ 🎄 *Ayudaste a los elfos a envolver regalos. ¡Santa te dio una bonificación!* `+{coins}`\n> Saldo *{balance}*',
    'ꕤ ❄️ *Repartiste regalos por todo el Polo Norte y recibiste tu recompensa.* `+{coins}`\n> Saldo *{balance}*'
  ],
  lose: [
    'ꕤ 🎁 *Rompiste algunos regalos durante tu turno y Santa descontó los daños.* `-{coins}`\n> Saldo *{balance}*'
  ]
};

export const XMAS_SLUT_TEMPLATES = {
  win: [
    'ꕤ 🎁 *Recibiste un regalo misterioso y venía con una recompensa.* `+{coins}`\n> Saldo *{balance}*',
    'ꕤ 🎄 *Te contrataron para animar la fiesta navideña y recibiste una propina.* `+{coins}`\n> Saldo *{balance}*'
  ],
  lose: [
    'ꕤ 🎅 *Santa te encontró en su lista de traviesos y te cobró una multa navideña.* `-{coins}`\n> Saldo *{balance}*',
    'ꕤ ❄️ *Intentaste seducir al mismísimo Grinch y terminaste pagando una apuesta.* `-{coins}`\n> Saldo *{balance}*'
  ]
};

export const XMAS_CRIME_TEMPLATES = {
  win: [
    'ꕤ 🎁 *Robaste el saco de regalos del Polo Norte y lograste escapar.* `+{coins}`\n> Saldo *{balance}*',
    'ꕤ 🎄 *Robaste las monedas que Santa guardaba para Navidad. ¡Operación exitosa!* `+{coins}`\n> Saldo *{balance}*',
    'ꕤ ❄️ *El Grinch te contrató para robar la Navidad y te pagó por el trabajo.* `+{coins}`\n> Saldo *{balance}*'
  ],
  lose: [
    'ꕤ 🎅 *Intentaste robarle los regalos a Santa, pero te atraparon.* `-{coins}`\n> Saldo *{balance}*',
    'ꕤ 🚨 *Intentaste asaltar el taller de los elfos, pero activaste la alarma.* `-{coins}`\n> Saldo *{balance}*',
    'ꕤ 🚔 *La policía navideña te atrapó robando y tuviste que pagar una multa.* `-{coins}`\n> Saldo *{balance}*'
  ]
};

export function buildXmasText(
  cmd: 'work' | 'slut' | 'crime',
  isWin: boolean,
  coins: number,
  balance: number,
  originalText: string
): string {
  if (!isXmasEconomyActive()) return originalText;

  const templates = cmd === 'work' ? XMAS_WORK_TEMPLATES :
                    cmd === 'slut' ? XMAS_SLUT_TEMPLATES :
                    XMAS_CRIME_TEMPLATES;

  const pool = isWin ? templates.win : templates.lose;
  if (!pool || !pool.length) return originalText;

  const tpl = pool[Math.floor(Math.random() * pool.length)];
  return tpl
    .replace(/\{coins\}/g, fmtEcoNum(coins))
    .replace(/\{balance\}/g, fmtEcoNum(balance));
}