// Exercise the application event handlers together. No Supabase connection or real files.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {setImmediate:tick}=require('node:timers/promises');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
const boot=source.lastIndexOf('(async()=>{nav.style.display');
assert.ok(boot>0,'Expected to isolate the Supabase bootstrap');
const app=new vm.Script(source.slice(0,boot),{filename:'community.js'});
const now=Date.parse('2026-12-27T11:00:00Z');
class Clock extends Date{static now(){return now}}
const auth={data:{session:{user:{id:'me'},expires_at:now/1000+3600}}};
const nextSession={sport:'1',spot:'1',when:'2026-12-28T14:00',description:'Meet at the beach'};
const draft={sport:'1',spot:'1',wind:'18',text:'Good wind',photo:{size:100}};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};
function fixture(){
 const handlers={},alerts=[],log=[];
 const element=()=>({
  dataset:{},style:{},hidden:false,disabled:false,innerHTML:'',value:'',
  classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelector(){return null},
  querySelectorAll(){return []},closest(){return null},insertAdjacentHTML(_,html){this.innerHTML=html+this.innerHTML}
 });
 const main=element(),nav=element(),area=element();
 const document={
  hidden:false,visibilityState:'visible',
  querySelector:s=>({'#main':main,nav,'#area':area}[s]||null),
  getElementById:id=>/^(support-|info-|account-deletion-)/.test(id)?element():null,
  addEventListener:(event,fn)=>{handlers[event]=fn}
 };
 const backend={
  auth:{getSession:async()=>auth},
  from(name){throw Error('Unexpected request to '+name)}
 };
 let counter=0;
 const ctx=vm.createContext({
  document,window:{addEventListener(){},scrollTo(){}},navigator:{language:'en'},location:{search:''},URLSearchParams,
  sessionStorage:{getItem(){return null},removeItem(){}},localStorage:{setItem(){}},
  console:{info(){},warn:(...args)=>log.push(args)},alert:v=>alerts.push(v),confirm:()=>true,
  setTimeout,clearTimeout,setInterval(){},Date:Clock,crypto:{randomUUID:()=>'image-'+(++counter)},
  FormData:class{constructor(f){this.values=f.values}get(k){return this.values[k]??null}},
  backend,events:[]
 });
 app.runInContext(ctx);
 const run=script=>vm.runInContext(script,ctx);
 run(`db=backend; user={id:'me'}; profile={id:'me',display_name:'Alice'}; epoch=1;
  spots=[{id:1,country:'Italy',region:'Puglia',name:'Apani',timezone:'Europe/Rome'}];
  sports=[{id:1,name:'Kitesurfing'}];spotSports=[{spot_id:1,sport_id:1}];
  sessionsState=sessionHistoryState=activityState='ready';
  photoBlob=async file=>file?.size?file:null;
  syncAfterMutation=async (e,id)=>events.push([e,id]);`);
 const click=b=>handlers.click({target:{closest:s=>s==='button'?b:null}});
 function form(id,values={}){
  const f={...element(),isConnected:true,id,values:{...values}};
  const submitter={...element(),type:'submit',form:f};
  const status=element(),restart={...element(),type:'button',form:f,dataset:{newPostDraft:'1'},hidden:true};
  const fields=Object.entries(f.values).map(([name,value])=>({name,value,disabled:false}));
  f.querySelector=s=>s==='[data-photo-status]'?status:s==='[data-new-post-draft]'?restart:submitter;
  f.querySelectorAll=()=>fields;
  const submit=async(keyboard=false)=>{
   let prevented=false;
   await handlers.submit({target:f,submitter:keyboard?null:submitter,preventDefault(){prevented=true}});
   assert.equal(prevented,true);
  };
  return {f,submitter,status,fields,restart,submit};
 }
 return {backend,ctx,run,click,form,main,alerts,log};
}

test('form-owned submit controls do not enter the global click action or touch authentication',async()=>{
 const h=fixture();let checks=0;
 h.backend.auth.getSession=async()=>{checks++;return auth};
 for(const id of ['post','profile','plan-session','region-preference','add-spot','account-deletion-form','']){
  const {submitter}=h.form(id);
  const pending=h.click(submitter);
  assert.equal(submitter.disabled,false);
  assert.equal(h.run('busy'),false);
  await pending;
 }
 assert.equal(checks,0);
});
for(const keyboard of [false,true])test((keyboard?'Enter':'Click')+' during slow authentication performs exactly one post insert',async()=>{
 const h=fixture(),gate=deferred(),writes=[];let checks=0;
 h.run("tab='create';composeRegion='Worldwide';composeReturnTab='home'");
 h.backend.auth.getSession=()=>{checks++;return gate.promise};
 h.backend.from=table=>({insert:async row=>{writes.push([table,row]);return {error:null}}});
 const f=h.form('post',{...draft,photo:null});
 if(!keyboard)await h.click(f.submitter);
 const pending=f.submit(keyboard);
 await tick();
 assert.equal(f.submitter.disabled,true);
 assert.equal(writes.length,0);
 await f.submit(keyboard);
 gate.resolve(auth);await pending;
 assert.equal(checks,1);assert.equal(writes.length,1);assert.equal(writes[0][0],'posts');
 assert.equal(h.run('tab'),'home');assert.equal(h.run('busy'),false);assert.deepEqual(h.alerts,[]);
});

function planner(fromMap=false){
 const h=fixture(),rows=[],state={writes:0,reads:0};
 h.run("tab='plan-session';planFromMap="+fromMap+";render()");
 const f=h.form('plan-session',nextSession);
 h.backend.from=table=>{
  assert.equal(table,'sessions');
  let recent=true;
  const q={
   insert(values){
    state.writes++;
    return {select:async fields=>{
     assert.equal(fields,'id,created_at');
     if(state.writeResult)return state.writeResult;
     const receipt={id:'s1',created_at:new Date(now).toISOString()};
     rows.push({...values,...receipt,organizer:{display_name:'Alice'},members:[]});
     return {data:[receipt],error:null};
    }};
   },
   select(){return this},gte(){return this},lt(){recent=false;return this},order(){return this},
   async range(){
    if(!recent)return {data:[]};
    state.reads++;
    if(state.readResult)return state.readResult;
    return {data:structuredClone(rows)};
   }
  };
  return q;
 };
 return {...h,...f,rows,state};
}
for(const map of [false,true])test('confirmed session closes '+(map?'Map':'Sessions')+' planner before delayed refresh and survives read failure',async()=>{
 const h=planner(map),read=deferred();
 h.state.readResult=read.promise;
 const submitting=h.submit();
 await tick();
 assert.equal(h.state.reads,1);
 assert.equal(h.run('tab'),map?'map':'sessions');
 assert.doesNotMatch(h.main.innerHTML,/id="plan-session"/);
 assert.equal(h.run("sessionById('s1').description"),nextSession.description);
 if(!map){
  assert.equal(h.run('sessionScope'),'mine');
  assert.match(h.main.innerHTML,/Meet at the beach/);
 }
 read.resolve({error:{message:'Offline'}});await submitting;
 assert.match(h.run('notice'),/Session saved at Apani.*Refresh/);
 assert.equal(h.run('sessions.length'),1);
 await h.submit();
 assert.equal(h.state.writes,1);
 h.state.readResult=null;
 await h.run('loadSessions({force:true})');
 assert.equal(h.state.reads,2);assert.equal(h.state.writes,1);
 assert.equal(h.run('notice'),'');assert.equal(h.run('sessions.length'),1);
 assert.deepEqual(h.alerts,[]);
});
test('rejected session keeps the planner editable',async()=>{
 const h=planner();
 h.state.writeResult={status:400,error:{code:'23514',message:'Invalid time'}};
 await h.submit();
 assert.equal(h.run('tab'),'plan-session');assert.equal(h.state.reads,0);
 assert.equal(h.submitter.disabled,false);assert.deepEqual(h.alerts,['Invalid time']);
});
test('an uncertain insert directs the rider to My sessions without claiming success or replaying the old form',async()=>{
 const h=planner(true);
 h.state.writeResult={status:0,error:{message:'Lost reply'}};
 await h.submit();await h.submit();
 assert.equal(h.run('tab'),'sessions');assert.equal(h.run('sessionScope'),'mine');
 assert.equal(h.state.writes,1);assert.equal(h.state.reads,1);
 assert.match(h.run('notice'),/could not confirm/);assert.equal(h.run('sessions.length'),0);
});
test('a late session acknowledgement cannot switch accounts or update their session list',async()=>{
 const h=planner(),write=deferred();h.state.writeResult=write.promise;
 const saving=h.submit();await tick();
 h.run("epoch++;user={id:'someone-else'};tab='home'");
 write.resolve({data:[{id:'s',created_at:new Date(now).toISOString()}]});await saving;
 assert.equal(h.run('tab'),'home');assert.equal(h.run('sessions.length'),0);assert.equal(h.state.reads,0);
});

function composer(){
 const h=fixture(),f=h.form('post',draft);
 h.run("tab='create';composeRegion='Worldwide';composeReturnTab='home'");
 const uploads=[],removals=[],inserts=[],queries=[];
 const state={reply:{status:0,error:{message:'Lost reply'}},read:{data:{id:'posted'}}};
 h.backend.storage={from:bucket=>{
  assert.equal(bucket,'post-images');
  return {
   upload:async path=>{uploads.push(path);return {data:{path}}},
   remove:async paths=>{removals.push(...paths);return {data:[]}}
  };
 }};
 h.backend.from=table=>{
  assert.equal(table,'posts');
  const matches={};
  return {
   insert:async row=>{
    inserts.push(row);
    if(state.reply instanceof Error)throw state.reply;
    return state.reply;
   },
   select(fields){assert.equal(fields,'id');return this},
   eq(k,v){matches[k]=v;return this},
   async maybeSingle(){queries.push(matches);return state.read}
  };
 };
 return {...h,...f,state,uploads,removals,inserts,queries};
}
test('confirmed photo post needs one upload, one insert and no confirmation read',async()=>{
 const h=composer();h.state.reply={status:201,error:null};
 await h.submit();
 assert.equal(h.inserts.length,1);assert.deepEqual(h.uploads,['me/image-1.jpg']);
 assert.equal(h.queries.length,0);assert.equal(h.removals.length,0);
 assert.equal(h.run('tab'),'home');assert.equal(h.ctx.events.length,1);
});
for(const [failure,reply] of [
 ['lost acknowledgement',{status:0,error:{message:'Network error'}}],
 ['gateway error',{status:502,error:{message:'Bad gateway'}}],
 ['thrown fetch failure',new TypeError('Connection lost')]
])test(failure+' checks the exact owner and image and recovers the committed post',async()=>{
 const h=composer();h.state.reply=reply;
 await h.submit();
 assert.deepEqual(h.queries,[{user_id:'me',photo_url:'me/image-1.jpg'}]);
 assert.equal(h.inserts[0].photo_url,h.uploads[0]);
 assert.equal(h.inserts.length,1);assert.equal(h.removals.length,0);
 assert.equal(h.run('tab'),'home');assert.equal(h.ctx.events.length,1);
 assert.deepEqual(h.alerts,[]);
});
test('failed and empty lookups retain the draft and the same photo, then a late commit is found',async()=>{
 const h=composer();
 h.state.read={error:{message:'Offline'}};
 await h.submit();
 assert.equal(h.run('tab'),'create');assert.equal(h.submitter.textContent,'Check publication');
 assert.equal(h.submitter.disabled,false);assert.equal(h.restart.hidden,true);
 assert.match(h.status.textContent,/kept/);assert.ok(h.fields.every(x=>x.disabled));
 h.state.read={data:null};await h.submit(true);
 assert.equal(h.restart.hidden,false);assert.match(h.status.textContent,/No matching post/);
 assert.equal(h.ctx.events.length,0);
 h.state.read={data:{id:'posted'}};await h.submit();
 assert.equal(h.inserts.length,1);assert.equal(h.uploads.length,1);assert.equal(h.queries.length,3);
 assert.deepEqual(h.removals,[]);assert.equal(h.run('tab'),'home');assert.equal(h.ctx.events.length,1);
});
test('only an explicit new draft after an empty read unlocks the fields and permits a fresh upload',async()=>{
 const h=composer();h.state.read={data:null};
 await h.submit();
 h.ctx.confirm=()=>false;await h.click(h.restart);
 assert.ok(h.fields.every(x=>x.disabled));assert.equal(h.inserts.length,1);
 h.ctx.confirm=()=>true;await h.click(h.restart);
 assert.ok(h.fields.every(x=>!x.disabled));assert.equal(h.submitter.textContent,'Publish');
 assert.equal(h.restart.hidden,true);assert.equal(h.status.hidden,true);
 assert.equal(h.inserts.length,1);assert.deepEqual(h.removals,[]);
 h.state.reply={status:201,error:null};await h.submit();
 assert.deepEqual(h.uploads,['me/image-1.jpg','me/image-2.jpg']);assert.equal(h.inserts.length,2);
});
test('an explicit database rejection removes only the unused image and leaves Publish available',async()=>{
 const h=composer();
 h.state.reply={status:400,error:{code:'23514',message:'Post rejected'}};
 await h.submit();
 assert.deepEqual(h.removals,['me/image-1.jpg']);assert.equal(h.queries.length,0);
 assert.equal(h.run('tab'),'create');assert.equal(h.submitter.disabled,false);
 assert.deepEqual(h.alerts,['Post rejected']);
});
test('a late photo check cannot update another account or delete an image',async()=>{
 const h=composer(),gate=deferred();
 h.state.read=gate.promise;
 const checking=h.submit();await tick();
 assert.equal(h.queries.length,1);
 h.run("epoch++;user={id:'someone-else'};tab='map'");
 gate.resolve({data:{id:'posted'}});await checking;
 assert.equal(h.run('tab'),'map');assert.equal(h.ctx.events.length,0);assert.deepEqual(h.removals,[]);
});
