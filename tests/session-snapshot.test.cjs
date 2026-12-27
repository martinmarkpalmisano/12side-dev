// Regression tests for the real frontend session coordinator. No network or rider data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
function line(a){const s=source.split('\n').find(l=>l.startsWith(a));assert.ok(s,a);return s}
const code = [
 between('// Geographic identity is country-scoped','const regionSpots='),
 between('// One session catalogue.','function sessionSeenKey('),
 between('function sessionInRegion(','function markDisplayedSessionsSeen('),
 between('async function refreshActiveSessions(){','let inbox='),
 between('const zoneFor=','function fallbackRegion('),
 between('function localDayNumber(','function postTimestamp('),
 between('function regionsWithRelevantActivity(','function updateRegionActivityHints('),
 line('const regionSpots='),line('const filtered='),line('const dailyCount='),
 between('const activeSessionCount=','function mapActivityItemHTML('),
 between('// Activity rows depend','let postCatalogueRequest='),
 between('// Query all potential local-day active sessions','function sessionCard(')
].join('\n');
const mk=(id,spot,starts,sport=1,members=[])=>({id,spot_id:spot,sport_id:sport,starts_at:starts,created_at:'2026-12-16T09:00:00Z',organizer_id:'other',members});
function harness(initial=[]){
 let now=Date.parse('2026-12-16T12:00:00Z');
 class Clock extends Date { static now(){return now} }
 const setup=new Function('Date','initial',`
 let user={id:'qa'},profile={},epoch=1,tab='map',region='geo:italy:apulia',filter='',selected=null,activityState='ready',posts=[];
 let spots=[{id:1,country:'Italy',region:'Apulia',timezone:'Europe/Rome'},{id:2,country:'Spain',region:'Canary Islands',timezone:'Atlantic/Canary'}],spotSports=[{spot_id:1,sport_id:1},{spot_id:1,sport_id:2},{spot_id:2,sport_id:1},{spot_id:2,sport_id:2}],refreshPromise=null,postCatalogueRequest=null,notificationPostRequest=null;
 let geoSpots=[],geoSports=[],geoLog=[],geoFail=false,geoHold=false,geoRelease=null,geoPatches=0;
 const expired=()=>false;function patchCatalogueView(){geoPatches++}
 const badge={hidden:true,textContent:''},nav={querySelector:()=>({querySelector:()=>badge,classList:{toggle(){}},setAttribute(){}})};
 const document={hidden:false},msg=e=>e.message,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>task();
 const console={warn(){}};
 let data=initial,hold=false,release=null,fail=false,log=[],updates=[],saved=0;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const db={from:table=>({select:()=>{
  if(table!=='sessions')return {in(key,ids){
   geoLog.push([table,ids]);
   const rows=clone((table==='spots'?geoSpots:geoSports).filter(s=>ids.includes(s[key])));
   return {order(){return this},range(a,b){
    const page={data:rows.slice(a,b+1),count:rows.length};
    if(geoFail&&table==='spots'){geoFail=false;return Promise.resolve({error:Error('geo unavailable')})}
    if(geoHold&&table==='spots'){geoHold=false;return new Promise(resolve=>{geoRelease=()=>resolve(page)})}
    return Promise.resolve(page)
   }};
  }};
  let op,cut;const q={gte:(k,v)=>{op='recent';cut=v;return q},lt:(k,v)=>{op='history';cut=v;return q},order:()=>q,range:(a,b)=>{
   log.push(op);
   const rows=clone(data.filter(s=>op==='recent'?Date.parse(s.starts_at)>=Date.parse(cut):Date.parse(s.starts_at)<Date.parse(cut)).slice(a,b+1));
   if(op==='recent'&&fail){fail=false;return Promise.resolve({error:Error('simulated read failure')})}
   if(op==='recent'&&hold){hold=false;return new Promise(resolve=>{release=()=>resolve({data:rows})})}
   return Promise.resolve({data:rows});
 } };return q}})};
 const saveSeenSessions=()=>{saved++};
 function updateRegionActivityHints(){}
 function refreshMapSessionActivity(){updates.push(view())}
 function renderSessions(){updates.push(view())}
 ${code}
 function view(){return {region:regionsWithRelevantActivity().has(region),marker:activityCount(1),feed:mapActivityEntries().current.map(e=>e.item.id),badge:badge.hidden?0:Number(badge.textContent),past:mapActivityEntries().previous.map(e=>e.item.id),members:activeSessions().flatMap(s=>s.members||[]).map(m=>m.user_id)}}
 return {geoLog,geoPatches:()=>geoPatches,geo:()=>[spots,spotSports],setGeo:(sp,ss)=>{geoSpots=sp;geoSports=ss},failGeo:()=>geoFail=true,holdGeo:()=>geoHold=true,geoWaiting:()=>!!geoRelease,releaseGeo:()=>{const r=geoRelease;geoRelease=null;r()},holdFull:()=>{let resolve;refreshPromise=new Promise(r=>resolve=r);return (sp,ss)=>{if(sp){spots=sp;spotSports=ss}refreshPromise=null;resolve()}},resolve:rows=>resolveSessionSpots(rows,()=>true),active:()=>activeSessions().map(s=>s.id),zone:id=>zoneFor(spots.find(s=>s.id===id)),regions:()=>[...regionsWithRelevantActivity()],load:loadSessions,poll:refreshActiveSessions,view,updates,log,rows:()=>sessions,states:()=>[sessionsState,sessionHistoryState],setData:rows=>{data=rows},setFilter:x=>{filter=x},setRegion:x=>{region=x},hold:()=>{hold=true},release:()=>{if(!release)throw Error('No delayed request');release();release=null},fail:()=>{fail=true},setTab:x=>{tab=x},invalidate:()=>{epoch++;sessionsToken++;sessionRequest=null;sessionSpotRequest=null;spots=[];spotSports=[];sessions=[];sessionsState='idle';sessionHistoryState='idle';user={id:'other-user'}},markSeen:id=>{seenSessions.add(id);updateSessionBadge()},refreshBadge:updateSessionBadge};
 `);
 const app=setup(Clock,initial);app.setNow=v=>{now=Date.parse(v);app.refreshBadge()};return app;
}
test('one snapshot updates region hint, marker, feed and new-session badge; cancellation removes all',async()=>{
 const h=harness([mk('old',1,'2026-11-10T10:00:00Z')]);await h.load();
 assert.equal(h.view().marker,0);assert.equal(h.view().region,false);assert.deepEqual(h.view().past,['old']);
 const q=mk('future',1,'2026-12-18T10:00:00Z');h.setData([mk('old',1,'2026-11-10T10:00:00Z'),q]);
 const start=h.log.length;await h.poll();
 assert.deepEqual(h.log.slice(start),['recent']);assert.deepEqual(h.view(),{region:true,marker:1,feed:['future'],badge:1,past:['old'],members:[]});
 h.markSeen('future');assert.equal(h.view().badge,0);
 h.setData([mk('old',1,'2026-11-10T10:00:00Z')]);await h.poll();
 assert.deepEqual(h.view(),{region:false,marker:0,feed:[],badge:0,past:['old'],members:[]});
});
test('successful join and leave refresh full recent session details',async()=>{
 const q=mk('today',1,'2026-12-16T10:00:00Z'),h=harness([q]);await h.load();
 h.setData([{...q,members:[{user_id:'qa'}]}]);await h.load({history:false,force:true});assert.deepEqual(h.view().members,['qa']);assert.equal(h.view().marker,1);
 h.setData([q]);await h.load({history:false,force:true});assert.deepEqual(h.view().members,[]);
});
test('old poll cannot resurrect a session after a forced post-mutation refresh',async()=>{
 const q=mk('future',1,'2026-12-18T10:00:00Z'),h=harness([q]);await h.load();
 h.hold();const stale=h.poll();h.setData([]);await h.load({history:false,force:true});
 assert.equal(h.view().marker,0);h.release();await stale;assert.equal(h.view().marker,0);assert.equal(h.view().region,false);assert.deepEqual(h.view().feed,[]);
});
test('sport filters, local midnight and historical transition are consistent',async()=>{
 const h=harness([mk('italy',1,'2026-12-16T10:00:00Z',2),mk('canary',2,'2026-12-16T10:00:00Z',2)]);await h.load();
 h.setFilter('1');assert.equal(h.view().marker,0);assert.equal(h.view().region,false);
 h.setFilter('2');assert.equal(h.view().marker,1);
 h.setNow('2026-12-16T23:15:00Z');assert.equal(h.view().marker,0);assert.equal(h.view().region,false);assert.deepEqual(h.view().past,['italy']);
 h.setRegion('geo:spain:canary islands');assert.equal(h.view().region,true);assert.deepEqual(h.view().feed,['canary']);
});
test('refresh failure retains last complete catalogue, successful retry updates it',async()=>{
 const h=harness([mk('future',1,'2026-12-18T10:00:00Z')]);await h.load();h.setData([]);h.fail();await h.poll();assert.equal(h.view().marker,1);assert.equal(h.view().region,true);assert.deepEqual(h.states(),['ready','ready']);await h.poll();assert.equal(h.view().marker,0);
});
test('historical reads are on demand and the recent range preserves older rows',async()=>{
 const old=mk('old',1,'2026-11-10T10:00:00Z'),h=harness([old]);h.setTab('home');await h.poll();assert.deepEqual(h.log,['recent']);assert.deepEqual(h.rows(),[]);
 h.setTab('sessions');await h.load();assert.ok(h.log.includes('history'));assert.deepEqual(h.rows().map(s=>s.id),['old']);const n=h.log.length;await h.poll();assert.deepEqual(h.log.slice(n),['recent']);assert.deepEqual(h.rows().map(s=>s.id),['old']);
});
test('account change invalidates delayed reads',async()=>{
 const h=harness([mk('future',1,'2026-12-18T10:00:00Z')]);await h.load();h.hold();const pending=h.poll();h.invalidate();h.release();await pending;assert.deepEqual(h.rows(),[]);
});
test('concurrent compatible polls share one read, and requesting history upgrades an older poll',async()=>{
 const old=mk('old',1,'2026-11-10T10:00:00Z'),q=mk('future',1,'2026-12-18T10:00:00Z'),h=harness([old,q]);
 h.setTab('home');h.hold();const first=h.poll(),second=h.poll();assert.deepEqual(h.log,['recent']);
 h.setTab('map');await h.load();assert.ok(h.log.includes('history'));assert.deepEqual(h.view().past,['old']);
 h.release();await Promise.all([first,second]);assert.equal(h.view().marker,1);assert.deepEqual(h.view().past,['old']);
});

const tokyo={id:99,region:'Tokyo',country:'Japan',timezone:'Asia/Tokyo',name:'Tokyo spot'};
const link={spot_id:99,sport_id:1};
const tokyoPast=mk('tokyo-past',99,'2026-12-16T14:30:00Z'),tokyoNext=mk('tokyo-next',99,'2026-12-17T01:00:00Z');
async function waitGeo(h){for(let i=0;i<60&&!h.geoWaiting();i++)await Promise.resolve();assert.ok(h.geoWaiting())}
test('newly registered spot is resolved before any local-day or region activity calculations; no repeat reads',async()=>{
 const h=harness();h.setRegion('geo:japan:tokyo');h.setNow('2026-12-16T15:15:00Z');await h.load();
 h.setGeo([tokyo],[link]);h.setData([tokyoPast,tokyoNext]);h.holdGeo();
 const pending=h.poll();await waitGeo(h);
 assert.deepEqual(h.rows(),[]);assert.deepEqual(h.regions(),[]);
 h.releaseGeo();await pending;
 assert.equal(h.zone(99),'Asia/Tokyo');assert.deepEqual(h.active(),['tokyo-next']);
 assert.deepEqual(h.view().feed,['tokyo-next']);assert.deepEqual(h.view().past,['tokyo-past']);
 assert.equal(h.view().badge,1);assert.deepEqual(h.regions(),['geo:japan:tokyo']);
 assert.deepEqual(h.geo()[1].find(s=>s.spot_id===99),link);assert.equal(h.geoPatches(),1);
 await h.poll();assert.deepEqual(h.geoLog,[['spots',[99]],['spot_sports',[99]]]);
});
test('failed or missing spot lookup never publishes an unresolved session and retries successfully',async()=>{
 const old=mk('old-known',1,'2026-12-17T10:00:00Z'),h=harness([old]);await h.load();h.setData([tokyoNext]);
 h.setGeo([tokyo],[link]);h.failGeo();await h.poll();assert.deepEqual(h.rows(),[old]);assert.equal(h.geoPatches(),0);
 h.setGeo([],[]);await h.poll();assert.deepEqual(h.rows(),[old]);
 h.setGeo([tokyo],[link]);await h.poll();assert.deepEqual(h.rows(),[tokyoNext]);assert.equal(h.geoPatches(),1);
});
test('recent and historical ranges sharing a new spot fetch its geography only once',async()=>{
 const old=mk('history',99,'2026-11-10T10:00:00Z'),h=harness([old,tokyoNext]);h.setGeo([tokyo],[link]);await h.load();
 assert.deepEqual(h.rows().map(s=>s.id),['history','tokyo-next']);assert.deepEqual(h.geoLog,[['spots',[99]],['spot_sports',[99]]]);
});
test('targeted spot read waits out a newer full catalogue writer and cannot be overwritten by its stale result',async()=>{
 const h=harness([tokyoNext]);h.setGeo([tokyo],[link]);h.setTab('home');h.holdGeo();const pending=h.poll();await waitGeo(h);
 const finish=h.holdFull();h.releaseGeo();await new Promise(setImmediate);assert.deepEqual(h.rows(),[]);
 finish([{id:1,country:'Italy',region:'Apulia',timezone:'Europe/Rome'}],[{spot_id:1,sport_id:1}]);await pending;
 assert.deepEqual(h.geo()[0].map(s=>s.id),[1,99]);assert.deepEqual(h.rows(),[tokyoNext]);
});
test('account change discards delayed spot data as well as the session rows',async()=>{
 const h=harness([tokyoNext]);h.setGeo([tokyo],[link]);h.holdGeo();const pending=h.poll();await waitGeo(h);h.invalidate();h.releaseGeo();await pending;
 assert.deepEqual(h.geo(),[[],[]]);assert.deepEqual(h.rows(),[]);assert.equal(h.geoPatches(),0);
});

test('known session spot with missing sport association uses the same geographic repair',async()=>{
 const h=harness([mk('new-sport',1,'2026-12-18T10:00:00Z',3)]);
 const sameSpot={id:1,country:'Italy',region:'Apulia',timezone:'Europe/Rome'},link={spot_id:1,sport_id:3};
 h.setGeo([sameSpot],[link]);await h.poll();assert.deepEqual(h.geoLog,[['spots',[1]],['spot_sports',[1]]]);assert.ok(h.geo()[1].some(a=>a.spot_id===1&&a.sport_id===3));assert.deepEqual(h.active(),['new-sport']);
});
