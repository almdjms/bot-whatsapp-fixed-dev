// @ts-nocheck
import { getHandleCommand } from "./dynamicCommands.js";


export async function registerCommandProxy({
  subSock,
  db,
  saveDB
}) {


  subSock.ev.on(
    "messages.upsert",
    async ({ messages }) => {


      const msg = messages[0];

      if(!msg?.message) return;


      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        "";


      if(!text.startsWith("/")) return;


      const jid =
        msg.key.remoteJid;


      const sender =
        msg.key.participant ||
        msg.key.remoteJid;


      const args =
        text.trim().split(/\s+/);


      const command =
        args.shift()
        .slice(1)
        .toLowerCase();


      console.log(
        "SUBBOT COMANDO:",
        command
      );


      try {

  const handleCommand =
    await getHandleCommand();

  /* COMMAND_PROXY_PROTECTION_V7 */

      try {

        await handleCommand({

            sock: subSock,

            msg,

            jid,

            sender,

            command,

            args,

            db,

            saveDB,

            fromSub:true

          });

      } catch (error) {

        console.error(
          'âŒ ERROR PROCESANDO COMANDO SUBBOT:',
          error?.stack || error?.message || error
        );

        try {

          const raw =
            error?.stack ||
            error?.message ||
            String(error);

          const errorText =
            String(raw)
              .split('\n')
              .map(x => x.trim())
              .filter(Boolean)
              .slice(0, 3)
              .join('\n');

          await subSock.sendMessage(
            jid,
            {
              text:
                '[Error comando]\n*' +
                errorText +
                '*'
            },
            {
              quoted: msg
            }
          );

        } catch (sendError) {

          console.error(
            'âŒ ERROR ENVIANDO REPORTE SUBBOT:',
            sendError?.message || sendError
          );

        }

      }

} catch (error) {

  console.error(
    "âŒ ERROR PROCESANDO COMANDO SUBBOT:",
    error?.message || error
  );

  try {

    const raw =
      error?.stack ||
      error?.message ||
      String(error);

    const lines =
      String(raw)
        .split(/\r?\n/)
        .map(x => x.trim())
        .filter(Boolean)
        .slice(0, 3);

    await subSock.sendMessage(
      jid,
      {
        text:
          "[Error comando]\n" +
          lines.join("\n")
      }
    );

  } catch (reportError) {

    console.error(
      "âš ï¸ ERROR ENVIANDO ERROR AL GRUPO:",
      reportError?.message || reportError
    );

  }

}


    }
  );

}
