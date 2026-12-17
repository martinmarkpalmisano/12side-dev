// Exercise the real viewport function and sport filter with a Leaflet test double.
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)}
const filterCode=between('// Geographic identity is country-scoped','const postCompatibleSpots=');
const viewportCode=between('function fitRegionalMap(){','function showAllSpots(){');
const catalogue=[
 {id:1,country:'Italy',region:'Apulia',latitude:40.45,longitude:17.2},
 {id:2,country:'Italy',region:'Apulia',latitude:41.1,longitude:16.9},
 {id:3,country:'Spain',region:'Canary Islands',latitude:27.96,longitude:-15.58}
];
const associations=[{spot_id:1,sport_id:1},{spot_id:2,sport_id:1},{spot_id:3,sport_id:2}];
function framing({region='geo:italy:apulia',filter='2',spots=catalogue,spotSports=associations,localCenter=null,selected=null,hasMap=true}={}){
 return new Function('region','filter','spots','spotSports','localCenter','selected','hasMap',`
 const calls=[];
 const map=hasMap?{fitBounds:(bounds,options)=>calls.push({kind:'bounds',bounds,options}),setView:(center,zoom,options)=>calls.push({kind:'view',center,zoom,options})}:null;
 const L={latLngBounds:points=>points};
 ${filterCode}
 ${viewportCode}
 fitRegionalMap();
 return {calls,markerIds:compatibleSpots(filter).map(s=>s.id)};
 `)(region,filter,spots,spotSports,localCenter,selected,hasMap);
}
const viewportOpts={padding:[35,35],maxZoom:12,animate:false};
test('incompatible sport retains the selected regional frame without unfiltered markers',()=>{
 const {calls,markerIds}=framing();
 assert.deepEqual(calls,[{kind:'bounds',bounds:[[40.45,17.2],[41.1,16.9]],options:viewportOpts}]);
 assert.deepEqual(markerIds,[]);
});
test('compatible sport frames compatible spots only',()=>{
 const {calls,markerIds}=framing({filter:'1',spotSports:[{spot_id:1,sport_id:1}]});
 assert.deepEqual(calls,[{kind:'bounds',bounds:[[40.45,17.2]],options:viewportOpts}]);
 assert.deepEqual(markerIds,[1]);
});
test('All sports frames all spots in the selected region',()=>{
 const {calls,markerIds}=framing({filter:''});
 assert.deepEqual(calls,[{kind:'bounds',bounds:[[40.45,17.2],[41.1,16.9]],options:viewportOpts}]);
 assert.deepEqual(markerIds,[1,2]);
});
test('Worldwide without matches frames the whole registered catalogue, with no markers',()=>{
 const {calls,markerIds}=framing({region:'Worldwide',filter:'99'});
 assert.deepEqual(calls,[{kind:'bounds',bounds:catalogue.map(s=>[s.latitude,s.longitude]),options:viewportOpts}]);
 assert.deepEqual(markerIds,[]);
});
test('an entirely empty catalogue uses a neutral world view',()=>{
 const {calls,markerIds}=framing({region:'Worldwide',spots:[],spotSports:[]});
 assert.deepEqual(calls,[{kind:'view',center:[0,0],zoom:2,options:{animate:false}}]);
 assert.deepEqual(markerIds,[]);
});
test('explicit device position takes priority for an unselected map',()=>{
 const {calls,markerIds}=framing({region:'Worldwide',localCenter:[45.4,9.2]});
 assert.deepEqual(calls,[{kind:'view',center:[45.4,9.2],zoom:10,options:{animate:false}}]);
 assert.deepEqual(markerIds,[3]);
});
test('a selected spot is not displaced by a previous device position',()=>{
 const {calls}=framing({region:'Worldwide',localCenter:[45.4,9.2],selected:3});
 assert.deepEqual(calls,[{kind:'bounds',bounds:[[27.96,-15.58]],options:viewportOpts}]);
});
test('no Leaflet map is safe',()=>assert.deepEqual(framing({hasMap:false}).calls,[]));
test('the Map initializes through the viewport function, and only compatible spots become markers',()=>{
 const mapRender=between("else if(tab==='map'){main.innerHTML=","else if(tab==='create'){main.innerHTML=");
 assert.match(mapRender,/map=L\.map\('map'\);fitRegionalMap\(\)/);
 assert.match(mapRender,/compatibleSpots\(filter\)\.forEach/);
});


const patchCode=between('function mapActivityTitle(){','function fitRegionalMap(){');
function cataloguePatchHarness({view='map',selected:initialSelection=1,filter:initialFilter='1',region:initialRegion='geo:italy:apulia'}={}){
 return new Function('view','initialSelection','initialFilter','initialRegion',`
 let tab=view,selected=initialSelection,filter=initialFilter,region=initialRegion,locationRequest=0,localCenter=[42,18];
 let spots=[{id:1,name:'Original',country:'Italy',region:'Apulia',latitude:40,longitude:17},{id:2,name:'Removed',country:'Italy',region:'Apulia',latitude:41,longitude:18},{id:3,name:'Different sport',country:'Italy',region:'Apulia',latitude:43,longitude:19}];
 let sports=[{id:1,name:'Kite'},{id:2,name:'Wing'}],spotSports=[{spot_id:1,sport_id:1},{spot_id:2,sport_id:1},{spot_id:3,sport_id:1}];
 const feed={draft:'unsubmitted comment',editing:'edit draft'},header={innerHTML:'old choices'},title={textContent:'Activity'},sportFilters={innerHTML:'old sports'};
 const document={getElementById:id=>({'spot-list-header':header,'map-activity-title':title,'activity-sport-filters':sportFilters,'map-activity-feed':feed})[id]||null};
 const markers=new Map(),layers=new Set(),calls=[];
 const map={hasLayer:m=>layers.has(m),removeLayer:m=>layers.delete(m)};
 function makeMarker(coords){
  let tooltip,latlng={lat:coords[0],lng:coords[1]};
  return {getLatLng:()=>latlng,setLatLng:xy=>{latlng={lat:xy[0],lng:xy[1]};calls.push('move')},getTooltip:()=>({getContent:()=>tooltip}),setTooltipContent:v=>{tooltip=v;calls.push('rename')},bindTooltip(v){tooltip=v;return this},on(){return this},addTo(){layers.add(this);return this},setZIndexOffset(){}};
 }
 const L={marker:makeMarker},markerIcon=()=>({}),esc=String,selectSpot=()=>{};
 ${filterCode}
 const spotListHeaderHTML=()=>compatibleSpots(filter).map(s=>s.name).join('|'),sportFiltersHTML=()=>sports.map(s=>s.name).join('|');
 function regionMenu(){if(!availableRegion(region))region='Worldwide'}
 function fitRegionalMap(){calls.push('frame')}
 function updateSessionBadge(){calls.push('badge')}
 function refreshActivityView(){calls.push('reconcile')}
 for(const spot of compatibleSpots(filter)){const m=makeMarker([spot.latitude,spot.longitude]).bindTooltip(spot.name);markers.set(spot.id,m);if(selected===null||selected===spot.id)m.addTo(map)}
 const old=new Map(markers);
 ${patchCode}
 return {apply:(newSpots,newSports,newLinks)=>{spots=newSpots;sports=newSports;spotSports=newLinks;patchCatalogueView()},state:()=>({region,selected,filter,localCenter,locationRequest,markerIds:[...markers.keys()],layerIds:[...markers].filter(([,m])=>layers.has(m)).map(([id])=>id),same:markers.get(1)===old.get(1),coords:markers.get(1)?.getLatLng(),tooltip:markers.get(1)?.getTooltip().getContent(),feed,header:header.innerHTML,title:title.textContent,filters:sportFilters.innerHTML,calls:[...calls]})}
 `)(view,initialSelection,initialFilter,initialRegion)
}
const updatedSpots=[{id:1,name:'Renamed',country:'Italy',region:'Apulia',latitude:40.1,longitude:17.2},{id:3,name:'Different sport',country:'Italy',region:'Apulia',latitude:43,longitude:19},{id:4,name:'New spot',country:'Italy',region:'Apulia',latitude:42,longitude:18}];
const updatedSports=[{id:1,name:'Kitesurfing'},{id:2,name:'Wing'}];
const updatedLinks=[{spot_id:1,sport_id:1},{spot_id:3,sport_id:2},{spot_id:4,sport_id:1}];
test('catalogue reconciles added, moved, renamed, removed and incompatible spots without recreating map or feed',()=>{
 const h=cataloguePatchHarness();h.apply(updatedSpots,updatedSports,updatedLinks);const s=h.state();
 assert.deepEqual(s.markerIds,[1,4]);assert.deepEqual(s.layerIds,[1]);assert.equal(s.selected,1);assert.equal(s.same,true);
 assert.deepEqual(s.coords,{lat:40.1,lng:17.2});assert.equal(s.tooltip,'Renamed');assert.equal(s.header,'Renamed|New spot');
 assert.equal(s.filters,'Kitesurfing|Wing');assert.equal(s.title,'Activity');assert.deepEqual(s.localCenter,[42,18]);assert.equal(s.locationRequest,0);
 assert.deepEqual(s.calls,['move','rename','badge','reconcile']);assert.deepEqual(s.feed,{draft:'unsubmitted comment',editing:'edit draft'});
});
test('invalidated sport and selected spot fall back without changing a valid map region or viewport',()=>{
 const h=cataloguePatchHarness();h.apply(updatedSpots.filter(s=>s.id!==1),[{id:2,name:'Wing'}],updatedLinks);
 const s=h.state();assert.equal(s.filter,'');assert.equal(s.selected,null);assert.equal(s.region,'geo:italy:apulia');
 assert.deepEqual(s.markerIds,[3,4]);assert.deepEqual(s.layerIds,[3,4]);assert.equal(s.title,'Activity · Apulia');assert.ok(!s.calls.includes('frame'));
});
test('removed region falls back and frames the new region exactly once',()=>{
 const h=cataloguePatchHarness();const newSpot={id:5,name:'Canary',country:'Spain',region:'Canary Islands',latitude:28,longitude:-16};
 h.apply([newSpot],updatedSports,[{spot_id:5,sport_id:1}]);
 const s=h.state();assert.equal(s.region,'Worldwide');assert.equal(s.selected,null);assert.equal(s.localCenter,null);assert.equal(s.title,'Activity · All regions');
 assert.deepEqual(s.markerIds,[5]);assert.deepEqual(s.layerIds,[5]);assert.equal(s.calls.filter(x=>x==='frame').length,1);
});
test('Beach patches sport choices and existing feed without touching markers or viewport',()=>{
 const h=cataloguePatchHarness({view:'home'});h.apply(updatedSpots,updatedSports,updatedLinks);const s=h.state();
 assert.deepEqual(s.markerIds,[1,2,3]);assert.equal(s.filters,'Kitesurfing|Wing');assert.deepEqual(s.calls,['badge','reconcile']);assert.deepEqual(s.feed,{draft:'unsubmitted comment',editing:'edit draft'});
});
