export interface OwnerSuspensionContext {
  db: Record<string, any>;
  saveDB: () => any;
  isMainOwnerId: (id: string) => boolean;
  sock: {
    sendMessage: (jid: string, content: { text: string }, options?: { quoted?: any }) => Promise<any>;
  };
  msg: any;
  jid: string;
  sender: string;
  args: string[];
}

interface SuspensionRecord {
  target: string;
  reason: string;
  createdBy: string;
  createdAt: number;
  active: boolean;
  liftedBy?: string;
  liftedAt?: number;
}

function normalizePhone(value: string): string {
  return value.trim().replace(/[\s()+.-]/g, '');
}

function maskPhone(phone: string): string {
  return `${'*'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`;
}

function getRecords(db: Record<string, any>): SuspensionRecord[] {
  if (db.ownerSuspensions === undefined) {
    db.ownerSuspensions = [];
  }
  if (!Array.isArray(db.ownerSuspensions)) {
    throw new Error('ownerSuspensions debe ser una lista.');
  }
  return db.ownerSuspensions as SuspensionRecord[];
}

async function reply(ctx: OwnerSuspensionContext, text: string): Promise<void> {
  await ctx.sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
}

export async function handleOwnerSuspension(ctx: OwnerSuspensionContext): Promise<void> {
  if (!ctx.isMainOwnerId(ctx.sender)) {
    await reply(ctx, 'Este comando solo está disponible para el owner principal.');
    return;
  }

  const [actionOrTarget = '', ...rest] = ctx.args;
  const action = actionOrTarget.toLowerCase();
  const records = getRecords(ctx.db);

  if (action === 'listar') {
    const active = records.filter(record => record.active);
    await reply(
      ctx,
      active.length
        ? `Suspensiones internas activas: ${active.length}\n${active.map(record => `• ${maskPhone(record.target)}`).join('\n')}`
        : 'No hay suspensiones internas activas.'
    );
    return;
  }

  if (action === 'levantar') {
    const target = normalizePhone(rest[0] || '');
    if (!/^\d{7,15}$/.test(target)) {
      await reply(ctx, 'Uso: /suspender levantar <número>');
      return;
    }

    const record = [...records].reverse().find(item => item.target === target && item.active);
    if (!record) {
      await reply(ctx, 'No hay una suspensión interna activa para ese número.');
      return;
    }

    record.active = false;
    record.liftedBy = ctx.sender;
    record.liftedAt = Date.now();
    await ctx.saveDB();
    await reply(ctx, `Suspensión interna levantada para ${maskPhone(target)}.`);
    return;
  }

  const target = normalizePhone(actionOrTarget);
  if (!/^\d{7,15}$/.test(target)) {
    await reply(ctx, 'Uso: /suspender <número> [motivo], /suspender listar o /suspender levantar <número>');
    return;
  }

  if (records.some(record => record.target === target && record.active)) {
    await reply(ctx, `Ya existe una suspensión interna activa para ${maskPhone(target)}.`);
    return;
  }

  const record: SuspensionRecord = {
    target,
    reason: rest.join(' ').trim(),
    createdBy: ctx.sender,
    createdAt: Date.now(),
    active: true
  };

  records.push(record);
  await ctx.saveDB();
  await reply(ctx, `Suspensión registrada internamente para ${maskPhone(target)}. No se contactó ni se reportó al número.`);
}
