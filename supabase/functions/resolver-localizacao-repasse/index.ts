function nrRepURL(raw){
 const found=String(raw||'').match(/(?:https?:\/\/|geo:|(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.com(?:\.br)?|(?:www\.)?google\.com(?:\.br)?\/maps|(?:www\.|ul\.)?waze\.com)\/?)[^\s<>"']+/gi)||[];
 for(let link of found){link=link.replace(/[.,;!?]+$/,'');try{
  if(!/^(?:https?:\/\/|geo:)/i.test(link))link='https://'+link;
  const u=new URL(link);if(u.protocol==='geo:')return u;
  if(u.protocol!=='https:'&&u.protocol!=='http:')continue;if(u.username||u.password||u.port)continue;
  const host=u.hostname.toLowerCase(),path=u.pathname;
  const valid=(host==='maps.app.goo.gl'&&path.length>1)||(host==='goo.gl'&&/^\/maps\//.test(path))||(/^maps\.google\.com(?:\.br)?$/.test(host)&&(/^\/maps(?:\/|$)/.test(path)||path==='/'))||(/^(?:www\.)?google\.com(?:\.br)?$/.test(host)&&/^\/maps(?:\/|$)/.test(path))||(/^(?:www\.|ul\.)?waze\.com$/.test(host)&&(/^\/(?:ul|live-map)(?:\/|$)/.test(path)||host==='ul.waze.com'));
  if(valid){u.protocol='https:';return u;}
 }catch(_){}}
 return null;
}
function nrRepCoordPair(raw){const m=String(raw||'').trim().replace(/^loc:\s*/i,'').match(/^\(?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*\)?(?:\s*\([^)]*\))?$/);if(!m)return '';const a=Number(m[1]),b=Number(m[2]);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a)<=90&&Math.abs(b)<=180?a.toFixed(7)+','+b.toFixed(7):'';}
function nrRepMapQuery(u){if(!u)return '';for(const p of ['q','query','destination','ll','daddr']){const v=u.searchParams.get(p);if(v&&v.trim())return v.trim();}return '';}
function nrRepCoordenadas(raw){
 const pair=nrRepCoordPair(raw);if(pair)return pair;const u=nrRepURL(raw);if(!u)return '';
 const query=nrRepMapQuery(u);if(u.protocol==='geo:')return query?nrRepCoordPair(query):nrRepCoordPair(u.pathname.split(';')[0]);
 for(const p of ['q','query','destination','ll','daddr']){const v=nrRepCoordPair(u.searchParams.get(p));if(v)return v;}
 const lat=u.searchParams.get('lat')??u.searchParams.get('latitude'),lon=u.searchParams.get('lon')??u.searchParams.get('lng')??u.searchParams.get('longitude');if(lat!==null&&lon!==null){const v=nrRepCoordPair(lat+','+lon);if(v)return v;}
 let path;try{path=decodeURIComponent(u.pathname);}catch(_){path=u.pathname;}
 const direct=path.match(/\/(?:place|search)\/([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)(?:\/|$)/);
 const point=path.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)/);
 const wazePoint=u.hostname.endsWith('waze.com')?path.match(/\/(?:to|from)\/(?:latlng\/)?([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)(?:\/|$)/):null;
 const m=direct||point||wazePoint;return m?nrRepCoordPair(m[1]+','+m[2]):'';
}
function nrRepPlace(raw){const u=nrRepURL(raw);if(!u)return '';const q=nrRepMapQuery(u);if(q&&!nrRepCoordPair(q)&&!/^(?:https?:|geo:)/i.test(q)&&q.length<=500&&!/^(?:0,0|loc:)/i.test(q))return q;let path;try{path=decodeURIComponent(u.pathname);}catch(_){return '';}const m=path.match(/\/(?:place|search)\/([^/]+)/);if(!m)return '';const name=m[1].replace(/\+/g,' ').trim();return name&&name.length<=300&&!nrRepCoordPair(name)&&!/^[@!]/.test(name)?name:'';}
function nrRepLocalizacao(raw){const coords=nrRepCoordenadas(raw);const u=nrRepURL(raw);return coords||(u&&u.protocol==='https:'&&u.href.length<=2000?u.href:'');}
function nrRepLinkCurto(raw){const u=nrRepURL(raw);return !!u&&(u.hostname==='maps.app.goo.gl'||u.hostname==='goo.gl');}
function nrRepEndereco(r){return [r.tipo_endereco==='manual'?r.setor:null,r.tipo_endereco==='manual'?r.rua:null,r.referencia,r.endereco_escrito].filter(Boolean).join(' • ');}
function nrRepLinks(r){
 const local=String(r.localizacao||''),coords=nrRepCoordenadas(local),url=nrRepURL(local),address=nrRepEndereco(r),place=nrRepPlace(local),target=coords||place||address;
 const wazeLink=url?.protocol==='https:'&&url.hostname.endsWith('waze.com')?url.href:'';
 const googleLink=url?.protocol==='https:'&&!wazeLink?url.href:'';
 const maps=coords?'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(coords)+'&travelmode=driving&dir_action=navigate':googleLink||(target?'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(target)+'&travelmode=driving&dir_action=navigate':'');
 const waze=coords?'https://waze.com/ul?ll='+encodeURIComponent(coords)+'&navigate=yes':wazeLink||(target?'https://waze.com/ul?q='+encodeURIComponent(target)+'&navigate=yes':'');
 return maps||waze?{maps,waze}:null;
}
async function expandMapLink(raw,fetcher=fetch){
 let u=nrRepURL(raw);if(!u||!nrRepLinkCurto(u.href))return '';
 const initial=u.href;
 const signal=AbortSignal.timeout(4500);
 for(let i=0;i<5;i++){
  if(!nrRepLinkCurto(u.href))return u.href;
  const response=await fetcher(u.href,{method:'GET',redirect:'manual',signal,headers:{'Accept':'text/html','User-Agent':'Mozilla/5.0 (compatible; NerocarLocation/1.0)'}});
  const redirect=response.headers.get('location');try{await response.body?.cancel();}catch(_){}
  if(!redirect||response.status<300||response.status>=400)return '';
  let next;try{next=new URL(redirect,u.href);if(next.protocol!=='https:'||next.username||next.password||next.port)return '';}catch(_){return '';}
  const parsed=nrRepURL(next.href);if(!parsed||parsed.protocol!=='https:'||parsed.href!==next.href)return '';
  u=parsed;if(u.href===initial)return '';
 }
 return nrRepLinkCurto(u.href)?'':u.href;
}
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
function reply(payload,status=200){return new Response(JSON.stringify(payload),{status,headers:cors});}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Método não permitido'},405);
 const token=req.headers.get('authorization')||'';
 if(!/^Bearer [^\s]+$/i.test(token))return reply({error:'Faça login.'},401);
 try{
  const api=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_ANON_KEY')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if(!api||!key)return reply({error:'Serviço indisponível.'},503);
  const auth=await fetch(api+'/rest/v1/rpc/nerocar_status_repasses',{method:'POST',headers:{authorization:token,apikey:key,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(4000)});
  const allowed=auth.ok;try{await auth.body?.cancel();}catch(_){}if(!allowed)return reply({error:'Motorista não autorizado.'},403);
  const raw=await req.text();if(raw.length>4000)return reply({error:'Link muito extenso'},400);
  let body;try{body=JSON.parse(raw);}catch(_){return reply({error:'Formato inválido'},400);}
  if(typeof body?.url!=='string'||body.url.length>2000||!nrRepLinkCurto(body.url))return reply({error:'Link inválido'},400);
  const expanded=await expandMapLink(body.url);
  return reply({link:expanded||null});
 }catch(_){return reply({link:null});}
});
