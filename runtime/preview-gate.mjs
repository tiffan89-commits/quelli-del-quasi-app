import {createHmac,timingSafeEqual} from 'node:crypto';
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const signed=(key,value)=>createHmac('sha256',key).update('preview:'+value).digest('base64url');
const lifetime=24*3600000;

function grant(key, now, target='/') {
 const expires=String(now+lifetime),cookie=expires+'.'+signed(key,expires);
 return new Response(null,{status:303,headers:{Location:target,'Set-Cookie':'__Host-quasi-preview='+cookie+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}

export function authorizedPreview(req,{env=process.env,now=Date.now()}={}){
 const key=env.SELFHOST_PREVIEW_KEY;
 if(!key||key.length<32)return false;
 const cookie=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-quasi-preview='))?.split('=').slice(1).join('=')||'',[expires,sig='']=cookie.split('.');
 return /^\d{13}$/.test(expires||'')&&Number(expires)>now&&Number(expires)<=now+lifetime&&equal(sig,signed(key,expires));
}

export async function cloudPreviewAccess(req,url,{env=process.env,now=Date.now()}={}){
 if(env.SELFHOST_CLOUD_PREVIEW!=='true'||url.pathname!=='/_preview/access'||req.method!=='POST')return null;
 const denied=()=>new Response(null,{status:303,headers:{Location:'/', 'Cache-Control':'no-store'}});
 const key=env.SELFHOST_PREVIEW_KEY;
 if(!key||key.length<32||req.headers.origin!==url.origin)return denied();
 let body='';
 const decoder=new TextDecoder();
 for await(const chunk of req){
  body+=decoder.decode(chunk,{stream:true});
  if(body.length>4096)return new Response(null,{status:413});
 }
 body+=decoder.decode();
 return equal(new URLSearchParams(body).get('key')||'',key)?grant(key,now):denied();
}

export function previewGate(req,url,{env=process.env,now=Date.now()}={}){
 const key=env.SELFHOST_PREVIEW_KEY,cloud=env.SELFHOST_CLOUD_PREVIEW==='true';
 if((!key&&!cloud)||url.pathname==='/healthz')return null;
 if(!key||key.length<32)throw Error('Preview access key too short');
 if(!cloud&&url.pathname==='/_preview/access'&&req.method==='GET'&&equal(url.searchParams.get('key')||'',key)){
  const next=url.searchParams.get('next'),target=['/prendi-squadra.html','/campagna.html','/entra-fanta.html'].includes(next)?next:'/';
  return grant(key,now,target);
 }
 if(authorizedPreview(req,{env,now}))return null;
 const access=cloud?'<form action="/_preview/access" method="post"><label>Codice della prova <input name="key" type="password" autocomplete="off" required></label> <button type="submit">Entra</button></form>':'<p>Apri il collegamento privato ricevuto per entrare.</p>';
 return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Prova privata · Quelli del Quasi</title><body style="background:#0c1915;color:#f4f1df;font:18px system-ui;padding:10vh 8vw"><h1>Questo bar è in prova.</h1>'+access+'</body>',{status:401,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
}
