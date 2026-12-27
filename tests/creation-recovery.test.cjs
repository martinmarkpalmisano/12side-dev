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

// Text retries use an immutable operation ID on migrated databases. These
// doubles emulate delayed visibility, a unique index and an older schema.
const lost={status:0,error:{message:'Offline'}},missing={
 status:400,error:{code:'PGRST204',message:"Could not find the 'client_request_id' column in the schema cache"}
};
function textFixture(table){
 const h=fixture(),isPost=table==='posts',writes=[],reads=[],rows=[];
 const state={reply:null,lookup:null,commit:true,field:null};
 h.run("tab='"+(isPost?'create':'home')+"';composeRegion='Worldwide';composeReturnTab='home';posts=[{id:'p',comments:[],likes:[]}]");
 const original=h.ctx.document.getElementById;
 h.ctx.document.getElementById=id=>id==='comments-p'?{querySelector:()=>state.field}:original(id);
 function fresh(text='Good wind'){
  if(isPost)return h.form('post',{...draft,text,photo:null});
  const form=h.form('',{comment:text});
  form.f.dataset.comment='p';form.f.elements={comment:state.field={value:text}};
  return form;
 }
 h.backend.from=name=>{
  assert.equal(name,table);
  const filters={};
  return {
   async insert(values){
    const row=structuredClone(values);writes.push(row);
    if(state.commit){
     if(row.client_request_id&&rows.some(r=>r.client_request_id===row.client_request_id&&r.user_id===row.user_id)){
      return {status:409,error:{code:'23505',message:'Duplicate request'}};
     }
     rows.push({...row,id:'row'+rows.length});
    }
    if(typeof state.reply==='function')return state.reply(row);
    return state.reply||{error:null,status:201};
   },
   select(fields){assert.equal(fields,'id');return this},
   eq(k,v){filters[k]=v;return this},
   async maybeSingle(){
    reads.push(filters);
    if(typeof state.lookup==='function')return state.lookup(filters);
    return state.lookup||{data:rows.find(row=>Object.entries(filters).every(([k,v])=>row[k]===v))||null};
   }
  };
 };
 return {...h,...fresh(),fresh,rows,writes,reads,state};
}
for(const table of ['posts','comments']){
 test(table+' lost response is confirmed using only the author and request ID',async()=>{
  const h=textFixture(table);h.state.reply=lost;
  await h.submit();
  assert.equal(h.rows.length,1);assert.equal(h.writes.length,1);
  assert.deepEqual(h.reads,[{user_id:'me',client_request_id:h.writes[0].client_request_id}]);
  assert.ok(h.reads[0].client_request_id);
  assert.equal(h.ctx.events.length,1);assert.deepEqual(h.alerts,[]);
  if(table==='comments')assert.equal(h.state.field.value,'');
  else assert.equal(h.run('tab'),'home');
 });
 test(table+' no replay during failed lookups, including after a form replacement',async()=>{
  const h=textFixture(table);h.state.reply=lost;h.state.lookup=lost;
  await h.submit();await h.fresh().submit();
  assert.equal(h.writes.length,1);assert.equal(h.rows.length,1);assert.equal(h.ctx.events.length,0);
  h.state.lookup=null;await h.fresh().submit();
  assert.equal(h.reads.length,3);assert.equal(h.writes.length,1);
  assert.equal(h.ctx.events.length,1);assert.equal(h.run('pendingTextWrites.size'),0);
 });
 test(table+' a missing write retries with the original ID, the next intentional submission gets a fresh ID',async()=>{
  const h=textFixture(table);h.state.commit=false;h.state.reply=lost;
  await h.submit();assert.equal(h.rows.length,0);
  h.state.commit=true;h.state.reply=null;await h.submit();
  assert.equal(h.rows.length,1);assert.equal(h.writes[0].client_request_id,h.writes[1].client_request_id);
  h.run("composeRegion='Worldwide'");
  await h.fresh().submit();
  assert.equal(h.rows.length,2);assert.notEqual(h.rows[0].client_request_id,h.rows[1].client_request_id);
 });
 test(table+' a late first commit wins the race against an explicit retry',async()=>{
  const h=textFixture(table);h.state.reply=lost;
  h.state.lookup=()=>h.reads.length<=2?{data:null}:{data:h.rows[0]};
  await h.submit();assert.equal(h.ctx.events.length,0);
  await h.submit();assert.equal(h.writes.length,2);assert.equal(h.reads.length,3);
  assert.equal(h.rows.length,1);assert.equal(h.ctx.events.length,1);
  assert.equal(h.writes[0].client_request_id,h.writes[1].client_request_id);
 });
 test(table+' legacy schema only retries a clear missing-column rejection and never blindly resends an ambiguous write',async()=>{
  const h=textFixture(table);h.state.commit=false;
  h.state.reply=values=>{
   if(values.client_request_id)return missing;
   h.rows.push(values);return lost;
  };
  await h.submit();
  assert.equal(h.writes.length,2);assert.equal(h.rows.length,1);assert.equal(h.reads.length,0);
  assert.ok(!('client_request_id' in h.rows[0]));assert.match(h.alerts[0],/could not confirm/);
  h.ctx.confirm=()=>false;await h.submit();await h.fresh().submit();
  assert.equal(h.writes.length,2);assert.equal(h.run('pendingTextWrites.size'),1);
  h.ctx.confirm=()=>true;await h.submit();
  assert.equal(h.writes.length,2);assert.equal(h.run('pendingTextWrites.size'),0);
  h.state.reply=null;h.state.commit=true;await h.submit();
  assert.equal(h.writes.length,3);assert.ok(!('client_request_id' in h.writes[2]));
 });
 test(table+' cannot downgrade a previously uncertain request into an unkeyed write',async()=>{
  const h=textFixture(table);h.state.commit=false;h.state.reply=lost;h.state.lookup=lost;
  await h.submit();h.state.lookup={status:400,error:{code:'42703',message:'Unknown client_request_id'}};
  await h.submit();assert.equal(h.writes.length,1);assert.match(h.alerts.at(-1),/before starting another/);
  h.ctx.confirm=()=>false;await h.submit();assert.equal(h.writes.length,1);
 });
 test(table+' rejection for another column is not retried',async()=>{
  const h=textFixture(table);h.state.commit=false;
  h.state.reply={status:400,error:{code:'PGRST204',message:'Unknown column content'}};
  await h.submit();assert.deepEqual(h.alerts,['Unknown column content']);
  assert.equal(h.writes.length,1);assert.equal(h.reads.length,0);assert.equal(h.run('pendingTextWrites.size'),0);
 });
 test(table+' old checks cannot change the active account or its drafts',async()=>{
  const h=textFixture(table),gate=deferred();h.state.reply=lost;h.state.lookup=gate.promise;
  const sending=h.submit();await tick();assert.equal(h.reads.length,1);
  h.run("epoch++;user={id:'someone-else'};tab='map'");
  gate.resolve({data:null});await sending;
  assert.equal(h.run('tab'),'map');assert.equal(h.run('pendingTextWrites.size'),0);
  assert.deepEqual(h.alerts,[]);assert.equal(h.ctx.events.length,0);
 });
}
test('a different draft is independent of an unconfirmed send',async()=>{
 const h=textFixture('comments');h.state.reply=lost;h.state.lookup=lost;
 await h.submit();h.state.reply=null;await h.fresh('Next message').submit();
 assert.notEqual(h.writes[0].client_request_id,h.writes[1].client_request_id);
 assert.equal(h.rows[1].content,'Next message');assert.equal(h.run('pendingTextWrites.size'),1);
});
for(const replace of [false,true])test('comment draft typed before the reply survives '+(replace?'a replaced input':'on the original input'),async()=>{
 const h=textFixture('comments'),gate=deferred();h.state.reply=gate.promise;
 const send=h.submit();await tick();
 if(replace)h.state.field={value:'Good wind'};
 h.state.field.value='Good wind ';
 gate.resolve({status:201,error:null});await send;
 assert.equal(h.rows[0].content,'Good wind');assert.equal(h.state.field.value,'Good wind ');
 assert.equal(h.ctx.events.length,1);
});
test('a draft typed during post-write sync is restored if the profile replaces the form',async()=>{
 const h=textFixture('comments'),gate=deferred();h.ctx.gate=gate.promise;
 h.run('syncAfterMutation=()=>gate');
 const send=h.submit();await tick();assert.equal(h.state.field.value,'');
 h.state.field.value='Next draft';h.state.field={value:''};
 gate.resolve(true);await send;assert.equal(h.state.field.value,'Next draft');
});

function membership(action,tab='sessions'){
 const h=fixture(),id='s1';
 const state={writes:0,reads:0,detailReads:0,reject:false,delay:null,read:{error:{message:'Offline'}},direct:{error:{message:'Offline'}}};
 const row={id,spot_id:1,sport_id:1,description:'Friday wind',organizer_id:action==='cancel'?'me':'host',
  starts_at:'2026-12-28T15:00:00Z',created_at:'2026-12-27T09:00:00Z',members:[{user_id:'other'}]};
 if(action==='leave')row.members.push({user_id:'me'});
 h.ctx.initial=structuredClone(row);h.ctx.view=tab;
 h.run("sessions=[initial];tab=view;refreshInbox=async()=>true;if(view==='shared-session'){sharedSessionId='s1';sharedSessionState='ready'}if(view==='notification-session'){notificationSessionId='s1';notificationSessionState='ready'}render()");
 const ack=async()=>{
  state.writes++;
  if(state.delay)await state.delay;
  if(state.reject)return {status:403,error:{message:'Operation rejected'}};
  if(action==='join')row.members.push({user_id:'me'});
  if(action==='leave')row.members=row.members.filter(m=>m.user_id!=='me');
  return {status:action==='join'?201:204,error:null};
 };
 h.backend.from=table=>{
  assert.ok(['sessions','session_participants'].includes(table));
  const filters={};
  return {
   select(){return this},eq(k,v){filters[k]=v;return this},gte(){return this},order(){return this},
   async range(){state.reads++;return state.read||{data:action==='cancel'?[]:[structuredClone(row)]}},
   async maybeSingle(){state.detailReads++;return state.direct},
   insert(payload){
    assert.equal(table,'session_participants');assert.equal(payload.user_id,'me');assert.equal(payload.session_id,id);
    return ack();
   },
   delete(){return this},
   then(resolve,reject){
    if(action==='cancel')assert.deepEqual(filters,{organizer_id:'me',id});
    else assert.deepEqual(filters,{session_id:id,user_id:'me'});
    return ack().then(resolve,reject);
   }
  };
 };
 const button={type:'button',dataset:{[{join:'sessionJoin',leave:'sessionLeave',cancel:'sessionCancel'}[action]]:id},closest(){return null}};
 const send=()=>h.click(button);
 const members=()=>h.run("sessionById('s1')?.members.map(m=>m.user_id).sort().join(',')??'removed'");
 return {...h,send,members,state};
}
const expectedMembers={join:'me,other',leave:'other',cancel:'removed'};
for(const action of ['join','leave','cancel']){
 test(action+' patches the canonical row before reading and exposes a read-only recovery after failure',async()=>{
  const h=membership(action),gate=deferred();h.state.read=gate.promise;
  assert.match(h.main.innerHTML,new RegExp('data-session-'+action+'='));
  const sending=h.send();await tick();
  assert.equal(h.state.reads,1);assert.equal(h.members(),expectedMembers[action]);
  assert.doesNotMatch(h.main.innerHTML,new RegExp('data-session-'+action+'='));
  gate.resolve({error:{message:'Network failure'}});await sending;
  assert.match(h.run('notice'),/Refresh/);assert.equal(h.members(),expectedMembers[action]);
  assert.equal(h.run('sessionsState'),'ready');assert.deepEqual(h.alerts,[]);
  h.state.read=null;await h.run('loadSessions({history:false})');
  assert.equal(h.state.reads,2);assert.equal(h.state.writes,1);
  assert.equal(h.run('notice'),'');assert.equal(h.members(),expectedMembers[action]);
 });
 test(action+' rejected write keeps the session and its original action',async()=>{
  const h=membership(action),before=h.members();h.state.reject=true;
  await h.send();assert.equal(h.members(),before);assert.equal(h.state.reads,0);
  assert.deepEqual(h.alerts,['Operation rejected']);assert.equal(h.run('sessionSaveWarning'),'');
 });
}
test('an older poll cannot undo a confirmed join when the forced read fails',async()=>{
 const h=membership('join','map'),gate=deferred();h.state.read=gate.promise;
 const prior=h.run('refreshActiveSessions()');await tick();h.state.read={error:{message:'Offline'}};
 await h.send();assert.equal(h.members(),'me,other');assert.match(h.run('notice'),/joined/);
 gate.resolve({data:[h.ctx.initial]});await prior;assert.equal(h.members(),'me,other');
 assert.equal(h.state.writes,1);assert.equal(h.state.reads,2);
});
for(const tab of ['notification-session','shared-session']){
 test(tab+' ignores a stale direct lookup and keeps an acknowledged leave during read failures',async()=>{
  const h=membership('leave',tab),gate=deferred();h.state.direct=gate.promise;
  const prior=h.run("loadSessionDetail(sessionDetailInfo().kind,'s1',{background:true})");await tick();
  h.state.direct={error:{message:'Offline'}};
  const action=h.send();await tick();assert.equal(h.members(),'other');
  gate.resolve({data:h.ctx.initial});await Promise.all([prior,action]);
  assert.equal(h.members(),'other');assert.equal(h.state.writes,1);
  assert.match(h.main.innerHTML,/data-session-join=/);assert.match(h.main.innerHTML,/Retry/);
 });
 test(tab+' removes the cancelled row even when the subsequent read fails',async()=>{
  const h=membership('cancel',tab);await h.send();
  assert.equal(h.members(),'removed');assert.match(h.main.innerHTML,/no longer available/);
  assert.doesNotMatch(h.main.innerHTML,/data-session-cancel/);assert.equal(h.state.writes,1);
 });
}
test('an acknowledgement after a sign-in change cannot mutate the next session catalogue',async()=>{
 const h=membership('join'),gate=deferred();h.state.delay=gate.promise;
 const action=h.send();await tick();assert.equal(h.state.writes,1);
 h.run("epoch++;user={id:'someone-else'};sessions=[]");gate.resolve();await action;
 assert.equal(h.state.reads,0);assert.equal(h.members(),'removed');assert.equal(h.run('notice'),'');
});
