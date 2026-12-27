// Exercise the deployed handlers against local, deterministic data only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {setImmediate:tick}=require('node:timers/promises');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
const boot=source.lastIndexOf('(async()=>{nav.style.display');
assert.ok(boot>0);
const app=new vm.Script(source.slice(0,boot),{filename:'community.js'});
function fixture(){
 const node=()=>({dataset:{},style:{},hidden:false,innerHTML:'',value:'',
  classList:{toggle(){}},addEventListener(){},setAttribute(){},querySelector(){return null},
  querySelectorAll(){return []},closest(){return null},insertAdjacentHTML(_,html){this.innerHTML=html+this.innerHTML}});
 const main=node(),nav=node(),area=node(),nodes={},handlers={};
 const document={hidden:false,visibilityState:'visible',
  querySelector(s){
   if(s.startsWith('meta'))return {content:'20261227-000'};
   return {'#main':main,nav,'#area':area}[s]||null;
  },
  getElementById:id=>nodes[id]||(/^(support-|info-|account-deletion-)/.test(id)?node():null),
  addEventListener:(event,fn)=>{handlers[event]=fn}};
 const backend={from(table){throw Error('Unexpected request to '+table)}};
 const context=vm.createContext({
  backend,document,window:{addEventListener(){},scrollTo(){},scrollY:0},
  navigator:{language:'en'},location:{search:''},URLSearchParams,requestAnimationFrame:fn=>fn(),
  sessionStorage:{getItem(){return null},removeItem(){}},localStorage:{setItem(){}},
  console:{info(){},warn(){}},setTimeout,clearTimeout,setInterval(){}
 });
 app.runInContext(context);
 const run=script=>vm.runInContext(script,context);
 run("db=backend;user={id:'me'};profile={id:'me',display_name:'Alice',bio:'Saved bio'};epoch=1;tab='profile';"+
     "spots=[{id:1,country:'Italy',region:'Puglia',name:'Apani',timezone:'Europe/Rome'}];"+
     "sports=[{id:1,name:'Kitesurfing'}];spotSports=[{spot_id:1,sport_id:1}];"+
     "sessionsState=sessionHistoryState=activityState='ready'");
 const click=dataset=>handlers.click({target:{closest:s=>s==='button'?{dataset,closest(){return null}}:null}});
 return {backend,run,context,main,nodes,node,click};
}
const cutoff='2026-12-24T00:00:00.000Z';
function sessionPages(recent,size){
 const h=fixture(),requests=[];
 const day=recent?'27':'21';
 const rows=Array.from({length:size},(_,i)=>({
  id:'s'+String(i).padStart(4,'0'),starts_at:'2026-12-'+day+'T11:00:00.'+(i<135?'123456':'123455')+'+00:00'
 }));
 const state={afterFirst(){},overlap:false,fail:false};
 h.backend.from=table=>{
  assert.equal(table,'sessions');
  let cursor,side;
  const order=[];
  return {
   select(){return this},gte(k,v){side=['gte',k,v];return this},lt(k,v){side=['lt',k,v];return this},
   order(k,options){order.push([k,options?.ascending??true]);return this},
   or(filter){
    const m=/^starts_at\.lt\."([^"]+)",and\(starts_at\.eq\."\1",id\.gt\."([^"]+)"\)$/.exec(filter);
    assert.ok(m,filter);cursor={time:m[1],id:m[2]};return this;
   },
   async range(a,b){
    assert.deepEqual(side,[recent?'gte':'lt','starts_at',cutoff]);
    assert.deepEqual(order,[['starts_at',false],['id',true]]);
    assert.equal(a,0);
    requests.push(cursor);
    if(cursor&&state.fail)return {error:Error('offline')};
    const eligible=!cursor||state.overlap?rows:rows.filter(r=>r.starts_at<cursor.time||r.starts_at===cursor.time&&r.id>cursor.id);
    const page=structuredClone(eligible.slice(a,b+1));
    if(requests.length===1)state.afterFirst(rows);
    return {data:page};
   }
  };
 };
 const read=()=>h.run('fetchSessionRange("'+cutoff+'",'+recent+',()=>true)');
 return {...h,rows,requests,state,read};
}
for(const recent of [true,false]){
 const label=recent?'recent':'historical';
 test(label+' sessions keep the next row after deletion of the page boundary',async()=>{
  const h=sessionPages(recent,101);
  h.state.afterFirst=rows=>rows.splice(99,1);
  const all=await h.read();
  assert.equal(all.at(-1).id,'s0100');assert.equal(new Set(all.map(r=>r.id)).size,101);
  assert.equal(h.requests.length,2);
 });
 test(label+' sessions preserve timestamp precision, timestamp ties and concurrent inserts',async()=>{
  const h=sessionPages(recent,201);
  const expected=h.rows.map(r=>r.id);
  h.state.afterFirst=rows=>rows.unshift({...rows[0],id:'a-new'});
  const all=await h.read();
  assert.deepEqual(Array.from(all,r=>r.id),expected);
  assert.match(h.requests[1].time,/\.123456\+/);assert.match(h.requests[2].time,/\.123455\+/);
  assert.equal((await h.read())[0].id,'a-new');
 });
}
test('session page errors and overlaps reject the partial snapshot',async()=>{
 for(const key of ['fail','overlap']){
  const h=sessionPages(true,101);h.state[key]=true;
  await assert.rejects(h.read(),key==='fail'?/offline/:/repeated ID/);
  assert.equal(h.requests.length,2);
 }
});
test('session pagination handles empty, short and exact pages and stops when superseded',async()=>{
 for(const n of [0,99,100,200]){
  const h=sessionPages(true,n);assert.equal((await h.read()).length,n);
  assert.equal(h.requests.length,Math.floor(n/100)+1);
 }
 const h=sessionPages(true,101);
 h.state.afterFirst=()=>h.run('epoch++');
 assert.equal(await h.run('fetchSessionRange("'+cutoff+'",true,()=>epoch===1)'),null);
 assert.equal(h.requests.length,1);
});

function catalogue(size,cap=1000){
 const h=fixture(),calls=[];
 const tables={
  spots:Array.from({length:size},(_,i)=>({id:i+1,name:'Spot '+(i+1),country:'Italy',region:'Puglia',timezone:'Europe/Rome'})),
  sports:[{id:1,name:'Kite'},{id:2,name:'Wing'}]
 };
 tables.spot_sports=tables.spots.flatMap(s=>[1,2].map(sport_id=>({spot_id:s.id,sport_id})));
 const state={beforePage(){}};
 h.run("tab='create';fetchRegionPreference=async()=>({ok:true,qualified:true,data:{}});"+
       "refreshActiveSessions=async()=>{};fetchAllPosts=async()=>[];patchCatalogueView=()=>{}");
 h.backend.from=table=>{
  if(table==='profiles')return {select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'me'}})};
  assert.ok(tables[table],table);
  let rows=tables[table];
  const order=[];
  return {
   select(fields,opts){assert.equal(opts.count,'exact');return this},
   in(key,ids){rows=rows.filter(row=>ids.includes(row[key]));return this},
   order(key,opts){assert.notEqual(opts?.ascending,false);order.push(key);return this},
   async range(lo,hi){
    assert.deepEqual(order,table==='spot_sports'?['spot_id','sport_id']:['id']);
    const page={table,lo,hi};calls.push(page);
    const result={data:rows.slice(lo,Math.min(hi+1,lo+cap)),count:rows.length};
    await state.beforePage(page,result);
    return result;
   }
  };
 };
 return {...h,tables,calls,state};
}
for(const operation of ['refresh()','refreshPostCatalogue()']){
 test(operation+' keeps all 1,002 spot and sport pairs, including the last two',async()=>{
  const h=catalogue(501);
  assert.equal(await h.run(operation),true);
  assert.equal(h.run('spots.length'),501);assert.equal(h.run('spotSports.length'),1002);
  assert.equal(h.run('supportsSport(501,1)&&supportsSport(501,2)'),true);
  assert.deepEqual(h.calls.filter(c=>c.table==='spot_sports').map(c=>c.lo),[0,500,1000]);
 });
 test(operation+' retains the previous catalogue if a later page fails',async()=>{
  const h=catalogue(501);h.state.beforePage=({table,lo},result)=>{
   if(table==='spot_sports'&&lo>0)result.error=Error('offline');
  };
  await assert.rejects(h.run(operation),/offline/);
  assert.equal(h.run("spots.length===1&&spots[0].name==='Apani'&&sports.length===1&&spotSports.length===1"),true);
 });
}
test('catalogue pages follow a smaller server cap across empty, short and exact sets',async()=>{
 for(const size of [0,1,7,8,9,16,17]){
  const h=catalogue(size,8);
  assert.equal(await h.run('refreshPostCatalogue()'),true);
  assert.equal(h.run('spots.length'),size);assert.equal(h.run('spotSports.length'),size*2);
  assert.equal(h.calls.filter(p=>p.table==='spot_sports').length,Math.max(1,Math.ceil(size*2/8)));
 }
});
test('targeted repairs count only the requested spots and page the associations too',async()=>{
 const h=catalogue(40,3);
 const [sp,links]=await h.run('readActivityGeography([2,4,6,8])');
 assert.deepEqual(Array.from(sp,s=>s.id),[2,4,6,8]);
 assert.equal(links.length,8);assert.equal(links.at(-1).sport_id,2);
});
test('catalogue rejects a changed total, repeated keys or an incomplete last page',async()=>{
 for(const mutation of ['changed','overlap','empty']){
  const h=catalogue(6,5);
  h.state.beforePage=({table,lo},r)=>{
   if(table!=='spot_sports'||lo!==5)return;
   if(mutation==='changed')r.count++;
   if(mutation==='overlap')r.data[0]=h.tables.spot_sports[0];
   if(mutation==='empty')r.data=[];
  };
  await assert.rejects(h.run('refreshPostCatalogue()'),/catalogue/i);
  assert.equal(h.run('spotSports.length'),1);
 }
});
test('a late catalogue result cannot continue pagination on a new account',async()=>{
 const h=catalogue(501,8);
 h.state.beforePage=({table})=>{if(table==='spot_sports')h.run("epoch++;user={id:'other'}")};
 assert.equal(await h.run('refreshPostCatalogue()'),false);
 assert.equal(h.calls.filter(x=>x.lo!==0).length,0);
 assert.equal(h.run("spots[0].name"),'Apani');
});

function settings(){
 const h=fixture(),requests=[];
 let html='',mounts=0;
 Object.defineProperty(h.main,'innerHTML',{get(){return html},set(value){
  html=value;
  if(!html.includes('<form id="profile"'))return;
  mounts++;
  const bio={value:'Saved bio',selectionStart:0};
  h.nodes.profile={elements:{bio}};
  h.nodes['default-region']={value:'Worldwide'};
  h.nodes['spot-submissions']=h.node();
 }});
 h.backend.from=table=>{
  assert.equal(table,'spot_submissions');
  return {select(){return this},eq(){return this},order(){return new Promise(done=>requests.push(done))}};
 };
 return {...h,requests,mounts:()=>mounts};
}
for(const fail of [false,true])test('editing Settings survives history '+(fail?'failure and retry':'success'),async()=>{
 const h=settings(),pending=h.click({profileSettings:'1'});await tick();
 const form=h.nodes.profile,bio=form.elements.bio,preference=h.nodes['default-region'];
 assert.match(h.main.innerHTML,/id="spot-submissions"/);
 bio.value='New draft';bio.selectionStart=4;preference.value='geo:italy:puglia';
 h.run('refreshActivityView()');
 const data=[{name:'Apani <north>',region:'Puglia',country:'Italy',status:'pending'}];
 h.requests[0](fail?{error:Error('offline')}:{data});await pending;
 if(fail){
  assert.match(h.nodes['spot-submissions'].innerHTML,/data-submissions-retry/);
  const retry=h.click({submissionsRetry:'1'});await tick();
  assert.match(h.nodes['spot-submissions'].innerHTML,/Loading submissions/);
  h.requests[1]({data});await retry;
 }
 assert.equal(h.mounts(),1);assert.equal(h.nodes.profile,form);
 assert.equal(h.nodes.profile.elements.bio.value,'New draft');assert.equal(bio.selectionStart,4);
 assert.equal(h.nodes['default-region'].value,'geo:italy:puglia');
 assert.match(h.nodes['spot-submissions'].innerHTML,/Apani &lt;north&gt;/);
});
test('late submissions cannot overwrite a newer panel or cross accounts',async()=>{
 const h=settings(),old=h.click({profileSettings:'1'});await tick();
 const fresh=h.run('loadSubmissions()');await tick();
 h.requests[1]({data:[{name:'New spot'}]});await fresh;
 h.requests[0]({data:[{name:'Old spot'}]});await old;
 assert.match(h.nodes['spot-submissions'].innerHTML,/New spot/);
 const late=h.run('loadSubmissions()');await tick();
 h.run("epoch++;user={id:'someone-else'};ownSubmissions=[]");
 h.requests[2]({data:[{name:'Private spot'}]});await late;
 assert.equal(h.run('ownSubmissions.length'),0);
 assert.doesNotMatch(h.nodes['spot-submissions'].innerHTML,/Private spot/);
});

async function riderFromInbox(){
 const h=fixture(),calls=[];
 const state={data:{id:'p1',user_id:'me',sport_id:1,spot_id:1,created_at:'2026-12-27T09:00:00Z',
  content:'First post',author:{display_name:'Alice'},likes:[],comments:[]},error:null};
 h.backend.from=table=>{
  assert.equal(table,'posts');
  return {select(){return this},eq(k,v){assert.equal(k,'id');calls.push(v);return this},
   maybeSingle(){return Promise.resolve(structuredClone(state))}};
 };
 // Stub list rendering only. The actual detail route, request and back actions run.
 h.run("renderNotifications=()=>{main.innerHTML='Inbox'};refreshInbox=async()=>true;"+
       "inbox=[{id:'one',kind:'comment',post_id:'p1',read_at:'seen'}];openInbox()");
 await h.run("openNotification('one')");
 assert.match(h.main.innerHTML,/First post/);
 h.run("openRider('me')");
 assert.equal(h.run('riderState'),'ready');
 return {...h,calls,state};
}
test('direct return from a profile uses the current notification without an extra read',async()=>{
 const h=await riderFromInbox();
 h.run('backRider()');await tick();
 assert.match(h.main.innerHTML,/First post/);assert.deepEqual(h.calls,['p1']);
});
for(const result of ['changed','removed','offline'])test('nested inbox returns to the original post when '+result,async()=>{
 const h=await riderFromInbox();
 h.run('openInbox();backInbox()');
 assert.equal(h.run('tab'),'rider');
 if(result==='changed')h.state.data.content='Fresh text';
 if(result==='removed')h.state.data=null;
 if(result==='offline')h.state.error={message:'offline'};
 h.run('backRider()');await tick();
 assert.equal(h.run('tab'),'notification-post');
 assert.deepEqual(h.calls,['p1','p1']);
 assert.equal(h.run('notificationPostRequest'),null);
 assert.doesNotMatch(h.main.innerHTML,/Loading post/);
 if(result==='changed')assert.match(h.main.innerHTML,/Fresh text/);
 if(result==='removed'){
  assert.match(h.main.innerHTML,/no longer available/);
  assert.doesNotMatch(h.main.innerHTML,/First post/);
 }
 if(result==='offline'){
  assert.match(h.main.innerHTML,/data-notification-post-retry/);
  h.state.error=null;h.state.data.content='Recovered';
  await h.click({notificationPostRetry:'1'});await tick();assert.match(h.main.innerHTML,/Recovered/);
 }
 await h.click({inboxList:'1'});await h.click({inboxBack:'1'});
 assert.equal(h.run('tab'),'profile');
});
test('returning from a rider without a notification target lands on the inbox',async()=>{
 const h=await riderFromInbox();
 h.run("riderTrail[0].source.item=null;backRider()");
 assert.equal(h.run('tab'),'notifications');assert.equal(h.main.innerHTML,'Inbox');
});
test('returning via the bell restores the original session when the new list is empty',async()=>{
 const h=fixture();
 h.run("renderNotifications=()=>{main.innerHTML='Inbox'};refreshInbox=async()=>true;"+
       "inbox=[{id:'join',kind:'session_join',session_id:'s1',read_at:'seen'}];openInbox()");
 const ids=[];
 h.backend.from=table=>{
  assert.equal(table,'sessions');
  return {select(){return this},eq(k,id){ids.push(id);return this},maybeSingle:async()=>({data:null})};
 };
 await h.run("openNotification('join')");
 h.run("openRider('me');openInbox();inbox=[];backInbox();backRider()");await tick();
 assert.deepEqual(ids,['s1','s1']);assert.equal(h.run('tab'),'notification-session');
 assert.match(h.main.innerHTML,/no longer available/);
});

test('native labels point to a unique control in each auth mode and all three editor forms',()=>{
 const h=fixture(),ids=new Set();
 const forms=[
  ['auth',"mode='signup';authScreen()",['name','email','password']],
  ['post',"mode='login';tab='create';composeRegion='Worldwide';render()",['sport','spot','wind','text','photo']],
  ['plan-session','renderPlanSession()',['sport','spot','when','description']],
  ['profile','profileSettings=true;renderProfile()',['name','username','bio']],
  ['auth',"mode='login';authScreen()",['email','password']],
  ['auth',"mode='reset';authScreen()",['email']],
  ['auth',"mode='recover';authScreen()",['password']]
 ];
 for(const [form,view,fields] of forms){
  h.run(view);
  const body=h.main.innerHTML.split('<form id="'+form+'"')[1].split('</form>')[0];
  const pairs=[...body.matchAll(/<label\b[^>]*\bfor="([^"]+)"[^>]*>([^<]+)<\/label><(?:input|select|textarea)\b([^>]+)>/g)];
  assert.deepEqual(pairs.map(m=>m[3].match(/\bname="([^"]+)"/)[1]),fields);
  for(const [,id,caption,attrs] of pairs){
   assert.ok(caption.trim());assert.ok(attrs.includes('id="'+id+'"'));
   assert.equal(h.main.innerHTML.split('id="'+id+'"').length,2);
   if(form!=='auth'||view.includes('signup')){
    assert.equal(ids.has(id),false);ids.add(id);
   }
  }
 }
 assert.equal(ids.size,15);
});

test('reading a second notification from a profile preserves the first notification and its return route',async()=>{
 const h=await riderFromInbox();
 h.state.data.id='p2';h.state.data.content='Another post';
 h.run("openInbox();inbox=[{id:'two',kind:'like',post_id:'p2',read_at:'seen'}]");
 await h.run("openNotification('two')");
 assert.match(h.main.innerHTML,/Another post/);
 await h.click({inboxList:'1'});await h.click({inboxBack:'1'});
 h.state.data.id='p1';h.state.data.content='Original updated';
 h.run('backRider()');await tick();
 assert.deepEqual(h.calls,['p1','p2','p1']);
 assert.equal(h.run('notificationPost.id'),'one');
 assert.match(h.main.innerHTML,/Original updated/);
 assert.equal(h.run('inboxReturn.tab'),'profile');
});
test('a profile still loading when the bell opens can resume without a stale response winning',async()=>{
 const h=fixture(),requests=[];
 h.backend.from=table=>{
  assert.equal(table,'profiles');
  return {select(){return this},eq(){return this},single(){return new Promise(done=>requests.push(done))}};
 };
 h.run("renderNotifications=()=>{main.innerHTML='Inbox'};refreshInbox=async()=>true;openRider('other')");
 await tick();h.run('openInbox();backInbox()');await tick();
 assert.equal(requests.length,2);
 requests[1]({data:{id:'other',display_name:'Current profile'}});await tick();
 requests[0]({data:{id:'other',display_name:'Outdated profile'}});await tick();
 assert.equal(h.run('riderState'),'ready');assert.match(h.main.innerHTML,/Current profile/);
 assert.doesNotMatch(h.main.innerHTML,/Outdated profile/);
});
