// Regression tests for the real frontend session coordinator. No network or rider data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'community.js'), 'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
function line(a){const s=source.split('\n').find(l=>l.startsWith(a));assert.ok(s,a);return s}
const code = [
 between('// One session catalogue.','function sessionSeenKey('),
 between('function sessionInRegion(','function markDisplayedSessionsSeen('),
 between('async function refreshActiveSessions(){','let inbox='),
 between('const zoneFor=','function fallbackRegion('),
 between('function localDayNumber(','function postTimestamp('),
 between('function regionsWithRelevantActivity(','function updateRegionActivityHints('),
 line('const regionSpots='),line('const filtered='),line('const dailyCount='),
 between('const activeSessionCount=','function mapActivityItemHTML('),
 between('// Query all potential local-day active sessions','function sessionCard(')
].join('\n');
const mk=(id,spot,starts,sport=1,members=[])=>({id,spot_id:spot,sport_id:sport,starts_at:starts,created_at:'2026-12-16T09:00:00Z',organizer_id:'other',members});
function harness(initial=[]){
 let now=Date.parse('2026-12-16T12:00:00Z');
 class Clock extends Date { static now(){return now} }
 const setup=new Function('Date','initial',`
 let user={id:'qa'},profile={},epoch=1,tab='map',region='Apulia',filter='',selected=null,activityState='ready',posts=[];
 const spots=[{id:1,region:'Apulia',timezone:'Europe/Rome'},{id:2,region:'Canary Islands',timezone:'Atlantic/Canary'}];
 const badge={hidden:true,textContent:''},nav={querySelector:()=>({querySelector:()=>badge,classList:{toggle(){}},setAttribute(){}})};
 const document={hidden:false},msg=e=>e.message,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>task();
 const console={warn(){}};
 let data=initial,hold=false,release=null,fail=false,log=[],updates=[],saved=0;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const db={from:()=>({select:()=>{let op,cut;const q={gte:(k,v)=>{op='recent';cut=v;return q},lt:(k,v)=>{op='history';cut=v;return q},order:()=>q,range:(a,b)=>{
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
 return {load:loadSessions,poll:refreshActiveSessions,view,updates,log,rows:()=>sessions,states:()=>[sessionsState,sessionHistoryState],setData:rows=>{data=rows},setFilter:x=>{filter=x},setRegion:x=>{region=x},hold:()=>{hold=true},release:()=>{if(!release)throw Error('No delayed request');release();release=null},fail:()=>{fail=true},setTab:x=>{tab=x},invalidate:()=>{epoch++;sessionsToken++;sessionRequest=null;sessions=[];sessionsState='idle';sessionHistoryState='idle';user={id:'other-user'}},markSeen:id=>{seenSessions.add(id);updateSessionBadge()},refreshBadge:updateSessionBadge};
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
 h.setRegion('Canary Islands');assert.equal(h.view().region,true);assert.deepEqual(h.view().feed,['canary']);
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
