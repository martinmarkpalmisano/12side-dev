// The shared-session and notification-session details must use the same canonical session catalogue.
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const code=[
 between('// Geographic identity is country-scoped','const regionSpots='),
 between('// One session catalogue.','function sessionSeenKey('),
 between('async function refreshActiveSessions(){','let inbox='),
 between('let sharedSessionId=','function applyShareTarget('),
 between('function renderNotificationSession(){','// A notification is a direct link'),
 between('// Activity rows depend','let postCatalogueRequest='),
 between('// Query all potential local-day active sessions','function sessionCard(')
].join('\n');
const now=Date.parse('2026-12-17T14:00:00Z');
class Clock extends Date{static now(){return now}}
const row=(id,starts_at='2026-12-17T15:00:00Z',members=[])=>({id,starts_at,spot_id:2,sport_id:1,organizer_id:'rider',members});
const member=user_id=>({user_id});
function harness(rows=[]){
 return new Function('Date','initial',`
 let user={id:'u'},profile={},epoch=1,tab='home',region='geo:italy:apulia',selected=null,localCenter=null,notificationSessionId=null,notificationSessionState='idle',notificationSessionToken=0;
 let spots=[{id:2,country:'Spain',region:'Canary Islands'}],spotSports=[{spot_id:2,sport_id:1}],refreshPromise=null,postCatalogueRequest=null,notificationPostRequest=null;
 let geoSpots=[],geoSports=[];function patchCatalogueView(){}
 let data=initial,log=[],holds=new Set(),pending=new Map(),failNext=new Set(),renders=0,patches=0,content=null;
 const clone=x=>JSON.parse(JSON.stringify(x));
 function answer(kind,payload){
  log.push(kind);
  if(failNext.delete(kind))return Promise.resolve({error:Error('offline')});
  if(holds.delete(kind))return new Promise(resolve=>pending.set(kind,()=>{pending.delete(kind);resolve({data:payload})}));
  return Promise.resolve({data:payload});
 }
 const db={from:table=>({select:()=>{
  if(table!=='sessions')return {in(key,ids){
   const rows=clone((table==='spots'?geoSpots:geoSports).filter(s=>ids.includes(s[key])));
   return {order(){return this},range:(a,b)=>answer(table,rows.slice(a,b+1))};
  }};
  let kind,cut,id;
  const q={eq:(k,v)=>{id=v;return q},maybeSingle:()=>answer('detail',clone(data.find(x=>x.id===id)||null)),
    gte:(k,v)=>{kind='recent';cut=v;return q},lt:(k,v)=>{kind='history';cut=v;return q},order:()=>q,
    range:(a,b)=>answer(kind,clone(data.filter(s=>kind==='recent'?Date.parse(s.starts_at)>=Date.parse(cut):Date.parse(s.starts_at)<Date.parse(cut)).slice(a,b+1)))};
  return q;
 }})};
 const document={hidden:false,getElementById:id=>id==='session-detail-content'?content:null};
 const main={set innerHTML(html){renders++;content={_detailHTML:null,_inner:html,set innerHTML(value){patches++;this._inner=value},get innerHTML(){return this._inner}}}};
 function render(){if(tab==='shared-session')renderSharedSession();else if(tab==='notification-session')renderNotificationSession()}
 function regionMenu(){}function updateSessionBadge(){}function updateRegionActivityHints(){}function refreshMapSessionActivity(){}function renderSessions(){}
 function activeSessions(){return sessions.filter(s=>Date.parse(s.starts_at)>=Date.now()-86400000)}
 function saveSeenSessions(){}const msg=e=>e.message,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>task(),expired=()=>false,console={warn(){}};
 function sessionCard(s){return 'SESSION '+s.id+' '+(spots.find(x=>x.id===s.spot_id)?.name||'')+' members:'+s.members.map(m=>m.user_id).join(',')}
 ${code}
 function open(kind,id){tab=kind==='shared'?'shared-session':'notification-session';return kind==='shared'?loadSharedSession(id):loadNotificationSession(id)}
 return {geo:()=>[spots,spotSports],setGeo:(sp,ss)=>{geoSpots=sp;geoSports=ss},open,poll:refreshActiveSessions,refresh:refreshSessionSnapshot,detail:(kind,id,options)=>loadSessionDetail(kind,id,options),rows:()=>sessions,view:()=>sessionDetailInfo(),html:()=>content?._detailHTML,log,counts:()=>({renders,patches}),region:()=>region,setData:x=>{data=x},hold:k=>holds.add(k),release:k=>{if(!pending.has(k))throw Error('request not pending: '+k);pending.get(k)()},waiting:k=>pending.has(k),fail:k=>failNext.add(k),setTab:x=>{tab=x},reset:()=>{epoch++;user={id:'new'};sessions=[];sessionRequest=null;sessionDetailRequest=null;sessionsToken++;sharedSessionToken++;notificationSessionToken++;sharedSessionState='idle';notificationSessionState='idle';sharedSessionId=null;notificationSessionId=null;tab='home'}};
 `)(Clock,rows);
}
async function waitFor(h,k){for(let i=0;i<30&&!h.waiting(k);i++)await Promise.resolve();assert.ok(h.waiting(k),k)}
for(const kind of ['shared','notification']){
 test(kind+' detail loads once by ID into the canonical catalogue',async()=>{
  const h=harness([row('s')]);await h.open(kind,'s');
  assert.deepEqual(h.log,['detail']);assert.equal(h.view().row,h.rows()[0]);assert.equal(h.view().state,'ready');assert.match(h.html(),/SESSION s/);
  if(kind==='shared')assert.equal(h.region(),'geo:spain:canary islands');
 });
 test(kind+' detail follows joins, leaves and cancellation through recent snapshots',async()=>{
  const h=harness([row('s')]);await h.open(kind,'s');
  h.setData([row('s',undefined,[member('A'),member('u')])]);await h.poll();assert.match(h.html(),/members:A,u/);assert.equal(h.view().row,h.rows()[0]);
  h.setData([row('s',undefined,[member('A')])]);await h.poll();assert.match(h.html(),/members:A$/);
  h.setData([]);await h.poll();assert.deepEqual(h.rows(),[]);assert.equal(h.view().row,null);assert.match(h.html(),/no longer available/);
  assert.deepEqual(h.log,['detail','recent','recent','recent']);
 });
 test(kind+' unchanged snapshot does not recreate or patch the detail',async()=>{
  const h=harness([row('s')]);await h.open(kind,'s');await h.poll();const before=h.counts();await h.poll();
  assert.deepEqual(h.counts(),before);assert.deepEqual(h.log,['detail','recent','recent']);
 });
 test(kind+' historical link remains readable; only older detail gets a targeted refresh',async()=>{
  const old=row('old','2026-12-01T10:00:00Z');const h=harness([old]);await h.open(kind,'old');
  h.setData([{...old,members:[member('A')]}]);await h.poll();assert.match(h.html(),/members:A/);
  h.setData([]);await h.poll();assert.match(h.html(),/no longer available/);assert.deepEqual(h.rows(),[]);
  assert.deepEqual(h.log,['detail','recent','detail','recent','detail']);
 });
}
test('a direct read failure retains the cached row and offers retry; successful retry removes confirmed cancellation',async()=>{
 const h=harness([row('s')]);await h.open('shared','s');h.setData([]);h.fail('detail');
 await h.detail('shared','s',{background:true,force:true});assert.equal(h.view().state,'error');assert.equal(h.view().row.id,'s');assert.match(h.html(),/Showing previously loaded information/);
 await h.open('shared','s');assert.equal(h.view().state,'ready');assert.match(h.html(),/no longer available/);
});
test('new range waits for older direct read and applies newer membership',async()=>{
 const h=harness([row('s')]);h.hold('detail');const opening=h.open('shared','s');await waitFor(h,'detail');
 h.setData([row('s',undefined,[member('A')])]);const poll=h.poll();assert.deepEqual(h.log,['detail']);
 h.release('detail');await Promise.all([opening,poll]);assert.deepEqual(h.log,['detail','recent']);assert.match(h.html(),/members:A/);
});
test('targeted read waits for older range; an old poll cannot resurrect a cancelled detail',async()=>{
 const h=harness([row('s')]);await h.open('shared','s');h.hold('recent');const poll=h.poll();await waitFor(h,'recent');
 h.setData([]);const read=h.detail('shared','s',{background:true,force:true});assert.deepEqual(h.log,['detail','recent']);
 h.release('recent');await Promise.all([poll,read]);assert.deepEqual(h.rows(),[]);assert.match(h.html(),/no longer available/);
});
test('switching notifications invalidates the delayed previous target',async()=>{
 const h=harness([row('a'),row('b')]);h.hold('detail');const first=h.open('notification','a');await waitFor(h,'detail');const second=h.open('notification','b');
 h.release('detail');await Promise.all([first,second]);assert.equal(h.view().id,'b');assert.match(h.html(),/SESSION b/);assert.deepEqual(h.rows().map(s=>s.id),['b']);
});
test('switching accounts discards a late targeted lookup',async()=>{
 const h=harness([row('s')]);h.hold('detail');const open=h.open('shared','s');await waitFor(h,'detail');h.reset();h.release('detail');await open;assert.deepEqual(h.rows(),[]);
});
test('direct-link sharing and session actions resolve the canonical row',()=>{
 assert.match(source,/const item=kind==='spot'\?spots\.find\(x=>String\(x\.id\)===id\):sessionById\(id\)/);
 assert.match(source,/const session=sessionById\(id\);/);
 assert.doesNotMatch(source,/\b(?:sharedSession|notificationSession)\s*=/);
 assert.match(source,/notificationSessionRetry&&tab==='notification-session'&&notificationSessionId/);
});
test('failed recent range preserves the open session with explicit retry and subsequent recovery',async()=>{
 const h=harness([row('s')]);await h.open('notification','s');await h.poll();h.setData([]);h.fail('recent');
 await h.poll();assert.equal(h.view().state,'error');assert.equal(h.view().row.id,'s');assert.match(h.html(),/Showing previously loaded information/);
 await h.poll();assert.match(h.html(),/no longer available/);assert.equal(h.view().row,null);assert.equal(h.view().state,'ready');
});
test('post-mutation detail read does not coalesce with an older targeted request',async()=>{
 const h=harness([row('s')]);await h.open('shared','s');h.hold('detail');
 const old=h.detail('shared','s',{background:true});await waitFor(h,'detail');h.setData([]);
 const fresh=h.detail('shared','s',{background:true,force:true});h.release('detail');
 await Promise.all([old,fresh]);assert.equal(h.view().row,null);assert.match(h.html(),/no longer available/);
});

for(const kind of ['shared','notification'])test(kind+' detail resolves missing spot, offers retry before publication on lookup failure',async()=>{
 const q={...row('newspot'),spot_id:99},spot={id:99,name:'Tokyo spot',country:'Japan',region:'Tokyo',timezone:'Asia/Tokyo'},h=harness([q]);
 h.setGeo([spot],[{spot_id:99,sport_id:1}]);h.fail('spots');await h.open(kind,q.id);
 assert.equal(h.view().state,'error');assert.equal(h.view().row,null);assert.doesNotMatch(h.html(),/SESSION newspot/);
 await h.open(kind,q.id);assert.equal(h.view().state,'ready');assert.match(h.html(),/Tokyo spot/);
 assert.equal(h.geo()[0].find(s=>s.id===99).timezone,'Asia/Tokyo');
 if(kind==='shared')assert.equal(h.region(),'geo:japan:tokyo');
});
