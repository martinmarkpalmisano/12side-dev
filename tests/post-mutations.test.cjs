// Test the real refresh coordinator and event handlers against a DB snapshot captured
// before an acknowledged write, with deferred responses and no external network calls.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const refreshCode=between('// Activity rows depend','let postCatalogueRequest=')+between('async function refresh(){','const filtered=');
const syncCode=between('async function sync(initial=null){','async function resumeSession()');
const submitCode=between("document.addEventListener('submit',async e=>{const f=e.target;","document.addEventListener('click',async e=>{const b=e.target.closest('button');");
const clickCode=between("document.addEventListener('click',async e=>{const b=e.target.closest('button');","(async()=>{nav.style.display");
const relevanceCode=between('const dayFormats=new Map();','function fallbackRegion()');
const clone=x=>JSON.parse(JSON.stringify(x));
const oldPost={id:'p',user_id:'u',spot_id:1,sport_id:1,content:'Yesterday',created_at:'2026-12-16T10:00:00Z',likes:[],comments:[],photo_url:null};
const now=Date.parse('2026-12-17T10:00:00Z');
function harness(options={}){
 return new Function('options','initial','clone','now',`
 let user={id:'u'},epoch=1,profile={id:'u',display_name:'Rider'},spots=[{id:1,country:'Italy',region:'Apulia',timezone:'Europe/Rome'}],sports=[{id:1}],spotSports=[{spot_id:1,sport_id:1}],posts=[clone(initial)],refreshPromise=null,notificationPostRequest=null,postCatalogueRequest=null,starting=false,activityWriteGeneration=0,activityState='ready',activityReloadFailed=false,tab='home',notice='',busy=false,mode='login',defaultRegion='Worldwide',regionPreferenceNeedsChoice=false,qualifiedPreferenceReady=true,preferencesReady=true,pendingShare=null,region='Worldwide',localCenter=null,filter='',selected=null,composeRegion='Worldwide',composeSport='1',composeSpot=null,composeReturnTab='home',profileSettings=false;
 let stored=[clone(initial)],storedProfile=clone(profile),reads=0,writes=0,clickHandler,submitHandler,alerts=[],visible=[],notices=[],renderCount=0,hold=new Set(options.hold||[1]),pending=new Map(),fail=new Set(options.fail||[]);
 if(options.liked){stored[0].likes=[{user_id:'u'}];posts=clone(stored)}
 const document={querySelector(){return null},getElementById(){return null},addEventListener(type,fn){if(type==='click')clickHandler=fn;else if(type==='submit')submitHandler=fn}};
 const FormData=class{constructor(f){this.values=f.values}get(k){return this.values[k]??null}};
 const window={scrollTo(){}};
 const confirm=()=>true;
 const db={from(table){
  let action=null;
  const data=()=>({profiles:storedProfile,spots,sports,spot_sports:spotSports}[table]);
  const q={select:()=>q,eq:()=>q,maybeSingle:()=>Promise.resolve({data:clone(data())}),order:()=>q,range:(a,b)=>Promise.resolve({data:clone(data().slice(a,b+1)),count:data().length}),then:resolve=>resolve({data:action?action():clone(data())}),
   insert:async row=>{writes++;if(table==='likes')stored[0].likes.push({user_id:row.user_id});else if(table==='comments')stored[0].comments.push({id:'c',user_id:row.user_id,created_at:new Date(now).toISOString(),content:row.content});else if(table==='posts')stored.unshift({...row,id:'new',created_at:new Date(now).toISOString(),likes:[],comments:[]});else throw Error('unexpected insert '+table);return {data:null}},
   delete:()=>{action=()=>{writes++;if(table==='posts')stored=stored.filter(p=>p.id!=='p');else if(table==='likes')stored[0].likes=[];else throw Error('unexpected delete '+table);return null};return q},
   update:changes=>{action=()=>{writes++;storedProfile={...storedProfile,...changes};return null};return q}
  };return q;
 }};
 function fetchAllPosts(){
  const n=++reads,snapshot=clone(stored);
  if(hold.has(n))return new Promise((resolve,reject)=>pending.set(n,{resolve:()=>{pending.delete(n);resolve(snapshot)},reject:()=>{pending.delete(n);reject(Error('offline'))}}));
  if(fail.has(n))return Promise.reject(Error('offline'));
  return Promise.resolve(snapshot);
 }
 const checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>Promise.resolve().then(task),ensureSession=async()=>!!user,expired=()=>false,msg=e=>e.message,diagnostic=()=>{},fetchRegionPreference=async()=>({ok:true,qualified:true,data:{}}),readRegionPreference=()=>({key:'Worldwide',needsChoice:false}),catalogueSignature=JSON.stringify,loadSessions=()=>{},refreshActiveSessions=()=>{},refreshPostPhoto=async()=>{},patchActivityStatus=()=>{},patchActivityNotice=()=>notices.push(notice),refreshActivityView=()=>visible.push(clone(posts)),alert=v=>alerts.push(v),console={warn(){}},render=()=>renderCount++,spotRegionKey=()=> 'geo:italy:apulia',postLocationChoice=()=>1,photoBlob=async()=>null,zoneFor=s=>s?.timezone||'UTC';
 ${relevanceCode}
 ${refreshCode}
 ${syncCode}
 ${submitCode}
 ${clickCode}
 const click=key=>clickHandler({target:{closest:()=>({dataset:{[key]:'p'},id:'action',closest:()=>null})}});
 const submit=(id,dataset,values)=>submitHandler({preventDefault(){},target:{id,dataset,values,querySelector:()=>({disabled:false}),elements:{comment:{value:values.comment}}}});
 return {sync,waiting:n=>pending.has(n),release:n=>pending.get(n).resolve(),reject:n=>pending.get(n).reject(),like:()=>click('like'),remove:()=>click('delete'),comment:()=>submit('',{comment:'p'},{comment:'Conditions are good'}),publish:()=>{tab='create';return submit('post',{}, {sport:'1',spot:'1',text:'New report',wind:''})},saveProfile:()=>{tab='profile';return submit('profile',{},{name:'Updated',username:'updated',bio:''})},changeAccount:()=>{epoch++;user={id:'other'};profile={id:'other'};posts=[]},state:()=>({reads,writes,server:clone(stored),client:clone(posts),storedProfile:clone(storedProfile),profile:clone(profile),alerts,visible:clone(visible),notices,notice,activityReloadFailed,activityState,renderCount,relevance:posts.some(p=>postIsRelevant(p,now))})};
 `)(options,oldPost,clone,now)
}
async function until(fn){for(let i=0;i<100&&!fn();i++)await Promise.resolve();assert.ok(fn(),'operation did not reach expected point')}
async function withEarlierRead(h,action){
 const initial=h.sync();await until(()=>h.waiting(1));const mutation=action();await until(()=>h.state().writes===1);assert.equal(h.state().reads,1,'no concurrent full activity read');h.release(1);await Promise.all([initial,mutation]);return h.state();
}
test('ordinary concurrent refreshes still share a single request',async()=>{
 const h=harness(),a=h.sync();await until(()=>h.waiting(1));const b=h.sync();h.release(1);await Promise.all([a,b]);assert.equal(h.state().reads,1);
});
test('successful like is visible despite an earlier delayed snapshot, without reviving an old post',async()=>{
 const h=harness(),s=await withEarlierRead(h,h.like);assert.equal(s.reads,2);assert.equal(s.server[0].likes.length,1);assert.equal(s.client[0].likes.length,1);assert.equal(s.relevance,false);assert.equal(s.visible.length,1);assert.equal(s.visible[0][0].likes.length,1);assert.equal(s.renderCount,0);assert.deepEqual(s.alerts,[]);
});
test('removing a like also reads after the mutation',async()=>{
 const h=harness({liked:true}),s=await withEarlierRead(h,h.like);assert.equal(s.reads,2);assert.equal(s.client[0].likes.length,0);assert.deepEqual(s.client,s.server.map(p=>({...p,photo:'',photoExpiresAt:0})));
});
test('new comment revives an older post after an overlapping refresh',async()=>{
 const h=harness(),s=await withEarlierRead(h,h.comment);assert.equal(s.reads,2);assert.equal(s.client[0].comments.length,1);assert.equal(s.relevance,true);assert.equal(s.visible.length,1);assert.equal(s.renderCount,0);assert.deepEqual(s.alerts,[]);
});
test('successful post deletion cannot be overwritten by a pre-delete snapshot',async()=>{
 const h=harness(),s=await withEarlierRead(h,h.remove);assert.equal(s.reads,2);assert.deepEqual(s.client,[]);assert.deepEqual(s.visible,[[]]);assert.deepEqual(s.alerts,[]);
});
test('successful post publication is visible on the return to Beach',async()=>{
 const h=harness(),s=await withEarlierRead(h,h.publish);assert.equal(s.reads,2);assert.deepEqual(s.client.map(p=>p.id),['new','p']);assert.equal(s.relevance,true);assert.deepEqual(s.alerts,[]);assert.equal(s.renderCount,1);
});
test('profile update uses a new read rather than reusing a refresh started earlier',async()=>{
 const h=harness(),s=await withEarlierRead(h,h.saveProfile);assert.equal(s.reads,2);assert.equal(s.profile.display_name,'Updated');assert.deepEqual(s.alerts,[]);
});
test('a write without an overlapping refresh does not add a redundant request',async()=>{
 const h=harness({hold:[]});await h.like();assert.equal(h.state().reads,1);assert.equal(h.state().client[0].likes.length,1);
});
test('post-write read failure reports saved change, never retries the write, and a refresh recovers',async()=>{
 const h=harness({fail:[2]}),s=await withEarlierRead(h,h.comment);assert.equal(s.writes,1);assert.equal(s.server[0].comments.length,1);assert.equal(s.client[0].comments.length,0);assert.equal(s.activityReloadFailed,true);assert.match(s.notice,/change was saved/);assert.deepEqual(s.alerts,[]);
 await h.sync();assert.equal(h.state().client[0].comments.length,1);assert.equal(h.state().activityReloadFailed,false);assert.equal(h.state().notice,'');assert.equal(h.state().writes,1);
});
test('failure of the obsolete read does not stop the fresh post-write read',async()=>{
 const h=harness(),a=h.sync();await until(()=>h.waiting(1));const b=h.comment();await until(()=>h.state().writes===1);h.reject(1);await Promise.all([a,b]);assert.equal(h.state().reads,2);assert.equal(h.state().client[0].comments.length,1);assert.equal(h.state().notice,'');
});
test('late mutation refresh cannot restart for another account',async()=>{
 const h=harness(),a=h.sync();await until(()=>h.waiting(1));const b=h.comment();await until(()=>h.state().writes===1);h.changeAccount();h.release(1);await Promise.all([a,b]);assert.equal(h.state().reads,1);assert.deepEqual(h.state().client,[]);assert.deepEqual(h.state().alerts,[]);
});
