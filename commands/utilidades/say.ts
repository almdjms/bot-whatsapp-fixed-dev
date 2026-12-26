/* ============================================================
SAY_COMMAND_V1 - /say
Simón dice: el bot repite lo que le escribas.
Si citas un mensaje, el bot lo dirá citando a ese usuario.
============================================================ */

export interface SayContext {
  sock: any;
  msg: any;
  body: string;
  prefix: string;
  jid: string;
}

/**
 * /say <texto>
 * Sin cita: envía el texto al grupo.
 * Con cita: envía el texto citando al autor del mensaje citado.
 */
export async function handleSay(ctx: SayContext): Promise<any> {
  const { sock, msg, body, prefix, jid } = ctx;

  // Extraer el texto completo después de /say
  const sayText = body.slice(prefix.length + 'say'.length).trim();

  // Si no hay texto, mostrar uso (usando template literals para evitar errores de sintaxis)
  if (!sayText) {
    return sock.sendMessage(
      jid,
      {
        text: '◈ Uso: /say <texto>\n\n> Ejemplo: /say hola\n> Si citas un mensaje, el bot le dirá eso a ese usuario.'
      },
      { quoted: msg }
    );
  }

  // Buscar si hay un mensaje citado (imagen, video, audio, texto, etc.)
  const sayCtx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    msg.message?.audioMessage?.contextInfo ||
    msg.message?.documentMessage?.contextInfo ||
    msg.message?.stickerMessage?.contextInfo ||
    null;

  const sayQuotedMessage = sayCtx?.quotedMessage;
  const sayQuotedParticipant = sayCtx?.participant;
  const sayQuotedStanzaId = sayCtx?.stanzaId;

  // Si hay cita, construir el objeto quoted y enviar citando
  if (sayQuotedMessage && sayQuotedParticipant && sayQuotedStanzaId) {
    const sayQuotedMsg = {
      key: {
        remoteJid: jid,
        id: sayQuotedStanzaId,
        participant: sayQuotedParticipant,
        fromMe: false
      },
      message: sayQuotedMessage
    };

    return sock.sendMessage(jid, { text: sayText }, { quoted: sayQuotedMsg });
  }

  // Si no hay cita, enviar normalmente
  return sock.sendMessage(jid, { text: sayText });
}