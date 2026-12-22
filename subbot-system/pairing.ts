import { makeWASocket } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';

export function hasPairingSuccess(creds) {
  return Boolean(
    creds?.account &&
    creds?.me?.id &&
    creds?.me?.lid &&
    creds?.signalIdentities?.length
  );
}

export function waitForSocketOpen(sock, timeoutMs = 60000) {
  if (sock.ws?.isOpen) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let poll;
    let timeout;

    const cleanup = () => {
      clearInterval(poll);
      clearTimeout(timeout);
      sock.ev.off('connection.update', onConnectionUpdate);
    };

    const finish = (error?: Error) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();

      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    const onConnectionUpdate = ({
      connection,
      lastDisconnect
    }: {
      connection?: string;
      lastDisconnect?: {
        error?: {
          output?: { statusCode?: number };
          message?: string;
        };
      };
    } = {}) => {
      if (sock.ws?.isOpen) {
        finish();
      } else if (connection === 'close') {
        const status = lastDisconnect?.error?.output?.statusCode;
        const detail = lastDisconnect?.error?.message || 'sin detalle';
        finish(new Error(
          `El socket se cerró antes de solicitar el código (estado ${status ?? 'desconocido'}): ${detail}`
        ));
      }
    };

    sock.ev.on('connection.update', onConnectionUpdate);
    poll = setInterval(() => {
      if (sock.ws?.isOpen) {
        finish();
      }
    }, 100);
    timeout = setTimeout(() => {
      finish(new Error(
        `Tiempo agotado esperando que el socket abra (${timeoutMs} ms)`
      ));
    }, timeoutMs);

    onConnectionUpdate({});
  });
}

export async function sendPairingCode({ sock, subSock, jid, phone, role, sender }) {
  try {
    const normalizedPhone = String(phone).replace(/\D/g, '');
    if (normalizedPhone.length < 8 || normalizedPhone.length > 15) {
      throw new Error('El nÃºmero debe incluir el cÃ³digo de paÃ­s y tener entre 8 y 15 dÃ­gitos');
    }

    // FIX_428_V4: esperar qr/connecting antes de pedir el cÃ³digo
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        subSock.ev.off('connection.update', onUpdate);
        if (err) reject(err); else resolve();
      };
      const onUpdate = ({ qr, connection }: { qr?: string; connection?: string } = {}) => {
        if (qr || connection === 'connecting') finish();
        else if (connection === 'close') finish(new Error('Socket cerrado antes de estar listo (428).'));
      };
      const timeout = setTimeout(() => finish(new Error('Timeout esperando qr/connecting (15s).')), 15000);
      subSock.ev.on('connection.update', onUpdate);
      if (subSock.__latestQr) finish();
    });

    const code = await subSock.requestPairingCode(normalizedPhone);
    if (!code) throw new Error('No se pudo generar el cÃ³digo.');

    const formattedCode = code.match(/.{1,4}/g)?.join('-') || code;
    const mencion = sender ? sender.split('@')[0] : phone;

    const generarTexto = (segundos) => `*Tipo* : \`Sub\`
*Metodo* : \`Codigo\`
*DueÃ±o* : \`@${mencion}\`
*El codigo vence en* \`${segundos}s\`

> *Tu cÃ³digo de vinculaciÃ³n es:*
> \`${formattedCode}\`

> _EscrÃ­belo en WhatsApp > Dispositivos vinculados > Vincular con nÃºmero de telÃ©fono._`;

    let mensaje = await sock.sendMessage(jid, { text: generarTexto(60), mentions: sender ? [sender] : [] });
    let segundos = 60, finished = false, interval;
    const cleanup = () => { clearInterval(interval); subSock.ev.off('connection.update', onConn); };
    const updateMessage = async (text) => {
      try { await sock.sendMessage(jid, { text, edit: mensaje.key }); }
      catch (e) { console.error('[PAIRING] edit:', e); }
    };
    const onConn = ({ connection }: { connection?: string } = {}) => {
      if (finished) return;
      if (connection === 'open') { finished = true; cleanup(); void updateMessage('âœ… *Â¡VinculaciÃ³n exitosa!*'); }
      else if (connection === 'close') { finished = true; cleanup(); void updateMessage('âŒ *La conexiÃ³n se cerrÃ³ antes de completar la vinculaciÃ³n.*'); }
    };
    subSock.ev.on('connection.update', onConn);
    interval = setInterval(async () => {
      if (finished) return;
      segundos--;
      if (segundos <= 0) { finished = true; cleanup(); await updateMessage('âŒ *Se acabÃ³ el tiempo*'); return; }
      await updateMessage(generarTexto(segundos));
    }, 1000);
  } catch (error) {
    console.error('[PAIRING] Error generando cÃ³digo:', error);
    throw error;
  }
}
export async function sendPairingQr({ sock, jid, phone, sender, role = 'Sub', qr }) {
  if (typeof qr !== 'string' || !qr) {
    throw new Error('No se recibió un código QR válido para vincular el subbot.');
  }

  const roleName =
    role === 'Mod'
      ? 'moderador'
      : role === 'Principal'
        ? 'principal'
        : 'sub bot';
  const image = await QRCode.toBuffer(qr, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 720
  });
  const mention = typeof sender === 'string' ? sender : '';

  const sent = await sock.sendMessage(jid, {
    image,
    caption:
      `Vincula el ${roleName} escaneando este QR desde WhatsApp > Dispositivos vinculados.\n` +
      (mention ? `Dueño: @${mention.split('@')[0]}\n` : '') +
      'El código QR cambia al caducar; escanea el más reciente.',
    mentions: mention ? [mention] : []
  });

  console.log('QR DE VINCULACION ENVIADO:', phone);
  return sent;
}
