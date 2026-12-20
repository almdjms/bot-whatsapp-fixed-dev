// @ts-nocheck
import { randomUUID } from 'node:crypto';

const RACE_DISTANCE_METERS = 5000;
const ACCELERATION_SCALE = 0.02;
const REWARD_GEMS = 50_000_000;
const MAX_PARTICIPANTS = 4;
const READY_TIMEOUT_MS = 60_000;
const RACE_LANE_WIDTH = 18;
const SIMULATION_INTERVAL_MS = 100;
const RENDER_INTERVAL_MS = 1500;

function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function getCarStats(car) {
  const speedKmh = Number(car?.speed);
  const acceleration = Number(car?.acceleration);

  if (
    !Number.isFinite(speedKmh) ||
    speedKmh <= 0 ||
    !Number.isFinite(acceleration) ||
    acceleration <= 0
  ) {
    return null;
  }

  return {
    speedKmh,
    acceleration,
    accelerationMps2: acceleration * ACCELERATION_SCALE
  };
}

function getDistanceAtTime(accelerationMps2, maxSpeedMps, elapsedSeconds) {
  if (
    !Number.isFinite(accelerationMps2) ||
    accelerationMps2 <= 0 ||
    !Number.isFinite(maxSpeedMps) ||
    maxSpeedMps <= 0 ||
    elapsedSeconds <= 0
  ) {
    return 0;
  }

  const timeToMaxSpeed = maxSpeedMps / accelerationMps2;

  if (elapsedSeconds <= timeToMaxSpeed) {
    return 0.5 * accelerationMps2 * elapsedSeconds ** 2;
  }

  const distanceWhileAccelerating =
    0.5 * accelerationMps2 * timeToMaxSpeed ** 2;

  return (
    distanceWhileAccelerating +
    maxSpeedMps * (elapsedSeconds - timeToMaxSpeed)
  );
}

function getFinishTime(accelerationMps2, maxSpeedMps, distanceMeters) {
  if (
    !Number.isFinite(accelerationMps2) ||
    accelerationMps2 <= 0 ||
    !Number.isFinite(maxSpeedMps) ||
    maxSpeedMps <= 0 ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters <= 0
  ) {
    return Infinity;
  }

  const timeToMaxSpeed = maxSpeedMps / accelerationMps2;
  const distanceWhileAccelerating =
    0.5 * accelerationMps2 * timeToMaxSpeed ** 2;

  if (distanceMeters <= distanceWhileAccelerating) {
    return Math.sqrt((2 * distanceMeters) / accelerationMps2);
  }

  return (
    timeToMaxSpeed +
    (distanceMeters - distanceWhileAccelerating) / maxSpeedMps
  );
}

function isCarClaimedByUser(car, groupId, sender) {
  const claim = car?.claimedBy?.[groupId];
  const owner = typeof claim === 'string' ? claim : claim?.user;
  return String(owner || '') === sender;
}

function getEligibleCars(cars, groupId, sender) {
  return cars.filter(car =>
    isCarClaimedByUser(car, groupId, sender) &&
    getCarStats(car) !== null
  );
}

function mention(jid) {
  return `@${String(jid).split('@')[0]}`;
}

function renderRace(race, elapsedSeconds) {
  const participants = race.participants.map(participant => {
    const maxSpeedMps = participant.maxSpeedKmh / 3.6;
    const distance = Math.min(
      RACE_DISTANCE_METERS,
      getDistanceAtTime(
        participant.accelerationMps2,
        maxSpeedMps,
        elapsedSeconds
      )
    );
    const progress = Math.max(
      0,
      Math.min(
        RACE_LANE_WIDTH,
        Math.floor((distance / RACE_DISTANCE_METERS) * RACE_LANE_WIDTH)
      )
    );
    const currentSpeedKmh = Math.min(
      participant.maxSpeedKmh,
      participant.accelerationMps2 * elapsedSeconds * 3.6
    );

    participant.distanceMeters = distance;
    participant.currentSpeedKmh = currentSpeedKmh;

    return {
      lane: `${'ã€€'.repeat(progress)}ðŸš—`,
      details:
        `â€ \`${participant.carName}\` vá¥±á¥£oá¥´Î¹dá¥²d ` +
        `\`${Math.round(currentSpeedKmh)} km\` ${mention(participant.jid)}`
    };
  });

  const mentions = race.participants.map(participant => participant.jid);
  const text =
    `¡ Lá¥² á¥´á¥²rrá¥±rá¥² á¥² á¥´omá¥±á¥’zá¥²do !\n` +
    `${participants.map(participant => participant.lane).join('\n')}\n\n` +
    participants.map(participant => participant.details).join('\n');

  return { text, mentions };
}

function ensureState(db) {
  if (!db.carRaces || typeof db.carRaces !== 'object') {
    db.carRaces = {};
  }

  if (
    !db.carRaces.activeByGroup ||
    typeof db.carRaces.activeByGroup !== 'object'
  ) {
    db.carRaces.activeByGroup = {};
  }

  if (!Array.isArray(db.carRaces.results)) {
    db.carRaces.results = [];
  }

  return db.carRaces;
}

export function createCarRaceGame({
  db,
  getCars,
  saveCars,
  saveDB,
  initUser,
  now = Date.now,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval
}) {
  const state = ensureState(db);
  const groupLocks = new Map();
  const runners = new Map();
  const readyTimers = new Map();
  const command = name => {
    const prefix =
      typeof db.prefix === 'string' && db.prefix.length > 0
        ? db.prefix
        : '/';
    return `${prefix}${name}`;
  };

  if (Object.keys(state.activeByGroup).length > 0) {
    state.activeByGroup = {};
    saveDB();
  }

  async function withGroupLock(groupId, callback) {
    const previous = groupLocks.get(groupId) || Promise.resolve();
    let release;
    const current = new Promise(resolve => {
      release = resolve;
    });

    groupLocks.set(groupId, current);
    await previous;

    try {
      return await callback();
    } finally {
      if (groupLocks.get(groupId) === current) {
        groupLocks.delete(groupId);
      }
      release();
    }
  }

  function sendReply(sock, groupId, msg, text, mentions) {
    const content = { text };
    if (mentions?.length) content.mentions = mentions;
    return sock.sendMessage(groupId, content, { quoted: msg });
  }

  function clearReadyTimer(raceId) {
    const timer = readyTimers.get(raceId);
    if (!timer) return;
    clearTimeoutFn(timer);
    readyTimers.delete(raceId);
  }

  async function startRace(race, sock, msg) {
    const readyParticipants = race.participants.filter(item => item.ready);
    if (readyParticipants.length < 2) return false;

    const cars = getCars();
    const invalidParticipant = readyParticipants.find(item => {
      const owner = initUser(item.jid, item.name);
      const currentCar = cars.find(
        carItem => Number(carItem.id) === Number(item.carId)
      );
      return (
        !owner ||
        !currentCar ||
        !isCarClaimedByUser(currentCar, race.groupId, item.jid) ||
        !getCarStats(currentCar)
      );
    });

    if (invalidParticipant) {
      invalidParticipant.ready = false;
      invalidParticipant.carId = null;
      invalidParticipant.carName = null;
      invalidParticipant.maxSpeedKmh = null;
      invalidParticipant.acceleration = null;
      invalidParticipant.accelerationMps2 = null;
      await saveDB();
      if (msg) {
        await sendReply(
          sock,
          race.groupId,
          msg,
          `âŒ El auto de ${mention(invalidParticipant.jid)} ya no es válido. Vuelve a elegirlo con ${command('select')} y confirma con ${command('yac')}.`,
          [invalidParticipant.jid]
        );
      }
      return false;
    }

    const removedParticipants = race.participants.filter(item => !item.ready);
    race.participants = readyParticipants.map(item => ({
      ...item,
      distanceMeters: 0,
      currentSpeedKmh: 0
    }));
    race.status = 'running';
    race.startedAt = now();
    clearReadyTimer(race.id);
    await saveDB();

    const initialMessage = renderRace(race, 0);
    let sent;
    try {
      sent = await sock.sendMessage(
        race.groupId,
        initialMessage,
        msg ? { quoted: msg } : undefined
      );
    } catch (error) {
      delete state.activeByGroup[race.groupId];
      await saveDB();
      throw error;
    }

    if (!sent?.key) {
      delete state.activeByGroup[race.groupId];
      await saveDB();
      throw new Error('No se pudo crear el mensaje de animación de la carrera.');
    }

    race.animationMessageKey = sent.key;
    await saveDB();
    startRaceTimers(race, sock);
    if (removedParticipants.length) {
      try {
        await sock.sendMessage(race.groupId, {
          text:
            `ðŸ La carrera inicia con quienes confirmaron con ${command('yac')}. ` +
            `${removedParticipants.map(item => mention(item.jid)).join(', ')} queda(n) fuera por no confirmar.`,
          mentions: removedParticipants.map(item => item.jid)
        });
      } catch (error) {
        console.error('[CAR-RACE] No se pudo avisar a los participantes retirados:', error);
      }
    }
    return true;
  }

  function scheduleReadyTimeout(race, sock) {
    const timer = setTimeoutFn(() => {
      readyTimers.delete(race.id);
      void withGroupLock(race.groupId, async () => {
        const currentRace = state.activeByGroup[race.groupId];
        if (
          !currentRace ||
          currentRace.id !== race.id ||
          currentRace.status !== 'waiting'
        ) {
          return;
        }

        const readyParticipants =
          currentRace.participants.filter(item => item.ready);
        if (readyParticipants.length >= 2) {
          await startRace(currentRace, sock);
          if (state.activeByGroup[race.groupId]?.status === 'waiting') {
            scheduleReadyTimeout(currentRace, sock);
          }
          return;
        }

        delete state.activeByGroup[race.groupId];
        await saveDB();
        await sock.sendMessage(race.groupId, {
          text:
            `âŒ La carrera se canceló porque no hubo al menos 2 confirmaciones con ${command('yac')} en 1 minuto. ` +
            'Todos quedan fuera y pueden volver a inscribirse.'
        });
      }).catch(error => {
        console.error('[CAR-RACE] No se pudo cerrar la espera de confirmaciones:', error);
      });
    }, READY_TIMEOUT_MS);

    timer?.unref?.();
    readyTimers.set(race.id, timer);
  }

  function getCarsForUser(groupId, sender, user) {
    const cars = getCars();
    const claimed = cars.filter(car =>
      isCarClaimedByUser(car, groupId, sender)
    );

    return {
      claimed,
      eligible: getEligibleCars(cars, groupId, sender)
    };
  }

  async function handleJoin(sock, msg, { groupId, sender, pushName }) {
    if (!String(groupId).endsWith('@g.us')) {
      await sendReply(sock, groupId, msg, 'âŒ Este comando solo funciona en grupos.');
      return;
    }

    await withGroupLock(groupId, async () => {
      const user = initUser(sender, pushName);
      if (!user) {
        await sendReply(sock, groupId, msg, 'âŒ No pude validar tu usuario para la carrera.');
        return;
      }

      const { claimed, eligible } = getCarsForUser(groupId, sender, user);
      if (claimed.length === 0) {
        await sendReply(
          sock,
          groupId,
          msg,
          `âŒ Necesitas reclamar un auto con ${command('cv')} en este grupo antes de entrar a la carrera.`
        );
        return;
      }

      if (eligible.length === 0) {
        const ids = claimed.map(car => car.id).join(', ');
        await sendReply(
          sock,
          groupId,
          msg,
          `âŒ Tus autos reclamados (${ids}) no tienen velocidad y aceleración válidas. ` +
          `Un owner debe registrar la aceleración con ${command('setcaracceleration')} ID VALOR.`
        );
        return;
      }

      let race = state.activeByGroup[groupId];
      let createdRace = false;
      if (!race) {
        race = {
          id: randomUUID(),
          groupId,
          status: 'waiting',
          createdAt: now(),
          startedAt: null,
          participants: []
        };
        state.activeByGroup[groupId] = race;
        createdRace = true;
      }

      if (race.status !== 'waiting') {
        await sendReply(sock, groupId, msg, 'ðŸ Ya hay una carrera en curso en este grupo.');
        return;
      }

      if (race.participants.some(participant => participant.jid === sender)) {
        await sendReply(
          sock,
          groupId,
          msg,
          `Ya estás en la carrera. Elige tu auto con ${command('select')} NOMBRE y confirma con ${command('yac')}.`
        );
        return;
      }

      if (race.participants.length >= MAX_PARTICIPANTS) {
        await sendReply(sock, groupId, msg, 'âŒ La carrera ya llegó al máximo de 4 participantes.');
        return;
      }

      race.participants.push({
        jid: sender,
        name: String(pushName || user.name || sender.split('@')[0]),
        carId: null,
        carName: null,
        maxSpeedKmh: null,
        acceleration: null,
        accelerationMps2: null,
        ready: false,
        distanceMeters: 0,
        currentSpeedKmh: 0
      });

      if (createdRace) {
        scheduleReadyTimeout(race, sock);
      }
      await saveDB();
      await sendReply(
        sock,
        groupId,
        msg,
        'sá¥±á¥£á¥±á¥´á¥´Î¹oá¥’á¥² tá¥™ á¥´oá¥´há¥± á¥±sá¥´rÎ¹bÎ¹á¥±á¥’do /sá¥±á¥£á¥´t `á¥’á¥²má¥±` á¥’ombrá¥± dá¥± tá¥™ á¥´oá¥´há¥±.'
      );
    });

  }

  async function handleSelect(sock, msg, { groupId, sender, query }) {
    const requestedName = normalizeName(query);
    if (!requestedName) {
      await sendReply(sock, groupId, msg, `Uso: ${command('select')} NOMBRE DEL AUTO`);
      return;
    }

    await withGroupLock(groupId, async () => {
      const race = state.activeByGroup[groupId];
      if (!race || race.status !== 'waiting') {
        await sendReply(sock, groupId, msg, 'âŒ No hay una carrera esperando selecciones en este grupo.');
        return;
      }

      const participant = race.participants.find(item => item.jid === sender);
      if (!participant) {
        await sendReply(sock, groupId, msg, `âŒ Primero entra a la carrera con ${command('carrera')}.`);
        return;
      }

      const user = initUser(sender);
      const { eligible } = getCarsForUser(groupId, sender, user);
      const matches = eligible.filter(
        car => normalizeName(car.carName) === requestedName
      );

      if (matches.length === 0) {
        await sendReply(
          sock,
          groupId,
          msg,
          'âŒ No tienes un auto reclamado con ese nombre y con velocidad/aceleración registradas.'
        );
        return;
      }

      if (matches.length > 1) {
        await sendReply(
          sock,
          groupId,
          msg,
          `âŒ Tienes varios autos llamados "${query}". Pide al owner que les asigne nombres únicos antes de la carrera.`
        );
        return;
      }

      const car = matches[0];
      const stats = getCarStats(car);
      participant.carId = car.id;
      participant.carName = car.carName;
      participant.maxSpeedKmh = stats.speedKmh;
      participant.acceleration = stats.acceleration;
      participant.accelerationMps2 = stats.accelerationMps2;
      participant.ready = false;

      await saveDB();
      await sendReply(
        sock,
        groupId,
        msg,
        `tá¥™ á¥´oá¥´há¥± \`${car.carName}\` á¥²horá¥² Ïá¥²rtÎ¹á¥´Î¹Ïá¥² á¥±á¥’ á¥£á¥² á¥´á¥²rrá¥±rá¥².\n` +
        `vá¥±á¥£oá¥´Î¹dá¥²d \`${stats.speedKmh} km\`\n` +
        `á¥²á¥´á¥±á¥£á¥±rá¥²á¥´Î¹oá¥’ \`${stats.acceleration}\``
      );
    });
  }

  async function handleReady(sock, msg, { groupId, sender }) {
    await withGroupLock(groupId, async () => {
      const race = state.activeByGroup[groupId];
      if (!race || race.status !== 'waiting') {
        await sendReply(sock, groupId, msg, 'âŒ No hay una carrera esperando en este grupo.');
        return;
      }

      const participant = race.participants.find(item => item.jid === sender);
      if (!participant) {
        await sendReply(sock, groupId, msg, `âŒ Primero entra a la carrera con ${command('carrera')}.`);
        return;
      }

      if (!participant.carId) {
        await sendReply(sock, groupId, msg, `âŒ Elige primero tu auto con ${command('select')} NOMBRE.`);
        return;
      }

      const user = initUser(sender);
      const cars = getCars();
      const car = cars.find(item => Number(item.id) === Number(participant.carId));
      const stats = getCarStats(car);
      if (
        !car ||
        !user ||
        !isCarClaimedByUser(car, groupId, sender) ||
        !stats
      ) {
        participant.carId = null;
        participant.carName = null;
        participant.maxSpeedKmh = null;
        participant.acceleration = null;
        participant.accelerationMps2 = null;
        participant.ready = false;
        await saveDB();
        await sendReply(
          sock,
          groupId,
          msg,
          `âŒ Ya no puedes usar ese auto. Elige otro auto con ${command('select')} y con velocidad/aceleración válidas.`
        );
        return;
      }

      participant.carName = car.carName;
      participant.maxSpeedKmh = stats.speedKmh;
      participant.acceleration = stats.acceleration;
      participant.accelerationMps2 = stats.accelerationMps2;
      participant.ready = true;

      const readyCount = race.participants.filter(item => item.ready).length;
      if (readyCount < 2) {
        await saveDB();
        await sendReply(
          sock,
          groupId,
          msg,
          `á¥±sÏá¥±rá¥²á¥’do á¥² ${2 - readyCount} já¥™gá¥²dor por á¥´oá¥’fÎ¹rmá¥²r á¥´oá¥’ /yac. La espera se cancela en 1 minuto.`,
          [sender]
        );
        return;
      }

      await startRace(race, sock, msg);
    });
  }

  function stopRaceTimers(raceId) {
    const runner = runners.get(raceId);
    if (!runner) return null;
    clearIntervalFn(runner.simulationTimer);
    clearIntervalFn(runner.renderTimer);
    runners.delete(raceId);
    return runner;
  }

  function startRaceTimers(race, sock) {
    if (runners.has(race.id)) return;

    const runner = {
      simulationTimer: null,
      renderTimer: null,
      rendering: false,
      finished: false,
      renderFailed: false
    };
    runners.set(race.id, runner);

    runner.simulationTimer = setIntervalFn(() => {
      const currentRace = state.activeByGroup[race.groupId];
      if (
        runner.finished ||
        !currentRace ||
        currentRace.id !== race.id ||
        currentRace.status !== 'running'
      ) {
        stopRaceTimers(race.id);
        return;
      }

      const elapsedSeconds = Math.max(0, (now() - race.startedAt) / 1000);
      for (const participant of race.participants) {
        const maxSpeedMps = participant.maxSpeedKmh / 3.6;
        participant.distanceMeters = Math.min(
          RACE_DISTANCE_METERS,
          getDistanceAtTime(
            participant.accelerationMps2,
            maxSpeedMps,
            elapsedSeconds
          )
        );
        participant.currentSpeedKmh = Math.min(
          participant.maxSpeedKmh,
          participant.accelerationMps2 * elapsedSeconds * 3.6
        );
      }

      const crossings = race.participants
        .map((participant, index) => ({
          participant,
          index,
          finishTime: getFinishTime(
            participant.accelerationMps2,
            participant.maxSpeedKmh / 3.6,
            RACE_DISTANCE_METERS
          )
        }))
        .sort((first, second) =>
          first.finishTime - second.finishTime || first.index - second.index
        );

      if (crossings[0].finishTime <= elapsedSeconds) {
        runner.finished = true;
        const finishTime = crossings[0].finishTime;
        for (const participant of race.participants) {
          const maxSpeedMps = participant.maxSpeedKmh / 3.6;
          participant.distanceMeters = Math.min(
            RACE_DISTANCE_METERS,
            getDistanceAtTime(
              participant.accelerationMps2,
              maxSpeedMps,
              finishTime
            )
          );
          participant.currentSpeedKmh = Math.min(
            participant.maxSpeedKmh,
            participant.accelerationMps2 * finishTime * 3.6
          );
        }
        stopRaceTimers(race.id);
        void finishRace(race, crossings[0].participant, sock)
          .catch(error => console.error('[CAR-RACE] No se pudo finalizar:', error));
      }
    }, SIMULATION_INTERVAL_MS);

    runner.renderTimer = setIntervalFn(async () => {
      if (runner.rendering || runner.renderFailed || runner.finished) return;

      const currentRace = state.activeByGroup[race.groupId];
      if (
        !currentRace ||
        currentRace.id !== race.id ||
        currentRace.status !== 'running'
      ) {
        stopRaceTimers(race.id);
        return;
      }

      runner.rendering = true;
      try {
        const elapsedSeconds = Math.max(0, (now() - race.startedAt) / 1000);
        const update = renderRace(race, elapsedSeconds);
        await sock.sendMessage(
          race.groupId,
          { ...update, edit: race.animationMessageKey }
        );
      } catch (error) {
        runner.renderFailed = true;
        clearIntervalFn(runner.renderTimer);
        console.error('[CAR-RACE] Se detuvo la animación por error:', error);
      } finally {
        runner.rendering = false;
      }
    }, RENDER_INTERVAL_MS);

    runner.simulationTimer?.unref?.();
    runner.renderTimer?.unref?.();
  }

  async function finishRace(race, winner, sock) {
    let resultMessage;

    await withGroupLock(race.groupId, async () => {
      const currentRace = state.activeByGroup[race.groupId];
      if (
        !currentRace ||
        currentRace.id !== race.id ||
        currentRace.status !== 'running' ||
        currentRace.rewardPaid
      ) {
        return;
      }

      const user = initUser(winner.jid, winner.name);
      if (!user) {
        currentRace.status = 'cancelled';
        currentRace.cancelReason = 'No se pudo recuperar al ganador para entregar el premio.';
        delete state.activeByGroup[race.groupId];
        await saveDB();
        resultMessage = {
          text: 'âŒ La carrera terminó, pero no se pudo validar al ganador. No se entregaron gemas.',
          mentions: [winner.jid]
        };
        return;
      }

      user.gems = (Number(user.gems) || 0) + REWARD_GEMS;
      currentRace.status = 'finished';
      currentRace.rewardPaid = true;
      currentRace.winnerJid = winner.jid;
      currentRace.finishedAt = now();
      state.results.push({
        id: currentRace.id,
        groupId: race.groupId,
        winnerJid: winner.jid,
        rewardGems: REWARD_GEMS,
        finishedAt: currentRace.finishedAt
      });
      state.results = state.results.slice(-100);
      delete state.activeByGroup[race.groupId];
      await saveDB();

      resultMessage = {
        text:
          `¡ á¥±á¥£ gá¥²á¥’á¥²dor á¥±s \`${winner.carName}\` gá¥²á¥’o 50 mÎ¹á¥£á¥£oá¥’á¥±s dá¥± gá¥±má¥²s ! ` +
          `${mention(winner.jid)}`,
        mentions: [winner.jid]
      };
    });

    if (resultMessage) {
      await sock.sendMessage(race.groupId, resultMessage);
    }
  }

  async function handleSetCarAcceleration(sock, msg, { groupId, args, isOwner }) {
    if (!isOwner) {
      await sendReply(sock, groupId, msg, 'âŒ Solo un owner puede registrar la aceleración del auto.');
      return;
    }

    const id = Number(args[0]);
    const accelerationInput = String(args[1] || '');
    const acceleration =
      /^\d+(?:\.\d+)?$/.test(accelerationInput)
        ? Number(accelerationInput)
        : NaN;
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(acceleration) || acceleration <= 0) {
      await sendReply(
        sock,
        groupId,
        msg,
        `Uso: ${command('setcaracceleration')} ID VALOR\nEjemplo: ${command('setcaracceleration')} 12 273`
      );
      return;
    }

    const car = getCars().find(item => Number(item.id) === id);
    if (!car) {
      await sendReply(sock, groupId, msg, `âŒ No existe un auto con ID ${id}.`);
      return;
    }

    car.acceleration = acceleration;
    saveCars();
    await sendReply(
      sock,
      groupId,
      msg,
      `✅ Registrada aceleración ${acceleration} para *${car.carName}* (ID ${car.id}). Ya puede seleccionarse para competir.`
    );
  }

  return {
    handleJoin,
    handleSelect,
    handleReady,
    handleSetCarAcceleration,
    getActiveRace(groupId) {
      return state.activeByGroup[groupId] || null;
    }
  };
}

export const carRaceInternals = {
  getCarStats,
  getDistanceAtTime,
  getFinishTime,
  getEligibleCars,
  renderRace,
  RACE_DISTANCE_METERS,
  REWARD_GEMS,
  MAX_PARTICIPANTS
};
