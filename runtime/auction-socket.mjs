import {barMembershipRoot} from '../lib/storage-mode.mjs';
import {computerActionAt,computerDecision} from '../fanta/auction-computer.mjs';
import {Server} from 'socket.io';
import {notificationConnection} from '../lib/db.mjs';
import {sqlFantaStore} from '../fanta/store.mjs';
import {auctionView,auctionAction,auctionTickDue,auctionTickNeedsCatalog,lotDeadline} from '../fanta/auction.mjs';
import {queueAuctionOpened} from '../fanta/notifications.mjs';
import {dispatchFanta} from '../fanta/jobs.mjs';
import {sportsIdentities} from './sports-socket.mjs';
import {LAMPO} from '../public/src/auction-formats.mjs';
import {nativeFantaAccessible} from '../public/src/league-game-access.mjs';
import {fantaAccessSql} from '../lib/league-game-access.mjs';

export function socketAuctionView(state,uid,stamp){
 const data=auctionView(state,uid,stamp),player=p=>p?Object.fromEntries(['id','name','role','club','price','value','fm','played','ownerTeam'].filter(k=>p[k]!==undefined).map(k=>[k,p[k]])):p;
 data.competition=state.competition?{id:state.competition.id,status:state.competition.status,startRound:state.competition.start_round}:null;
 data.teams=data.teams.map(t=>({...t,team:{id:t.team.id,name:t.team.name,manager:t.team.manager,color:t.team.color,userId:t.team.userId,branding:t.team.branding}}));
 data.myRoster=data.myRoster.map(player);data.log=data.log.map(s=>({...s,player:player(s.player)}));
 if(data.lot)data.lot={...data.lot,player:player(data.lot.player)};data.table=player(data.table);
 if(data.lastSale)data.lastSale={...data.lastSale,player:player(data.lastSale.player)};
 if(data.releases)data.releases=data.releases.map(r=>({...r,player:player(r.player)}));delete data.cancellations;
 return data;
}

// PostgreSQL NOTIFY is delivered only after COMMIT, including across processes.
export async function listenAuctionChanges(change,{connect=notificationConnection,onUnavailable=()=>{},onReady=()=>{}}={}){
 let client=null,closed=false,retry=null;
 async function open(){
  let c;try{
   c=await connect();if(closed){c.release();return;}
   const lost=()=>{if(client!==c)return;client=null;try{c.release(true);}catch{}onUnavailable();if(!closed)retry=setTimeout(open,3000);};
   c.on('error',lost);c.on('end',lost);c.on('notification',n=>{if(n.channel!=='quasi_auction')return;try{const data=JSON.parse(n.payload);if(typeof data.league==='string'&&data.league.length<=200)change(data.league,data.deleted===true);}catch{}});
   client=c;await c.query('LISTEN quasi_auction');onReady();
  }catch{if(client===c)client=null;try{c?.release(true);}catch{}onUnavailable();if(!closed)retry=setTimeout(open,3000);}
 }
 await open();return async()=>{closed=true;clearTimeout(retry);const c=client;client=null;if(c){try{await c.query('UNLISTEN quasi_auction');}catch{}c.release();}};
}

export async function attachAuctionSocket(httpServer,{store=sqlFantaStore(),origin=process.env.PUBLIC_ORIGIN,allowedOrigins=[origin],subscribe,authorizeRequest=()=>true,now=Date.now,log=(event,data)=>console.info(event,JSON.stringify(data))}={}){
 const allowed=new Set(allowedOrigins),rooms=new Map(),limits=new Map();let closed=false,listenerReady=!!subscribe;
 const io=new Server(httpServer,{path:'/socket.io',serveClient:true,transports:['websocket'],maxHttpBufferSize:2048,perMessageDeflate:false,pingInterval:5000,pingTimeout:5000,
  allowRequest:(req,done)=>{
   const ip=req.socket.remoteAddress||'',at=now(),hit=limits.get(ip);
   if(!hit||at-hit.at>60000)limits.set(ip,{at,count:1});else hit.count++;
   if(limits.size>2000)for(const [key,value]of limits)if(at-value.at>60000)limits.delete(key);
   done(null,allowed.has(req.headers.origin)&&(limits.get(ip)?.count||0)<=180&&authorizeRequest(req));
  },cors:{origin:[...allowed],credentials:true},});
 const sid=cookie=>String(cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('sid='))?.slice(4)||'';
 const index=io.of('/auction-index');
 async function indexMembership(users){
  if(!users.length)return [];
  const uids=users.map(u=>u.id),legacy=users.filter(u=>u.username?.toLowerCase()==='frankwood').map(u=>u.id);
  const c=await store.connect();
  try{return (await c.query(`WITH membership AS (
    SELECT t.user_id AS uid,t.league_id FROM fanta.teams t WHERE t.user_id=ANY($1::text[])
    UNION
    SELECT m->>'uid',b.fanta_league_id FROM ${barMembershipRoot()} s
      CROSS JOIN LATERAL jsonb_array_elements(s.payload->'leagues') bar
      JOIN fanta.bar_links b ON b.active AND b.bar_league_id=bar->>'id'
      CROSS JOIN LATERAL jsonb_array_elements(bar->'members') m
      WHERE s.id=1 AND m->>'uid'=ANY($1::text[])
    )
    SELECT m.uid,l.id,coalesce(a.data->>'status'='running',false) AS running
    FROM membership m JOIN fanta.leagues l ON l.id=m.league_id
    LEFT JOIN fanta.auctions a ON a.league_id=l.id
    WHERE l.rules->>'disabledAt' IS NULL AND ${fantaAccessSql('l','m.uid')} AND (l.source_key IS NULL OR m.uid=ANY($2::text[]))`,[uids,legacy])).rows;}finally{c.release();}
 }
 index.use(async(socket,next)=>{try{
  const token=sid(socket.request.headers.cookie),user=token&&await store.identity(token);
  if(!listenerReady||!user?.verified||user.demo||user.admin_only)throw Error();
  socket.data={token,user,membership:await indexMembership([user])};next();
 }catch{next(Error('Accedi per vedere le aste delle tue leghe.'));}});
 function syncIndex(socket,membership){
  const ids=new Set(membership.map(l=>l.id));
  for(const id of socket.data.leagues||[])if(!ids.has(id))socket.leave('league:'+id);
  for(const id of ids)socket.join('league:'+id);
  socket.data.leagues=ids;
  const previous=socket.data.running,running=new Set(membership.filter(l=>l.running).map(l=>l.id));
  socket.data.running=running;
  if(!previous||previous.size!==running.size||[...running].some(id=>!previous.has(id)))socket.emit('auction:index',[...running]);
 }
 index.on('connection',socket=>{socket.join('user:'+socket.data.user.id);syncIndex(socket,socket.data.membership);delete socket.data.membership;});
 function indexChange(league,running,except){
  for(const id of index.adapter.rooms.get('league:'+league)||[]){
   const socket=index.sockets.get(id),status=socket?.data.running;
   if(!status||socket.data.user.id===except||status.has(league)===running)continue;
   if(running)status.add(league);else status.delete(league);
   socket.emit('auction:index-change',{league,running});
  }
 }
 async function authorize(token,league){
  if(typeof league!=='string'||!league||league.length>200||!token||token.length>256)throw Error('Accesso non autorizzato');
  const user=await store.identity(token);if(!user?.verified||user.demo||user.admin_only)throw Error('Accesso non autorizzato');
  await store.auctionStatusForSession(token,league);return user;
 }
 io.use(async(socket,next)=>{try{
  if(!listenerReady)throw Error('Collegamento temporaneamente non disponibile');
  const league=socket.handshake.auth?.league,token=sid(socket.request.headers.cookie),user=await authorize(token,league);
  if([...io.sockets.sockets.values()].filter(s=>s.data.user?.id===user.id).length>=8)throw Error('Troppi dispositivi collegati');
  socket.data={league,token,user,acked:0,passive:socket.handshake.auth?.passive===true};next();
 }catch{next(Error('Accedi alla lega per seguire l’asta.'));}});
 function roomFor(league,uid){if(!rooms.has(league))rooms.set(league,{league,uid,sockets:new Set(),state:null,pending:false,refreshing:null,timer:null,attemptedComputerTurn:null,tickFailures:0,retryAt:0});return rooms.get(league);}
 function pushPresence(room){
  const present=new Set([...room.sockets].filter(s=>s.connected&&s.data.inAuction).map(s=>s.data.user.id));
  const ids=(room.state?.teams||[]).filter(t=>present.has(t.userId)).map(t=>t.id);
  for(const socket of room.sockets)if(socket.connected&&(!socket.data.passive||socket.data.inAuction))socket.emit('auction:presence',ids);
 }
 function send(socket,room,stamp){
  const state=room.state;if(!state?.teams.some(t=>t.userId===socket.data.user.id)||!nativeFantaAccessible(state.league,socket.data.user.id)){socket.disconnect(true);return;}
  if(socket.data.passive&&!socket.data.inAuction){
   const {status,mode,type,startsAt}=state.auction,key=JSON.stringify([status,mode,type,startsAt]);
   if(key!==socket.data.auctionStatus){socket.data.auctionStatus=key;socket.emit('auction:status',{league:room.league,data:{status,mode,type,startsAt}});}
   return;
  }
  const data=socketAuctionView(state,socket.data.user.id,stamp);socket.data.sent=data.version;
  socket.timeout(5000).emit('auction:update',{league:room.league,data},(error,ack)=>{
   if(!error&&ack?.applied!==false&&ack?.version===data.version){socket.data.acked=Math.max(socket.data.acked,data.version);const peers=[...room.sockets].filter(s=>s.connected&&(!s.data.passive||s.data.inAuction));if(peers.length&&peers.every(s=>s.data.acked>=data.version))log('AUCTION_SYNC_CONFIRMED',{league:room.league,version:data.version,devices:peers.length});}
  });
 }
 async function tick(room){
  if(closed)return;let notice;
  try{await store.league(room.uid,room.league,async(s,c)=>{
   const stamp=now(),due=auctionTickDue(s.auction,stamp),planned=computerActionAt(s);
   if(!due&&(planned==null||planned>stamp))return;
   const next=due?auctionAction(s,'read',{},'server',{now:stamp}):s;
   if(s.auction.status!=='running'&&next.auction.status==='running'){
    next.auction.openNotificationKey=s.league.id+':open:'+next.auction.version+':'+stamp;notice=await queueAuctionOpened(c,next,next.auction,{now:stamp});
   }
   if(next.auction.version!==s.auction.version)await store.persistAuction(c,s,next,'server','tick',{});
   const cmd=computerDecision(next,{now:stamp});
   if(cmd){
    const bot=(await c.query('SELECT user_id FROM fanta.teams WHERE id=$1 AND league_id=$2 FOR UPDATE',[cmd.teamId,s.league.id])).rows[0];
    if(!bot||bot.user_id)return;
    const action=auctionAction(next,cmd.kind,cmd.input,null,{now:stamp,computerTeam:cmd.teamId});
    await store.persistAuction(c,next,action,'computer',cmd.kind,{...cmd.input,teamId:cmd.teamId,source:'computer'});
   }else if(planned!=null&&planned<=stamp&&!due){
    // A caller without eligible players can only wait for the normal deadline.
    room.attemptedComputerTurn=planned;
   }
  },{write:true,auction:true,catalog:!!room.state&&(auctionTickNeedsCatalog(room.state.auction)||computerActionAt(room.state)!=null&&!room.state.auction.lot)});
  room.tickFailures=0;room.retryAt=0;
  if(notice)try{await dispatchFanta('auction-notify:'+notice);}catch{}
  }catch(error){
   const retryMs=Math.min(60000,1000*2**Math.min(room.tickFailures++,6));
   room.retryAt=now()+retryMs;
   log('AUCTION_TIMER_RETRY',{league:room.league,code:error?.code,retryMs});
   if(rooms.get(room.league)===room&&!closed)schedule(room);
   return;
  }
  await refresh(room);
 }
 function schedule(room){
  clearTimeout(room.timer);const a=room.state?.auction;if(!a)return;
  const deadline=a.status==='scheduled'?Date.parse(a.startsAt):a.status==='running'&&a.mode==='live'&&a.phase!=='releases'?(lotDeadline(a)??Date.parse(a.lobbyEndsAt||a.pausedUntil||a.callDeadline)):null;
  const botDeadline=computerActionAt(room.state);
  const nextDeadline=Math.min(Number.isFinite(deadline)?deadline:Infinity,botDeadline!==room.attemptedComputerTurn?botDeadline??Infinity:Infinity);
  if(Number.isFinite(nextDeadline)){const delay=Math.max(20,Math.min(86400000,Math.max(nextDeadline+10,room.retryAt)-now()));room.timer=setTimeout(()=>void tick(room),delay);}
 }
 async function refresh(room){
  if(closed)return;room.pending=true;if(room.refreshing)return room.refreshing;
  room.refreshing=(async()=>{while(room.pending&&!closed){room.pending=false;
   try{
    // One shared authoritative state per version, personalized in memory for each participant.
    const state=await store.league(room.uid,room.league,s=>s,{catalog:false,detailedVotes:false});
    if(rooms.get(room.league)!==room)return;
    if(room.state&&state.auction.version<room.state.auction.version)continue;
    const previous=room.state;room.state=state;const stamp=now();for(const socket of room.sockets)if(socket.connected)send(socket,room,stamp);
    if(!previous||previous.auction.phase!==state.auction.phase)pushPresence(room);
    const running=state.auction.status==='running';
    if(!previous||running!==(previous.auction.status==='running'))indexChange(room.league,running);
    schedule(room);
    log('AUCTION_PUSH',{league:room.league,version:state.auction.version,devices:room.sockets.size});
   }catch{if(rooms.get(room.league)===room){for(const socket of room.sockets)socket.emit('auction:unavailable');clearTimeout(room.timer);room.timer=setTimeout(()=>void refresh(room),2000);}}
  }})().finally(()=>{room.refreshing=null;});return room.refreshing;
 }
 async function changed(league,deleted=false){
  if(closed)return;let room=rooms.get(league);
  if(deleted){indexChange(league,false);if(room){rooms.delete(league);clearTimeout(room.timer);for(const socket of room.sockets)socket.disconnect(true);}return;}
  if(!room){const c=await store.connect();let row;try{row=(await c.query("SELECT t.user_id FROM fanta.teams t JOIN fanta.auctions a ON a.league_id=t.league_id WHERE t.league_id=$1 AND t.user_id IS NOT NULL AND a.data->>'status' IN('scheduled','running') ORDER BY t.id LIMIT 1",[league])).rows[0];}finally{c.release();}if(!row)return;room=roomFor(league,row.user_id);}
  await refresh(room);
 }
 io.on('connection',socket=>{
  const room=roomFor(socket.data.league,socket.data.user.id);room.sockets.add(socket);socket.join('auction:'+room.league);
  let lastClock=0,bidding=false;
  let samples=[];
  const probe=()=>{
   const started=performance.now();
   socket.timeout(2500).emit('auction:probe',(error)=>{
    if(!error)samples=[...samples,{at:now(),rtt:performance.now()-started}].slice(-6);
   });
  };
  const grace=received=>{
   const recent=samples.filter(x=>received-x.at<30000);
   return recent.length?Math.min(LAMPO.maxGrace,Math.ceil(Math.min(...recent.map(x=>x.rtt))/2)+60):LAMPO.httpGrace;
  };
  socket.on('auction:bid',async(input,ack)=>{
   const receivedAt=now();
   if(typeof ack!=='function')return;
   if(bidding||!socket.data.inAuction||typeof input?.lotId!=='string'||input.lotId.length>100||!Number.isSafeInteger(input.amount)){
    ack({error:'Offerta non valida',status:400});return;
   }
   bidding=true;
   try{
    const user=await authorize(socket.data.token,room.league);
    const data=await store.league(user.id,room.league,async(s,c)=>{
     if(s.auction.type!=='lampo')throw Object.assign(Error('L’asta lampo non è attiva'),{status:409});
     const stamp=now(),next=auctionAction(s,'bid',input,user.id,{now:stamp,receivedAt,latencyGrace:grace(receivedAt)});
     await store.persistAuction(c,s,next,user.id,'bid',input);
     return socketAuctionView(next,user.id,stamp);
    },{write:true,auction:true,catalog:false});
    ack({data});void refresh(room);
   }catch(error){ack({error:error.status?error.message:'Offerta non confermata. Controlla l’asta.',status:error.status||503});}
   finally{bidding=false;}
  });
  socket.on('auction:room',value=>{
   if(typeof value!=='boolean'||socket.data.inAuction===value)return;
   socket.data.inAuction=value;if(value)probe();pushPresence(room);
   if(socket.data.passive&&room.state)send(socket,room,now());
  });
  socket.on('auction:clock',ack=>{if(typeof ack==='function'&&now()-lastClock>=1000){lastClock=now();ack({serverTime:new Date(now()).toISOString()});if(socket.data.inAuction)probe();}});
  socket.on('disconnect',()=>{room.sockets.delete(socket);if(socket.data.inAuction)pushPresence(room);if(!room.sockets.size&&!['scheduled','running'].includes(room.state?.auction.status)){clearTimeout(room.timer);rooms.delete(room.league);}});
  if(room.state){send(socket,room,now());pushPresence(room);}else void refresh(room);
 });
 const notify=(id,deleted)=>void changed(id,deleted).catch(()=>{});
 const stopListening=subscribe?await subscribe(notify):await listenAuctionChanges(notify,{onUnavailable:()=>{listenerReady=false;for(const socket of io.sockets.sockets.values())socket.emit('auction:unavailable');},onReady:()=>{listenerReady=true;for(const room of rooms.values())void refresh(room);}});
 // Timers run on the server even when no participant has a page open.
 const c=await store.connect();try{const active=(await c.query("SELECT DISTINCT a.league_id,(SELECT user_id FROM fanta.teams WHERE league_id=a.league_id AND user_id IS NOT NULL ORDER BY (user_id=l.admin_uid) DESC,id LIMIT 1) AS uid FROM fanta.auctions a JOIN fanta.leagues l ON l.id=a.league_id WHERE a.data->>'status' IN('scheduled','running') AND l.rules->>'disabledAt' IS NULL")).rows;for(const row of active)if(row.uid)void refresh(roomFor(row.league_id,row.uid));}finally{c.release();}
 let checking=false;const authTimer=setInterval(async()=>{if(checking||closed)return;checking=true;try{
  for(const socket of io.sockets.sockets.values())try{await authorize(socket.data.token,socket.data.league);}catch{socket.disconnect(true);}
  if(index.sockets.size)try{
   const clients=[...index.sockets.values()],users=await sportsIdentities([...new Set(clients.map(socket=>socket.data.token))],{connect:store.connect});
   const memberships=await indexMembership([...new Map([...users.values()].map(u=>[u.id,u])).values()]);
   const byUser=Map.groupBy(memberships,row=>row.uid);
   for(const socket of clients){const user=users.get(socket.data.token);if(!user)socket.disconnect(true);else if(socket.connected)syncIndex(socket,byUser.get(user.id)||[]);}
  }catch{index.disconnectSockets(true);}
 }finally{checking=false;}},60000);
 function chatUpdate({league,changed,recipients}){
  for(const {uid,...summary} of recipients)index.to('user:'+uid).emit('chat:update',{league,changed,...summary});
 }
 function leagueUpdate({recipients,nativeAdminUid,...event}){
  if(event.change==='game-access'&&event.key==='fantaEnabled'&&!event.enabled){
   const room=rooms.get(event.fantaLeague);
   if(room){room.uid=nativeAdminUid;for(const socket of room.sockets)if(socket.data.user.id!==nativeAdminUid)socket.disconnect(true);}
   indexChange(event.fantaLeague,false,nativeAdminUid);
  }
  if(recipients.length)index.to([...new Set(recipients)].map(uid=>'user:'+uid)).emit('league:update',event);
 }
 return {io,changed,chatUpdate,leagueUpdate,stats:()=>[...rooms.values()].map(r=>({league:r.league,version:r.state?.auction.version,devices:r.sockets.size,acknowledged:[...r.sockets].filter(s=>(!s.data.passive||s.data.inAuction)&&s.data.acked>=r.state?.auction.version).length})),async close(){closed=true;clearInterval(authTimer);for(const r of rooms.values())clearTimeout(r.timer);await stopListening?.();await new Promise(resolve=>io.close(resolve));}};
}
