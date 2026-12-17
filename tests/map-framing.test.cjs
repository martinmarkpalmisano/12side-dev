// Exercise the real viewport function and sport filter with a Leaflet test double.
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)}
const filterCode=between('const regionSpots=','const postCompatibleSpots=');
const viewportCode=between('function fitRegionalMap(){','function showAllSpots(){');
const catalogue=[
 {id:1,region:'Apulia',latitude:40.45,longitude:17.2},
 {id:2,region:'Apulia',latitude:41.1,longitude:16.9},
 {id:3,region:'Canary Islands',latitude:27.96,longitude:-15.58}
];
const associations=[{spot_id:1,sport_id:1},{spot_id:2,sport_id:1},{spot_id:3,sport_id:2}];
function framing({region='Apulia',filter='2',spots=catalogue,spotSports=associations,localCenter=null,selected=null,hasMap=true}={}){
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

test('new compatible spot adds a marker in place, preserving selection, viewport and existing activity nodes',()=>{
 const code=between('function patchNewSessionSpots(){','function fitRegionalMap(){');
 const app=new Function(`
 let tab='map',selected=1,filter='',region='Apulia';const old={},feed={draft:'unsubmitted comment'},header={innerHTML:'old choices'};
 const markers=new Map([[1,old]]),layers=new Set([old]),spots=[{id:1,name:'Original'},{id:2,name:'New spot',latitude:42,longitude:18}];
 const document={getElementById:id=>id==='spot-list-header'?header:id==='map-activity-feed'?feed:null};
 const map={hasLayer:m=>layers.has(m),removeLayer:m=>layers.delete(m)};
 old.setZIndexOffset=()=>{};
 const L={marker:(coords)=>({coords,bindTooltip(){return this},on(){return this},addTo(){layers.add(this);return this},setZIndexOffset(){}})};
 const compatibleSpots=()=>spots,markerIcon=()=>({}),esc=String,selectSpot=()=>{},spotListHeaderHTML=()=>spots.map(s=>s.name).join('|');
 ${code}
 patchNewSessionSpots();const newMarker=markers.get(2);
 if(markers.get(1)!==old||layers.has(newMarker))throw Error('selection was lost');
 selected=null;syncMarkerVisibility();
 return {newMarker,layers:layers.size,draft:feed.draft,header:header.innerHTML};
 `)();
 assert.deepEqual(app.newMarker.coords,[42,18]);assert.equal(app.layers,2);assert.equal(app.draft,'unsubmitted comment');assert.equal(app.header,'Original|New spot');
});
