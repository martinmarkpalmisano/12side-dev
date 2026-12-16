// Offline tests of the real refresh and keyed feed reconciler, with delayed reads and lightweight DOM doubles.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)}
const refreshCode=between('// Refresh data without blanking','const filtered=');
function harness({state='ready',view='map'}={}){
 return new Function('state','view',`
 let activityState=state,activityReloadFailed=false,starting=false,tab=view,user={id:'u'},epoch=1,profile={id:'u'},spots=[{id:1}],sports=[{id:1}],spotSports=[{spot_id:1,sport_id:1}],posts=state==='ready'?[{id:'old',photo_url:null}]:[],notice='',defaultRegion='Worldwide',preferencesReady=true,pendingShare=null,region='Worldwide';
 let raw=[{id:'new',photo_url:null}],release,fail=false,hold=true,renderCount=0,updates=[],signs=0;
 const status={innerHTML:''},feed={},document={getElementById:id=>id==='community-activity-status'?status:id===(tab==='map'?'map-activity-feed':'beach-feed')?feed:null};
 let photoNode=null;const CSS={escape:String};document.createElement=()=>({className:'',src:'',alt:'',loading:'',getAttribute(name){return this[name]}});
 const main={querySelector:s=>s.startsWith('[data-post-photo=')?photoNode:null,insertAdjacentHTML(){}},console={warn(){}},diagnostic=()=>{},msg=e=>e.message,expired=()=>false,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>Promise.resolve().then(task);
 const tables={profiles:profile,spots,sports,spot_sports:spotSports,rider_preferences:{default_region:'Worldwide'}};
 const db={from:table=>{const q={select:()=>q,eq:()=>q,maybeSingle:()=>Promise.resolve({data:tables[table]}),order:()=>Promise.resolve({data:tables[table]}),then:resolve=>resolve({data:tables[table]})};return q},storage:{from:()=>({createSignedUrl:async url=>{signs++;return {data:{signedUrl:'signed:'+url}}}})}};
 function fetchAllPosts(){if(fail)return Promise.reject(Error('offline'));if(hold)return new Promise(resolve=>{release=()=>resolve(raw)});return Promise.resolve(raw)}
 const snapshot=()=>({state:activityState,ids:posts.map(p=>p.id),status:status.innerHTML});
 function render(){renderCount++}
 function refreshMapSessionActivity(){updates.push(snapshot())}
 function refreshBeachActivity(){updates.push(snapshot())}
 function updateRegionActivityHints(){}
 function loadSessions(){}function refreshActiveSessions(){}
 ${refreshCode}
 return {refresh,snapshot,updates,renderCount:()=>renderCount,ready:()=>!!release,release:()=>{hold=false;release()},fail:()=>{fail=true;hold=false},recover:()=>{fail=false;hold=false},setRaw:v=>raw=v,signs:()=>signs,photo:p=>refreshPostPhoto(p,()=>true,epoch),rows:()=>posts,setPhotoNode:node=>photoNode=node};
 `)(state,view)
}
async function waitRead(h){for(let i=0;i<30&&!h.ready();i++)await Promise.resolve();assert.ok(h.ready())}
for(const view of ['map','home'])test(view+' keeps previous activity visible during a delayed refresh',async()=>{
 const h=harness({view});const pending=h.refresh();await waitRead(h);assert.equal(h.snapshot().state,'ready');assert.deepEqual(h.snapshot().ids,['old']);assert.equal(h.renderCount(),0);assert.equal(h.snapshot().status,'');
 h.release();await pending;assert.deepEqual(h.snapshot().ids,['new']);assert.equal(h.renderCount(),0);assert.equal(h.updates.length,1);
});
test('cold start still reports loading until activity arrives',async()=>{
 const h=harness({state:'idle'}),pending=h.refresh();await waitRead(h);assert.equal(h.snapshot().state,'loading');assert.match(h.snapshot().status,/Loading community activity/);h.release();await pending;assert.equal(h.snapshot().state,'ready');assert.equal(h.snapshot().status,'');
});
test('failed warm refresh retains prior snapshot and retry replaces it',async()=>{
 const h=harness();h.fail();await h.refresh();assert.equal(h.snapshot().state,'ready');assert.deepEqual(h.snapshot().ids,['old']);assert.match(h.snapshot().status,/previously loaded/);h.recover();await h.refresh();assert.deepEqual(h.snapshot().ids,['new']);assert.equal(h.snapshot().status,'');
});
test('valid signed photos are reused on repeated refreshes',async()=>{
 const h=harness();h.setRaw([{id:'new',photo_url:'p.jpg'}]);h.recover();await h.refresh();await new Promise(setImmediate);assert.equal(h.signs(),1);assert.equal(h.rows()[0].photo,'signed:p.jpg');await h.refresh();await new Promise(setImmediate);assert.equal(h.signs(),1);
});
test('signed photo attaches to the existing card without a feed render',async()=>{
 const h=harness(),node={image:null,querySelector(){return this.image},appendChild(img){this.image=img}};
 h.setPhotoNode(node);h.setRaw([{id:'new',photo_url:'p.jpg'}]);h.recover();await h.refresh();await new Promise(setImmediate);assert.equal(node.image.src,'signed:p.jpg');assert.equal(h.renderCount(),0);assert.equal(h.updates.length,1);
});
const reconciliationCode=between('// An activity card','function beachEntries(');
function reconciliationHarness(){
 return new Function(`
 const card=p=>JSON.stringify(p),sessionCard=s=>JSON.stringify(s),document={activeElement:{},createElement:()=>{const t={content:{}};Object.defineProperty(t,'innerHTML',{set(value){t.content.firstElementChild=makeNode(value)}});return t}};
 function makeNode(key){let html='',writes=0;const node={dataset:{mapActivityKey:key},parent:null,querySelector:()=>null,remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}},get writes(){return writes}};Object.defineProperty(node,'innerHTML',{get:()=>html,set:v=>{html=v;writes++}});return node}
 function container(){return {children:[],insertBefore(node,before){node.remove();const i=before===null?this.children.length:this.children.indexOf(before);this.children.splice(i,0,node);node.parent=this}}}
 function mapActivityItemHTML(e){return e.key}
 ${reconciliationCode}
 return {container,reconcileActivityGroups,primeActivityNodes,makeNode};
 `)();
}
const entry=(id,kind='post',extra={})=>({key:kind+'-'+id,kind,item:{id,...extra}});
test('unchanged cards survive background updates, including changed photo signatures',()=>{
 const h=reconciliationHarness(),feed=h.container(),p=entry('1','post',{photo:'old',photo_url:'same'});h.reconcileActivityGroups([[feed,[p]]]);const node=feed.children[0];
 h.reconcileActivityGroups([[feed,[entry('1','post',{photo:'new',photo_url:'same'})]]]);assert.equal(feed.children[0],node);assert.equal(node.writes,0);
 h.reconcileActivityGroups([[feed,[entry('1','post',{photo:'new',photo_url:'same',likes:1})]]]);assert.equal(feed.children[0],node);assert.equal(node.writes,1);
});
test('relevant post moves between previous and current without recreating its node',()=>{
 const h=reconciliationHarness(),cur=h.container(),prev=h.container(),p=entry('1'),s=entry('2','session');h.reconcileActivityGroups([[cur,[s]],[prev,[p]]]);const node=prev.children[0],session=cur.children[0];
 h.reconcileActivityGroups([[cur,[p,s]],[prev,[]]]);assert.deepEqual(cur.children,[node,session]);assert.equal(prev.children.length,0);assert.equal(node.writes,0);
 h.reconcileActivityGroups([[cur,[p]],[prev,[]]]);assert.deepEqual(cur.children,[node]);
});
