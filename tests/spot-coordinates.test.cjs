// Run Add spot with its original event handlers. Leaflet, time, the geocoder
// and the database are local doubles. No external API or test account is needed.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
const boot=source.lastIndexOf('(async()=>{nav.style.display');
assert.ok(boot>0);
const app=new vm.Script(source.slice(0,boot),{filename:'community.js'});
const example='(41.1377450, 16.8249320)';
const sample={lat:41.137745,lng:16.824932};
function fixture({leaflet=true}={}){
 const nodes={},views=[],pins=[],scrolls=[],calls=[],writes=[],alerts=[],timers=new Map();
 function element(){
  const events={};
  return {events,isConnected:true,dataset:{},style:{},value:'',defaultValue:'',hidden:false,disabled:false,
   classList:{toggle(){}},querySelector:selector=>nodes[selector],querySelectorAll:()=>[],
   setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},setCustomValidity(v){this.error=v},
   focus(){this.focused=true},blur(){this.focused=false},addEventListener(k,f){events[k]=f},
   insertAdjacentHTML(){},scrollIntoView:opts=>scrolls.push(opts)};
 }
 for(const id of ['#main','nav','#area','#add-spot','#spot-coordinates','#find-spot-coordinates',
  '#coordinate-feedback','#draft-coords','#duplicate-warning','#geo-status','#geo-retry','#map','button[type="submit"]'])nodes[id]=element();
 const form=nodes['#add-spot'],field=nodes['#spot-coordinates'],find=nodes['#find-spot-coordinates'],save=nodes['button[type="submit"]'];
 field.disabled=find.disabled=save.disabled=true;
 form.id='add-spot';form.elements={country:element(),region:element(),timezone:element()};
 form.querySelectorAll=()=>[field];
 const doc={...element(),getElementById:id=>nodes['#'+id]||(/^(support-|info-|account-deletion-)/.test(id)?element():null)};
 const map={zoom:10,setView(coords,zoom){this.zoom=zoom;views.push([...coords,zoom]);return this},
  getZoom(){return this.zoom},getContainer(){return nodes['#map']},on(name,callback){this[name]=callback},remove(){}};
 const L={map:()=>map,tileLayer:()=>({addTo(){}}),divIcon:opts=>opts,marker(point,opts){
  const pin={point,addTo(){return this},bindPopup(){},on(name,fn){this[name]=fn;return this},
   setLatLng(p){this.point=p},getLatLng(){return this.point}};
  if(opts.draggable)pins.push(pin);
  return pin;
 }};
 let serial=0;
 const reply=(lat,lng)=>({ok:true,json:async()=>({results:[{lat,lon:lng,country:'Italy',state:'Puglia',timezone:{name:'Europe/Rome'}}]})});
 const ctx=vm.createContext({
  document:doc,L,window:{L:leaflet?L:null,TWELVESIDE_GEOAPIFY_KEY:'test',addEventListener(){},scrollTo(){},matchMedia:()=>({matches:true})},
  location:{search:''},navigator:{language:'en'},sessionStorage:{getItem(){return null},removeItem(){}},
  console:{info(){},warn(){}},alert:m=>alerts.push(m),URL,URLSearchParams,AbortController,
  setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial},clearTimeout:id=>timers.delete(id),setInterval(){},
  fetch:async(url,{signal})=>{
   const args=url.searchParams;
   calls.push({lat:args.get('lat'),lng:args.get('lon'),signal});
   return reply(41.138,16.825);
  },
  FormData:class{get(k){return {name:'Sample beach',description:'Test',distinct:null}[k]}getAll(k){return k==='sport_ids'?['1']:[]}},
  backend:{auth:{getSession:async()=>({data:{session:{user:{id:'u'},expires_at:Date.now()/1000+3600}}})},
    rpc:async(name,values)=>{writes.push({name,values});return {data:{...values,id:9,country:'Italy',region:'Puglia'}}}}
 });
 app.runInContext(ctx);
 const run=script=>vm.runInContext(script,ctx);
 run("tab='addspot';db=backend;user={id:'u'};profile=user;sports=[{id:1,name:'Kite'}];renderAddSpot()");
 const parse=text=>{ctx.raw=text;const p=run('parseSpotCoordinates(raw)');return p&&{...p}};
 function paste(text){
  let prevented=false;
  field.events.paste({clipboardData:{getData:type=>type==='text/plain'?text:''},preventDefault(){prevented=true}});
  assert.equal(prevented,true);
 }
 function type(text,inputType='insertText'){field.value=text;field.events.input({inputType})}
 function enter(){let prevented=false;field.events.keydown({key:'Enter',preventDefault(){prevented=true}});assert.ok(prevented)}
 function click(){let stopped=false;find.events.click({stopPropagation(){stopped=true}});assert.ok(stopped)}
 function lookup(){
  const work=[...timers].filter(([,job])=>job.ms===500);
  assert.equal(work.length,1);const [[id,job]]=work;timers.delete(id);return job.fn();
 }
 const submit=()=>doc.events.submit({target:form,submitter:save,preventDefault(){}});
 return {ctx,run,nodes,views,pins,scrolls,map,save,calls,writes,alerts,form,field,find,parse,paste,type,enter,click,lookup,submit,reply,timers};
}

test('reads paired decimal degrees in latitude, longitude order',()=>{
 const h=fixture();
 assert.deepEqual(h.parse(example),sample);
 assert.deepEqual(h.parse('  41.1377450,\u00a0+16.8249320  '),sample);
 assert.deepEqual(h.parse(' ( -33.875, -70.688 ) '),{lat:-33.875,lng:-70.688});
 assert.deepEqual(h.parse('0, 0'),{lat:0,lng:0});
 assert.deepEqual(h.parse('90, 180'),{lat:90,lng:180});
 assert.deepEqual(h.parse('(-90,-180)'),{lat:-90,lng:-180});
 for(const input of ['','()','1','1,',',2','1 2','(1,2','1,2)','((1,2))','1,2,3','1.2N,3.4E',
  '41,1377450, 16,8249320','-90.0001,0','91,1','1,180.001','1,-181','NaN,0','Infinity,0','1e1,2','0x10,0','1,2 B']){
  assert.equal(h.parse(input),null,input);
 }
});
test('pasting the example sets one draggable pin, centres the map and geocodes the selected point',async()=>{
 const h=fixture(),html=h.nodes['#main'].innerHTML;
 assert.match(html,/<label for="spot-coordinates">/);assert.match(html,/type="button"[^>]+id="find-spot-coordinates"/);
 assert.ok(html.includes('placeholder="'+example+'"'));assert.equal(h.field.disabled,false);
 h.paste(example);
 assert.deepEqual(h.views.at(-1),[sample.lat,sample.lng,17]);assert.equal(h.pins.length,1);
 assert.deepEqual({...h.pins[0].point},sample);assert.equal(h.scrolls.at(-1).block,'center');
 assert.equal(h.field.value,example);assert.equal(h.save.disabled,true);assert.equal(h.calls.length,0);
 await h.lookup();
 assert.equal(h.calls[0].lat,'41.137745');assert.equal(h.calls[0].lng,'16.824932');
 assert.equal(h.form.elements.region.value,'Apulia');assert.equal(h.form.elements.timezone.value,'Europe/Rome');
 assert.equal(h.save.disabled,false);assert.equal(h.writes.length,0);
 await h.submit();
 assert.equal(h.writes.length,1);assert.equal(h.writes[0].name,'create_rider_spot');
 assert.equal(h.writes[0].values.p_latitude,sample.lat);assert.equal(h.writes[0].values.p_longitude,sample.lng);
 assert.equal(h.run('tab'),'create');assert.deepEqual(h.alerts,[]);
});
test('Find and Enter locate a manually typed pair without creating a spot',async()=>{
 const h=fixture();
 h.type('1, 2');assert.equal(h.pins.length,0);
 h.click();await h.lookup();h.map.zoom=19;
 h.type('(-33.12345, -66)');h.enter();await h.lookup();
 assert.deepEqual(h.views.at(-1),[-33.12345,-66,19]);
 assert.equal(h.calls.length,2);assert.equal(h.pins.length,1);assert.equal(h.writes.length,0);
});
test('invalid input preserves the pin and blocks stale submission until a new point is applied',async()=>{
 const h=fixture();
 h.paste(example);await h.lookup();
 h.paste('(99, 123)');assert.equal(h.field['aria-invalid'],'true');assert.ok(h.field.error);
 assert.equal(h.save.disabled,true);assert.deepEqual({...h.pins[0].point},sample);
 assert.equal(h.timers.size,0);assert.equal(h.calls.length,1);
 await h.submit();assert.equal(h.writes.length,0);assert.match(h.alerts[0],/Find on map/);assert.equal(h.save.disabled,true);
 h.map.click({latlng:{lat:10,lng:-40}});
 assert.equal(h.field.error,'');assert.equal(h.field.value,'(10.0000000, -40.0000000)');
 await h.lookup();assert.equal(h.save.disabled,false);
});
test('a late geocoder response cannot enable the old selection while new coordinates are pending',async()=>{
 const h=fixture();
 h.paste(example);h.type('40.5, 16.7');await h.lookup();
 assert.equal(h.save.disabled,true);h.enter();await h.lookup();
 assert.equal(h.save.disabled,false);assert.equal(h.run('geoResult.lat'),40.5);
});
test('repeated Find preserves full precision, the duplicate check and the original lookup',async()=>{
 const h=fixture();
 h.run("spots=[{name:'Nearby spot',latitude:41.137745,longitude:16.824932}]");
 h.paste('(41.1377450321, 16.8249320567)');await h.lookup();
 assert.match(h.nodes['#duplicate-warning'].innerHTML,/Nearby spot/);
 assert.match(h.nodes['#duplicate-warning'].innerHTML,/name="distinct"/);
 h.click();assert.equal(h.calls.length,1);assert.equal(h.timers.size,0);
 assert.equal(h.run('draftPoint.lat'),41.1377450321);assert.equal(h.run('draftPoint.lng'),16.8249320567);
 await h.submit();assert.match(h.alerts[0],/nearby spots/);assert.equal(h.writes.length,0);
 h.pins[0].point={lat:28.1,lng:-15.3};h.pins[0].dragend();
 assert.equal(h.nodes['#duplicate-warning'].innerHTML,'');assert.equal(h.field.value,'(28.1000000, -15.3000000)');
 assert.equal(h.save.disabled,true);assert.equal(h.form.elements.country.value,'');
});
test('rapid pastes cancel the first request and stale results cannot override the latest pin',async()=>{
 const h=fixture();let complete,initialSignal;
 const first=new Promise(resolve=>{complete=resolve});
 h.ctx.fetch=(_,opts)=>{initialSignal=opts.signal;return first};
 h.paste(example);const loading=h.lookup();
 h.type('-20, -50','insertFromPaste');assert.equal(initialSignal.aborted,true);
 h.ctx.fetch=async()=>h.reply(-20,-50);await h.lookup();
 complete(h.reply(sample.lat,sample.lng));await loading;
 assert.equal(h.run('geoResult.lat'),-20);assert.equal(h.run('geoResult.lng'),-50);
 assert.equal(h.pins.length,1);
});
test('unavailable maps keep the location and save controls disabled',()=>{
 const h=fixture({leaflet:false});
 assert.ok(h.field.disabled&&h.find.disabled&&h.save.disabled);assert.match(h.nodes['#draft-coords'].textContent,/Map unavailable/);
});
