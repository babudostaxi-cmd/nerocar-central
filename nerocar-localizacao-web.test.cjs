'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parse,driverValue,extract,destination,init}=require('./nerocar-localizacao-web.js');
const c={kind:'coords',lat:-16.406,lon:-49.222};
test('WhatsApp, Maps, Waze, Apple Maps, geo and coordinates',()=>{
 for(const x of [
 '-16.406,-49.222',
 'Minha localização https://maps.google.com/maps?q=-16.406,-49.222',
 'https://www.google.com/maps/search/?api=1&query=-16.406%2C-49.222',
 'https://www.google.com/maps/place/Centro/@-16.3,-49.1,17z/data=!3d-16.406!4d-49.222',
 'https://maps.apple.com/?ll=-16.406,-49.222&q=Localização',
 'https://maps.apple.com/place?coordinate=-16.406%2C-49.222',
 'https://www.waze.com/ul?ll=-16.406%2C-49.222&navigate=yes',
 'geo:0,0?q=-16.406,-49.222',
 'waze://?ll=-16.406,-49.222'
 ])assert.deepEqual(parse(x),c,x)
});
test('address and official short link',()=>{
 assert.deepEqual(parse('Rua 7, Centro, Nerópolis'),{kind:'query',query:'Rua 7, Centro, Nerópolis'});
 assert.deepEqual(parse('https://maps.app.goo.gl/abc'),{kind:'short',url:'https://maps.app.goo.gl/abc'});
 assert.deepEqual(parse('https://maps.apple.com/?address=Rua%207%2C%20Ner%C3%B3polis'),{kind:'query',query:'Rua 7, Nerópolis'});
});
test('invalid or arbitrary URLs and invalid coordinates are rejected',()=>{
 for(const x of ['https://example.com/?q=-16.4,-49.2','https://maps.google.com.example.com/maps?q=-16.4,-49.2','https://example.com@maps.google.com/maps?q=-16.4,-49.2','91,10','10,181','https://maps.google.com/maps?q=91,10','https://www.google.com/maps/@-16.406,-49.222,15z','geo:0,0','javascript:alert(1)','https://maps.google.com:444/maps?q=Centro','https://www.google.com/search?q=Centro','x'.repeat(2201)])assert.equal(parse(x),null,x);
});
test('fragment preserves the location exactly, not auth tokens',()=>{
 const raw='https://maps.google.com/maps?q=Praça & Centro';
 assert.equal(extract(destination('cliente.html',raw).slice('cliente.html'.length)),raw);
 assert.equal(extract('#access_token=secret&type=recovery'),null);
 assert.equal(extract('#nr_local=x&access_token=secret'),null);
});
test('driver normalizes queries and Apple coordinates for existing repasse parser',()=>{
 assert.equal(driverValue(c),'-16.406,-49.222');
 assert.equal(driverValue(parse('Rua 7, Nerópolis')),'https://www.google.com/maps/search/?api=1&query=Rua%207%2C%20Ner%C3%B3polis');
 assert.equal(driverValue(parse('https://maps.app.goo.gl/abc')),'https://maps.app.goo.gl/abc');
});
function browser(which,raw,responses){
 let calls=[],removed=false,timers=[],route=null;
 const nodes={};
 function element(){return {style:{},children:[],textContent:'',append(...xs){this.children.push(...xs)},setAttribute(){},remove(){removed=true}}}
 nodes[which==='passenger'?'destinoRota':'nrRepLocal']=element();
 const w={document:{readyState:'complete',getElementById:id=>nodes[id],createElement:element,body:element()},location:{pathname:which==='passenger'?'/cliente.html':'/motorista.html',search:'',hash:'#nr_local='+encodeURIComponent(raw),assign:v=>{route=v}},history:{state:{},replaceState(...args){this.last=args}},setTimeout:f=>{timers.push(f);return timers.length},clearTimeout:()=>{},nrReceberDestinoCompartilhado:(...args)=>{calls.push(args);return responses.shift()||'wait'},nrReceberRepasseCompartilhado:(...args)=>{calls.push(args);return responses.shift()||'wait'}};
 init(w);
 return {w,calls,timers,removed:()=>removed,banner:()=>w.document.body.children[0],route:()=>route};
}
test('passenger waits for login then forwards coords to existing handler once',()=>{
 const b=browser('passenger','-16.406,-49.222',['wait','ok']);
 assert.equal(b.calls.length,1);assert.deepEqual(b.calls[0][1],c);assert.equal(b.calls[0][2],false);
 assert.equal(b.w.history.last[2],'/cliente.html');
 b.timers[0]();assert.equal(b.calls.length,2);assert.equal(b.removed(),true);
});
test('driver asks before replacing an existing draft',()=>{
 const b=browser('driver','-16.406,-49.222',['draft','ok']);
 assert.equal(b.calls[0][1],false);assert.equal(b.timers.length,0);
 b.banner().children[2].children[0].onclick();
 assert.equal(b.calls[1][1],true);assert.equal(b.removed(),true);
});
test('short link on passenger is not forwarded to the handler',()=>{
 const b=browser('passenger','https://maps.app.goo.gl/abc',['ok']);
 assert.equal(b.calls.length,0);assert.equal(b.removed(),false);
});
test('repasse callback protects active calls and preserves fare, address and manual fields',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const html=fs.readFileSync(fs.existsSync('motorista.novo.html')?'motorista.novo.html':'motorista.html','utf8');
 const source=html.slice(html.indexOf('window.nrReceberRepasseCompartilhado='),html.indexOf('controls();setInterval(poll,2000);document.addEventListener'));
 const make=(value='')=>({value,open:false,classList:{contains:()=>false},scrollIntoView(){}});
 const fields={nrRepasseArea:make(),conta:make(),nrRepLocal:make('old'),nrRepRef:make('Rua escrita'),nrRepValor:make('27,00'),areaCompartilhaMotorista:make()};
 const ctx={window:{},nrRepLocalizacao:x=>x, nrRepTextoLocal:()=>'',el:id=>fields[id],owner:'a',motoristaCompartilha:{user_id:'a'},sentEventOwner:'a',polling:false,busy:false,cancelBusy:false,actionBusy:false,pending:null,activeSent:[],incoming:null,document:{body:{classList:{contains:()=>false}},querySelector:()=>null},tipo:make('manual'),setor:make('Centro'),rua:make('Rua B'),draftOpen:false,modo:()=>{},nrRepHint:()=>{},controls:()=>{}};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 const receive=ctx.window.nrReceberRepasseCompartilhado;
 assert.equal(receive('-16.406,-49.222'), 'draft');
 ctx.activeSent=[{id:1}];assert.equal(receive('-16.406,-49.222',true),'wait');
 ctx.activeSent=[];ctx.motoristaCompartilha.user_id='b';assert.equal(receive('-16.406,-49.222',true),'wait');
 ctx.motoristaCompartilha.user_id='a';assert.equal(receive('-16.406,-49.222',true),'ok');
 assert.equal(fields.nrRepLocal.value,'-16.406,-49.222');assert.equal(fields.nrRepValor.value,'27,00');assert.equal(fields.nrRepRef.value,'Rua escrita');assert.equal(ctx.setor.value,'Centro');assert.equal(ctx.rua.value,'Rua B');
});
