/* Nerocar GPS: visual matching only. Never modify raw GPS telemetry. */
(function(root){
'use strict';
const rad=Math.PI/180,R=6371000,clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function coords(p){const a=Array.isArray(p)?p[0]:typeof p?.lat==='function'?p.lat():p?.lat,b=Array.isArray(p)?p[1]:typeof p?.lng==='function'?p.lng():p?.lng;return a!=null&&b!=null&&Number.isFinite(+a)&&Number.isFinite(+b)&&Math.abs(+a)<=90&&Math.abs(+b)<=180?[+a,+b]:null;}
function distance(a,b){const x=(b[1]-a[1])*rad*R*Math.cos((a[0]+b[0])*rad/2),y=(b[0]-a[0])*rad*R;return Math.hypot(x,y);}
function bearing(a,b){return (Math.atan2((b[1]-a[1])*Math.cos((a[0]+b[0])*rad/2),b[0]-a[0])/rad+360)%360;}
class Path{
 constructor(points){
  this.points=[];this.segments=[];this.length=0;
  for(const value of points||[]){const p=coords(value);if(!p)continue;const a=this.points[this.points.length-1];if(a&&distance(a,p)<.01)continue;this.points.push(p);if(a){const len=distance(a,p);this.segments.push({a,b:p,start:this.length,len,heading:bearing(a,p)});this.length+=len;}}
 }
 at(progress){
  if(!this.segments.length)return null;
  const s=clamp(progress,0,this.length);let lo=0,hi=this.segments.length-1;
  while(lo<hi){const m=(lo+hi)>>1;if(this.segments[m].start+this.segments[m].len<s)lo=m+1;else hi=m;}
  const q=this.segments[lo],t=clamp((s-q.start)/q.len,0,1);
  return {a:[q.a[0]+(q.b[0]-q.a[0])*t,q.a[1]+(q.b[1]-q.a[1])*t],heading:q.heading,progress:s,path:this};
 }
 nearest(p,previous,window=100){
  const sx=rad*R*Math.cos(p[0]*rad),sy=rad*R;let best=null,local=null;
  for(const q of this.segments){
   const x=(q.a[1]-p[1])*sx,y=(q.a[0]-p[0])*sy,dx=(q.b[1]-q.a[1])*sx,dy=(q.b[0]-q.a[0])*sy;
   const t=clamp(-(x*dx+y*dy)/(dx*dx+dy*dy||1),0,1),d=Math.hypot(x+dx*t,y+dy*t),s=q.start+t*q.len;
   const m={a:[q.a[0]+(q.b[0]-q.a[0])*t,q.a[1]+(q.b[1]-q.a[1])*t],heading:q.heading,progress:s,distance:d,path:this};
   if(!best||d<best.distance)best=m;
   if(previous!=null&&Math.abs(s-previous)<=window&&(!local||d<local.distance))local=m;
  }
  return local&&best&&local.distance<=best.distance+8?local:best;
 }
}
class Tracker{
 constructor(){this.reset();}
 reset(points){this.path=new Path(points);this.progress=null;this.lastRaw=null;this.lastKey=null;this.misses=0;this.result=null;}
 sample(f){
  const a=coords(f?.a);if(!a)return null;
  const key=(f.time!=null?'t:'+f.time+'|':'p:')+a.join(',');
  if(this.lastKey===key&&this.result)return this.result;
  const acc=f.accuracy!=null&&Number.isFinite(+f.accuracy)&&+f.accuracy>0?+f.accuracy:20;
  const poor=acc>50,rawMove=this.lastRaw?distance(a,this.lastRaw):0;
  const m=this.path.nearest(a,this.progress,Math.max(80,rawMove*2.5+45));
  const limit=clamp(acc*1.25+10,22,42);
  let result={a,raw:a,poor,matched:false,off:false,reroute:false,path:null,progress:null,heading:null,distance:m?.distance??null};
  if(m&&m.distance<=limit){
   const backwards=this.progress!=null&&m.progress<this.progress-5;
   this.progress=m.progress;this.misses=0;
   result={...result,...m,raw:a,poor,matched:true,off:false,reroute:false,heading:backwards?(m.heading+180)%360:m.heading};
  }else if(m){
   if(!poor)this.misses++;else this.misses=0;
   result.off=true;
   result.reroute=!poor&&(this.misses>=2||m.distance>=Math.max(75,acc*2.5+20));
  }else this.misses=0;
  this.lastKey=key;this.lastRaw=a;this.result=result;
  return result;
 }
}
class Requests{
 constructor(){this.reset();}
 reset(){this.last=0;this.retryAt=0;this.failures=0;this.busy=false;}
 due(hasRoute,fix,now=Date.now()){
  if(!fix||this.busy||now<this.retryAt)return false;
  if(!hasRoute)return !this.last||now-this.last>=8000;
  return !!fix.reroute&&(!this.last||now-this.last>=8000);
 }
 start(now=Date.now()){this.busy=true;this.last=now;}
 finish(ok,now=Date.now()){this.busy=false;if(ok){this.failures=0;this.retryAt=0;}else{this.failures++;this.retryAt=now+Math.min(60000,8000*2**(this.failures-1));}}
}
const api={Path,Tracker,Requests,distance,bearing};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.NerocarRouteFollow=api;
})(typeof window!=='undefined'?window:globalThis);
