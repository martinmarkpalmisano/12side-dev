// Test the actual geographic identity, filters, menus and preference compatibility without rider data.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
function line(a){const s=source.split('\n').find(l=>l.startsWith(a));assert.ok(s,a);return s}
const code=[
 between('// Geographic identity is country-scoped','function updatePostSpots('),
 between('function fallbackRegion(){','const dailyCount='),
 line('function sessionInRegion('),line('const filtered='),line('const sessionSpotsFor='),
 between('function missingRegionColumn(','async function refresh(){'),
 line('function distanceKm('),between('function parseGeo(','function scheduleGeo(')
].join('\n');
const ar={id:1,country:'Argentina',region:'Santa Cruz',name:'Spot A'};
const bo={id:2,country:'Bolivia',region:'Santa Cruz',name:'Spot B'};
const it={id:3,country:'Italy',region:'Apulia',name:'Spot C'};
const alias={id:4,country:'Italia',region:' Puglia ',name:'Spot D'};
const arKey='geo:argentina:santa cruz',boKey='geo:bolivia:santa cruz',itKey='geo:italy:apulia';
function harness({qualified=true,pref={default_region:'Worldwide'},error=null}={}){
 return new Function('initial','qualified','pref','error',`
 let spots=initial,region='Worldwide',defaultRegion='Worldwide',filter='',activityState='ready',planSpot=null,tab='map',selected=null,locationRequest=0,localCenter=null,notice='',pastSessionLimit=15,sessionScope='mine';
 let user={id:'u'},epoch=1,preferencesReady=true,qualifiedPreferenceReady=qualified,regionPreferenceNeedsChoice=false;
 const sports=[{id:1,name:'Kite'}],spotSports=spots.map(s=>({spot_id:s.id,sport_id:1})),posts=spots.map(s=>({id:'p'+s.id,spot_id:s.id,sport_id:1})),sessions=spots.map(s=>({id:'s'+s.id,spot_id:s.id,sport_id:1}));
 const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),zoneFor=()=> 'UTC',activeSessions=()=>[sessions[1],sessions[3]],postIsRelevant=p=>p.spot_id===2||p.spot_id===4,uiIcon=()=>'',msg=e=>e.message,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>Promise.resolve().then(task);
 let calls=[],menu=null,area={innerHTML:'',setAttribute(){},title:''},renders=0,loads=0,polls=0;
 const db={from:()=>({select:fields=>({eq:()=>({maybeSingle:()=>{calls.push(fields);return fields.includes('default_region_key')&&error?{error}: {data:pref}}})})}),rpc:(name,args)=>{calls.push([name,args]);return {data:Object.values(args)[0]}}};
 const document={querySelector:s=>s==='#region-menu'?menu:s==='#area'?area:{getBoundingClientRect:()=>({bottom:40})},getElementById:id=>id==='region-menu'?menu:null,
  createElement:()=>({style:{},remove(){menu=null},querySelectorAll(){return this.rows||[]},set innerHTML(html){this.html=html;this.rows=[...html.matchAll(/data-region="([^"]+)" aria-pressed="([^"]+)"/g)].map(m=>({dataset:{region:m[1]},selected:m[2],active:false,classList:{toggle:(k,v)=>{}},querySelector:()=>({textContent:'1 spot'}),setAttribute(){this.active=true},removeAttribute(){this.active=false}}))}}),
  body:{appendChild(el){menu=el}}};
 function render(){renders++}
 function loadSessions(){loads++}
 function refreshActiveSessions(){polls++}
 ${code}
 return {key:spotRegionKey,fromLabels:regionKeyFromLabels,groups:regionCatalogue,label:regionLabel,
  select:k=>{region=k;composeRegion=k},snapshot:()=>({map:regionSpots().map(s=>s.id),beach:filtered(true).map(p=>p.id),sessions:sessions.filter(sessionInRegion).map(s=>s.id),post:composeSpotsFor(1).map(s=>s.id),planner:sessionSpotsFor(1).map(s=>s.id),hints:[...regionsWithRelevantActivity()]}),
  menu:()=>{chooseRegion();return menu.rows.map(r=>({key:r.dataset.region,active:r.active,selected:r.selected}))},options:()=>defaultRegionOptions(),pref:readRegionPreference,
  setDefault:k=>defaultRegion=k,legacy:legacyPreferenceValue,loadPref:()=>fetchRegionPreference('u'),save:saveRegionPreference,calls,current:()=>defaultRegion,parse:parseGeo,
  changeSessionRegion:k=>{tab='sessions';selectCommunityRegion(k);return {region,sessionScope,pastSessionLimit,renders,loads,polls}}};
 `)([ar,bo,it,alias],qualified,pref,error)
}
test('same region name in different countries isolates Map, Beach, sessions and both composers',()=>{
 const h=harness();h.select(arKey);const a=h.snapshot();
 assert.deepEqual(a,{map:[1],beach:['p1'],sessions:['s1'],post:[1],planner:[1],hints:[boKey,itKey]});
 h.select(boKey);const b=h.snapshot();assert.deepEqual(b.map,[2]);assert.deepEqual(b.sessions,['s2']);assert.deepEqual(b.post,[2]);assert.deepEqual(b.planner,[2]);
 assert.equal(h.label(arKey),'Santa Cruz · Argentina');assert.equal(h.label(boKey),'Santa Cruz · Bolivia');
 const rows=h.menu();assert.deepEqual(rows.filter(r=>r.selected==='true').map(r=>r.key),[boKey]);
 assert.deepEqual(rows.filter(r=>r.active).map(r=>r.key),[boKey,itKey]);
 h.setDefault(boKey);assert.equal(h.options().match(/ selected>/g).length,1);assert.match(h.options(),/value="geo:bolivia:santa cruz" selected>/);
});
test('existing aliases are country-scoped and merge without collisions; delimiter escaping is unique',()=>{
 const h=harness();h.select(itKey);assert.deepEqual(h.snapshot().map,[3,4]);assert.deepEqual(h.snapshot().planner,[3,4]);
 assert.equal(h.key(it),h.key(alias));assert.equal(h.label(itKey),'Apulia');
 assert.equal(h.fromLabels('Spain','Gran Canaria'),h.fromLabels('España','Canary Islands'));
 assert.notEqual(h.fromLabels('A:B','C'),h.fromLabels('A','B:C'));
 assert.notEqual(h.fromLabels('A%3aB','C'),h.fromLabels('A:B','C'));
 assert.equal(h.key({...it,region_key:'geo:server:authoritative'}),'geo:server:authoritative');
});
test('legacy preference migrates only if unambiguous and qualified preferences stay country-specific',()=>{
 const h=harness();assert.deepEqual(h.pref({default_region:'Santa Cruz'}),{key:'Worldwide',needsChoice:true});
 assert.deepEqual(h.pref({default_region:'Puglia'}),{key:itKey,needsChoice:false});
 assert.deepEqual(h.pref({default_region:'Santa Cruz',default_region_key:arKey}),{key:arKey,needsChoice:false});
 assert.deepEqual(h.pref({default_region:'Santa Cruz',default_region_key:'missing'}),{key:'Worldwide',needsChoice:true});
 assert.equal(h.legacy(arKey),null);assert.equal(h.legacy(itKey),'Apulia');
});
test('before SQL migration the old preference read and only unambiguous writes remain available',async()=>{
 const h=harness({qualified:false,pref:{default_region:'Puglia'},error:{code:'42703',message:'column default_region_key does not exist'}});
 assert.deepEqual(await h.loadPref(),{ok:true,qualified:false,data:{default_region:'Puglia'}});
 await assert.rejects(h.save(arKey),/requires the geographic identity database update/);
 assert.equal(await h.save(itKey),true);assert.equal(h.current(),itKey);
 assert.deepEqual(h.calls,['default_region,default_region_key','default_region',['set_default_region',{p_region:'Apulia'}]]);
 const unrelated=harness({error:{code:'42501',message:'permission denied'}});assert.equal((await unrelated.loadPref()).ok,false);
 assert.deepEqual(unrelated.calls,['default_region,default_region_key']);
});
test('qualified preference saves exact region key and can distinguish both same-name regions',async()=>{
 const h=harness();assert.equal((await h.loadPref()).qualified,true);
 assert.equal(await h.save(arKey),true);assert.equal(await h.save(boKey),true);assert.equal(h.current(),boKey);
 assert.deepEqual(h.calls.slice(1),[['set_default_region_key',{p_region_key:arKey}],['set_default_region_key',{p_region_key:boKey}]]);
});
test('point-based reverse geocoding preserves picked coordinates and timezone, normalizing only known aliases',()=>{
 const h=harness(),point={lat:40.45,lng:17.2};
 const result=h.parse({results:[{lat:40.4501,lon:17.2001,country:'Italy',country_code:'it',state:'Puglia',timezone:{name:'Europe/Rome'}}]},point);
 assert.deepEqual([result.country,result.region,result.lat,result.lng,result.timezone],['Italy','Apulia',point.lat,point.lng,'Europe/Rome']);assert.ok(result.distance>0);
});
test('switching region in Sessions immediately redraws the selection even when no session row changes',()=>{
 const h=harness();assert.deepEqual(h.changeSessionRegion(boKey),{region:boKey,sessionScope:'region',pastSessionLimit:10,renders:1,loads:1,polls:0});
});
