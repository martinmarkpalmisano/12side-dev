// Regression tests of the real targeted notification loader, using delayed mock database reads.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
function line(a){const l=source.split('\n').find(x=>x.startsWith(a));assert.ok(l,a);return l}
const code=[between('// Activity rows depend','let postCatalogueRequest='),line('const POST_FIELDS='),line('function invalidateNotificationPost()'),between('// A notification is a direct link','async function markNotifications'),between('async function openNotification(id){','setInterval('),between('async function sync(initial=null){','async function resumeSession()')].join('\n');
const clone=x=>JSON.parse(JSON.stringify(x));
const post=(id,extra={})=>({id,created_at:'2026-12-16T11:00:00Z',photo_url:null,comments:[],likes:[],...extra});
function harness(initial=[]){
 return new Function('initial','clone',`
 let user={id:'u'},epoch=1,tab='notifications',posts=clone(initial),notificationPost=null,notificationPostState='idle',notificationPostToken=0,notificationPostRequest=null,notificationSessionToken=0,refreshPromise=null,postCatalogueRequest=null,spots=[],spotSports=[],notice='';
 let geoReads=[],geoSpots=[],geoSports=[];
 let inbox=[{id:'n1',post_id:'p1',kind:'comment'},{id:'n2',post_id:'p2',kind:'like'},{id:'n3',session_id:'s1',kind:'session_join'}],reads=[],views=[],marked=[],signed=[],hints=0,fullReads=0,sessionReads=0,fullRelease=null,holdFull=false,fullRows=[],ensureCount=0;
 const status={innerHTML:''},feed={children:[]},comments={hidden:true},document={getElementById:id=>id==='notification-post-feed'?feed:id==='notification-post-status'?status:id.startsWith('comments-')?comments:null};
 const main={set innerHTML(value){feed.children=[];status.innerHTML='';comments.hidden=true},get innerHTML(){return ''}};
 const window={scrollTo(){}},console={warn(){}},diagnostic=()=>{},msg=e=>e.message,expired=e=>e.code==='PGRST301',checked=r=>{if(r.error)throw r.error;return r.data},bounded=fn=>Promise.resolve().then(fn);
 const db={from(table){let fields,id;const q={select(v){fields=v;return q},eq(k,v){if(k!=='id')throw Error('not id lookup');id=v;return q},
  in(k,ids){
   geoReads.push([table,ids]);
   const rows=(table==='spots'?geoSpots:geoSports).filter(x=>ids.includes(x[k]));
   return {order(){return this},range:(a,b)=>Promise.resolve({data:rows.slice(a,b+1),count:rows.length})};
  },maybeSingle(){return new Promise(resolve=>reads.push({table,fields,id,resolve}))}};return q}};
 function mapActivityItemHTML(e){return e.key}
 function primeActivityNodes(container,items){container.children=items.map(x=>({item:x.item}))}
 function reconcileActivityGroups(groups){for(const [container,entries] of groups){container.children=entries.map(e=>({item:e.item}));views.push({ids:entries.map(e=>e.item.id),comments:entries[0]?.item.comments.length,state:notificationPostState})}}
 function render(){if(tab==='notification-post')renderNotificationPost()}
 function updateRegionActivityHints(){hints++}
 function patchCatalogueView(){}
 function refreshActivityView(){if(tab==='notification-post')patchNotificationPostView()}
 async function refreshPostPhoto(p,valid,e){if(valid())signed.push(p.id)}
 function markNotifications(id){marked.push(id);return new Promise(()=>{})}
 async function loadNotificationSession(){sessionReads++}
 async function ensureSession(){ensureCount++;return !!user}
 async function returnToLogin(){user=null;epoch++}
 async function refresh(){fullReads++;if(holdFull){await new Promise(resolve=>fullRelease=resolve)}posts=clone(fullRows);refreshActivityView()}
 ${code}
 return {geoReads,geo:()=>[spots,spotSports],setGeo:(sp,ss)=>{geoSpots=sp;geoSports=ss},open:openNotification,retry:loadNotificationPost,sync,reads,views,marked,signed,rows:()=>clone(posts),state:()=>notificationPostState,tab:()=>tab,hints:()=>hints,sessionReads:()=>sessionReads,fullReads:()=>fullReads,ensureCount:()=>ensureCount,holdFull:()=>holdFull=true,fullReady:()=>!!fullRelease,finishFull:rows=>{fullRows=rows;holdFull=false;fullRelease?.();fullRelease=null},goInbox:()=>{invalidateNotificationPost();notificationPost=null;tab='notifications'},newAccount:()=>{epoch++;user={id:'other'};invalidateNotificationPost();notificationPost=null;posts=[];tab='notifications'},reply:(i,row)=>reads[i].resolve({data:clone(row)}),fail:(i,code)=>{const error=Error('read failed');error.code=code;reads[i].resolve({error})},view:()=>({ids:feed.children.map(x=>x.item.id),status:status.innerHTML,commentsOpen:!comments.hidden})};
 `)(initial,clone)
}
async function until(fn){for(let i=0;i<100&&!fn();i++)await Promise.resolve();assert.ok(fn(),'operation did not reach expected point')}
test('cached post is refreshed by ID without waiting for unread receipt or a community refresh',async()=>{
 const h=harness([post('p1',{photo_url:'same.jpg',photo:'signed',photoExpiresAt:123}),post('p2')]);
 const pending=h.open('n1');await until(()=>h.reads.length===1);
 assert.equal(h.tab(),'notification-post');assert.equal(h.state(),'loading');assert.deepEqual(h.view().ids,['p1']);assert.equal(h.view().status,'');assert.ok(h.view().commentsOpen);assert.deepEqual(h.marked,['n1']);
 assert.equal(h.reads[0].table,'posts');assert.equal(h.reads[0].id,'p1');assert.match(h.reads[0].fields,/comments\(/);assert.match(h.reads[0].fields,/likes\(/);
 h.reply(0,post('p1',{photo_url:'same.jpg',comments:[{id:'c1'}],likes:[{user_id:'r'}]}));await pending;
 assert.equal(h.state(),'ready');assert.equal(h.rows()[0].comments.length,1);assert.equal(h.rows()[0].likes.length,1);assert.equal(h.rows()[0].photo,'signed');assert.equal(h.rows()[1].id,'p2');assert.equal(h.fullReads(),0);assert.ok(h.hints()>0);
});
test('uncached post loads just the referenced post, opens comments and joins the shared cache',async()=>{
 const h=harness([post('p2')]),pending=h.open('n1');await until(()=>h.reads.length===1);assert.match(h.view().status,/Loading post/);
 h.reply(0,post('p1',{created_at:'2026-12-16T12:00:00Z'}));await pending;assert.deepEqual(h.rows().map(p=>p.id),['p1','p2']);assert.ok(h.view().commentsOpen);assert.equal(h.fullReads(),0);
});
test('deleted or inaccessible target removes stale cache entry and displays unavailable',async()=>{
 const h=harness([post('p1'),post('p2')]),pending=h.open('n1');await until(()=>h.reads.length===1);h.reply(0,null);await pending;assert.equal(h.state(),'ready');assert.match(h.view().status,/no longer available/);assert.deepEqual(h.view().ids,[]);assert.deepEqual(h.rows().map(p=>p.id),['p2']);
});
test('network failure preserves cached post with retry; an absent cached post gets retry too',async()=>{
 for(const initial of [[post('p1')],[]]){
  const h=harness(initial),pending=h.open('n1');await until(()=>h.reads.length===1);h.fail(0);await pending;assert.equal(h.state(),'error');assert.match(h.view().status,/Retry/);assert.deepEqual(h.rows(),initial);assert.match(h.view().status,initial.length?/previously loaded/:/Could not load/);
  const retry=h.retry();await until(()=>h.reads.length===2);h.reply(1,post('p1',{comments:[{id:'fresh'}]}));await retry;assert.equal(h.state(),'ready');assert.equal(h.rows()[0].comments[0].id,'fresh');
 }
});
test('expired token renews and retries the target rather than reloading the community',async()=>{
 const h=harness(),pending=h.open('n1');await until(()=>h.reads.length===1);h.fail(0,'PGRST301');await until(()=>h.reads.length===2);assert.equal(h.ensureCount(),1);h.reply(1,post('p1'));await pending;assert.equal(h.state(),'ready');assert.equal(h.fullReads(),0);
});
test('late response cannot overwrite a different notification or a new account',async()=>{
 const h=harness([post('p1')]),old=h.open('n1');await until(()=>h.reads.length===1);h.goInbox();const recent=h.open('n2');await until(()=>h.reads.length===2);h.reply(1,post('p2'));await recent;h.reply(0,post('p1',{likes:[{user_id:'late'}]}));await old;assert.deepEqual(h.view().ids,['p2']);assert.equal(h.rows().find(p=>p.id==='p1').likes.length,0);
 h.goInbox();const pending=h.open('n1');await until(()=>h.reads.length===3);h.newAccount();h.reply(2,post('p1'));await pending;assert.deepEqual(h.rows(),[]);
});
test('full refresh already underway finishes before notification lookup',async()=>{
 const h=harness([post('p1')]);h.holdFull();const full=h.sync();await until(()=>h.fullReady());const pending=h.open('n1');await Promise.resolve();assert.equal(h.reads.length,0);
 h.finishFull([post('p1')]);await full;await until(()=>h.reads.length===1);h.reply(0,post('p1',{comments:[{id:'latest'}]}));await pending;assert.equal(h.rows()[0].comments[0].id,'latest');
});
test('full refresh invoked during targeted read waits without deadlock',async()=>{
 const h=harness([post('p1')]),pending=h.open('n1');await until(()=>h.reads.length===1);h.holdFull();const full=h.sync();await Promise.resolve();assert.equal(h.fullReads(),0);
 h.reply(0,post('p1',{comments:[{id:'first'}]}));await pending;await until(()=>h.fullReady());h.finishFull([post('p1',{comments:[{id:'newer'}]})]);await full;assert.equal(h.rows()[0].comments[0].id,'newer');
});
test('session notification continues to use the existing session loader',async()=>{
 const h=harness();await h.open('n3');assert.equal(h.tab(),'notification-session');assert.equal(h.sessionReads(),1);assert.equal(h.reads.length,0);
});
test('notification repairs uncached geographic references before merging the post, without a full refresh',async()=>{
 const h=harness(),spot={id:99,timezone:'Asia/Tokyo'},link={spot_id:99,sport_id:1};
 h.setGeo([spot],[]);let pending=h.open('n1');await until(()=>h.reads.length===1);h.reply(0,post('p1',{spot_id:99,sport_id:1}));await pending;
 assert.equal(h.state(),'error');assert.deepEqual(h.rows(),[]);assert.deepEqual(h.geo(),[[],[]]);
 h.setGeo([spot],[link]);pending=h.retry();await until(()=>h.reads.length===2);h.reply(1,post('p1',{spot_id:99,sport_id:1}));await pending;
 assert.equal(h.state(),'ready');assert.deepEqual(h.geo(),[[spot],[link]]);assert.equal(h.rows()[0].spot_id,99);assert.equal(h.fullReads(),0);
});
