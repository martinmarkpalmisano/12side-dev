// Offline tests of the real refresh and keyed feed reconciler, with delayed reads and lightweight DOM doubles.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','community.js'),'utf8');
function between(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)}
const refreshCode=between('// Track full catalogue writers','const filtered=');
const regionCode=between('// Geographic identity is country-scoped','const regionSpots=');
const line=p=>source.split('\n').find(l=>l.startsWith(p));
const geographicActivityCode=[line('const regionSpots='),line('const supportsSport='),line('const compatibleSpots='),line('const filtered='),between('const zoneFor=','function fallbackRegion()'),between('function regionsWithRelevantActivity(','function updateRegionActivityHints(')].join('\n');
const cataloguePatchCode=between('function mapActivityTitle(){','function fitRegionalMap(){');
function harness({state='ready',view='map'}={}){
 return new Function('state','view',`
 let activityState=state,activityReloadFailed=false,starting=false,tab=view,user={id:'u'},epoch=1,profile={id:'u'},spots=[{id:1}],sports=[{id:1}],spotSports=[{spot_id:1,sport_id:1}],posts=state==='ready'?[{id:'old',photo_url:null}]:[],notice='',defaultRegion='Worldwide',preferencesReady=true,qualifiedPreferenceReady=false,regionPreferenceNeedsChoice=false,pendingShare=null,region='Worldwide';
 let geoSpots=[],geoSports=[],geoReads=[],geoRelease=null,geoHold=false;
 let raw=[{id:'new',photo_url:null}],release,fail=false,hold=true,renderCount=0,updates=[],signs=0;
 const status={innerHTML:''},feed={draft:'unsubmitted comment',editing:'draft edit',opened:true},document={getElementById:id=>id==='community-activity-status'?status:id===(tab==='map'?'map-activity-feed':'beach-feed')?feed:null};
 let photoNode=null;const CSS={escape:String};document.createElement=()=>({className:'',src:'',alt:'',loading:'',getAttribute(name){return this[name]}});
 const main={querySelector:s=>s.startsWith('[data-post-photo=')?photoNode:null,insertAdjacentHTML(){}},console={warn(){}},diagnostic=()=>{},msg=e=>e.message,expired=()=>false,checked=r=>{if(r.error)throw r.error;return r.data},bounded=task=>Promise.resolve().then(task);
 const tables={profiles:profile,spots,sports,spot_sports:spotSports,rider_preferences:{default_region:'Worldwide'}};
 const db={from:table=>{
  let filter=null;
  const q={select:()=>q,eq:()=>q,order:()=>q,
   in(key,ids){geoReads.push([table,ids]);filter=s=>ids.includes(s[key]);return q},
   range(a,b){
    const rows=filter?(table==='spots'?geoSpots:geoSports).filter(filter):tables[table];
    const page={data:rows.slice(a,b+1),count:rows.length};
    if(filter&&geoHold&&table==='spots'){geoHold=false;return new Promise(resolve=>geoRelease=()=>resolve(page))}
    return Promise.resolve(page)
   },
   maybeSingle:()=>Promise.resolve({data:tables[table]}),then:resolve=>resolve({data:tables[table]})};
  return q
 },storage:{from:()=>({createSignedUrl:async url=>{signs++;return {data:{signedUrl:'signed:'+url}}}})}};
 function fetchAllPosts(){if(fail)return Promise.reject(Error('offline'));if(hold)return new Promise(resolve=>{release=()=>resolve(raw)});return Promise.resolve(raw)}
 const snapshot=()=>({state:activityState,ids:posts.map(p=>p.id),status:status.innerHTML});
 function render(){renderCount++;feed.draft='';feed.editing='';feed.opened=false}
 let map=null,selected=null,filter='',locationRequest=0,localCenter=null,patches=0,refreshPromise=null,notificationPostRequest=null;
 const activeSessions=()=>[];function regionMenu(){patches++}function updateSessionBadge(){}
 function refreshMapSessionActivity(){updates.push(snapshot())}
 function refreshBeachActivity(){updates.push(snapshot())}
 function updateRegionActivityHints(){}
 function loadSessions(){}function refreshActiveSessions(){}
 ${regionCode}
 ${geographicActivityCode}
 ${refreshCode}
 ${cataloguePatchCode}
 return {refresh,refreshPostCatalogue,snapshot,feed,geoReads,geo:()=>[spots,spotSports],setGeo:(sp,ss)=>{geoSpots=sp;geoSports=ss},holdGeo:()=>geoHold=true,geoWaiting:()=>!!geoRelease,releaseGeo:()=>geoRelease(),setFilter:v=>filter=v,viewActivity:()=>({visible:filtered(true).map(p=>p.id),markers:compatibleSpots(filter).map(s=>s.id),regions:[...regionsWithRelevantActivity(Date.parse('2026-12-17T10:00:00Z'))],zone:zoneFor(spots.find(s=>s.id===2))}),patches:()=>patches,setCatalogue:next=>{tables.spots=next},updates,renderCount:()=>renderCount,ready:()=>!!release,release:()=>{hold=false;release()},fail:()=>{fail=true;hold=false},recover:()=>{fail=false;hold=false},setRaw:v=>raw=v,signs:()=>signs,photo:p=>refreshPostPhoto(p,()=>true,epoch),rows:()=>posts,setPhotoNode:node=>photoNode=node};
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

for(const view of ['map','home'])test(view+' warm geographical change patches in place without clearing comment drafts or edit state',async()=>{
 const h=harness({view});h.setCatalogue([{id:1},{id:2}]);const before=h.feed,pending=h.refresh();await waitRead(h);
 assert.equal(h.renderCount(),0);assert.equal(h.patches(),1);assert.equal(h.feed,before);
 assert.deepEqual(h.feed,{draft:'unsubmitted comment',editing:'draft edit',opened:true});assert.deepEqual(h.snapshot().ids,['old']);
 h.release();await pending;assert.equal(h.renderCount(),0);assert.deepEqual(h.snapshot().ids,['new']);assert.deepEqual(h.feed,{draft:'unsubmitted comment',editing:'draft edit',opened:true});
});

test('catalogue-only reads before opening a planner also patch a warm view in place',async()=>{
 const h=harness();h.setCatalogue([{id:1},{id:88}]);assert.equal(await h.refreshPostCatalogue(),true);
 assert.equal(h.renderCount(),0);assert.equal(h.patches(),1);assert.deepEqual(h.feed,{draft:'unsubmitted comment',editing:'draft edit',opened:true});
});
test('a renamed spot updates a card while preserving open comments, typed comment and edited comment with cursor',()=>{
 const code=between('function updateActivityCard(','function reconcileActivityGroups(');
 const state=new Function(`
 const document={activeElement:null};const card=p=>p.name;
 function createComment(open=false, draftValue='', editValue='', editing=false){
  const draft={value:draftValue},display={hidden:editing};
  const form={dataset:{commentEdit:'c'},hidden:!editing,elements:{comment:null},closest:()=>({querySelector:()=>display})};
  const edit={value:editValue,selectionStart:2,selectionEnd:5,closest:()=>form,focus(){document.activeElement=this},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}};form.elements.comment=edit;
  return {hidden:!open,draft,form,display,querySelector:()=>draft,querySelectorAll:selector=>selector.includes(':not')&&!editing?[]:[form]};
 }
 let comments=createComment(true,'draft comment','draft edit',true),html='Original';
 document.activeElement=comments.form.elements.comment;
 const node={querySelector:()=>comments,get innerHTML(){return html},set innerHTML(value){html=value;comments=createComment()}};
 ${code}
 updateActivityCard(node,{kind:'post',item:{name:'Renamed spot'}},'new signature');
 return {html,opened:!comments.hidden,draft:comments.draft.value,editing:!comments.form.hidden,edit:comments.form.elements.comment.value,display:comments.display.hidden,focused:document.activeElement===comments.form.elements.comment,cursor:[document.activeElement.selectionStart,document.activeElement.selectionEnd]};
 `)();
 assert.deepEqual(state,{html:'Renamed spot',opened:true,draft:'draft comment',editing:true,edit:'draft edit',display:true,focused:true,cursor:[2,5]});
});

const tokyo={id:2,country:'Japan',region:'Tokyo',timezone:'Asia/Tokyo'};
const report={id:'report',spot_id:2,sport_id:1,created_at:'2026-12-17T09:00:00Z',comments:[],photo_url:null};
const association={spot_id:2,sport_id:1};
test('post arriving after catalogue read resolves missing geography before publication; only unique missing IDs are fetched',async()=>{
 const h=harness();h.setFilter('1');h.setRaw([report,{...report,id:'second'},{id:'global',spot_id:null,sport_id:1}]);h.setGeo([tokyo],[association]);h.holdGeo();
 const pending=h.refresh();await waitRead(h);h.release();for(let i=0;i<30&&!h.geoWaiting();i++)await Promise.resolve();assert.ok(h.geoWaiting());
 assert.deepEqual(h.snapshot().ids,['old']);h.releaseGeo();assert.equal(await pending,true);
 assert.deepEqual(h.geoReads,[['spots',[2]],['spot_sports',[2]]]);assert.deepEqual(h.viewActivity(),{visible:['report','second','global'],markers:[1,2],regions:['geo:japan:tokyo'],zone:'Asia/Tokyo'});assert.equal(h.renderCount(),0);
});
test('known spot missing sport link is repaired; incomplete lookup keeps last activity and exposes retry',async()=>{
 const h=harness();h.setCatalogue([{id:1},tokyo]);h.setFilter('1');h.setRaw([report]);h.recover();h.setGeo([tokyo],[]);
 assert.equal(await h.refresh(),false);assert.deepEqual(h.snapshot().ids,['old']);assert.match(h.snapshot().status,/previously loaded/);assert.deepEqual(h.viewActivity().markers,[1]);
 h.setGeo([tokyo],[association]);assert.equal(await h.refresh(),true);assert.deepEqual(h.viewActivity().visible,['report']);assert.deepEqual(h.viewActivity().markers,[1,2]);assert.equal(h.geo()[0].length,2);
});
test('Worldwide and already compatible posts do not incur geographic lookups',async()=>{
 const h=harness();h.setRaw([{...report,spot_id:1},{...report,id:'global',spot_id:null}]);h.recover();assert.equal(await h.refresh(),true);assert.deepEqual(h.geoReads,[]);
});
