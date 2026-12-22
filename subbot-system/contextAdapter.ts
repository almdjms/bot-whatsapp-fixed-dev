// @ts-nocheck
export function buildContext(ctx){

const {
 sock,
 msg,
 jid,
 sender,
 db,
 saveDB
}=ctx;


return {

 ...ctx,

 m: msg,

 chat: jid,

 from: jid,

 isGroup:
 jid.endsWith("@g.us"),


 isOwner:
 sender?.includes("39604497432739"),


 reply: async(text)=>{

  await sock.sendMessage(
   jid,
   {
    text
   },
   {
    quoted: msg
   }
  );

 },


 send: async(content)=>{

  await sock.sendMessage(
   jid,
   content
  );

 }

};

}
