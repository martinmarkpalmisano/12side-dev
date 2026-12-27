// Tests for the actual region-aware session planner with lightweight form doubles.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function line(a){const l=source.split('\n').find(x=>x.startsWith(a));assert.ok(l,a);return l}
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const code=[between('// Geographic identity is country-scoped','const regionSpots='),line('const supportsSport='),line('const postCompatibleSpots='),between('let planFromMap=false,planSpot=null;',"document.addEventListener('change',e=>{if(e.target.matches('#plan-session"),line('function sessionInstant(')].join('\n');
function harness(){
 return new Function(`
 const sports=[{id:1,name:'Kitesurfing'},{id:2,name:'Surfing'},{id:3,name:'Wing'}],spots=[{id:1,name:'Apani',country:'Italy',region:'Apulia',timezone:'Europe/Rome'},{id:2,name:'Lizzano',country:'Italy',region:'Apulia',timezone:'Europe/Rome'},{id:3,name:'Pozo',country:'Spain',region:'Canary Islands',timezone:'Atlantic/Canary'},{id:4,name:'El Faro',country:'Spain',region:'Canary Islands',timezone:'Atlantic/Canary'},{id:5,name:'Spot without sports',country:'Italy',region:'Empty'},{id:6,name:'Brazil',country:'Brazil',region:'Northeast',timezone:'America/Fortaleza'}];
 const spotSports=[{spot_id:1,sport_id:1},{spot_id:1,sport_id:3},{spot_id:2,sport_id:2},{spot_id:3,sport_id:1},{spot_id:4,sport_id:2},{spot_id:6,sport_id:3}];
 let region='geo:italy:apulia',filter='',selected=null,locationRequest=0,localCenter=null,notice='',user={id:'u'},profile={},draws=0,menuUpdates=0,badgeUpdates=0,sessionRefreshes=0;
 const esc=s=>String(s??''),zoneFor=s=>s.timezone;
 function select(){let html='',value='',options=[];return {disabled:false,get value(){return value},set value(v){value=options.includes(String(v))?String(v):''},get options(){return options},get innerHTML(){return html},set innerHTML(v){html=v;const matches=[...v.matchAll(/<option value="([^"]*)"([^>]*)>/g)];options=matches.map(m=>m[1]);value=matches.find(m=>m[2].includes('selected'))?.[1]??options[0]??''}}}
 const form={elements:{sport:select(),spot:select(),when:{value:''},description:{value:''}}},zone={textContent:''},button={disabled:false},empty={hidden:true},label={textContent:''};
 form.querySelector=s=>s==='#session-zone'?zone:s==='button.primary'?button:null;
 const document={getElementById:id=>id==='plan-session'?form:id==='session-region-empty'?empty:id==='session-spot-label'?label:null};
 const main={set innerHTML(v){draws++;form.elements.sport.innerHTML=v.match(/<select id="session-sport" name="sport" required>(.*?)<\\/select>/s)?.[1]||'';form.elements.spot.innerHTML=v.match(/<select id="session-spot" name="spot" required>(.*?)<\\/select>/s)?.[1]||'';form.elements.when={value:''};form.elements.description={value:''};label.textContent=v.match(/<label id="session-spot-label" for="session-spot">(.*?)<\\/label>/s)?.[1]||''}};
 function regionMenu(){menuUpdates++}
 function updateSessionBadge(){badgeUpdates++}
 async function refreshActiveSessions(){sessionRefreshes++}
 ${code}
 return {open:(fromMap=false,pinned=null,f='')=>{planFromMap=fromMap;planSpot=pinned;selected=pinned;filter=f;renderPlanSession()},setRegion:x=>region=x,region:()=>region,change:changeSessionRegion,chooseSport:v=>{form.elements.sport.value=v;updateSessionForm(true)},chooseSpot:v=>{form.elements.spot.value=v;updateSessionForm()},select:sessionLocationChoice,instant:sessionInstant,available:s=>sessionSpotsFor(s).map(p=>p.id),form,zone,button,empty,label,draws:()=>draws,pinned:()=>planSpot,menuUpdates:()=>menuUpdates,badgeUpdates:()=>badgeUpdates,sessionRefreshes:()=>sessionRefreshes};
 `)()
}
test('Sessions entry obeys the header region just like Map',()=>{
 for(const fromMap of [false,true]){
  const h=harness();h.open(fromMap);assert.deepEqual(h.available(1),[1]);assert.deepEqual(h.form.elements.sport.options,['1','2','3']);assert.deepEqual(h.form.elements.spot.options,['','1']);assert.match(h.label.textContent,/Apulia/);assert.equal(h.button.disabled,true);
  h.chooseSpot('1');assert.equal(h.button.disabled,false);assert.equal(h.select('1','1').name,'Apani');assert.throws(()=>h.select('1','3'),/selected region/);
 }
});
test('planning from a clicked map spot remains pinned and supports only its sports',()=>{
 const h=harness();h.open(true,1,'3');assert.deepEqual(h.form.elements.sport.options,['1','3']);assert.equal(h.form.elements.sport.value,'3');assert.deepEqual(h.form.elements.spot.options,['1']);assert.equal(h.form.elements.spot.value,'1');assert.equal(h.button.disabled,false);assert.throws(()=>h.select('2','2'),/selected region/);
});
test('changing region preserves the exact date, wall time, message and input nodes, releases pin',()=>{
 const h=harness();h.open(true,1,'1');const when=h.form.elements.when,description=h.form.elements.description;when.value='2030-01-15T11:30';description.value='Meet at the beach';h.change('geo:spain:canary islands');
 assert.equal(h.draws(),1);assert.equal(h.form.elements.when,when);assert.equal(h.form.elements.description,description);assert.equal(when.value,'2030-01-15T11:30');assert.equal(description.value,'Meet at the beach');assert.equal(h.pinned(),null);assert.equal(h.form.elements.sport.value,'1');assert.deepEqual(h.form.elements.spot.options,['','3']);assert.equal(h.form.elements.spot.value,'');assert.equal(h.button.disabled,true);assert.match(h.label.textContent,/Canary Islands/);assert.equal(h.menuUpdates(),1);assert.equal(h.badgeUpdates(),1);assert.equal(h.sessionRefreshes(),1);
 h.chooseSpot('3');assert.match(h.zone.textContent,/Atlantic\/Canary/);assert.equal(h.instant(when.value,h.select('1','3').timezone),'2030-01-15T11:30:00.000Z');assert.equal(h.instant(when.value,'Europe/Rome'),'2030-01-15T10:30:00.000Z');
});
test('Worldwide allows all registered compatible spots, retaining a valid selection and requiring a real spot',()=>{
 const h=harness();h.open(true,1,'1');h.change('Worldwide');assert.equal(h.pinned(),null);assert.deepEqual(h.form.elements.spot.options,['','1','3']);assert.equal(h.form.elements.spot.value,'1');assert.match(h.label.textContent,/all regions/);assert.throws(()=>h.select('1','worldwide'),/selected region/);h.chooseSpot('3');assert.equal(h.select('1','3').name,'Pozo');
});
test('unsupported sport is cleared rather than silently changed; draft stays intact',()=>{
 const h=harness();h.open(true,1,'3');h.form.elements.when.value='2030-01-15T11:30';h.form.elements.description.value='Wing ride';h.change('geo:spain:canary islands');assert.deepEqual(h.form.elements.sport.options,['','1','2']);assert.equal(h.form.elements.sport.value,'');assert.equal(h.form.elements.spot.disabled,true);assert.equal(h.button.disabled,true);
 h.chooseSport('2');assert.equal(h.form.elements.spot.disabled,false);h.chooseSpot('4');assert.equal(h.button.disabled,false);assert.equal(h.form.elements.description.value,'Wing ride');
});
test('regions with no supported spots disable invalid submissions; same region and invalid choices are no-ops',()=>{
 const h=harness();h.open();h.chooseSpot('1');h.change('geo:italy:apulia');h.change('invalid');assert.equal(h.region(),'geo:italy:apulia');assert.equal(h.menuUpdates(),0);assert.equal(h.form.elements.spot.value,'1');h.change('geo:italy:empty');assert.equal(h.form.elements.sport.disabled,true);assert.equal(h.form.elements.spot.disabled,true);assert.equal(h.button.disabled,true);assert.equal(h.empty.hidden,false);assert.throws(()=>h.select('1','1'),/selected region/);
});
test('switching sport removes an incompatible spot and updates the local time hint',()=>{
 const h=harness();h.open();h.chooseSpot('1');assert.match(h.zone.textContent,/Europe\/Rome/);h.chooseSport('2');assert.equal(h.form.elements.spot.value,'');assert.equal(h.button.disabled,true);assert.match(h.zone.textContent,/Choose a spot/);h.chooseSpot('2');assert.equal(h.button.disabled,false);assert.match(h.zone.textContent,/Europe\/Rome/);
});