import {readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {io} from 'socket.io-client';

const [credentialsPath, fixtureId, startAt, until] = process.argv.slice(2);
const {origin, previewKey, sid, league} = JSON.parse(await readFile(credentialsPath, 'utf8'));
const auth = process.env.QUASI_CLOUD_PROBE_TOKEN ? {authorization:`Bearer ${process.env.QUASI_CLOUD_PROBE_TOKEN}`} : {};
if (!/^https:\/\/quasi-preview-web-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/.test(origin)) throw Error('Invalid preview origin');
if (!/^seriea:\d{4}:\d{1,2}:\d{1,2}$/.test(fixtureId)) throw Error('Invalid fixture id');

const begin = startAt ? Date.parse(startAt) : Date.now();
const deadline = until ? Date.parse(until) : begin + 20000;
if (!Number.isFinite(begin) || !Number.isFinite(deadline) || deadline<=begin) throw Error('Invalid probe window');
await wait(Math.max(0,begin-Date.now()));
if (Date.now() >= deadline) throw Error('Probe window expired');

const access = await fetch(origin+'/_preview/access',{method:'POST',redirect:'manual',
  headers:{...auth,Origin:origin},body:new URLSearchParams({key:previewKey}),signal:AbortSignal.timeout(12000)});
const gate = access.headers.getSetCookie()[0]?.split(';')[0];
if (access.status!==303||!gate?.startsWith('__Host-quasi-preview=')) throw Error('Cloud preview authorization failed');
const cookie = `${gate}; sid=${sid}`;

const socket = io(origin+'/sports',{
  transports:['websocket'], extraHeaders:{...auth,origin,cookie}, auth:{mode:'bar',league},
  timeout:15000, reconnection:false, autoConnect:false,
});

let initial, change;
try {
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('No live update before probe deadline')), deadline-Date.now());
    const finish=fn=>arg=>{clearTimeout(timer);fn(arg);};
    socket.once('connect_error',finish(reject));
    socket.once('disconnect',finish(reason=>reject(Error(`Socket disconnected: ${reason}`))));
    socket.on('sports:update',({data})=>{
      const matches=data.calendar??(data.rounds||[]).flatMap(r=>r.matches||[]);
      const match=matches.find(m=>m.id===fixtureId);
      if(!match)return;
      const observed={at:new Date().toISOString(),status:match.status,clock:match.clock??null,score:match.liveScore??match.score??null};
      if(!initial){initial=observed;console.log(JSON.stringify({initial}));if(!startAt)finish(resolve)();return;}
      if(observed.status==='LIVE'&&(observed.clock!==initial.clock||observed.status!==initial.status)){
        change=observed;console.log(JSON.stringify({change,sameConnection:true}));finish(resolve)();
      }
    });
    socket.connect();
  });
} finally { socket.disconnect(); }
console.log(JSON.stringify({fixtureId,initial,change:change??null,transport:'websocket'}));
