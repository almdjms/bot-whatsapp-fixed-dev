export type StaffRank =
  | 'Aprendiz'
  | 'Colaborador'
  | 'Especialista'
  | 'Supervisor'
  | 'Administrador'
  | 'Administrador Supremo';

export interface StaffProfile {
  status: number;
  completedSeries: string[];
  rank: StaffRank;
  rankSince: number;
}

export interface StaffContext {
  db: any;
  saveDB: () => any;
  isMainOwnerId?: (id: string) => boolean;
}

export interface StaffReward {
  staffId: string;
  amount: number;
  action: string;
  actor: string;
  timestamp: number;
}

export const STAFF_RANKS: ReadonlyArray<{
  name: StaffRank;
  threshold: number;
  days: number;
}> = [
  { name: 'Aprendiz', threshold: 0, days: 3 },
  { name: 'Colaborador', threshold: 500, days: 7 },
  { name: 'Especialista', threshold: 1500, days: 14 },
  { name: 'Supervisor', threshold: 4000, days: 21 },
  { name: 'Administrador', threshold: 8000, days: 30 },
  { name: 'Administrador Supremo', threshold: 15000, days: 0 }
];

export const STAFF_COMMANDS: Record<StaffRank, readonly string[]> = {
  Aprendiz: ['listgif', 'listgifs'],
  Colaborador: ['addimg', 'testtag', 'settag'],
  Especialista: ['delpj', 'newgif', 'cleanimg', 'cleanimgv', 'delgif'],
  Supervisor: ['delserie'],
  Administrador: [
    'delstaff',
    'staff',
    'mio haimiya',
    'staffprefix',
    'tokenp'
  ],
  'Administrador Supremo': []
};

const FIRST_RANK: StaffRank = 'Aprendiz';
const MIGRATION_FLAG = 'staffStatusV2Migrated';

function isStaffRank(value: unknown): value is StaffRank {
  return STAFF_RANKS.some(rank => rank.name === value);
}

function normalizeId(value: unknown): string {
  return String(value || '').trim();
}

function normalizeCommand(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/\s+/g, ' ');
}

function isMainOwner(ctx: StaffContext, id: string): boolean {
  try {
    return ctx.isMainOwnerId?.(id) === true;
  } catch {
    return false;
  }
}

export function ensureStaffSystem(ctx: StaffContext): void {
  if (!ctx?.db || typeof ctx.saveDB !== 'function') {
    throw new Error('StaffContext requiere db y saveDB.');
  }

  const db = ctx.db;
  db.staffProfiles ??= {};
  db.staffStatusRewards ??= {};

  if (!db[MIGRATION_FLAG]) {
    const migratedAt = Date.now();

    for (const [id, oldProfile] of Object.entries<any>(db.staffProfiles)) {
      const profile = oldProfile && typeof oldProfile === 'object'
        ? oldProfile
        : {};

      profile.status = 0;
      profile.rank = FIRST_RANK;
      profile.rankSince = migratedAt;

      if (!Array.isArray(profile.completedSeries)) {
        profile.completedSeries = [];
      }

      db.staffProfiles[id] = profile;
    }

    db[MIGRATION_FLAG] = true;
    ctx.saveDB();
  }

  for (const [id, profile] of Object.entries<any>(db.staffProfiles)) {
    if (!profile || typeof profile !== 'object') {
      db.staffProfiles[id] = {
        status: 0,
        completedSeries: [],
        rank: FIRST_RANK,
        rankSince: Date.now()
      };
      continue;
    }

    profile.status = Math.max(0, Number(profile.status) || 0);

    if (!Array.isArray(profile.completedSeries)) {
      profile.completedSeries = [];
    }

    if (!isStaffRank(profile.rank)) {
      profile.rank = FIRST_RANK;
      profile.rankSince = Date.now();
    }

    if (!Number.isFinite(Number(profile.rankSince))) {
      profile.rankSince = Date.now();
    }
  }
}

export function getStaffProfile(
  ctx: StaffContext,
  staffId: string
): StaffProfile {
  ensureStaffSystem(ctx);

  const id = normalizeId(staffId);
  if (!id) throw new Error('ID de STAFF vacío.');

  ctx.db.staffProfiles[id] ??= {
    status: 0,
    completedSeries: [],
    rank: FIRST_RANK,
    rankSince: Date.now()
  };

  return ctx.db.staffProfiles[id] as StaffProfile;
}

export function getStaffRank(
  ctx: StaffContext,
  staffId: string
): StaffRank {
  return getStaffProfile(ctx, staffId).rank;
}

export function getStaffRankProgress(
  ctx: StaffContext,
  staffId: string
): {
  rank: StaffRank;
  status: number;
  nextRank: StaffRank | null;
  requiredStatus: number | null;
  remainingStatus: number;
  remainingDays: number;
} {
  const profile = getStaffProfile(ctx, staffId);
  const index = STAFF_RANKS.findIndex(rank => rank.name === profile.rank);
  const current = STAFF_RANKS[index];
  const next = STAFF_RANKS[index + 1] || null;

  const elapsed = Date.now() - Number(profile.rankSince || Date.now());
  const minimumMs = current.days * 24 * 60 * 60 * 1000;
  const remainingMs = Math.max(0, minimumMs - elapsed);

  return {
    rank: current.name,
    status: profile.status,
    nextRank: next?.name || null,
    requiredStatus: next?.threshold ?? null,
    remainingStatus: next
      ? Math.max(0, next.threshold - profile.status)
      : 0,
    remainingDays: Math.ceil(remainingMs / (24 * 60 * 60 * 1000))
  };
}

export function refreshStaffRank(
ctx: StaffContext,
staffId: string
): { promoted: boolean; newRank: StaffRank | null; previousRank: StaffRank } {
const profile = getStaffProfile(ctx, staffId);
const currentIndex = STAFF_RANKS.findIndex(
rank => rank.name === profile.rank
);

if (currentIndex < 0) {
return { promoted: false, newRank: null, previousRank: profile.rank };
}

// Si ya es el rango máximo (Administrador Supremo), no asciende automáticamente
if (currentIndex >= STAFF_RANKS.length - 1) {
return { promoted: false, newRank: null, previousRank: profile.rank };
}

const currentRankDef = STAFF_RANKS[currentIndex];
const nextRankDef = STAFF_RANKS[currentIndex + 1];

// Verificar requisitos del SIGUIENTE rango
const hasEnoughStatus = profile.status >= nextRankDef.threshold;
const elapsed = Date.now() - Number(profile.rankSince || 0);
const minimumMs = currentRankDef.days * 24 * 60 * 60 * 1000;
const hasEnoughTime = elapsed >= minimumMs;

if (hasEnoughStatus && hasEnoughTime) {
const previousRank = profile.rank;
profile.rank = nextRankDef.name;
profile.rankSince = Date.now();
ctx.saveDB();

// Notificar ascenso
try {
notifyStaffPromotion(ctx, staffId, previousRank, nextRankDef.name);
} catch (e) {
console.error('[STAFF] Error notificando ascenso:', e);
}

return { promoted: true, newRank: nextRankDef.name, previousRank };
}

return { promoted: false, newRank: null, previousRank: profile.rank };
}

export function approveSupremePromotion(
  ctx: StaffContext,
  staffId: string,
  approvingOwnerId: string
): boolean {
  ensureStaffSystem(ctx);

  if (!isMainOwner(ctx, normalizeId(approvingOwnerId))) {
    return false;
  }

  const profile = getStaffProfile(ctx, staffId);

  if (profile.rank !== 'Administrador') return false;
  if (profile.status < 15000) return false;

  const elapsed = Date.now() - Number(profile.rankSince || Date.now());
  const minimumMs = 30 * 24 * 60 * 60 * 1000;

  if (elapsed < minimumMs) return false;

  profile.rank = 'Administrador Supremo';
  profile.rankSince = Date.now();

  ctx.saveDB();
  return true;
}

export function canUseStaffCommand(
  ctx: StaffContext,
  staffId: string,
  command: string
): boolean {
  ensureStaffSystem(ctx);

  const id = normalizeId(staffId);
  if (!id) return false;

  if (isMainOwner(ctx, id)) return true;

  const normalized = normalizeCommand(command);
  const profile = getStaffProfile(ctx, id);

  const rankIndex = STAFF_RANKS.findIndex(
    rank => rank.name === profile.rank
  );

  if (rankIndex < 0) return false;

  for (let i = 0; i <= rankIndex; i++) {
    const rank = STAFF_RANKS[i];

    if (STAFF_COMMANDS[rank.name].includes(normalized)) {
      return true;
    }
  }

  // Aprendiz puede añadir GIF a categorías existentes.
  // addimg queda reservado para Colaborador o superior.
  if (
    rankIndex >= 0 &&
    normalized.startsWith('add') &&
    normalized !== 'addimg' &&
    !normalized.includes(' ') &&
    normalized !== 'addstatus'
  ) {
    return true;
  }

  return false;
}

export function awardStaffStatus(
  ctx: StaffContext,
  input: {
    staffId: string;
    amount: number;
    action: string;
    actor: string;
    eventId: string;
  }
): { awarded: boolean; status: number; rank: StaffRank } {
  ensureStaffSystem(ctx);

  const staffId = normalizeId(input.staffId);
  const eventId = normalizeId(input.eventId);
  const actor = normalizeId(input.actor);
  const amount = Math.floor(Number(input.amount));

  if (!staffId || !eventId || !actor) {
    throw new Error('La recompensa requiere staffId, actor y eventId.');
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Cantidad de STATUS inválida.');
  }

  const ledger = ctx.db.staffStatusRewards;

  if (ledger[eventId]) {
    const existing = getStaffProfile(ctx, staffId);
    return {
      awarded: false,
      status: existing.status,
      rank: existing.rank
    };
  }

  const profile = getStaffProfile(ctx, staffId);

  profile.status += amount;

  const reward: StaffReward = {
    staffId,
    amount,
    action: String(input.action || 'acción sin descripción'),
    actor,
    timestamp: Date.now()
  };

  ledger[eventId] = reward;

  refreshStaffRank(ctx, staffId);
  ctx.saveDB();

  return {
    awarded: true,
    status: profile.status,
    rank: profile.rank
  };
}
export const STAFF_REWARD_IDS = {
  ADD_REACTION_GIF: 'add_reaction_gif',
  ADD_IMAGE_TO_CHARACTER: 'add_image_char',
  REPAIR_INVALID_MEDIA: 'repair_media',
  CREATE_CHARACTER_COMPLETE: 'create_char_full',
  CREATE_VEHICLE: 'create_vehicle',
  FIX_TECHNICAL_ERROR: 'fix_tech_error',
  REPORT_ERROR_FIXED: 'report_fixed',
  CREATE_CATEGORY: 'create_category',
  MISSION_COMPLETE: 'mission_complete'
};

// ============================================================
// NOTIFICACIÓN AUTOMÁTICA DE ASCENSO
// ============================================================
function notifyStaffPromotion(
ctx: StaffContext,
staffId: string,
previousRank: StaffRank,
newRank: StaffRank
): void {
try {
const db = ctx.db;
// Buscar grupo con events activado
let targetGroupJid: string | null = null;

if (db.groups && typeof db.groups === 'object') {
for (const [gid, gData] of Object.entries(db.groups)) {
if (gData && (gData as any).events === true) {
targetGroupJid = gid;
break; // Usamos el primero que encontremos (determinista por orden de inserción)
}
}
}

if (!targetGroupJid) return; // No hay grupo con events on

// Obtener nombre del usuario
const userName = db.users?.[staffId]?.name || staffId.split('@')[0];

// Construir mensaje
const message = 
`🎉 ¡Ascenso Automático! 🎉\n\n` +
`👤 Usuario: @${staffId.split('@')[0]}\n` +
`📈 Rango Anterior: ${previousRank}\n` +
`🚀 Nuevo Rango: ${newRank}\n\n` +
`> El sistema ha detectado que cumpliste los requisitos de STATUS y antigüedad.`;

// Intentar enviar usando el socket global si está disponible
// Nota: En el contexto de sistema.ts no tenemos sock directo, 
// pero podemos exponer una callback o asumir que el caller lo maneja.
// Dado que sistema.ts es puro lógica, lanzamos un evento o guardamos en cola.
// Para simplificar y cumplir con "no inventar", usaremos una propiedad en db para que index.ts la procese,
// O mejor aún, como index.ts importa sistema.ts, podemos pasar el sock si refactorizamos.
// PERO, la instrucción dice "Respeta la arquitectura". 
// La arquitectura actual de sistema.ts NO tiene acceso a sock.
// Solución: Guardamos la notificación pendiente en DB para que el loop principal de index.ts la envíe.
if (!db.pendingStaffNotifications) db.pendingStaffNotifications = [];
db.pendingStaffNotifications.push({
jid: targetGroupJid,
text: message,
mentions: [staffId],
timestamp: Date.now()
});
ctx.saveDB();

} catch (e) {
console.error('[STAFF NOTIFY] Error preparando notificación:', e);
}
}

