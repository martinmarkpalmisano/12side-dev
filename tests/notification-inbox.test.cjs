// Test the real inbox coordinator, keyset window, read receipts and DOM reconciliation with delayed mock DB responses.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const coordinator=between('const INBOX_PAGE_SIZE=','function notificationRowHTML(');
const markCode=between('async function markNotifications(','async function openNotification(');
const renderCode=between('function notificationRowHTML(','function renderNotifications(');
const clone=x=>JSON.parse(JSON.stringify(x));
const id=i=>'00000000-0000-0000-0000-'+String(999999999999-i).padStart(12,'0');
// Multiple rows share the same exact microsecond, exercising the UUID tie-breaker.
const row=i=>({id:id(i),kind:'like',actor:{display_name:'Rider'},post_id:'post',created_at:'2026-12-17T10:00:'+String(59-Math.floor(i/7)).padStart(2,'0')+'.123456+00:00',read_at:null});
const rows=n=>Array.from({length:n},(_,i)=>row(i));
function harness({initial=rows(3),hold=[],cold=false,view='notifications'}={}){
 return new Function('initial','hold','cold','view','clone',`
 let user={id:'u'},profile={id:'u'},epoch=1,inboxRequest=null,inboxWriteGeneration=0,inboxLimit=50,inboxRequestedLimit=50,inboxReloadFailed=false,inboxState=cold?'idle':'ready',tab=view;
 let dbRows=clone(initial),inbox=cold?[]:clone(initial.slice(0,50)),inboxCount=cold?0:initial.filter(r=>!r.read_at).length,inboxMore=!cold&&initial.length>50;
 let pending=new Map(),requests=[],patches=[],bells=[],counts=0,lists=0,writes=0;
 const holds=new Set(hold),checked=x=>{if(x.error)throw x.error;return x.data},bounded=fn=>Promise.resolve().then(fn),msg=e=>e.message,console={warn(){}};
 function patchNotifications(){patches.push({state:inboxState,loaded:inbox.length,count:inboxCount,unread:inbox.filter(n=>!n.read_at).length,failed:inboxReloadFailed,active:inboxRequest?.limit||0})}
 function updateBell(){bells.push(inboxCount)}
 const request=(kind,number,details,produce)=>{
  const key=kind+':'+number;requests.push({key,...details});
  if(holds.has(key))return new Promise(resolve=>pending.set(key,{release:()=>{pending.delete(key);resolve(produce())},fail:()=>{pending.delete(key);resolve({error:Error('offline')})}}));
  return Promise.resolve(produce());
 };
 const db={from(table){
  if(table!=='notifications')throw Error('wrong table');
  let kind='list',recipient=null,id=null,readAt=null,cursor=null;
  const q={select:(f,opt)=>{kind=opt?.head?'count':'list';return q},eq:(k,v)=>{if(k==='id')id=v;else if(k==='recipient_id')recipient=v;return q},is:()=>q,order:()=>q,
   or:filter=>{const match=/^created_at\\.lt\\."([^"]+)",and\\(created_at\\.eq\\."([^"]+)",id\\.lt\\."([^"]+)"\\)$/.exec(filter);if(!match||match[1]!==match[2])throw Error('invalid compound cursor '+filter);cursor={created_at:match[1],id:match[3]};return q},
   update:v=>{kind='update';readAt=v.read_at;return q},
   range:(start,end)=>{if(start!==0)throw Error('pagination must not use a moving offset');const eligible=cursor?dbRows.filter(r=>r.created_at<cursor.created_at||r.created_at===cursor.created_at&&r.id<cursor.id):dbRows;const data=clone(eligible.slice(start,end+1));return request('list',++lists,{recipient,start,end,cursor},()=>({data}))},
   then(resolve){if(kind==='update'){return request('write',++writes,{recipient,id},()=>{dbRows=dbRows.map(r=>(!id||id===r.id)&&!r.read_at?{...r,read_at:readAt}:r);return {data:null}}).then(resolve)}
    if(kind==='count'){const count=dbRows.filter(r=>!r.read_at).length;return request('count',++counts,{recipient},()=>({data:null,count})).then(resolve)}
    throw Error('unexpected then mode')
   }
  };return q;
 }};
 ${coordinator}
 ${markCode}
 return {refreshInbox,markNotifications,requests,patches,bells,waiting:key=>pending.has(key),release:key=>pending.get(key).release(),fail:key=>pending.get(key).fail(),state:()=>({counts,lists,writes,loaded:inbox.length,count:inboxCount,unread:inbox.filter(n=>!n.read_at).length,serverUnread:dbRows.filter(n=>!n.read_at).length,inboxMore,inboxState,inboxReloadFailed,inboxLimit,inboxRequestedLimit,active:!!inboxRequest,ids:inbox.map(n=>n.id),serverIds:dbRows.map(n=>n.id)}),removeFirst:()=>dbRows.shift(),insertFirst:r=>dbRows.unshift(r),goInbox:()=>{tab='notifications';if(inboxState!=='ready')inboxState='loading'},changeAccount:()=>{epoch++;user={id:'other'};profile={id:'other'};inboxRequest=null;inboxWriteGeneration=0;inboxLimit=50;inboxRequestedLimit=50;inboxReloadFailed=false;inbox=[];inboxCount=0;inboxState='idle';inboxMore=false;dbRows=[]}};
 `)(initial,hold,cold,view,clone)
}
async function until(fn){for(let i=0;i<200&&!fn();i++)await Promise.resolve();assert.ok(fn(),'operation did not reach expected point')}
test('mark all stays read when a delayed old full list arrives; fresh count and list follow',async()=>{
 const h=harness({hold:['list:1']});const old=h.refreshInbox();await until(()=>h.waiting('list:1'));await h.markNotifications();assert.equal(h.state().serverUnread,0);assert.equal(h.state().unread,0);assert.equal(h.state().count,0);
 h.release('list:1');await old;await until(()=>!h.state().active&&h.state().lists===2);
 assert.equal(h.state().unread,0);assert.equal(h.state().count,0);assert.equal(h.state().writes,1);assert.ok(h.bells.every(n=>n===0));
});
test('mark one invalidates a delayed count-only poll and schedules a fresh count',async()=>{
 const h=harness({view:'notification-post',hold:['count:1']});const old=h.refreshInbox(true);await until(()=>h.waiting('count:1'));await h.markNotifications(id(0));assert.equal(h.state().count,2);h.release('count:1');await old;await until(()=>!h.state().active&&h.state().counts===2);assert.equal(h.state().serverUnread,2);assert.equal(h.state().count,2);assert.equal(h.state().lists,0);assert.deepEqual(h.bells,[2,2]);
});
test('two acknowledgements do not double-decrement the same notification',async()=>{
 const h=harness({view:'notification-post',hold:['count:1']});const p=h.refreshInbox(true);await until(()=>h.waiting('count:1'));await h.markNotifications(id(0));await h.markNotifications(id(0));assert.equal(h.state().count,2);h.release('count:1');await p;await until(()=>!h.state().active&&h.state().counts===2);assert.equal(h.state().serverUnread,2);assert.equal(h.state().count,2);
});
test('opening inbox upgrades a pending count-only request to a full list',async()=>{
 const h=harness({view:'map',cold:true,hold:['count:1']});const p=h.refreshInbox(true);await until(()=>h.waiting('count:1'));h.goInbox();const opening=h.refreshInbox();h.release('count:1');await Promise.all([p,opening]);assert.equal(h.state().counts,2);assert.equal(h.state().lists,1);assert.equal(h.state().loaded,3);assert.equal(h.state().inboxState,'ready');
});
test('compatible polls coalesce without additional network reads',async()=>{
 const h=harness({hold:['list:1']});const a=h.refreshInbox();await until(()=>h.waiting('list:1'));const b=h.refreshInbox(),c=h.refreshInbox(true);h.release('list:1');await Promise.all([a,b,c]);assert.equal(h.state().counts,1);assert.equal(h.state().lists,1);
});
test('load more queues behind ordinary polling and preserves the expanded window during later polls',async()=>{
 const h=harness({initial:rows(80),hold:['list:1']});const poll=h.refreshInbox();await until(()=>h.waiting('list:1'));const more=h.refreshInbox(false,true),again=h.refreshInbox(false,true);h.release('list:1');await Promise.all([poll,more,again]);assert.equal(h.state().loaded,80);assert.equal(h.state().inboxLimit,100);assert.equal(h.state().inboxMore,false);
 await h.refreshInbox();assert.equal(h.state().loaded,80);assert.ok(h.patches.every(p=>p.state==='ready'&&p.loaded>=50));assert.equal(h.state().counts,3);
});
test('new prefix after deletion ahead of the old page never skips a notification',async()=>{
 const h=harness({initial:rows(80)});h.removeFirst();await h.refreshInbox(false,true);assert.equal(h.state().loaded,79);assert.deepEqual(h.state().ids,h.state().serverIds);assert.ok(h.state().ids.includes(id(50)));assert.ok(!h.state().ids.includes(id(0)));
});
test('deep window uses exact timestamp and UUID keyset, with one sentinel',async()=>{
 const h=harness({initial:rows(130)});await h.refreshInbox(false,true);assert.equal(h.state().loaded,100);assert.equal(h.state().inboxMore,true);const cursor=h.requests.find(r=>r.cursor)?.cursor;assert.deepEqual(cursor,{created_at:row(99).created_at,id:id(99)});assert.equal(row(99).created_at,row(100).created_at);await h.refreshInbox(false,true);assert.deepEqual(h.state().ids,h.state().serverIds);assert.equal(h.state().loaded,130);assert.equal(h.state().inboxMore,false);
});
test('exactly 50 notifications does not incorrectly offer Load more',async()=>{
 const h=harness({initial:rows(50),cold:true});await h.refreshInbox();assert.equal(h.state().loaded,50);assert.equal(h.state().inboxMore,false);
});
test('insertion before keyset cursor does not duplicate rows or shift subsequent page',async()=>{
 const h=harness({initial:rows(130),hold:['list:2']});const load=h.refreshInbox(false,true);await until(()=>h.waiting('list:2'));
 h.insertFirst({...row(0),id:'ffffffff-ffff-ffff-ffff-ffffffffffff',created_at:'2026-12-17T10:01:00+00:00'});h.release('list:2');await load;assert.deepEqual(h.state().ids,rows(100).map(r=>r.id));await h.refreshInbox();assert.equal(h.state().ids[0],'ffffffff-ffff-ffff-ffff-ffffffffffff');assert.equal(new Set(h.state().ids).size,100);
});
test('deletion ahead of the compound cursor during a deep read cannot skip a following row',async()=>{
 const h=harness({initial:rows(130),hold:['list:1']});const p=h.refreshInbox(false,true);await until(()=>h.waiting('list:1'));h.removeFirst();h.release('list:1');await p;
 assert.equal(h.state().loaded,100);assert.deepEqual(h.state().ids,rows(100).map(r=>r.id));assert.equal(h.state().inboxMore,true);
 await h.refreshInbox();assert.deepEqual(h.state().ids,h.state().serverIds.slice(0,100));assert.ok(h.state().ids.includes(id(100)));
});
test('failed warm list read preserves its previous count and rows and recovers on retry',async()=>{
 const h=harness({initial:rows(80),hold:['list:2']});await h.refreshInbox(false,true);assert.equal(h.state().loaded,80);h.removeFirst();const p=h.refreshInbox();await until(()=>h.waiting('list:2'));h.fail('list:2');await p;assert.equal(h.state().count,80);assert.equal(h.state().loaded,80);assert.equal(h.state().inboxReloadFailed,true);assert.equal(h.state().inboxState,'ready');await h.refreshInbox();assert.equal(h.state().loaded,79);assert.equal(h.state().count,79);assert.equal(h.state().inboxReloadFailed,false);
});
test('cold failure is retryable rather than displayed as empty',async()=>{
 const h=harness({cold:true,hold:['count:1']});const p=h.refreshInbox();await until(()=>h.waiting('count:1'));h.fail('count:1');await p;assert.equal(h.state().inboxState,'error');await h.refreshInbox();assert.equal(h.state().inboxState,'ready');assert.equal(h.state().loaded,3);
});
test('account change discards delayed results and queued reads from the old account',async()=>{
 const h=harness({hold:['list:1']});const p=h.refreshInbox();await until(()=>h.waiting('list:1'));await h.markNotifications();h.changeAccount();h.release('list:1');await p;await Promise.resolve();assert.equal(h.state().counts,1);assert.deepEqual(h.state().ids,[]);assert.equal(h.state().count,0);
});
test('failed read receipt does not mark the notification in the local app',async()=>{
 const h=harness({hold:['write:1']});const p=h.markNotifications(id(0));await until(()=>h.waiting('write:1'));h.fail('write:1');await assert.rejects(p,/offline/);assert.equal(h.state().unread,3);assert.equal(h.state().count,3);assert.equal(h.state().counts,0);
});
function domHarness(initial){
 return new Function('initial','clone',`
 let inbox=clone(initial),inboxState='ready',inboxReloadFailed=false,inboxRequestedLimit=50,inboxLimit=50,inboxMore=true,inboxRequest=null,inboxCount=inbox.length,tab='notifications',posts=[],spots=[];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const window={scrollY:0,scrollBy(x,y){this.scrollY+=y}};
 const list={children:[],hidden:false,insertBefore(node,before){if(node===before)return;if(node.parent)node.remove();const i=before?this.children.indexOf(before):this.children.length;this.children.splice(i,0,node);node.parent=this}};
 function makeNode(html){
  const match=/<button class="([^"]*)" data-notification="([^"]+)">([\\s\\S]*)<\\/button>/.exec(html);if(!match)throw Error('invalid notification markup');
  let inner=match[3],writes=0;const node={className:match[1],dataset:{notification:match[2]},parent:null,get isConnected(){return !!this.parent},get writes(){return writes},remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}},getBoundingClientRect(){const top=list.children.indexOf(this)*40-window.scrollY;return {top,bottom:top+40}}};
  Object.defineProperty(node,'innerHTML',{get:()=>inner,set:v=>{inner=v;writes++}});return node
 }
 const status={innerHTML:''},more={hidden:false,textContent:'Load more',disabled:false},all={disabled:false},empty={hidden:false};
 const document={getElementById:id=>({'notification-list':list,'notification-status':status,'notification-more':more,'notification-read-all':all,'notification-empty':empty}[id]),createElement:()=>{const t={content:{}};Object.defineProperty(t,'innerHTML',{set:v=>t.content.firstElementChild=makeNode(v)});return t}};
 function renderNotifications(){throw Error('warm render should not reconstruct shell')}
 ${renderCode}
 patchNotifications();
 return {list,status,more,all,empty,window,patchNotifications,change:next=>{inbox=clone(next);inboxCount=inbox.filter(n=>!n.read_at).length},failure:()=>{inboxReloadFailed=true},expand:()=>{inboxRequestedLimit=100;inboxRequest={limit:100}}};
 `)(initial,clone)
}
test('warm inbox reuses unchanged DOM nodes and patches read status in place',()=>{
 const h=domHarness(rows(3)),first=h.list.children[0],second=h.list.children[1];h.patchNotifications();assert.equal(first.writes,0);assert.equal(h.list.children[0],first);const fresh=rows(3);fresh[0].read_at='2026-12-17T10:01:00Z';h.change(fresh);h.patchNotifications();assert.equal(h.list.children[0],first);assert.equal(first.writes,1);assert.ok(!first.className.includes('unread'));assert.equal(h.list.children[1],second);assert.equal(second.writes,0);assert.equal(h.status.innerHTML,'');
});
test('new row above the viewport preserves the scroll anchor and existing nodes',()=>{
 const h=domHarness(rows(4)),anchor=h.list.children[2];h.window.scrollY=80;h.change([{...row(0),id:'new'},...rows(4)]);h.patchNotifications();assert.equal(h.list.children[3],anchor);assert.equal(h.window.scrollY,120);assert.equal(anchor.getBoundingClientRect().top,0);
});
test('warm error and queued load more do not blank the notification list',()=>{
 const h=domHarness(rows(3)),first=h.list.children[0];h.failure();h.expand();h.patchNotifications();assert.equal(h.list.children[0],first);assert.equal(h.list.children.length,3);assert.match(h.status.innerHTML,/previously loaded/);assert.equal(h.more.disabled,true);assert.equal(h.more.textContent,'Loading…');assert.equal(h.list.hidden,false);
});
