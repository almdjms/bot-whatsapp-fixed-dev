// @ts-nocheck
import crypto from 'crypto';
import { generateWAMessageFromContent } from '@whiskeysockets/baileys';

const COLORS = { R: 'ðŸŸ¥', B: 'ðŸŸ¦', G: 'ðŸŸ©', Y: 'ðŸŸ¨' };
const MAX_PLAYERS = 10;
const HAND_SIZE = 7;
const TURN_TIMEOUT_MS = 60 * 1000;
const LOBBY_TIMEOUT_MS = 2 * 60 * 1000;

function generateCode() { return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6); }

function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}

function buildDeck(){
  const d=[];
  for(const c of ['R','B','G','Y']){
    d.push({color:c,type:'num',value:0});
    for(let n=1;n<=9;n++){d.push({color:c,type:'num',value:n});d.push({color:c,type:'num',value:n});}
    for(let i=0;i<2;i++){d.push({color:c,type:'skip'});d.push({color:c,type:'reverse'});d.push({color:c,type:'draw2'});}
  }
  for(let i=0;i<4;i++)d.push({color:'W',type:'wild'});
  for(let i=0;i<4;i++)d.push({color:'W',type:'wild4'});
  return shuffle(d);
}

function cardCode(c){
  if(c.color==='W')return c.type==='wild'?'W':'WD4';
  if(c.type==='num')return c.color+c.value;
  if(c.type==='skip')return c.color+'S';
  if(c.type==='reverse')return c.color+'V';
  if(c.type==='draw2')return c.color+'D2';
  return '?';
}

function cardEmoji(c,chosen){
  if(c.color==='W'){
    if(c.type==='wild')return chosen?`ðŸŽ¨${COLORS[chosen]}`:'ðŸŽ¨';
    if(c.type==='wild4')return chosen?`ðŸŽ¨+4${COLORS[chosen]}`:'ðŸŽ¨+4';
  }
  const e=COLORS[c.color];
  if(c.type==='num')return e+c.value;
  if(c.type==='skip')return e+'ðŸš«';
  if(c.type==='reverse')return e+'ðŸ”„';
  if(c.type==='draw2')return e+'+2';
  return e+'?';
}

function canPlay(card,top,color){
  if(card.color==='W')return true;
  if(card.color===color)return true;
  if(card.type==='num'&&top.type==='num'&&card.value===top.value)return true;
  if(card.type!=='num'&&card.type===top.type)return true;
  return false;
}

function parseCardCode(input){
  const t=String(input||'').trim().toUpperCase();
  let m=t.match(/^WD4\s+(R|B|G|Y)$/);
  if(m)return{card:{color:'W',type:'wild4'},chosenColor:m[1]};
  m=t.match(/^W\s+(R|B|G|Y)$/);
  if(m)return{card:{color:'W',type:'wild'},chosenColor:m[1]};
  m=t.match(/^(R|B|G|Y)(\d{1,2}|D2|S|V)$/);
  if(m){
    const c=m[1],v=m[2];
    if(v==='S')return{card:{color:c,type:'skip'}};
    if(v==='V')return{card:{color:c,type:'reverse'}};
    if(v==='D2')return{card:{color:c,type:'draw2'}};
    const n=parseInt(v,10);
    if(n>=0&&n<=9)return{card:{color:c,type:'num',value:n}};
  }
  return null;
}

export function createUnoGame({ db, saveDB, initUser }) {

  function m(j){return '@'+String(j).split('@')[0];}

  function deleteGame(gid){
    const g=db.unoGames?.[gid];
    if(g){
      if(g.lobbyTimer)clearTimeout(g.lobbyTimer);
      if(g.turnTimer)clearTimeout(g.turnTimer);
      delete db.unoGames[gid];
      saveDB();
    }
  }

  function drawCard(game,count=1){
    const out=[];
    for(let i=0;i<count;i++){
      if(!game.deck.length){
        if(game.discard.length>1){
          const top=game.discard.pop();
          const rest=game.discard.splice(0);
          game.deck=shuffle(rest);
          game.discard=[top];
        }
        if(!game.deck.length)break;
      }
      out.push(game.deck.pop());
    }
    return out;
  }

        async function resolveToPhoneJid(sock, groupJid, lidOrJid) {
    const str = String(lidOrJid || '').trim();
    if (!str) return null;
    if (str.endsWith('@s.whatsapp.net')) return str;
    if (!str.endsWith('@lid')) return null;

    try {
      if (db.missionLidToJid && db.missionLidToJid[str]) {
        const mapped = String(db.missionLidToJid[str]);
        if (mapped.endsWith('@s.whatsapp.net')) return mapped;
      }
    } catch (e) {}

    const lidNumber = str.split('@')[0].split(':')[0];

    try {
      const meta = await sock.groupMetadata(groupJid);
      const p = (meta.participants || []).find(p => {
        const ids = [p.id, p.lid, p.jid, p.phoneNumber].filter(Boolean);
        return ids.some(id => {
          const s = String(id);
          if (s === str) return true;
          const n = s.split('@')[0].split(':')[0];
          return n && lidNumber && n === lidNumber;
        });
      });
      if (p) {
        const phone = p.phoneNumber || p.jid;
        if (phone && phone.endsWith('@s.whatsapp.net')) {
          try {
            db.missionLidToJid = db.missionLidToJid || {};
            db.missionLidToJid[str] = phone;
          } catch (e) {}
          return phone;
        }
      }
    } catch (e) {
      console.log('[UNO/RESOLVE] metadata error:', e?.message || e);
    }

    return null;
  }

  // UNO_PRIVATE_HAND_V2
  // true = si el mensaje fantasma falla, mandar la mano por DM (tú dijiste que no lo quieres)
  const ALLOW_DM_FALLBACK = false;
  const handReqAt = new Map();

  // Busca al jugador en la metadata del grupo y devuelve su id NATIVO del grupo.
  // En grupos LID (el caso de tu bot) el id nativo es el @lid, NO el número de teléfono.
  async function findGroupParticipant(sock, groupJid, anyJid) {
    const str = String(anyJid || '').trim();
    if (!str) return null;
    const num = x => String(x || '').split('@')[0].split(':')[0];
    const wanted = new Set([num(str)]);

    try {
      for (const [k, v] of Object.entries(db.missionLidToJid || {})) {
        if (num(k) === num(str)) wanted.add(num(v));
        if (num(v) === num(str)) wanted.add(num(k));
      }
    } catch (e) {}

    try {
      const meta = await sock.groupMetadata(groupJid);
      const p = (meta.participants || []).find(p =>
        [p.id, p.lid, p.jid, p.phoneNumber].filter(Boolean).some(id => wanted.has(num(id)))
      );
      if (!p) return null;
      const id = String(p.id);
      return { id, mode: meta.addressingMode || (id.endsWith('@lid') ? 'lid' : 'pn') };
    } catch (e) {
      console.log('[UNO/PARTICIPANT] metadata error:', e?.message || e);
      return null;
    }
  }

    async function sendHand(sock, playerJid, game) {
    const webBase = String(db.unoWebBaseUrl || '').trim().replace(/\/+$/, '');
    if (!webBase) {
      console.log('[UNO] Sin webBase configurado. Usa /setunoweb primero.');
      return;
    }

    if (!game.linkSent) {
      game.linkSent = true;
      const gid = encodeURIComponent(game.groupId);
      const link = webBase + '/uno/play?gid=' + gid;
      const msg =
        'ðŸŽ® *UNO - Partida iniciada*\n\n' +
        'ðŸ‘¥ Jugadores: ' + game.players.map(p => '@' + String(p).split('@')[0]).join(', ') + '\n\n' +
        'ðŸ”— Abran este link para jugar:\n' +
        link + '\n\n' +
        '> Cada uno selecciona su nombre en la página.\n' +
        '> Solo tú ves tu mano, los demás no.';
      try {
        await sock.sendMessage(game.groupId, {
          text: msg,
          mentions: game.players
        });
        console.log('[UNO/WEB] Link compartido enviado al grupo:', link);
      } catch (e) {
        console.error('[UNO/WEB] Error enviando link:', e?.message || e);
      }
    }
  }

  async function handleTimeout(sock,gid){
    const game=db.unoGames?.[gid];
    if(!game||game.state!=='playing')return;
    const player=game.players[game.currentIdx];
    const drawn=drawCard(game,1);
    game.hands[player]=game.hands[player]||[];
    game.hands[player].push(...drawn);
    game.currentIdx=(game.currentIdx+game.direction+game.players.length*4)%game.players.length;
    const next=game.players[game.currentIdx];
    const top=game.discard[game.discard.length-1];
    const topEmoji=cardEmoji(top,game.topChosenColor);

    let txt=`ã€Šâœ§ã€‹ ¡A ${m(player)} se le acabó el tiempo! Roba *1* carta y pierde su turno.\n\n`;
    txt+=`â€ Carta superior » *${topEmoji}*\n`;
    txt+=`âœ¦ Turno » ${m(next)}\n`;
    txt+=`> â´µ Tiene *1 minuto* para jugar.`;

    try{await sock.sendMessage(gid,{text:txt,mentions:[player,next]});}catch(e){}
    await sendHand(sock,next,game);

    if(game.turnTimer)clearTimeout(game.turnTimer);
    game.turnStartedAt=Date.now();
    game.turnTimer=setTimeout(()=>handleTimeout(sock,gid),TURN_TIMEOUT_MS);
    saveDB();
  }

  async function startGame(sock,gid){
    const game=db.unoGames?.[gid];
    if(!game||game.state!=='lobby')return;
    if(game.players.length<2){
      try{await sock.sendMessage(gid,{text:'ã€Šâœ§ã€‹ Necesitas al menos *2* jugadores para empezar.'});}catch(e){}
      return;
    }
    if(game.lobbyTimer){clearTimeout(game.lobbyTimer);game.lobbyTimer=null;}

    game.state='playing';
    game.deck=buildDeck();
    game.discard=[];
    game.hands={};
    game.startedAt=Date.now();
    game.linkSent = false;
    game.groupId = gid;

    for(const p of game.players){
      game.hands[p]=[];
      for(let i=0;i<HAND_SIZE;i++)game.hands[p].push(game.deck.pop());
    }

    let first=game.deck.pop();
    while(first.color==='W'&&game.deck.length>0){game.deck.unshift(first);first=game.deck.pop();}
    game.discard=[first];
    game.currentColor=first.color;
    game.topChosenColor=null;
    game.currentIdx=0;
    game.direction=1;

    const playersList=game.players.map(p=>`\t» ${m(p)}`).join('\n');
    const topEmoji=cardEmoji(first);
    const firstPlayer=game.players[0];

    let txt=`ã€Œ✿ã€ *UNO* â—¢ ¡Empieza la partida! â—¤\n\n`;
    txt+=`â€ Jugadores\n${playersList}\n`;
    txt+=`> Cada uno tiene *${HAND_SIZE}* cartas. Las tuyas te llegan aquí mismo, en un mensaje que solo ves tú.\n\n`;
    txt+=`â€ Carta superior » *${topEmoji}*\n`;
    txt+=`âœ¦ Turno » ${m(firstPlayer)}\n`;
    txt+=`> â´µ Tiene *1 minuto* para jugar.`;

    try{await sock.sendMessage(gid,{text:txt,mentions:game.players});}catch(e){}

    for(const p of game.players){
      await sendHand(sock,p,game);
      await new Promise(r=>setTimeout(r,500));
    }

    game.turnStartedAt=Date.now();
    game.turnTimer=setTimeout(()=>handleTimeout(sock,gid),TURN_TIMEOUT_MS);
    saveDB();
  }

  async function handleCardPlay(sock,msg,gid,sender,body){
    const game=db.unoGames?.[gid];
    if(!game||game.state!=='playing')return false;

    const currentPlayer=game.players[game.currentIdx];
    if(String(sender)!==String(currentPlayer))return false;

    const input=String(body||'').trim();
    if(!input)return false;

    if(input.toLowerCase()==='robar'){
      const drawn=drawCard(game,1);
      if(!game.hands[sender])game.hands[sender]=[];
      game.hands[sender].push(...drawn);
      let txt=`âœ ${m(sender)} ha robado una carta.\n`;
      txt+=`> â´µ Tiene *1 minuto* para jugarla o pasar.`;
      try{await sock.sendMessage(gid,{text:txt,mentions:[sender]});}catch(e){}
      if(game.turnTimer)clearTimeout(game.turnTimer);
      game.turnStartedAt=Date.now();
      game.turnTimer=setTimeout(()=>handleTimeout(sock,gid),TURN_TIMEOUT_MS);
      await sendHand(sock,sender,game);
      saveDB();
      return true;
    }

    const parsed=parseCardCode(input);
    if(!parsed)return false;
    const {card,chosenColor}=parsed;
    const hand=game.hands[sender]||[];
    const idx=hand.findIndex(c=>{
      if(c.color!==card.color)return false;
      if(c.type!==card.type)return false;
      if(card.type==='num'&&c.value!==card.value)return false;
      return true;
    });
    if(idx===-1)return false;

    const top=game.discard[game.discard.length-1];
    if(!canPlay(card,top,game.currentColor)){
      try{await sock.sendMessage(gid,{text:`ã€Šâœ§ã€‹ Esa carta no se puede jugar ahora.`,mentions:[sender]},{quoted:msg});}catch(e){}
      return true;
    }
    if(card.color==='W'&&!chosenColor){
      try{await sock.sendMessage(gid,{text:`ã€Šâœ§ã€‹ Los comodines necesitan color: *W R* (rojo), *W B* (azul), *W G* (verde), *W Y* (amarillo).`,mentions:[sender]},{quoted:msg});}catch(e){}
      return true;
    }

    hand.splice(idx,1);
    game.discard.push(card);
    if(card.color==='W'){game.currentColor=chosenColor;game.topChosenColor=chosenColor;}
    else{game.currentColor=card.color;game.topChosenColor=null;}

    const playedEmoji=cardEmoji(card,chosenColor);

    if(hand.length===0){
      game.state='finished';
      if(game.turnTimer)clearTimeout(game.turnTimer);
      let txt=`✿ ¡${m(sender)} ha jugado *${playedEmoji}*!\n`;
      if(card.color==='W')txt+=`> El color ahora es ${COLORS[chosenColor]}.\n`;
      txt+=`\nã€Šâœ§ã€‹ ¡${m(sender)} GANA LA PARTIDA! ðŸŽ‰`;
      try{await sock.sendMessage(gid,{text:txt,mentions:[sender]});}catch(e){}
      delete db.unoGames[gid];
      saveDB();
      return true;
    }

    let skipNext=false,reverseDir=false,drawNext=0;
    if(card.type==='skip')skipNext=true;
    else if(card.type==='reverse')reverseDir=true;
    else if(card.type==='draw2')drawNext=2;
    else if(card.type==='wild4')drawNext=4;

    const oldIdx=game.currentIdx;
    if(reverseDir)game.direction*=-1;
    let advance=1;
    if(skipNext)advance=2;
    if(drawNext>0)advance=2;

    const skippedIdx=(oldIdx+game.direction+game.players.length*4)%game.players.length;
    const skippedPlayer=game.players[skippedIdx];
    game.currentIdx=(oldIdx+game.direction*advance+game.players.length*4)%game.players.length;

    let extraTxt='';
    if(drawNext>0){
      const drawn=drawCard(game,drawNext);
      if(!game.hands[skippedPlayer])game.hands[skippedPlayer]=[];
      game.hands[skippedPlayer].push(...drawn);
      extraTxt=`> ${m(skippedPlayer)} roba *${drawNext}* cartas y pierde su turno.\n`;
    }

    const nextPlayer=game.players[game.currentIdx];
    const topEmojiNew=cardEmoji(card,chosenColor);

    let txt=`✿ ¡${m(sender)} ha jugado *${playedEmoji}*!\n`;
    if(card.color==='W')txt+=`> El color ahora es ${COLORS[chosenColor]}.\n`;
    if(skipNext)txt+=`> ${m(skippedPlayer)} pierde su turno.\n`;
    if(extraTxt)txt+=extraTxt;
    txt+=`\nâ€ Carta superior » *${topEmojiNew}*\n`;
    txt+=`âœ¦ Turno » ${m(nextPlayer)}\n`;
    txt+=`> â´µ Tiene *1 minuto* para jugar.`;

    const mentionSet=[...new Set([sender,nextPlayer,skippedPlayer])];
    try{await sock.sendMessage(gid,{text:txt,mentions:mentionSet});}catch(e){}

    await sendHand(sock,nextPlayer,game);

    if(game.turnTimer)clearTimeout(game.turnTimer);
    game.turnStartedAt=Date.now();
    game.turnTimer=setTimeout(()=>handleTimeout(sock,gid),TURN_TIMEOUT_MS);
    saveDB();
    return true;
  }

  async function handleUnoCommand(sock,msg,jid,sender,args){
    db.unoGames??={};
    const sub=String((args&&args[0])||'').toLowerCase().trim();
    const game=db.unoGames[jid];

    if(!sub||sub==='create'||sub==='crear'){
      if(game){
        if(game.state==='lobby')return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ Ya hay una partida en espera.\n> Usa *#uno join* para unirte.`},{quoted:msg});
        return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ La partida ya ha empezado.\n> Espera a que termine para jugar la siguiente.`},{quoted:msg});
      }
      db.unoGames[jid]={
        id:'uno_'+Date.now(),groupId:jid,host:sender,players:[sender],state:'lobby',createdAt:Date.now()
      };
      const g=db.unoGames[jid];
      g.lobbyTimer=setTimeout(async()=>{
        const cur=db.unoGames?.[jid];
        if(!cur||cur.state!=='lobby')return;
        if(cur.players.length<2){
          delete db.unoGames[jid];saveDB();
          try{await sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ El lobby expiró (faltaban jugadores). Usa *#uno* para crear otra partida.`});}catch(e){}
          return;
        }
        await startGame(sock,jid);
      },LOBBY_TIMEOUT_MS);
      saveDB();
      return sock.sendMessage(jid,{
        text:`✿ ¡${m(sender)} ha creado una partida de *UNO*!\nâ Jugadores » *1/${MAX_PLAYERS}*\n> Para unirte » *#uno join*\n> â´µ Empieza sola en *2 minutos*, o antes con *#uno start*.`,
        mentions:[sender]
      },{quoted:msg});
    }

    if(sub==='join'||sub==='unir'){
      if(!game)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No hay partida activa. Usa *#uno* para crear una.`},{quoted:msg});
      if(game.state!=='lobby')return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ La partida ya ha empezado.\n> Espera a que termine para jugar la siguiente.`},{quoted:msg});
      if(game.players.includes(sender))return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ Ya estás en la partida.`},{quoted:msg});
      if(game.players.length>=MAX_PLAYERS)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ La partida está llena (*${MAX_PLAYERS}* jugadores).`},{quoted:msg});
      game.players.push(sender);saveDB();
      return sock.sendMessage(jid,{text:`✿ ¡${m(sender)} se ha unido a la partida!\nâ Jugadores » *${game.players.length}/${MAX_PLAYERS}*`,mentions:[sender]},{quoted:msg});
    }

    if(sub==='start'||sub==='empezar'){
      if(!game)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No hay partida activa.`},{quoted:msg});
      if(game.state!=='lobby')return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ La partida ya ha empezado.`},{quoted:msg});
      if(game.host!==sender)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ Solo el anfitrión puede iniciar la partida.`},{quoted:msg});
      if(game.players.length<2)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ Necesitas al menos *2* jugadores.`},{quoted:msg});
      await startGame(sock,jid);return;
    }

    if(sub==='leave'||sub==='salir'){
      if(!game||game.state!=='lobby')return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No puedes salir ahora.`},{quoted:msg});
      const idx=game.players.indexOf(sender);
      if(idx===-1)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No estás en la partida.`},{quoted:msg});
      game.players.splice(idx,1);
      if(game.players.length===0){deleteGame(jid);return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ La partida se canceló.`},{quoted:msg});}
      saveDB();
      return sock.sendMessage(jid,{text:`✿ ${m(sender)} ha salido.\nâ Jugadores » *${game.players.length}/${MAX_PLAYERS}*`,mentions:[sender]},{quoted:msg});
    }

    if(sub==='mano'||sub==='cartas'||sub==='hand'){
      if(!game||game.state!=='playing')return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No hay una partida en curso.`},{quoted:msg});
      if(!game.players.includes(sender))return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No estás en esta partida.`},{quoted:msg});
      const k=jid+'|'+sender,now=Date.now();
      if(now-(handReqAt.get(k)||0)<5000)return;
      handReqAt.set(k,now);
      await sendHand(sock,sender,game);
      return;
    }
    if(sub==='code'||sub==='link'||sub==='codigo'){
      if(!game)return sock.sendMessage(jid,{text:'No hay partida activa.'},{quoted:msg});
      if(!game.codes)return sock.sendMessage(jid,{text:'La partida no ha empezado todavía.'},{quoted:msg});
      const myCode = Object.keys(game.codes).find(c => String(game.codes[c]) === String(sender));
      if(!myCode)return sock.sendMessage(jid,{text:'No estás en esta partida.'},{quoted:msg});
      const webBase = String(db.unoWebBaseUrl || '').trim().replace(/\/+$/, '');
      if(!webBase)return sock.sendMessage(jid,{text:'Modo web no configurado. Owner: /setunoweb.'},{quoted:msg});
      try{
        await sock.sendMessage(sender,{text:'Tu link de UNO:\n\n' + webBase + '/uno/play?code=' + myCode + '\n\n> No lo compartas.'});
        return sock.sendMessage(jid,{text:'Link enviado a tu privado.'},{quoted:msg});
      }catch(e){
        return sock.sendMessage(jid,{text:'No pude enviarte el link. Escríbeme al privado primero.'},{quoted:msg});
      }
    }

    if(sub==='cancel'||sub==='cancelar'){
      if(!game)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ No hay partida activa.`},{quoted:msg});
      if(game.host!==sender)return sock.sendMessage(jid,{text:`ã€Šâœ§ã€‹ Solo el anfitrión puede cancelar.`},{quoted:msg});
      deleteGame(jid);
      return sock.sendMessage(jid,{text:`✿ La partida de UNO fue cancelada.`},{quoted:msg});
    }

    return sock.sendMessage(jid,{
      text:`ã€Œ✿ã€ *UNO* â—¢ Comandos â—¤\n\n» *#uno* â€” Crear partida\n» *#uno join* â€” Unirse\n» *#uno start* â€” Empezar\n» *#uno leave* â€” Salir\n» *#uno cancel* â€” Cancelar\n\nDurante la partida:\n» Escribe el código de tu carta (ej: *R5*)\n» Comodín: *W R*, *W B*, *W G*, *W Y*\n» *robar* para robar`
    },{quoted:msg});
  }

  return { handleUnoCommand, handleCardPlay, canPlayCard: canPlay, cardCode, cardEmoji };
}