
const main=document.querySelector('#main'), nav=document.querySelector('nav');
// One session catalogue. Recent and historical ranges are replaced atomically, never copied into a separate preview.
let sessions=[],sessionsState='idle',sessionHistoryState='idle',sessionsToken=0,sessionRequest=null,sessionDetailRequest=null,sessionScope='region',pastSessionLimit=10;
let seenSessions=new Set();
let sessionSaveWarning='';
const sessionRefreshFailed={recent:false,history:false};
function sessionSeenKey(){return '12side-dev-seen-sessions-v1:'+user?.id}
function loadSeenSessions(){seenSessions=new Set();try{const saved=JSON.parse(localStorage.getItem(sessionSeenKey())||'[]');if(Array.isArray(saved))seenSessions=new Set(saved.filter(x=>typeof x==='string'))}catch{}}
function saveSeenSessions(){try{localStorage.setItem(sessionSeenKey(),JSON.stringify([...seenSessions]))}catch{}}
function sessionInRegion(s){return region==='Worldwide'||spots.some(x=>x.id===s.spot_id&&inRegion(x))}
function sessionIsToday(s,now=Date.now()){const zone=zoneFor(spots.find(x=>x.id===s.spot_id));return dayKey(s.starts_at,zone)===dayKey(now,zone)}
function sessionIsActive(s,now=Date.now()){const zone=zoneFor(spots.find(x=>x.id===s.spot_id));return localDayNumber(s.starts_at,zone)>=localDayNumber(now,zone)}
const activeSessions=(now=Date.now())=>sessionsState==='ready'?sessions.filter(s=>sessionIsActive(s,now)):[];
function isNewSession(s){return s.organizer_id!==user?.id&&sessionIsActive(s)&&!seenSessions.has(s.id)}
function updateSessionBadge(){
 const button=nav.querySelector('[data-tab="sessions"]'),badge=button?.querySelector('.session-new-badge');if(!badge)return;
 const count=user&&profile?activeSessions().filter(s=>sessionInRegion(s)&&isNewSession(s)).length:0;
 badge.hidden=!count;badge.textContent=count>99?'99+':String(count);button.classList.toggle('has-new-sessions',!!count);button.setAttribute('aria-label',count?'Sessions, '+count+' new in selected region':'Sessions');
}
function markDisplayedSessionsSeen(rows){let changed=false;for(const row of rows){if(!seenSessions.has(row.id)){seenSessions.add(row.id);changed=true}}if(changed)saveSeenSessions();updateSessionBadge()}
async function refreshActiveSessions(){
 if(!user||!profile||document.hidden)return;
 const detail=['shared-session','notification-session'].includes(tab)?sessionDetailInfo():null;
 const needsDetail=detail?.id&&(detail.state==='error'||(detail.state==='ready'&&detail.row&&Date.parse(detail.row.starts_at)<Date.now()-48*60*60*1000));
 const e=epoch,uid=user.id,snapshot=refreshSessionSnapshot();
 if(!needsDetail)return snapshot;
 // The recent range covers active/recent details. Only older or failed detail reads need a targeted lookup.
 await snapshot;
 if(e!==epoch||user?.id!==uid)return;
 const current=sessionDetailInfo();
 if(current?.kind===detail.kind&&current.id===detail.id&&current.state!=='loading'&&(current.state==='error'||current.row)){
  await loadSessionDetail(detail.kind,detail.id,{background:true});
 }
}

let inbox=[],inboxState='idle',inboxCount=0,inboxRequest=null,inboxWriteGeneration=0,inboxLimit=50,inboxRequestedLimit=50,inboxReloadFailed=false,inboxReturn=null,notificationPost=null,notificationPostState='idle',notificationPostToken=0,notificationPostRequest=null,inboxMore=false,notificationSessionId=null,notificationSessionState='idle',notificationSessionToken=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Original line icons, shared by the Deep Atlantic visual theme. No network dependencies.
const uiPaths={"pin":"<path d=\"M20 10c0 5.1-8 10.5-8 10.5S4 15.1 4 10a8 8 0 1 1 16 0Z\"/><circle cx=\"12\" cy=\"10\" r=\"2.5\"/>","pinPlus":"<path d=\"M19 10.2c0 4.7-7 10-7 10s-7-5.3-7-10a7 7 0 0 1 14 0Z\"/><path d=\"M12 7v6m-3-3h6\"/>","chevron":"<path d=\"m6 9 6 6 6-6\"/>","plus":"<path d=\"M12 5v14M5 12h14\"/>","refresh":"<path d=\"M20 11a8 8 0 1 0-2.3 6.6M20 5v6h-6\"/>","locate":"<circle cx=\"12\" cy=\"12\" r=\"7.5\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M12 1.5v3m0 15v3M1.5 12h3m15 0h3\"/>","calendar":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2.5\"/><path d=\"M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2\"/>","calendarPlus":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2.5\"/><path d=\"M7 3v4m10-4v4M3 10h18m-9 3v5.5M9.25 15.75h5.5\"/>","clock":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>","wind":"<path d=\"M3 8h11a2.5 2.5 0 1 0-2.5-2.5M2 12h18a2 2 0 1 1-2 2M4 16h9a2.5 2.5 0 1 1-2.5 2.5\"/>","heart":"<path d=\"M20.8 8.1c0 4.1-4.5 7.4-8.8 11.1C7.7 15.5 3.2 12.2 3.2 8.1A4.6 4.6 0 0 1 12 6.2a4.6 4.6 0 0 1 8.8 1.9Z\"/>","comment":"<path d=\"M20.8 11.4a7.9 7.9 0 0 1-8 7.7c-1.4 0-2.8-.3-4-.9L4 20l.9-4.2a7.5 7.5 0 0 1-1.6-4.4 8 8 0 0 1 8.7-7.7 8 8 0 0 1 8.8 7.7Z\"/>"};
function uiIcon(name,size=18,extra=''){const path=uiPaths[name==='heartFilled'?'heart':name];return '<svg class="ui-icon'+(extra?' '+extra:'')+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(name==='heartFilled'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(path||'')+'</svg>'}
const redirect='https://martinmarkpalmisano.github.io/12side-dev/';
let db, user=null, profile=null, spots=[], sports=[], spotSports=[], posts=[], tab='map', filter='', selected=null,map=null,busy=false,epoch=0,mode='login',notice='';
const checked=r=>{if(r.error)throw r.error;return r.data};
const msg=e=>e?.message||String(e);
const shareTargetKey='12side-dev-share-target-v1';
function parseShareTarget(p){const spot=p.get('spot'),session=p.get('session');if(spot&&!session&&/^[1-9][0-9]{0,15}$/.test(spot)&&Number.isSafeInteger(Number(spot)))return {kind:'spot',id:spot};if(session&&!spot&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session))return {kind:'session',id:session.toLowerCase()};return null}
let pendingShare=(()=>{const p=new URLSearchParams(location.search);const target=parseShareTarget(p);try{if(p.has('spot')||p.has('session')){sessionStorage.removeItem(shareTargetKey);if(target)sessionStorage.setItem(shareTargetKey,JSON.stringify({...target,at:Date.now()}));return target}const saved=JSON.parse(sessionStorage.getItem(shareTargetKey)||'null');if(saved&&Date.now()-saved.at<86400000&&Date.now()>=saved.at)return parseShareTarget(new URLSearchParams({[saved.kind]:saved.id}));sessionStorage.removeItem(shareTargetKey)}catch{}return target})();
function consumeShare(){const target=pendingShare;pendingShare=null;try{sessionStorage.removeItem(shareTargetKey);const u=new URL(location.href);u.searchParams.delete('spot');u.searchParams.delete('session');history.replaceState(history.state,'',u.href)}catch{}return target}
function shareButton(kind,id){return '<button type="button" class="secondary share-action" style="flex-shrink:0" data-share-'+kind+'="'+esc(id)+'" aria-label="Share '+kind+'" title="Share '+kind+'"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-4 4 4-4 4 4M5 10H3v11h18V10h-2"/></svg> Share</button>'}
async function shareDestination(kind,id){const item=kind==='spot'?spots.find(x=>String(x.id)===id):sessionById(id);if(!item)return;const spot=kind==='spot'?item:spots.find(x=>x.id===item.spot_id);const sport=kind==='session'?sports.find(x=>x.id===item.sport_id):null;const title=kind==='spot'?(spot?.name||'Spot')+' on 12side':(sport?.name||'Riding')+' session at '+(spot?.name||'a spot');const u=new URL(redirect);u.searchParams.set(kind,id);const url=u.href;const date=kind==='session'?new Date(item.starts_at).toLocaleString(undefined,{timeZone:zoneFor(spot),weekday:'short',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}):'';const text=kind==='spot'?'Discover '+(spot?.name||'this spot')+' on 12side. Find your spot. Find your crew.':title+' · '+date+' · View on 12side.';if(navigator.share){try{await navigator.share({title,text,url});return}catch(err){if(err?.name==='AbortError')return}}try{await navigator.clipboard.writeText(text+'\n'+url);alert('Invitation copied.')}catch{window.prompt('Copy this invitation:',text+'\n'+url)}}
let sharedSessionId=null,sharedSessionState='idle',sharedSessionToken=0;
function renderSharedSession(){renderSessionDetail('shared')}
function loadSharedSession(id){return loadSessionDetail('shared',id)}
function applyShareTarget(){const target=consumeShare();if(!target)return false;locationRequest++;filter='';localCenter=null;if(target.kind==='spot'){const spot=spots.find(x=>String(x.id)===target.id);if(!spot){notice='This shared spot is no longer available.';return true}region=spotRegionKey(spot)||'Worldwide';selected=spot.id;tab='map';return true}sharedSessionId=target.id;sharedSessionState='loading';tab='shared-session';void loadSharedSession(target.id);return true}

function clearMap(){if(map){map.remove();map=null}markers.clear()}
function authScreen(){updateBell();document.querySelector('#region-menu')?.remove();clearMap();nav.style.display='none';main.innerHTML='<div class="auth-intro"><div class="eyebrow">Find your crew</div><h1>'+ (mode==='signup'?'Create your account':mode==='reset'?'Reset password':mode==='recover'?'Choose a new password':'Welcome to 12side')+'</h1><p class="muted">Connect with riders near you.</p></div>'+(pendingShare?'<p class="notice">Sign in or create an account to open the shared '+esc(pendingShare.kind)+'.</p>':'')+((mode==='login'||mode==='signup')?'<button type="button" class="secondary wide google-login" data-google-login="1"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.24 5.48-4.76 7.18l7.73 6C44.42 38.03 46.98 31.91 46.98 24.55z"/><path fill="#FBBC05" d="M10.53 28.59A14.41 14.41 0 0 1 9.75 24c0-1.59.27-3.13.78-4.59l-7.98-6.19C.91 16.47 0 20.12 0 24s.91 7.53 2.56 10.78z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.88 2.3-8.18 2.3-6.26 0-11.57-4.23-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48z"/></svg>Continue with Google</button><div class="auth-divider"><span>or continue with email</span></div>':'')+'<form id="auth" class="card">'+(mode==='signup'?'<label for="auth-name">Display name</label><input id="auth-name" name="name" required maxlength="80" autocomplete="nickname">':'')+(mode==='recover'?'':'<label for="auth-email">Email</label><input id="auth-email" name="email" type="email" required autocomplete="email">')+(mode==='reset'?'':'<label for="auth-password">Password</label><input id="auth-password" name="password" type="password" required minlength="8" autocomplete="'+(mode==='login'?'current-password':'new-password')+'">')+'<button class="primary wide">'+(mode==='signup'?'Sign up':mode==='reset'?'Send reset link':mode==='recover'?'Save new password':'Sign in')+'</button></form><p role="status">'+esc(notice)+'</p><div class="actions"><button class="secondary" data-mode="login">Sign in</button><button class="secondary" data-mode="signup">Create account</button><button class="secondary" data-mode="reset">Forgot password?</button></div><div class="legal-links" style="text-align:center;margin:20px 0;font-size:13px"><a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a></div>'}
let region='Worldwide',defaultRegion='Worldwide',preferencesReady=false,qualifiedPreferenceReady=false,regionPreferenceNeedsChoice=false;
let locationRequest=0,localCenter=null;
const nearbyLimitKm=150;
function distanceKm(a,b,c,d){const rad=Math.PI/180, x=(c-a)*rad,y=(d-b)*rad;const h=Math.sin(x/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin(y/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)))}
function locateUser(manual=false){
 if(!user||!spots.length)return;
 const token=++locationRequest,sessionEpoch=epoch;
 if(!navigator.geolocation){if(manual){notice='Location is not supported on this device. Choose a region manually.';render()}return}
 navigator.geolocation.getCurrentPosition(pos=>{
  if(token!==locationRequest||sessionEpoch!==epoch||!user||tab!=='map'||selected!==null&&!manual)return;
  const {latitude,longitude}=pos.coords;
  const nearest=spots.reduce((best,spot)=>{const km=distanceKm(latitude,longitude,spot.latitude,spot.longitude);return !best||km<best.km?{spot,km}:best},null);
  const nearby=nearest&&nearest.km<=nearbyLimitKm&&spotRegionKey(nearest.spot);
  region=nearby?spotRegionKey(nearest.spot):manual?'Worldwide':fallbackRegion();
  localCenter=!nearby&&manual?[latitude,longitude]:null;
  selected=null;notice=!nearby?(manual?'No registered spots nearby. Explore the world map or choose a region.':'No registered spots nearby. Showing your default region.') : '';render();
 },err=>{
  if(token!==locationRequest||sessionEpoch!==epoch||!user||tab!=='map')return;
  if(manual){notice='Location unavailable. You can still select a region manually.';render()}
 },{enableHighAccuracy:false,timeout:10000,maximumAge:60000});
}
// Geographic identity is country-scoped; human-readable geocoder labels are not IDs.
// Keep the fallback key in sync with supabase/16_region_identity.sql. The server column wins when present.
function geoLabel(value){return String(value??'').trim().replace(/\s+/g,' ')}
function geoNorm(value){return geoLabel(value).toLowerCase()}
function canonicalCountryLabel(value){const name=geoLabel(value),key=geoNorm(name);return ['italy','italia'].includes(key)?'Italy':['spain','españa'].includes(key)?'Spain':name||'Other'}
function canonicalRegionLabel(country,value){
 const name=geoLabel(value),key=geoNorm(name),c=geoNorm(canonicalCountryLabel(country));
 if(c==='italy'&&['puglia','apulia'].includes(key))return 'Apulia';
 if(c==='spain'&&['gran canaria','canary islands'].includes(key))return 'Canary Islands';
 return name;
}
function regionKeyFromLabels(country,regionName){
 const name=canonicalRegionLabel(country,regionName),encode=value=>geoNorm(value).replace(/%/g,'%25').replace(/:/g,'%3a');
 return name?'geo:'+encode(canonicalCountryLabel(country))+':'+encode(name):null;
}
function spotRegionKey(spot){return spot?.region_key||regionKeyFromLabels(spot?.country,spot?.region)}
function inRegion(spot,key=region){return key==='Worldwide'||spotRegionKey(spot)===key}
function availableRegion(key){return key==='Worldwide'||spots.some(s=>spotRegionKey(s)===key)}
function regionCatalogue(){
 const rows=new Map();
 for(const spot of spots){
  const key=spotRegionKey(spot);if(!key)continue;
  const country=canonicalCountryLabel(spot.country),name=canonicalRegionLabel(country,spot.region);
  if(!rows.has(key))rows.set(key,{key,country,name,count:0});
  rows.get(key).count++;
 }
 return [...rows.values()];
}
function regionGroups(){
 const groups=new Map();
 for(const entry of regionCatalogue()){
  const key=geoNorm(entry.country);if(!groups.has(key))groups.set(key,{country:entry.country,regions:[]});
  groups.get(key).regions.push(entry);
 }
 return [...groups.values()].sort((a,b)=>a.country.localeCompare(b.country,'en')).map(g=>({...g,regions:g.regions.sort((a,b)=>a.name.localeCompare(b.name,'en'))}));
}
function regionLabel(key){
 if(key==='Worldwide')return 'Worldwide';
 const entries=regionCatalogue(),entry=entries.find(x=>x.key===key);
 if(!entry)return 'Region';
 return entries.some(x=>x.key!==key&&geoNorm(x.name)===geoNorm(entry.name))?entry.name+' · '+entry.country:entry.name;
}
function groupSpotOptions(available,selectedSpot){
 const groups=new Map();
 for(const spot of available){const key=spotRegionKey(spot);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(spot)}
 return [...groups].map(([key,rows])=>'<optgroup label="'+esc(key?regionLabel(key):'Other')+'">'+rows.map(s=>'<option value="'+s.id+'" '+(String(s.id)===String(selectedSpot)?'selected':'')+'>'+esc(s.name)+'</option>').join('')+'</optgroup>').join('');
}
function legacyRegionCandidates(label){
 if(label==='Worldwide')return ['Worldwide'];
 return [...new Set(spots.filter(s=>geoNorm(canonicalRegionLabel(s.country,s.region))===geoNorm(canonicalRegionLabel(s.country,label))).map(spotRegionKey).filter(Boolean))];
}
function readRegionPreference(data){
 const key=data?.default_region_key,label=data?.default_region||'Worldwide';
 if(key)return {key:availableRegion(key)?key:'Worldwide',needsChoice:!availableRegion(key)};
 const candidates=legacyRegionCandidates(label);
 return {key:candidates.length===1?candidates[0]:'Worldwide',needsChoice:candidates.length!==1};
}
function legacyPreferenceValue(key){
 if(key==='Worldwide')return 'Worldwide';
 // Old backends can represent only unambiguous human-readable names. Never save an ambiguous one.
 const labels=[...new Set(spots.filter(s=>spotRegionKey(s)===key).map(s=>s.region))];
 return labels.find(name=>{const candidates=legacyRegionCandidates(name);return candidates.length===1&&candidates[0]===key})||null;
}
const regionSpots=()=>spots.filter(s=>inRegion(s));
const supportsSport=(spotId,sportId)=>spotSports.some(row=>String(row.spot_id)===String(spotId)&&String(row.sport_id)===String(sportId));
const compatibleSpots=sportId=>regionSpots().filter(s=>!sportId||supportsSport(s.id,sportId));
const postCompatibleSpots=sportId=>spots.filter(s=>sportId&&supportsSport(s.id,sportId)).sort((a,b)=>Number(inRegion(b))-Number(inRegion(a))||String(spotRegionKey(a)||'').localeCompare(String(spotRegionKey(b)||''))||a.name.localeCompare(b.name));
let composeSpot=null,composeSport='',composeRegion=null,composeReturnTab='map';
const composeSpotsFor=sportId=>postCompatibleSpots(sportId).filter(s=>(composeSpot===null||s.id===composeSpot)&&(composeRegion===null||inRegion(s,composeRegion)));
const canPostWorldwide=()=>composeRegion==='Worldwide'&&composeSpot===null;
const postRegionHasChoices=()=>sports.some(s=>canPostWorldwide()||composeSpotsFor(s.id).length);
function postSportOptions(){const available=composeRegion!==null?sports.filter(s=>canPostWorldwide()||composeSpotsFor(s.id).length):composeSpot===null?sports:sports.filter(s=>supportsSport(composeSpot,s.id));const preferred=available.find(s=>String(s.id)===composeSport)||available[0];return available.map(s=>'<option value="'+s.id+'" '+(s===preferred?'selected':'')+'>'+esc(s.name)+'</option>').join('')}
function postSpotOptions(sportId,preferred){const available=composeSpotsFor(sportId),worldwide=canPostWorldwide()&&sports.some(s=>String(s.id)===String(sportId)),globalSelected=worldwide&&preferred==='worldwide';if(!available.length&&!worldwide)return '<option value="">No compatible spots</option>';return '<option value="" '+(!globalSelected&&!available.some(s=>String(s.id)===String(preferred))?'selected':'')+'>Choose a spot</option>'+(worldwide?'<option value="worldwide" '+(globalSelected?'selected':'')+'>Worldwide (no spot)</option>':'')+groupSpotOptions(available,preferred)}
function postLocationChoice(sportId,value){if(!sports.some(s=>String(s.id)===String(sportId)))throw Error('Choose a sport.');if(value==='worldwide'&&canPostWorldwide())return null;const spot=composeSpotsFor(sportId).find(s=>String(s.id)===value);if(!spot)throw Error('Choose a spot compatible with your sport and selected region.');return spot.id}
function updatePostSpots(){
 const form=document.querySelector('#post');if(!form)return;
 const sport=form.elements.sport,spot=form.elements.spot,previous=spot.value;
 spot.innerHTML=postSpotOptions(sport.value,previous||composeSpot||selected);
 spot.disabled=!sport.value||(!canPostWorldwide()&&!composeSpotsFor(sport.value).length);
 form.querySelector('button[type="submit"],button.primary').disabled=spot.disabled||!sport.value;
 form.dataset.initialSport??=sport.value;
 form.dataset.initialSpot??=spot.value;
}
function postRegionLabel(){return 'Spot'+(composeRegion!==null?' ('+(composeRegion==='Worldwide'?'all regions':regionLabel(composeRegion))+')':composeSpot===null?' (all regions)':'')}
function changePostRegion(next){
 const form=document.getElementById('post');
 if(!form||next===region)return;
 if(pendingPhotoPosts.has(form)){alert('Check publication or leave this draft before changing region.');return}
 if(!availableRegion(next))return;
 locationRequest++;localCenter=null;notice='';region=next;selected=null;
 composeSport=form.elements.sport.value;composeSpot=null;composeRegion=next;
 regionMenu();
 form.elements.sport.innerHTML=postSportOptions();
 document.getElementById('post-spot-label').textContent=postRegionLabel();
 document.getElementById('post-region-empty').hidden=postRegionHasChoices();
 const back=document.getElementById('post-create-back');if(back){back.dataset.tab=composeReturnTab;back.textContent=composeReturnTab==='home'?'← Back to Beach':'← Back to map'}
 updatePostSpots();updateSessionBadge();if(user&&profile)void refreshActiveSessions();
}
document.addEventListener('change',e=>{
 if(e.target.matches('#post select[name="sport"]'))updatePostSpots();
 if(e.target.id==='default-region'){
  const status=document.getElementById('region-save-status');
  if(status)status.hidden=true;
 }
});
const zoneFor=s=>s?.timezone||(s?.country==='Italy'?'Europe/Rome':'Atlantic/Canary');
const dayFormats=new Map();
const dayKey=(d,zone)=>{if(!dayFormats.has(zone))dayFormats.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));return dayFormats.get(zone).format(new Date(d))};
const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const daySignature=()=>[...new Set([...spots.map(zoneFor),deviceZone()])].sort().map(z=>z+':'+dayKey(Date.now(),z)).join('|');
// A post is relevant for its local publication day or a new existing comment; likes never revive it.
function postIsRelevant(p,now=Date.now(),zone=zoneFor(spots.find(s=>s.id===p.spot_id))){const today=dayKey(now,zone);const isToday=value=>value!=null&&Number.isFinite(Date.parse(value))&&dayKey(value,zone)===today;return isToday(p.created_at)||(p.comments||[]).some(c=>isToday(c.created_at))}
function fallbackRegion(){return availableRegion(defaultRegion)?defaultRegion:'Worldwide'}
function defaultRegionOptions(){
 const option=(key,name)=>'<option value="'+esc(key)+'" '+(key===fallbackRegion()?'selected':'')+'>'+esc(name)+'</option>';
 return option('Worldwide','Worldwide')+regionGroups().map(g=>'<optgroup label="'+esc(g.country)+'">'+g.regions.map(r=>option(r.key,r.name)).join('')+'</optgroup>').join('');
}
function regionMenu(){if(!availableRegion(region))region=fallbackRegion();const label=regionLabel(region),area=document.querySelector('#area');area.innerHTML=uiIcon('pin',15)+'<span class="area-label">'+esc(label)+'</span>'+uiIcon('chevron',13,'area-chevron');area.setAttribute('aria-label','Select region: '+label);area.title=label+' · Select region';updateRegionActivityHints()}
// Activity across all regions: the same relevance rules as the Map markers.
function regionsWithRelevantActivity(now=Date.now()){
 const active=new Set(),byId=new Map(spots.map(s=>[s.id,s]));
 if(activityState==='ready')for(const p of posts){if(p.spot_id===null||(filter&&String(p.sport_id)!==filter))continue;const spot=byId.get(p.spot_id);if(spotRegionKey(spot)&&postIsRelevant(p,now,zoneFor(spot)))active.add(spotRegionKey(spot))}
 // Session presence is independent of whether the posts have loaded.
 const relevantSessions=activeSessions(now);
 for(const session of relevantSessions){if(filter&&String(session.sport_id)!==filter)continue;const spot=byId.get(session.spot_id);if(spotRegionKey(spot))active.add(spotRegionKey(spot))}
 return active;
}
function updateRegionActivityHints(){
 const menu=document.getElementById('region-menu');if(!menu)return;
 const active=regionsWithRelevantActivity();
 for(const row of menu.querySelectorAll('.region-country-regions .region-option[data-region]')){
  const has=active.has(row.dataset.region);row.classList.toggle('region-has-activity',has);
  if(has){row.setAttribute('aria-label',regionLabel(row.dataset.region)+', '+row.querySelector('.region-count').textContent.replace(' ✓','')+', relevant activity');row.title='Relevant activity'}else{row.removeAttribute('aria-label');row.removeAttribute('title')}
 }
}
function selectCommunityRegion(next){
 if(!availableRegion(next))return;
 locationRequest++;localCenter=null;notice='';region=next;selected=null;document.querySelector('#region-menu')?.remove();
 if(tab==='sessions'){
  // Region changes are UI changes, even when the next session snapshot is byte-identical.
  pastSessionLimit=10;sessionScope='region';render();void loadSessions();
 }else{render();void refreshActiveSessions()}
}
function chooseRegion(){
 const old=document.querySelector('#region-menu');if(old){old.remove();return}
 const el=document.createElement('div');el.id='region-menu';el.className='card';el.style.cssText='position:fixed;top:'+Math.round(document.querySelector('header').getBoundingClientRect().bottom+6)+'px;left:50%;transform:translateX(-50%);z-index:2000;width:min(320px,calc(100vw - 24px));max-height:70vh;overflow:auto;margin:0';
 const row=(key,name,count)=>'<button class="secondary wide region-option'+(key===region?' region-selected':'')+'" data-region="'+esc(key)+'" aria-pressed="'+(key===region)+'"><span>'+esc(name)+'</span><span class="region-count">'+count+' '+(count===1?'spot':'spots')+(key===region?' ✓':'')+'</span></button>';
 el.innerHTML='<div class="region-worldwide">'+row('Worldwide','Worldwide',spots.length)+'</div>'+regionGroups().map(({country,regions})=>{const active=regions.some(r=>r.key===region);return '<details name="region-country" class="region-country-group"><summary class="region-country-heading'+(active?' region-selected':'')+'"><span class="region-country-name">'+esc(country)+'</span><span class="region-count">'+regions.length+' '+(regions.length===1?'region':'regions')+(active?' ✓':'')+'</span><span class="region-chevron" aria-hidden="true"></span></summary><div class="region-country-regions">'+regions.map(r=>row(r.key,r.name,r.count)).join('')+'</div></details>'}).join('');
 document.body.appendChild(el);updateRegionActivityHints();
}

const dailyCount=(id,now=Date.now())=>{const zone=zoneFor(spots.find(s=>s.id===id));return filtered().filter(p=>p.spot_id===id&&postIsRelevant(p,now,zone)).length};
let renderedDay='',sessionRenderedDay='',markers=new Map();
const POST_FIELDS='*,author:profiles!posts_user_id_fkey(display_name),comments(id,content,created_at,user_id,author:profiles!comments_user_id_fkey(display_name)),likes(user_id)';
function postCursorFilter(row){
 // PostgREST .or() uses raw filter syntax. These values come from the DB, but
 // still escape them and retain the original timestamp (including microseconds).
 const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 if(!row?.id||!Number.isFinite(Date.parse(row.created_at)))throw Error('Invalid post cursor');
 const created=quote(row.created_at),id=quote(row.id);
 return 'created_at.lt.'+created+',and(created_at.eq.'+created+',id.lt.'+id+')';
}
async function fetchAllPosts(){
 // A moving offset can duplicate or skip an existing post during concurrent
 // inserts/deletes. The immutable (created_at,id) cursor anchors each page.
 const rows=[],ids=new Set(),pageSize=100;let cursor=null;
 for(;;){
  let query=db.from('posts').select(POST_FIELDS).order('created_at',{ascending:false}).order('id',{ascending:false});
  if(cursor)query=query.or(postCursorFilter(cursor));
  const batch=checked(await query.range(0,pageSize-1));
  for(const row of batch){
   // A correct strict cursor never repeats an ID. Do not publish a partial
   // or ambiguous snapshot if the backend unexpectedly returns overlap.
   if(!row?.id||ids.has(row.id))throw Error('Post pagination returned an invalid or repeated ID');
   ids.add(row.id);rows.push(row);
  }
  if(batch.length<pageSize)return rows;
  cursor=batch[batch.length-1];
 }
}
// Track full catalogue writers so a targeted session lookup cannot be overwritten by an older read.
// Activity rows depend on both their physical spot and its sport association.
// Worldwide posts have no spot and never trigger a geographic lookup.
function missingActivitySpotIds(rows,locations=spots,associations=spotSports){
 const known=new Set(locations.map(s=>s.id)),pairs=new Set(associations.map(s=>JSON.stringify([s.spot_id,s.sport_id])));
 return [...new Set(rows.filter(r=>r.spot_id!=null&&(!known.has(r.spot_id)||!pairs.has(JSON.stringify([r.spot_id,r.sport_id])))).map(r=>r.spot_id))];
}
// Read each catalogue in primary key order. A server cap can make a page
// shorter than requested. Use the filtered total and the actual row count.
async function readCatalogueRows(table,valid,spotIds=null){
 const links=table==='spot_sports',key=links?'spot_id':'id',pageSize=500;
 const rows=[],seen=new Set();
 let total=null;
 while(valid()){
  const result=await bounded(()=>{
   let query=db.from(table).select(links?'spot_id,sport_id':'*',{count:'exact'});
   if(spotIds)query=query.in(key,spotIds);
   query=query.order(key);
   if(links)query=query.order('sport_id');
   return query.range(rows.length,rows.length+pageSize-1);
  },'Load '+table);
  if(!valid())return null;
  const page=checked(result);
  if(result.count!=null){
   if(total!==null&&total!==result.count)throw Error('Catalogue changed during loading. Please refresh.');
   total=result.count;
  }
  for(const row of page){
   const id=links?row.spot_id+':'+row.sport_id:row.id;
   if(row[key]==null||(links&&row.sport_id==null)||seen.has(id))throw Error('Invalid or repeated catalogue entry. Please refresh.');
   seen.add(id);rows.push(row);
  }
  if(total===null?page.length<pageSize:rows.length===total)return rows;
  if(!page.length||(total!==null&&rows.length>total))throw Error('Incomplete catalogue. Please refresh.');
 }
 return null;
}
function readCatalogue(valid){
 return Promise.all(['spots','sports','spot_sports'].map(table=>readCatalogueRows(table,valid)));
}
async function readActivityGeography(ids){
 const locations=[],associations=[],e=epoch,uid=user?.id;
 const valid=()=>e===epoch&&user?.id===uid;
 for(let i=0;i<ids.length;i+=100){
  const batch=ids.slice(i,i+100);
  const [sp,ss]=await Promise.all([
   readCatalogueRows('spots',valid,batch),
   readCatalogueRows('spot_sports',valid,batch)
  ]);
  if(!valid())return null;
  locations.push(...sp);associations.push(...ss);
 }
 return [locations,associations];
}
// Validate the complete resulting snapshot before mutating any catalogue state.
// Merge only missing information; never replace a newer spot or association.
function mergeActivityGeography(rows,[locations,associations]){
 const remaining=missingActivitySpotIds(rows);if(!remaining.length)return false;
 const wanted=new Set(remaining),known=new Set(spots.map(s=>s.id)),pairs=new Set(spotSports.map(s=>JSON.stringify([s.spot_id,s.sport_id])));
 const nextSpots=[...spots,...locations.filter(s=>wanted.has(s.id)&&!known.has(s.id))].sort((a,b)=>a.id-b.id);
 const nextAssociations=[...spotSports,...associations.filter(s=>wanted.has(s.spot_id)&&!pairs.has(JSON.stringify([s.spot_id,s.sport_id])))];
 if(missingActivitySpotIds(rows,nextSpots,nextAssociations).length)throw Error('Activity spot or sport association unavailable. Retry the refresh.');
 spots=nextSpots;spotSports=nextAssociations;return true;
}
let postCatalogueRequest=null,activityWriteGeneration=0;
async function refreshPostCatalogue(){
 const e=epoch,uid=user?.id;
 if(!uid)return false;
 if(postCatalogueRequest?.epoch===e)return postCatalogueRequest.promise;
 const priorRefresh=refreshPromise,priorNotification=notificationPostRequest?.promise;
 const request={epoch:e,promise:null};postCatalogueRequest=request;
 request.promise=(async()=>{
  if(priorRefresh)await priorRefresh;
  if(priorNotification){try{await priorNotification}catch{}}
  if(e!==epoch||user?.id!==uid)return false;
  const read=()=>readCatalogue(()=>e===epoch&&user?.id===uid);
  let data;
  try{data=await read()}catch(err){if(!expired(err))throw err;if(!await ensureSession(true))return false;data=await read()}
  if(e!==epoch||user?.id!==uid)return false;
  const changed=catalogueSignature(spots,sports,spotSports)!==catalogueSignature(...data);
  [spots,sports,spotSports]=data;
  if(changed)patchCatalogueView();
  return true;
 })();
 try{return await request.promise}finally{if(postCatalogueRequest===request)postCatalogueRequest=null}
}
// Refresh data without blanking already-loaded activity or recreating Leaflet.
function activityHintHTML(){return activityState==='ready'?(activityReloadFailed?'<p class="muted" role="status">Refresh unavailable. Showing previously loaded activity.</p>':''):'<p class="muted" role="status">'+(activityState==='error'?'Activity unavailable. Tap Refresh to retry.':'Loading community activity…')+'</p>'}
function patchActivityStatus(){const el=document.getElementById('community-activity-status');if(el){const html=activityHintHTML();if(el.innerHTML!==html)el.innerHTML=html}}
function patchActivityNotice(){const el=main.querySelector('[data-view-notice]');if(!notice){el?.remove();return}if(el&&el.textContent===notice)return;el?.remove();main.insertAdjacentHTML('afterbegin','<p data-view-notice class="notice'+(tab==='map'&&notice.startsWith('No registered spots nearby.')?' map-nearby-notice':'')+'" role="status">'+esc(notice)+'</p>')}
function refreshActivityView(){
 if(tab==='profile'&&profileSettings&&document.getElementById('profile')){patchActivityNotice();return}
 if(tab==='map'&&document.getElementById('map-activity-feed')){patchActivityStatus();refreshMapSessionActivity();patchActivityNotice();updateRegionActivityHints();return}
 if(tab==='home'&&document.getElementById('beach-feed')){patchActivityStatus();refreshBeachActivity();patchActivityNotice();updateRegionActivityHints();return}
 if(tab==='notification-post'&&document.getElementById('notification-post-feed')){patchNotificationPostView();patchActivityNotice();updateRegionActivityHints();return}
 if(tab==='map'||tab==='home'||tab==='profile'||tab==='rider'||tab==='notification-post')render();
}
function catalogueSignature(sp,sr,ss){return JSON.stringify([sp,sr,ss.slice().sort((a,b)=>String(a.spot_id).localeCompare(String(b.spot_id))||String(a.sport_id).localeCompare(String(b.sport_id)))])}
const photoRequests=new Map();
function patchPostPhoto(post){
 const node=main.querySelector('[data-post-photo="'+CSS.escape(String(post.id))+'"]');if(!node||!post.photo)return;
 const existing=node.querySelector('img');if(existing){if(existing.getAttribute('src')!==post.photo)existing.src=post.photo;return}
 const img=document.createElement('img');img.className='photo';img.src=post.photo;img.alt='Session photo';img.loading='lazy';node.appendChild(img);
}
async function refreshPostPhoto(post,valid,e){
 if(!post.photo_url||post.photo&&post.photoExpiresAt>Date.now()+300000)return;
 const key=e+':'+post.photo_url;
 let task=photoRequests.get(key);
 if(!task){task=bounded(()=>db.storage.from('post-images').createSignedUrl(post.photo_url,3600),'Photo',8000);photoRequests.set(key,task)}
 try{const result=await task;if(!valid())return;const current=posts.find(x=>x.id===post.id&&x.photo_url===post.photo_url);if(current&&result.data?.signedUrl){current.photo=result.data.signedUrl;current.photoExpiresAt=Date.now()+3600000;patchPostPhoto(current)}}
 finally{if(photoRequests.get(key)===task)photoRequests.delete(key)}
}
function missingRegionColumn(err){return ['42703','PGRST204'].includes(err?.code)&&/default_region_key/i.test(msg(err))}
async function fetchRegionPreference(uid){
 const read=fields=>bounded(()=>db.from('rider_preferences').select(fields).eq('user_id',uid).maybeSingle(),'Default region',8000).then(checked);
 try{return {ok:true,qualified:true,data:await read('default_region,default_region_key')}}
 catch(err){
  if(!missingRegionColumn(err))return {ok:false,error:err};
  try{return {ok:true,qualified:false,data:await read('default_region')}}catch(error){return {ok:false,error}}
 }
}
async function saveRegionPreference(choice){
 if(!preferencesReady||!availableRegion(choice))throw Error('Choose an available region.');
 const uid=user.id,e=epoch;
 if(qualifiedPreferenceReady){
  const saved=checked(await bounded(()=>db.rpc('set_default_region_key',{p_region_key:choice}),'Save default region'));if(saved!==choice)throw Error('Default region could not be confirmed. Please retry.');
 }else{
  const label=legacyPreferenceValue(choice);
  if(label===null)throw Error('Saving this region requires the geographic identity database update. Please try again later.');
  const saved=checked(await bounded(()=>db.rpc('set_default_region',{p_region:label}),'Save default region'));if(saved!==label)throw Error('Default region could not be confirmed. Please retry.');
 }
 if(e!==epoch||user?.id!==uid)return false;
 defaultRegion=choice;regionPreferenceNeedsChoice=false;return true;
}
async function refresh(){
 const e=epoch,uid=user.id,valid=()=>e===epoch&&user?.id===uid;
 diagnostic('Loading spot catalogue');
 const [pr,geography,pref]=await Promise.all([
 bounded(()=>db.from('profiles').select('id,display_name,username,bio').eq('id',uid).maybeSingle(),'Profile'),
 readCatalogue(valid),fetchRegionPreference(uid)]);
 if(!valid())return;
 const ownProfile=checked(pr);
 if(!ownProfile){const err=Error('Your rider profile is no longer available. Please sign in again.');err.code='TWELVESIDE_PROFILE_MISSING';throw err}
 const catalogue=[ownProfile,...geography];
 const catalogueChanged=catalogueSignature(spots,sports,spotSports)!==catalogueSignature(...catalogue.slice(1));
 [profile,spots,sports,spotSports]=catalogue;
 if(pref.ok){const resolved=readRegionPreference(pref.data);defaultRegion=resolved.key;regionPreferenceNeedsChoice=resolved.needsChoice;qualifiedPreferenceReady=pref.qualified;preferencesReady=true}else{console.warn('Default region',msg(pref.error))}if(starting)region=fallbackRegion();const openedShare=starting&&pendingShare?applyShareTarget():false;
 const hadActivity=activityState==='ready';
 if(!hadActivity)activityState='loading';
 // On warm screens, reconcile the geographic controls and existing activity nodes in place.
 if(starting)render();
 else if(catalogueChanged&&['map','home'].includes(tab))patchCatalogueView();
 else if(!hadActivity)refreshActivityView();
 if(tab==='map')void loadSessions();else void refreshActiveSessions();
 if(starting){if(!openedShare)locateUser();void refreshInbox(true)}
 diagnostic('Loading community activity');
 const writeGeneration=activityWriteGeneration;
 try{
  const raw=await bounded(()=>fetchAllPosts(),'Community activity',15000);
  // A read started before an acknowledged write is not a valid new snapshot.
  if(!valid()||writeGeneration!==activityWriteGeneration)return false;
  // This refresh owns the catalogue writer slot: never wait on refreshPromise itself.
  const missing=missingActivitySpotIds(raw);
  let repaired=false;
  if(missing.length){
   const geography=await readActivityGeography(missing);
   if(!valid()||writeGeneration!==activityWriteGeneration)return false;
   repaired=mergeActivityGeography(raw,geography);
  }
  const previous=new Map(posts.map(p=>[p.id,p]));
   posts=raw.map(p=>{const old=previous.get(p.id),same=old?.photo_url===p.photo_url;return {...p,photo:same?old?.photo||'':'',photoExpiresAt:same?old?.photoExpiresAt||0:0}});activityState='ready';activityReloadFailed=false;
   if(repaired)patchCatalogueView();
 }catch(err){if(!valid()||writeGeneration!==activityWriteGeneration)return false;if(expired(err))throw err;if(!hadActivity)activityState='error';else activityReloadFailed=true;console.warn('[12side activity]',msg(err))}
 if(!valid())return;
 refreshActivityView();
 if(activityState!=='ready')return;
 // Sign only missing/expiring photos, patching individual image nodes as they arrive.
 void Promise.allSettled(posts.map(p=>refreshPostPhoto(p,valid,e)));
 return !activityReloadFailed;
}
const filtered=(includeWorldwide=false)=>{const ids=new Set(regionSpots().map(s=>s.id));return posts.filter(p=>(ids.has(p.spot_id)||(includeWorldwide&&region==='Worldwide'&&p.spot_id===null))&&(!filter||String(p.sport_id)===filter))};
function sportFiltersHTML(){return [{id:'',name:'All sports'},...sports].map(s=>'<button class="chip '+(filter===String(s.id)?'active':'')+'" data-filter="'+esc(s.id)+'">'+esc(s.name)+'</button>').join('')}
function filters(){return '<div id="activity-sport-filters" class="filters">'+sportFiltersHTML()+'</div>'}
// Compare calendar dates in the spot's time zone, including daylight-saving transitions.
function localDayNumber(value,zone){dayKey(value,zone);const parts=dayFormats.get(zone).formatToParts(new Date(value)),get=type=>Number(parts.find(p=>p.type===type)?.value);return Date.UTC(get('year'),get('month')-1,get('day'))/86400000}
function postTimestamp(value,zone,now=Date.now()){
 const date=new Date(value),days=localDayNumber(now,zone)-localDayNumber(date,zone);
 if(days===0||days===1)return (days===0?'Today, ':'Yesterday, ')+date.toLocaleString(undefined,{timeZone:zone,timeStyle:'short'});
 return date.toLocaleString(undefined,{timeZone:zone,dateStyle:'medium',timeStyle:'short'});
}
function sessionTimestamp(value,zone,now=Date.now()){
 const date=new Date(value),time={timeZone:zone,hour:'2-digit',minute:'2-digit',timeZoneName:'short'};
 return dayKey(value,zone)===dayKey(now,zone)?'Today · '+date.toLocaleString(undefined,time):date.toLocaleString(undefined,{...time,weekday:'long',year:'numeric',month:'short',day:'numeric'});
}
// Update open post views at local midnight without replacing cards or losing drafts.
function patchVisiblePostTimestamps(now=Date.now()){
 for(const node of main.querySelectorAll('time[data-post-zone]')){
  const text=postTimestamp(node.getAttribute('datetime'),node.dataset.postZone||deviceZone(),now);
  if(node.textContent!==text)node.textContent=text;
 }
}
function commentRow(c){const own=c.user_id===user.id,id=esc(c.id);return '<div class="comment-row" id="comment-row-'+id+'"><div class="comment-display"><p class="muted"><button type="button" class="rider-name" data-rider="'+esc(c.user_id)+'">'+esc(c.author?.display_name||'Rider')+'</button>: <span class="comment-text">'+esc(c.content)+'</span></p>'+(own?'<div class="comment-own-actions"><button type="button" data-edit-comment="'+id+'" aria-label="Edit your comment" title="Edit"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 4 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z"/></svg></button><button type="button" data-delete-comment="'+id+'" aria-label="Delete your comment" title="Delete"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg></button></div>':'')+'</div>'+(own?'<form class="comment-edit-form" data-comment-edit="'+id+'" hidden><textarea name="comment" aria-label="Edit your comment" required maxlength="500">'+esc(c.content)+'</textarea><div class="comment-edit-actions"><button type="button" class="secondary" data-cancel-comment="'+id+'">Cancel</button><button type="submit" class="primary">Save</button></div></form>':'')+'</div>'}
function ownComment(id){for(const post of posts){const comment=post.comments.find(c=>c.id===id&&c.user_id===user?.id);if(comment)return {post,comment}}return null}
function showCommentEditor(id,open){const entry=ownComment(id),row=document.getElementById('comment-row-'+id);if(!entry||!row)return;const display=row.querySelector('.comment-display'),form=row.querySelector('.comment-edit-form');if(!form)return;display.hidden=open;form.hidden=!open;if(open){form.elements.comment.value=entry.comment.content;form.elements.comment.focus()}else display.querySelector('[data-edit-comment]')?.focus()}
function applyCommentChange(entry,content){const {post,comment}=entry,row=document.getElementById('comment-row-'+comment.id);if(content===null){post.comments=post.comments.filter(c=>c.id!==comment.id);row?.remove();const count=main.querySelector('[data-comments="'+CSS.escape(String(post.id))+'"]');if(count){const value=count.querySelector('.post-action-count');if(value)value.textContent=String(post.comments.length);else count.textContent='💬 '+post.comments.length;count.setAttribute('aria-label','Comments: '+post.comments.length)}count?.focus();updateRegionActivityHints();refreshMapSessionActivity()}else{comment.content=content;if(row){row.outerHTML=commentRow(comment);document.getElementById('comment-row-'+comment.id)?.querySelector('[data-edit-comment]')?.focus()}}}
async function changeOwnComment(id,content){const uidAtStart=user?.id,eAtStart=epoch;if(tab==='notification-post'&&notificationPostRequest)await notificationPostRequest.promise;if(refreshPromise)await refreshPromise;if(eAtStart!==epoch||user?.id!==uidAtStart)return;const entry=ownComment(id);if(!entry)throw Error('This comment is no longer available.');const uid=user.id,e=epoch;if(content!==null){content=content.trim();if(!content||Array.from(content).length>500)throw Error('Enter a comment of 1 to 500 characters.')}const result=checked(await bounded(()=>{const query=content===null?db.from('comments').delete():db.from('comments').update({content});return query.eq('id',id).eq('user_id',uid).select('id,content').maybeSingle()},content===null?'Delete comment':'Edit comment'));if(epoch!==e||user?.id!==uid)return;if(!result)throw Error('This comment is no longer available or could not be changed.');const current=ownComment(id);if(current)applyCommentChange(current,content===null?null:result.content)}
function card(p){const name=p.author?.display_name||'Rider',spot=spots.find(s=>s.id===p.spot_id),sport=sports.find(s=>s.id===p.sport_id),liked=p.likes.some(l=>l.user_id===user.id),zone=p.spot_id===null?'':zoneFor(spot),time=postTimestamp(p.created_at,zone||deviceZone());return '<article class="card post-card"><div class="person"><button type="button" class="avatar rider-avatar" data-rider="'+esc(p.user_id)+'" aria-label="View profile of '+esc(name)+'">'+esc(name[0])+'</button><div><button type="button" class="rider-name" data-rider="'+esc(p.user_id)+'">'+esc(name)+'</button><div class="muted post-location">'+uiIcon('pin',14)+'<span>'+esc(p.spot_id===null?'Worldwide':spot?.name)+' · '+esc(sport?.name)+'</span></div></div></div><p class="post-body">'+esc(p.content)+'</p>'+(p.photo_url?'<div data-post-photo="'+esc(p.id)+'">'+(p.photo?'<img class="photo" src="'+esc(p.photo)+'" alt="Session photo" loading="lazy">':'')+'</div>':'')+'<div class="muted post-meta"><span>'+uiIcon('clock',14)+'<time datetime="'+esc(p.created_at)+'" data-post-zone="'+esc(zone)+'">'+esc(time)+'</time></span>'+(p.wind_knots!=null?'<span>'+uiIcon('wind',16)+esc(p.wind_knots)+' kn</span>':'')+'</div><div class="actions"><button type="button" class="secondary ui-action post-action" data-like="'+p.id+'" aria-pressed="'+liked+'" aria-label="'+(liked?'Unlike post':'Like post')+', '+p.likes.length+' likes">'+uiIcon(liked?'heartFilled':'heart',19)+'<span class="post-action-count">'+p.likes.length+'</span></button><button type="button" class="secondary ui-action post-action" data-comments="'+p.id+'" aria-label="Comments: '+p.comments.length+'">'+uiIcon('comment',19)+'<span class="post-action-count">'+p.comments.length+'</span></button>'+(p.user_id===user.id?'<button class="secondary" data-delete="'+p.id+'">Delete</button>':'')+'</div><div class="comment" id="comments-'+p.id+'" hidden>'+p.comments.map(commentRow).join('')+'<form data-comment="'+p.id+'"><input name="comment" required maxlength="500" placeholder="Write a comment"><button class="secondary">Send</button></form></div></article>'}
const activeSessionCount=(id,now=Date.now())=>activeSessions(now).filter(s=>s.spot_id===id&&(!filter||String(s.sport_id)===filter)).length;
const mapActivityReady=()=>activityState==='ready'&&sessionsState==='ready';
const activityCount=(id,now=Date.now())=>dailyCount(id,now)+activeSessionCount(id,now);
function mapSessionsForSelection(){
 const ids=new Set(regionSpots().map(s=>s.id));
 return sessions.filter(s=>ids.has(s.spot_id)&&(selected===null||s.spot_id===selected)&&(!filter||String(s.sport_id)===filter));
}
// Keep relevant and previous activity separate, but sort each by publication time.
function mapActivityEntries(now=Date.now()){
 const entries=[];
 if(activityState==='ready')for(const p of filtered())if(selected===null||p.spot_id===selected){const zone=zoneFor(spots.find(s=>s.id===p.spot_id));entries.push({kind:'post',item:p,key:'post-'+p.id,relevant:postIsRelevant(p,now,zone)})}
 if(sessionsState==='ready')for(const s of mapSessionsForSelection())entries.push({kind:'session',item:s,key:'session-'+s.id,relevant:sessionIsActive(s,now)});
 entries.sort((a,b)=>(Date.parse(b.item.created_at)||0)-(Date.parse(a.item.created_at)||0)||a.key.localeCompare(b.key));
 return {current:entries.filter(e=>e.relevant),previous:entries.filter(e=>!e.relevant)};
}
function mapActivityItemHTML(entry){return '<div data-map-activity-key="'+esc(entry.key)+'">'+(entry.kind==='post'?card(entry.item):sessionCard(entry.item))+'</div>'}
// An activity card's signature excludes ephemeral signed URLs; a photo refresh never replaces a card.
const activityItemSignature=entry=>entry.kind==='post'?JSON.stringify([entry.item.photo_url,card({...entry.item,photo:''})]):sessionCard(entry.item);
function primeActivityNodes(container,items){if(!container)return;items.forEach((entry,i)=>{if(container.children[i])container.children[i]._activitySignature=activityItemSignature(entry)})}
function updateActivityCard(node,entry,signature){
 const comments=node.querySelector('.comment'),draft=comments?.querySelector('form[data-comment] input'),editing=comments?[...comments.querySelectorAll('form[data-comment-edit]:not([hidden])')].map(form=>({id:form.dataset.commentEdit,value:form.elements.comment.value,saving:form.dataset.saving==='1'?form:null})):[],opened=comments&&!comments.hidden;
 const focused=document.activeElement,focusDraft=focused===draft,focusEdit=editing.find(x=>focused?.closest('form[data-comment-edit]')?.dataset.commentEdit===x.id),selection=(focusDraft||focusEdit)?[focused.selectionStart,focused.selectionEnd]:null;
 node.innerHTML=entry.kind==='post'?card(entry.item):sessionCard(entry.item);node._activitySignature=signature;
 if(entry.kind!=='post'||!comments)return;
 const next=node.querySelector('.comment');if(!next)return;next.hidden=!opened;
 const nextDraft=next.querySelector('form[data-comment] input');if(draft&&nextDraft)nextDraft.value=draft.value;
 for(const edit of editing){
  const form=[...next.querySelectorAll('form[data-comment-edit]')].find(f=>f.dataset.commentEdit===edit.id);if(!form)continue;
  form.closest('.comment-row').querySelector('.comment-display').hidden=true;
  // A refresh may finish during Save. Keep that editor and its lock until the write settles.
  if(edit.saving){form.replaceWith(edit.saving);continue}
  form.hidden=false;form.elements.comment.value=edit.value;
 }
 const restore=focusDraft?nextDraft:focusEdit?[...next.querySelectorAll('form[data-comment-edit]')].find(f=>f.dataset.commentEdit===focusEdit.id)?.elements.comment:null;
 if(restore){restore.focus({preventScroll:true});if(selection&&selection[0]!==null)restore.setSelectionRange(...selection)}
}
function reconcileActivityGroups(groups){
 const keys=new Set(groups.flatMap(([,items])=>items.map(e=>e.key))),existing=new Map();
 for(const [container] of groups)for(const node of [...container.children]){const key=node.dataset.mapActivityKey;if(!keys.has(key))node.remove();else existing.set(key,node)}
 for(const [container,items] of groups)items.forEach((entry,i)=>{
  let node=existing.get(entry.key);const signature=activityItemSignature(entry);
  if(!node){const template=document.createElement('template');template.innerHTML=mapActivityItemHTML(entry);node=template.content.firstElementChild;node._activitySignature=signature}
  else if(node._activitySignature!==signature)updateActivityCard(node,entry,signature);
  if(container.children[i]!==node)container.insertBefore(node,container.children[i]||null);
 });
}
function beachEntries(){return activityState==='ready'?filtered(true).map(p=>({kind:'post',item:p,key:'post-'+p.id})):[]}
function refreshBeachActivity(){
 const feed=document.getElementById('beach-feed'),empty=document.getElementById('beach-empty');if(!feed||!empty)return;
 const entries=beachEntries();reconcileActivityGroups([[feed,entries]]);empty.hidden=activityState!=='ready'||entries.length!==0;
}
function mapActivityStatus(entries){
 if(sessionsState!=='ready')return sessionsState==='error'?'<p class="notice" role="status">Sessions unavailable. Tap Refresh to retry.</p>':'<p class="muted" role="status">Loading sessions…</p>';
 return mapActivityReady()&&!entries.length?'<p class="empty">No post activity today or active sessions. Be the first to share!</p>':'';
}
function sessionHistoryStatus(){return sessionHistoryState==='error'?'<p class="notice" role="status">Past sessions unavailable. Tap Refresh to retry.</p>':sessionHistoryState!=='ready'?'<p class="muted" role="status">Loading past sessions…</p>':''}
function mapPreviousStatus(entries){return sessionHistoryStatus()||(mapActivityReady()&&!entries.length?'<p class="empty">No previous activity yet.</p>':'')}
function spotActivityLabel(id){if(!mapActivityReady())return activityState==='error'||sessionsState==='error'?'Activity incomplete':'Loading activity…';const n=activityCount(id);return n+' '+(n===1?'activity':'activities')}
function refreshMapSessionActivity(){
 if(tab!=='map')return;
 markers.forEach((marker,id)=>{const icon=markerIcon(id);if(marker.options.icon?.options.html!==icon.options.html)marker.setIcon(icon)});
 const feed=document.getElementById('map-activity-feed'),previous=document.getElementById('map-previous-feed'),status=document.getElementById('map-activity-status'),previousStatus=document.getElementById('map-previous-status'),total=document.getElementById('spot-activity-count');
 if(total&&selected!==null)total.textContent=spotActivityLabel(selected);
 if(!feed||!previous||!status||!previousStatus)return;
 const entries=mapActivityEntries();
 reconcileActivityGroups([[feed,entries.current],[previous,entries.previous]]);
 const currentHTML=mapActivityStatus(entries.current),previousHTML=mapPreviousStatus(entries.previous);if(status.innerHTML!==currentHTML)status.innerHTML=currentHTML;if(previousStatus.innerHTML!==previousHTML)previousStatus.innerHTML=previousHTML;
}
function spotListHeaderHTML(){
 const choices='<div class="filters">'+compatibleSpots(filter).map(s=>'<button class="chip '+(selected===s.id?'active':'')+'" data-spot="'+s.id+'">'+esc(s.name)+'</button>').join('')+'</div>';
 const header=selected===null?choices:'<div class="actions"><button class="secondary" data-clear-spot="1">← Show all spots</button></div>'+choices+'<div class="profile-heading"><h2>'+esc(spots.find(s=>s.id===selected)?.name)+'</h2>'+shareButton('spot',selected)+'</div><p id="spot-activity-count" class="muted">'+esc(spotActivityLabel(selected))+'</p><div class="map-create-actions spot-create-actions"><button type="button" class="primary map-create-post ui-action" data-post-spot="'+selected+'">'+uiIcon('plus',18)+'<span>Create post here</span></button><button type="button" class="primary map-create-post ui-action" data-plan-session="1" data-plan-spot="'+selected+'">'+uiIcon('calendarPlus',18)+'<span>Plan session here</span></button></div>';
 return header;
}
function spotList(){
 const el=document.querySelector('#spot-list');if(!el)return;
 const title=mapActivityTitle(),entries=mapActivityEntries();
 el.innerHTML='<div id="spot-list-header">'+spotListHeaderHTML()+'</div>'+'<h2 id="map-activity-title">'+esc(title)+'</h2><div id="map-activity-status">'+mapActivityStatus(entries.current)+'</div><div id="map-activity-feed">'+entries.current.map(mapActivityItemHTML).join('')+'</div><h2>Previous activity</h2><div id="map-previous-status">'+mapPreviousStatus(entries.previous)+'</div><div id="map-previous-feed">'+entries.previous.map(mapActivityItemHTML).join('')+'</div>';
 primeActivityNodes(document.getElementById('map-activity-feed'),entries.current);primeActivityNodes(document.getElementById('map-previous-feed'),entries.previous);
}
function mapActivityTitle(){return selected===null?'Activity · '+(region==='Worldwide'?'All regions':regionLabel(region)):'Activity'}
function patchOpenRegionMenu(){
 const openMenu=document.getElementById('region-menu');
 if(!openMenu)return;
 const expanded=openMenu.querySelector('details[open] .region-country-name')?.textContent,scroll=openMenu.scrollTop;
 openMenu.remove();chooseRegion();
 const next=document.getElementById('region-menu');
 if(next){for(const group of next.querySelectorAll('details'))group.open=group.querySelector('.region-country-name')?.textContent===expanded;next.scrollTop=scroll}
}
function reconcileCatalogueMarkers(){
 if(!map)return;
 const wanted=new Map(compatibleSpots(filter).map(s=>[s.id,s]));
 // Remove only markers that are no longer in the selected region/sport.
 for(const [id,marker] of markers)if(!wanted.has(id)){
  if(map.hasLayer(marker))map.removeLayer(marker);
  markers.delete(id);
 }
 // Reuse markers, including their event handlers, and update moved/renamed spots in place.
 for(const [id,spot] of wanted){
  const existing=markers.get(id),coords=[Number(spot.latitude),Number(spot.longitude)],tooltip=esc(spot.name);
  if(existing){
   const previous=existing.getLatLng();
   if(previous.lat!==coords[0]||previous.lng!==coords[1])existing.setLatLng(coords);
   if(existing.getTooltip()?.getContent()!==tooltip)existing.setTooltipContent(tooltip);
  }else{
   const marker=L.marker(coords,{icon:markerIcon(id)}).bindTooltip(tooltip).on('click',()=>selectSpot(id,true));
   markers.set(id,marker);
  }
 }
 syncMarkerVisibility();
}
function patchCatalogueView(){
 if(tab!=='map'&&tab!=='home'){patchOpenRegionMenu();return}
 const previousRegion=region,previousSelection=selected;
 // Preserve a valid selection; only fall back when its region, sport or spot disappeared.
 if(filter&&!sports.some(s=>String(s.id)===filter))filter='';
 regionMenu();
 if(region!==previousRegion){locationRequest++;localCenter=null;selected=null}
 if(selected!==null&&!compatibleSpots(filter).some(s=>s.id===selected))selected=null;
 if(previousSelection!==selected&&region===previousRegion)locationRequest++;
 patchOpenRegionMenu();
 const sportFilters=document.getElementById('activity-sport-filters');
 if(sportFilters){const html=sportFiltersHTML();if(sportFilters.innerHTML!==html)sportFilters.innerHTML=html}
 if(tab==='map'){
  reconcileCatalogueMarkers();
  const header=document.getElementById('spot-list-header'),title=document.getElementById('map-activity-title');
  if(header){const html=spotListHeaderHTML();if(header.innerHTML!==html)header.innerHTML=html}
  if(title&&title.textContent!==mapActivityTitle())title.textContent=mapActivityTitle();
  // Only an invalidated region changes the viewport. Ordinary updates never pan/zoom.
  if(region!==previousRegion)fitRegionalMap();
 }
 updateSessionBadge();
 // Keyed activity reconciliation keeps all still-visible posts, drafts and edit forms.
 refreshActivityView();
}
function syncMarkerVisibility(){if(!map)return;markers.forEach((marker,id)=>{const visible=selected===null||selected===id;if(visible&&!map.hasLayer(marker))marker.addTo(map);else if(!visible&&map.hasLayer(marker))map.removeLayer(marker);if(visible)marker.setZIndexOffset(selected===id?1000:0)})}
function fitRegionalMap(){
 if(!map)return;
 if(localCenter&&selected===null){map.setView(localCenter,10,{animate:false});return}
 const visible=compatibleSpots(filter);
 // Use the regional catalogue for framing only when the sport has no compatible spots.
 // Marker creation still uses compatibleSpots(filter).
 const frameSpots=visible.length?visible:regionSpots();
 if(frameSpots.length)map.fitBounds(L.latLngBounds(frameSpots.map(s=>[s.latitude,s.longitude])),{padding:[35,35],maxZoom:12,animate:false});
 else map.setView([0,0],2,{animate:false});
}
function showAllSpots(){selectSpot(null);fitRegionalMap();window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
function selectSpot(id,scrollToActivity=false){
 locationRequest++;const request=locationRequest;selected=id;syncMarkerVisibility();spotList();const spot=spots.find(s=>s.id===id);if(map&&spot)map.panTo([spot.latitude,spot.longitude]);
 if(scrollToActivity&&spot)requestAnimationFrame(()=>{
  if(tab!=='map'||selected!==id||locationRequest!==request)return;
  const heading=document.querySelector('#spot-list h2');if(!heading)return;
  const headerBottom=document.querySelector('header')?.getBoundingClientRect().bottom||0;
  const top=Math.max(0,window.scrollY+heading.getBoundingClientRect().top-headerBottom-14);
  window.scrollTo({top,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 });
}
function markerIcon(id){const count=mapActivityReady()?activityCount(id):'…',active=typeof count==='number'&&count>0,state=active?'active':count===0?'inactive':'pending';const size=active?36:24;return L.divIcon({className:'spot-marker-shell',html:'<div class="spot-marker '+state+'">'+count+'</div>',iconSize:[44,44],iconAnchor:[22,22],tooltipAnchor:[0,-size/2]})}
function updateDay(){if(!user||busy||starting)return;const signature=daySignature();if(sessionRenderedDay!==signature){sessionRenderedDay=signature;patchVisiblePostTimestamps();updateSessionBadge();updateRegionActivityHints();if(['sessions','shared-session','notification-session'].includes(tab))render()}if(tab!=='map'||renderedDay===signature)return;renderedDay=signature;refreshMapSessionActivity()}
setInterval(updateDay,1000);document.addEventListener('visibilitychange',updateDay);window.addEventListener('pageshow',updateDay);
let draftPoint=null,draftMarker=null,addMapCenter=null,ownSubmissions=[],submissionsState='idle',profileSettings=false,riderId=null,riderProfile=null,riderState='idle',riderTrail=[],riderRequest=0;
function nearbySpots(point){return spots.map(s=>({spot:s,meters:Math.round(1000*distanceKm(point.lat,point.lng,s.latitude,s.longitude))})).filter(s=>s.meters<=500).sort((a,b)=>a.meters-b.meters)}
// Decimal degrees, latitude first. Require a full pair, with or without matching parentheses.
function parseSpotCoordinates(raw){
 const value=raw.trim();
 const pair=value.startsWith('(')&&value.endsWith(')')?value.slice(1,-1):value;
 const parts=pair.split(',').map(part=>part.trim());
 if(parts.length!==2||!parts.every(part=>/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(part)))return null;
 const [lat,lng]=parts.map(Number);
 return Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng}:null;
}
function coordinatesPending(form){
 const input=form.querySelector('#spot-coordinates');
 return input.value!==input.defaultValue;
}
function showCoordinateState(form,error=''){
 const input=form.querySelector('#spot-coordinates'),feedback=form.querySelector('#coordinate-feedback');
 const pending=coordinatesPending(form);
 const message=error||(pending?'Choose Find on map or tap the map to set the pin.':'');
 input.setCustomValidity(message);
 input.setAttribute('aria-invalid',error?'true':'false');
 feedback.textContent=message;
 feedback.hidden=!message;
 form.querySelector('button[type="submit"]').disabled=!geoResult||pending||!!error;
}
function syncSpotCoordinates(){
 const form=document.getElementById('add-spot'),input=form.querySelector('#spot-coordinates');
 // Round the display only. Store and reverse-geocode the original numeric point.
 input.value=input.defaultValue='('+draftPoint.lat.toFixed(7)+', '+draftPoint.lng.toFixed(7)+')';
 showCoordinateState(form);
}
function bindSpotCoordinates(form){
 const input=form.querySelector('#spot-coordinates'),find=form.querySelector('#find-spot-coordinates');
 input.disabled=find.disabled=false;
 function locate(){
  if(busy||tab!=='addspot'||!map||!form.isConnected)return;
  const point=draftPoint&&!coordinatesPending(form)?draftPoint:parseSpotCoordinates(input.value);
  if(!point){
   showCoordinateState(form,'Enter latitude from −90 to 90 and longitude from −180 to 180, for example (41.1377450, 16.8249320).');
   input.focus();
   return;
  }
  input.blur();
  map.setView([point.lat,point.lng],Math.max(map.getZoom(),17),{animate:false});
  if(draftPoint&&point.lat===draftPoint.lat&&point.lng===draftPoint.lng)syncSpotCoordinates();
  else chooseDraftPoint(point);
  map.getContainer().scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 // Pasting a complete pair replaces the previous selection even if the caret was mid-field.
 input.addEventListener('paste',event=>{
  const text=event.clipboardData?.getData('text/plain');
  if(!text)return;
  event.preventDefault();
  if(busy)return;
  input.value=text.trim();
  locate();
 });
 input.addEventListener('input',event=>{
  if(event.inputType==='insertFromPaste')locate();
  else showCoordinateState(form);
 });
 input.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing)return;
  event.preventDefault();
  locate();
 });
 find.addEventListener('click',event=>{event.stopPropagation();locate()});
}
function chooseDraftPoint(point){
 const lng=Math.abs(point.lng)<=180?point.lng:((point.lng+180)%360+360)%360-180;
 draftPoint={lat:point.lat,lng};
 if(draftMarker)draftMarker.setLatLng(draftPoint);
 else draftMarker=L.marker(draftPoint,{draggable:true,icon:L.divIcon({className:'',html:'<div class="marker" style="background:#e58a31">+</div>',iconSize:[38,38],iconAnchor:[19,19]})}).addTo(map).on('dragend',()=>{
  if(busy){draftMarker.setLatLng(draftPoint);return}
  chooseDraftPoint(draftMarker.getLatLng());
 });
 syncSpotCoordinates();
 document.querySelector('#draft-coords').textContent='Drag the orange pin to adjust. Grey markers show existing spots.';
 const near=nearbySpots(draftPoint);
 document.querySelector('#duplicate-warning').innerHTML=near.length?'<p role="alert" style="color:#9a5200"><b>'+ (near[0].meters<=100?'Possible duplicate':'Existing spots nearby')+'</b><br>'+near.map(x=>esc(x.spot.name)+' · '+x.meters+' m').join('<br>')+'</p><label style="display:flex;align-items:center;gap:8px"><input style="width:auto" type="checkbox" name="distinct" value="yes" required> This is a different spot.</label>':'';
 scheduleGeo();
}
let geoToken=0,geoController=null,geoTimer=null,geoResult=null;
function geoKey(){return String(window.TWELVESIDE_GEOAPIFY_KEY||'').trim()}
function resetGeo(){geoToken++;clearTimeout(geoTimer);geoController?.abort();geoController=null;geoResult=null}
function geoDisplay(message,result=null){
 const f=document.getElementById('add-spot');if(!f)return;
 for(const field of ['country','region','timezone'])f.elements[field].value=result?.[field]||'';
 f.querySelector('#geo-status').textContent=message;
 f.querySelector('#geo-retry').hidden=!draftPoint||!!result;
 f.querySelector('button[type="submit"]').disabled=!result||coordinatesPending(f);
}
function parseGeo(data,point){
 const row=data?.results?.[0];if(!row)throw Error('No matching location. Choose a point closer to shore.');
 const country=String(row.country||'').trim(),region=String(row.state||row.county||row.city||'').trim(),timezone=String(row.timezone?.name||'').trim();
 if(!country||!region||!timezone)throw Error('Incomplete geographic information. Choose a point closer to shore.');
 if(country.length>100||region.length>100)throw Error('Location labels are too long. Choose another point.');
 if(!Number.isFinite(Number(row.lat))||!Number.isFinite(Number(row.lon))||row.lat==null||row.lon==null)throw Error('No reliable matching coordinates.');
 const distance=distanceKm(point.lat,point.lng,Number(row.lat),Number(row.lon));

 try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{throw Error('Invalid location time zone. Choose another point.')}
 return {country:canonicalCountryLabel(country),region:canonicalRegionLabel(country,region),timezone,lat:point.lat,lng:point.lng,distance};
}
function scheduleGeo(){
 resetGeo();if(!draftPoint)return;
 if(!geoKey()){geoDisplay('Geoapify API key is not configured in this environment.');return}
 const point={...draftPoint},token=geoToken,e=epoch;
 geoDisplay('Detecting country, region and time zone…');
 geoTimer=setTimeout(async()=>{
  const controller=new AbortController();geoController=controller;
  const timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const url=new URL('https://api.geoapify.com/v1/geocode/reverse');
   url.search=new URLSearchParams({lat:String(point.lat),lon:String(point.lng),format:'json',lang:'en',limit:'1',apiKey:geoKey()}).toString();
   const res=await fetch(url,{signal:controller.signal});
   if(!res.ok)throw Error(res.status===401||res.status===403?'Location API key unavailable or restricted.':res.status===429?'Location lookup limit reached. Try again later.':'Location lookup failed. Retry or select another point.');
   const result=parseGeo(await res.json(),point);
   if(token!==geoToken||e!==epoch||tab!=='addspot')return;
   geoResult=result;geoDisplay(result.distance>5?'Geographic reference is '+result.distance.toFixed(1)+' km away. Check country and region carefully. Your selected spot coordinates will be kept.':result.distance>0.5?'Location detected from a nearby match. Check before submitting.':'Location detected automatically.',result);
  }catch(err){if(token!==geoToken||e!==epoch||tab!=='addspot')return;geoDisplay(err.name==='AbortError'?'Location lookup timed out. Retry.':err.message||'Location lookup failed. Retry.')}
  finally{clearTimeout(timeout);if(geoController===controller)geoController=null}
 },500);
}
function renderAddSpot(){
 main.innerHTML='<button class="secondary" data-tab="map">← Back to map</button><h1>Add a new spot</h1><p class="muted">Check existing spots before submitting a new location. All sports are shown.</p><form id="add-spot" class="card"><label>Spot name</label><input name="name" required minlength="2" maxlength="100"><label>Supported sports (select at least one)</label><div style="display:flex;flex-wrap:wrap;gap:12px">'+sports.map(s=>'<label style="display:flex;align-items:center;gap:6px"><input style="width:auto" type="checkbox" name="sport_ids" value="'+s.id+'">'+esc(s.name)+'</label>').join('')+'</div>'+
  '<label for="spot-coordinates">Spot location</label><p id="coordinate-hint" class="muted">Paste latitude and longitude or tap the map.</p>'+
  '<div class="spot-coordinate-search"><input type="text" id="spot-coordinates" placeholder="(41.1377450, 16.8249320)" aria-describedby="coordinate-hint coordinate-feedback" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" disabled>'+
  '<button type="button" class="secondary ui-action" id="find-spot-coordinates" disabled>'+uiIcon('locate',17)+'<span>Find on map</span></button></div>'+
  '<p id="coordinate-feedback" class="muted" role="status" hidden></p>'+
  '<div id="map" style="height:340px"></div><p id="draft-coords" class="muted" role="status">Grey markers show existing spots.</p>'+
  '<div id="duplicate-warning"></div><section class="geo-result"><p class="muted" id="geo-status" role="status">Select a point to detect its location.</p><label>Country</label><input name="country" readonly><label>Region</label><input name="region" readonly><label>Local time zone</label><input name="timezone" readonly><button type="button" class="secondary wide" id="geo-retry" data-geo-retry="1" hidden>Retry location lookup</button><p class="muted">Location data by <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> and OpenStreetMap contributors.</p></section><label>Description (optional)</label><textarea name="description" maxlength="1000" placeholder="Access, parking, local conditions..."></textarea><p class="muted">New spots appear immediately. You can share your first post right after creating the spot.</p><button class="primary wide" type="submit" disabled>Create spot &amp; post</button></form>';
 if(!window.L){document.querySelector('#draft-coords').textContent='Map unavailable. Please reconnect and try again.';return}
 map=L.map('map').setView(addMapCenter||localCenter||[27.96,-15.58],addMapCenter?13:10);if(!addMapCenter&&!localCenter&&regionSpots().length)map.fitBounds(L.latLngBounds(regionSpots().map(s=>[s.latitude,s.longitude])),{padding:[25,25],maxZoom:12});
 L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors',maxZoom:19}).addTo(map);
 spots.forEach(s=>L.marker([s.latitude,s.longitude],{icon:L.divIcon({className:'',html:'<div class="marker" style="background:#929a9c">•</div>',iconSize:[32,32],iconAnchor:[16,16]})}).addTo(map).bindPopup('<b>'+esc(s.name)+'</b><br>'+esc(sports.filter(sp=>supportsSport(s.id,sp.id)).map(sp=>sp.name).join(', '))));
 bindSpotCoordinates(document.getElementById('add-spot'));
 draftMarker=null;map.on('click',e=>{if(!busy)chooseDraftPoint(e.latlng)});if(draftPoint)chooseDraftPoint(draftPoint);
}
function submissionsHTML(){return '<h2>Previous spot submissions</h2>'+(ownSubmissions.length?ownSubmissions.map(s=>'<div class="card"><b>'+esc(s.name)+'</b><p class="muted">'+esc(s.region)+' · '+esc(s.country)+' · '+esc(s.status)+'</p></div>').join(''):'<p class="muted">No spot submissions yet.</p>')}
let submissionsToken=0;
function submissionPanelHTML(){
 if(submissionsState==='ready')return submissionsHTML();
 const failed=submissionsState==='error';
 return '<h2>Previous spot submissions</h2><p class="muted">'+(failed?'Unable to load submissions.':'Loading submissions…')+'</p>'+
  (failed?'<button type="button" class="secondary" data-submissions-retry="1">Try again</button>':'');
}
function patchSubmissions(){
 if(tab!=='profile'||!profileSettings)return;
 const section=document.getElementById('spot-submissions');
 if(section)section.innerHTML=submissionPanelHTML();
}
async function loadSubmissions(){
 const uid=user?.id,e=epoch;
 if(!uid)return;
 const token=++submissionsToken,valid=()=>epoch===e&&user?.id===uid&&token===submissionsToken;
 submissionsState='loading';
 // Mount Settings once. Subsequent reads only own the history panel.
 if(tab==='profile'&&profileSettings&&!document.getElementById('profile'))render();
 else patchSubmissions();
 try{
  const data=checked(await bounded(()=>db.from('spot_submissions').select('id,name,country,region,status,created_at').eq('user_id',uid).order('created_at',{ascending:false}),'Spot submissions'));
  if(!valid())return;
  ownSubmissions=data;submissionsState='ready';
 }catch(err){
  if(!valid())return;
  submissionsState='error';console.warn('Spot submissions',msg(err));
 }
 patchSubmissions();
}
function versionHTML(){return '<p class="muted profile-version">12side DEV · v'+esc(document.querySelector('meta[name="12side-version"]').content.split('-').pop())+'</p>'}
function renderProfile(){
 if(profileSettings){main.innerHTML='<button class="secondary" data-profile-back="1">← Back to profile</button><h1>Settings</h1><form id="profile" class="card"><label for="profile-name">Display name</label><input id="profile-name" name="name" required maxlength="80" value="'+esc(profile?.display_name)+'"><label for="profile-username">Username</label><input id="profile-username" name="username" required maxlength="80" value="'+esc(profile?.username)+'"><label for="profile-bio">Bio</label><textarea id="profile-bio" name="bio" maxlength="500">'+esc(profile?.bio)+'</textarea><button class="primary wide">Save profile</button></form><form id="region-preference" class="card"><h2>Default region</h2><p class="muted">Used when your location is unavailable, you do not share it, or no registered spots are within 150 km. Nearby spots take priority.</p><label for="default-region">Preferred region</label><select id="default-region" name="default_region" '+(!preferencesReady?'disabled':'')+'>'+defaultRegionOptions()+'</select>'+(!preferencesReady?'<p class="muted">Preference unavailable. Refresh your profile and try again.</p>':regionPreferenceNeedsChoice?'<p class="notice" id="region-choice-needed">Your previous default region could not be uniquely identified. Choose its country and region again.</p>':'')+'<button class="primary wide" '+(!preferencesReady?'disabled':'')+'>Save default region</button><p class="notice" role="status" id="region-save-status" hidden></p></form><button class="secondary" data-logout="1">Sign out</button><section class="card account-danger-zone"><h2>Delete account</h2><p class="muted">Permanently remove your 12side account and personal activity.</p><button type="button" class="account-delete-button wide" data-delete-account="1">Delete my account</button></section><div class="legal-links" style="text-align:center;margin:20px 0;font-size:13px"><a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a></div><section id="spot-submissions" aria-live="polite">'+submissionPanelHTML()+'</section>'+versionHTML();return}
 renderRiderSummary(profile,user.id,true);
}
function renderRiderSummary(person,id,own){
 const name=person?.display_name||'Rider',mine=posts.filter(p=>p.user_id===id),ready=activityState==='ready',stats=[[mine.length,'Posts'],[new Set(mine.filter(p=>p.spot_id!==null).map(p=>p.spot_id)).size,'Spots visited'],[new Set(mine.map(p=>p.sport_id)).size,'Sports']];
 main.innerHTML=(own?'<div class="profile-heading profile-own-heading"><button type="button" class="profile-install" data-install-help="1">How to install 12side</button><div class="profile-heading-controls"><button type="button" class="secondary profile-help" data-support-open="1" aria-label="Feedback and support" title="Feedback and support"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M9.1 9a3 3 0 0 1 5.8.9c0 1.7-2.9 2.2-2.9 3.8"/><path d="M12 17.5h.01"/></svg></button><button class="secondary profile-gear" data-profile-settings="1" aria-label="Settings" title="Settings"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.73l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>':'<button class="secondary" data-rider-back="1">← Back</button><h1>Rider profile</h1>')+'<section class="card profile-summary"><div class="person"><div class="avatar profile-avatar">'+esc(name[0].toUpperCase())+'</div><div class="profile-name"><h2>'+esc(name)+'</h2>'+(person?.username?'<p class="muted">@'+esc(person.username)+'</p>':'')+'</div></div>'+(person?.bio?'<p class="profile-bio">'+esc(person.bio)+'</p>':'')+'<div class="profile-stats">'+stats.map(([n,label])=>label==='Spots visited'?'<div><button type="button" class="visited-stat" data-visited="1" aria-label="View visited spots map" '+(ready?'':'disabled')+'><b>'+(ready?n:'…')+'</b><span>'+label+' <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V3m0 1c5-4 9 4 14 0v11c-5 4-9-4-14 0"/></svg></span></button></div>':'<div><b>'+(ready?n:'…')+'</b><span>'+label+'</span></div>').join('')+'</div>'+(own?'<button class="secondary wide" data-profile-settings="1">Edit profile</button>':'')+'</section><div class="profile-heading"><h2>'+(own?'My posts':'Posts')+'</h2><button type="button" class="secondary ui-action" data-refresh="1">'+uiIcon('refresh',16)+'<span>Refresh</span></button></div>'+(ready?(mine.map(card).join('')||'<p class="empty">'+(own?'No posts yet. Share your first session!':'No posts yet.')+'</p>'):'<p class="muted" role="status">'+(activityState==='error'?'Posts unavailable. Tap Refresh to retry.':'Loading posts…')+'</p>')+(own?versionHTML():'');
}
let visitedReturn=null;
function openVisited(){
 if(activityState!=='ready'||(tab!=='profile'&&tab!=='rider'))return;
 const person=tab==='rider'?riderProfile:profile;
 const id=tab==='rider'?riderId:user.id;
 if(!id||!person)return;
 visitedReturn={tab,id,name:person.display_name||'Rider',scroll:window.scrollY};
 locationRequest++;notice='';tab='visited';render();window.scrollTo(0,0);
}
function backVisited(){
 const previous=visitedReturn;visitedReturn=null;
 tab=previous?.tab||'profile';notice='';render();requestAnimationFrame(()=>window.scrollTo(0,previous?.scroll||0));
}
function renderVisited(){
 const v=visitedReturn;if(!v){tab='profile';renderProfile();return}
 const grouped=new Map();
 for(const p of posts){if(p.user_id!==v.id||p.spot_id===null)continue;const key=String(p.spot_id);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(p)}
 const entries=spots.filter(s=>grouped.has(String(s.id))&&s.latitude!=null&&s.longitude!=null&&Number.isFinite(Number(s.latitude))&&Number.isFinite(Number(s.longitude))).map(s=>({spot:s,records:grouped.get(String(s.id))})).sort((a,b)=>a.spot.name.localeCompare(b.spot.name));
 const own=v.id===user.id,flag='<svg width="32" height="37" viewBox="0 0 32 37" aria-hidden="true"><path d="M7 33V5" stroke="white" stroke-width="5" stroke-linecap="round"/><path d="M7 33V5" stroke="#18352f" stroke-width="2.5" stroke-linecap="round"/><path d="M7 5c7-5 12 5 21 0v17c-9 5-14-5-21 0Z" fill="#087e68" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>';
 main.innerHTML='<button class="secondary" data-visited-back="1">← Back to profile</button><div class="visited-heading"><div class="eyebrow">Rider journey</div><h1>'+(own?'My visited spots':esc(v.name)+' · Visited spots')+'</h1><p class="muted">A collection of places explored, based on published posts.</p></div><div class="visited-count"><b>'+grouped.size+'</b> '+(grouped.size===1?'spot':'spots')+' visited</div><div id="visited-map" aria-label="Map of visited spots"></div><p class="muted">Each flag marks a spot where '+(own?'you have':'this rider has')+' published a post.</p>'+(!grouped.size?'<p class="empty">'+(own?'Share your first post to start your journey.':'No spots recorded yet.')+'</p>':'<div class="visited-list">'+entries.map(({spot,records})=>'<button class="visited-place" data-visited-spot="'+esc(String(spot.id))+'"><span class="visited-mini-flag">'+flag+'</span><span><b>'+esc(spot.name)+'</b><small>'+esc([canonicalRegionLabel(spot.country,spot.region),canonicalCountryLabel(spot.country)].filter(Boolean).join(' · '))+'</small></span><span class="muted">'+records.length+' '+(records.length===1?'post':'posts')+'</span></button>').join('')+'</div>')+(entries.length<grouped.size?'<p class="muted">Some recorded spots are unavailable on the current map.</p>':'');
 if(!window.L){document.getElementById('visited-map').textContent='Map unavailable.';return}
 map=L.map('visited-map',{worldCopyJump:true}).setView([20,0],2);
 L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors',maxZoom:19}).addTo(map);
 for(const {spot,records} of entries){
 const icon=L.divIcon({className:'visited-flag',html:flag,iconSize:[32,37],iconAnchor:[7,33],popupAnchor:[9,-30]});
 const disciplines=[...new Set(records.map(p=>sports.find(s=>s.id===p.sport_id)?.name).filter(Boolean))];
 const marker=L.marker([Number(spot.latitude),Number(spot.longitude)],{icon,title:spot.name,alt:spot.name}).addTo(map).bindPopup('<b>'+esc(spot.name)+'</b><br>'+esc([canonicalRegionLabel(spot.country,spot.region),canonicalCountryLabel(spot.country)].filter(Boolean).join(' · '))+'<br>'+records.length+' '+(records.length===1?'post':'posts')+(disciplines.length?'<br>'+esc(disciplines.join(' · ')):''));
 markers.set(spot.id,marker);
 }
 if(entries.length)map.fitBounds(L.latLngBounds(entries.map(({spot})=>[Number(spot.latitude),Number(spot.longitude)])),{padding:[35,35],maxZoom:8});
}
function renderPublicProfile(){
 if(riderState==='ready'&&riderProfile){renderRiderSummary(riderProfile,riderId,riderId===user.id);if(riderId===user.id){main.insertAdjacentHTML('afterbegin','<button class="secondary" data-rider-back="1">← Back</button>')}return}
 main.innerHTML='<button class="secondary" data-rider-back="1">← Back</button><h1>Rider profile</h1><p class="muted" role="status">'+(riderState==='error'?'Profile unavailable.':'Loading rider profile…')+'</p>'+(riderState==='error'?'<button class="secondary" data-rider-retry="1">Try again</button>':'');
}
async function loadRider(id){
 const token=++riderRequest,e=epoch;riderId=id;riderProfile=null;riderState='loading';render();
 try{const row=id===user.id?profile:checked(await bounded(()=>db.from('profiles').select('id,display_name,username,bio').eq('id',id).single(),'Rider profile'));if(token!==riderRequest||e!==epoch||tab!=='rider')return;if(!row)throw Error('Profile unavailable');riderProfile=row;riderState='ready'}catch(err){if(token!==riderRequest||e!==epoch||tab!=='rider')return;riderState='error';console.warn('Rider profile',msg(err))}render();
}
function openRider(id){
 if(!id||tab==='rider'&&riderId===id)return;
 // The bell can be opened again while visiting a rider. Keep the original
 // destination and the list's own return route with this navigation entry.
 const source=tab==='notification-post'||tab==='notification-session'?{item:notificationPost,returnTo:inboxReturn}:null;
 riderTrail.push({tab,id:riderId,person:riderProfile,state:riderState,scroll:window.scrollY,center:map?.getCenter(),zoom:map?.getZoom(),settings:profileSettings,source});
 locationRequest++;tab='rider';notice='';window.scrollTo(0,0);void loadRider(id);
}
function backRider(){
 const previous=riderTrail.pop();if(!previous)return;
 riderRequest++;tab=previous.tab;riderId=previous.id;riderProfile=previous.person;riderState=previous.state;profileSettings=previous.settings;notice='';
 let reload=false;
 if(previous.source){
  const item=previous.source.item;
  inboxReturn=previous.source.returnTo;
  if(!(tab==='notification-post'?item?.post_id:item?.session_id)){
   tab='notifications';
  }else if(notificationPost!==item){
   // A nested inbox visit invalidated the old read. Recheck the target by
   // ID, including when it was removed while the profile was open.
   invalidateNotificationPost();notificationSessionToken++;notificationPost=item;
   if(tab==='notification-post')notificationPostState='loading';
   else{notificationSessionId=item.session_id;notificationSessionState='loading'}
   reload=true;
  }
 }
 render();
 if(tab==='notifications')void refreshInbox();
 else if(reload&&tab==='notification-post')void loadNotificationPost();
 else if(reload&&tab==='notification-session')void loadSessionDetail('notification',notificationSessionId,{background:true,force:true});
 if(map&&previous.center)map.setView(previous.center,previous.zoom,{animate:false});
 requestAnimationFrame(()=>window.scrollTo(0,previous.scroll));
}

function updateBell(){const b=document.getElementById('notification-bell');if(!b)return;b.hidden=!user||!profile||mode==='recover';const badge=b.querySelector('.notification-badge');badge.hidden=!inboxCount;badge.textContent=inboxCount>99?'99+':String(inboxCount);b.setAttribute('aria-label','Notifications'+(inboxCount?' · '+inboxCount+' unread':''))}
const INBOX_PAGE_SIZE=50,INBOX_FIELDS='id,kind,post_id,comment_id,session_id,created_at,read_at,actor:profiles!notifications_actor_id_fkey(display_name),session:sessions!notifications_session_id_fkey(spot_id)';
function inboxCursorFilter(row){
 // PostgREST .or() uses raw filter syntax. These values come from the DB, but
 // still escape them and retain the original timestamp (including microseconds).
 const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 if(!row?.id||!Number.isFinite(Date.parse(row.created_at)))throw Error('Invalid notification cursor');
 const created=quote(row.created_at),id=quote(row.id);
 return 'created_at.lt.'+created+',and(created_at.eq.'+created+',id.lt.'+id+')';
}
async function readInboxWindow(uid,limit,valid){
 // Read the current prefix, including one sentinel for Load more. For deeper
 // windows use a compound keyset, never an offset that can move during deletes.
 const rows=[],ids=new Set();let cursor=null;
 while(rows.length<limit+1){
  const size=Math.min(100,limit+1-rows.length);
  let q=db.from('notifications').select(INBOX_FIELDS).eq('recipient_id',uid).order('created_at',{ascending:false}).order('id',{ascending:false});
  if(cursor)q=q.or(inboxCursorFilter(cursor));
  const page=checked(await bounded(()=>q.range(0,size-1),'Notifications',8000));
  if(!valid())return null;
  for(const row of page)if(!ids.has(row.id)){ids.add(row.id);rows.push(row)}
  if(page.length<size)break;
  const last=page[page.length-1];
  if(cursor&&last?.id===cursor.id)throw Error('Notification cursor did not advance');
  cursor=last;
 }
 return {rows:rows.slice(0,limit),more:rows.length>limit};
}
async function refreshInbox(countOnly=false,append=false){
 if(!user||!profile)return false;
 const e=epoch,uid=user.id,sameAccount=()=>e===epoch&&user?.id===uid;
 if(append&&!countOnly){
  if(inboxState!=='ready'||!inboxMore)return false;
  inboxRequestedLimit=Math.max(inboxRequestedLimit,inboxLimit+INBOX_PAGE_SIZE);
 }
 const limit=countOnly?0:inboxRequestedLimit;
 // Coalesce compatible refreshes, but allow a full/deeper read or a confirmed
 // read receipt to queue behind an obsolete request instead of being dropped.
 while(inboxRequest){
  const active=inboxRequest;
  if(active.generation===inboxWriteGeneration&&active.limit>=limit)return active.promise;
  if(tab==='notifications')patchNotifications();
  try{await active.promise}catch{}
  if(!sameAccount())return false;
 }
 const request={limit,generation:inboxWriteGeneration,promise:null};inboxRequest=request;
 const valid=()=>sameAccount()&&inboxRequest===request&&request.generation===inboxWriteGeneration;
 if(limit&&inboxState!=='ready')inboxState='loading';
 if(tab==='notifications')patchNotifications();
 request.promise=(async()=>{
  try{
   const count=await bounded(()=>db.from('notifications').select('id',{count:'exact',head:true}).eq('recipient_id',uid).is('read_at',null),'Unread notifications',8000);
   checked(count);if(!valid())return false;
   // Publish a full list and its unread total together; on failure leave the
   // last complete visible state in place rather than replacing it with zeroes.
   const data=limit?await readInboxWindow(uid,limit,valid):null;
   if(!valid()||(limit&&!data))return false;
   inboxCount=count.count||0;
   if(data){inbox=data.rows;inboxMore=data.more;inboxLimit=limit;inboxState='ready';inboxReloadFailed=false}
   updateBell();
   return true;
  }catch(err){
   if(!valid())return false;
   if(limit){if(inboxState==='ready')inboxReloadFailed=true;else inboxState='error'}
   console.warn('Notifications',msg(err));
   return false;
  }finally{
   if(inboxRequest===request){
    inboxRequest=null;
    if(sameAccount()&&tab==='notifications')patchNotifications();
   }
  }
 })();
 return request.promise;
}
function notificationRowHTML(n){
 const name=n.actor?.display_name||'Rider',post=posts.find(p=>p.id===n.post_id),spot=spots.find(s=>s.id===(n.kind==='session_join'?n.session?.spot_id:post?.spot_id)),comment=post?.comments?.find(c=>c.id===n.comment_id);
 return '<button class="notification-row '+(!n.read_at?'unread':'')+'" data-notification="'+esc(n.id)+'"><span class="avatar">'+esc(name[0].toUpperCase())+'</span><span class="notification-copy"><b>'+esc(name)+'</b> '+(n.kind==='session_join'?'joined your session':n.kind==='like'?'liked your post':'commented on your post')+(spot?' at '+esc(spot.name):'')+'.'+(comment?'<span class="notification-excerpt">'+esc(comment.content)+'</span>':'')+'<span class="muted">'+esc(new Date(n.created_at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}))+'</span></span><span aria-hidden="true">'+(n.kind==='session_join'?'✓':n.kind==='like'?'♥':'💬')+'</span>'+(!n.read_at?'<span class="notification-dot" aria-label="Unread"></span>':'')+'</button>';
}
function reconcileNotificationRows(list,rows){
 const old=new Map([...list.children].map(node=>[node.dataset.notification,node]));
 // Retain a visible anchor on a scrolled inbox, including when new rows appear above it.
 const anchor=window.scrollY>0?[...list.children].find(node=>node.getBoundingClientRect().bottom>0&&rows.some(r=>r.id===node.dataset.notification)):null;
 const anchorTop=anchor?.getBoundingClientRect().top;
 rows.forEach((row,index)=>{
  const html=notificationRowHTML(row);let node=old.get(row.id);
  if(!node||node._notificationHTML!==html){
   const template=document.createElement('template');template.innerHTML=html;const next=template.content.firstElementChild;
   if(node){node.className=next.className;node.innerHTML=next.innerHTML}
   else node=next;
   node._notificationHTML=html;
  }
  if(list.children[index]!==node)list.insertBefore(node,list.children[index]||null);
  old.delete(row.id);
 });
 for(const node of old.values())node.remove();
 if(anchor?.isConnected){const delta=anchor.getBoundingClientRect().top-anchorTop;if(Math.abs(delta)>1)window.scrollBy(0,delta)}
}
function patchNotifications(){
 if(tab!=='notifications')return;
 const list=document.getElementById('notification-list'),status=document.getElementById('notification-status'),more=document.getElementById('notification-more'),readAll=document.getElementById('notification-read-all');
 if(!list||!status||!more||!readAll){renderNotifications();return}
 const ready=inboxState==='ready',expanding=inboxRequestedLimit>inboxLimit&&!!inboxRequest;
 const statusHTML=ready?(inboxReloadFailed?'<p class="notice" role="status">Refresh unavailable. Showing previously loaded notifications.</p>':''):(inboxState==='error'?'<p class="notice" role="status">Notifications unavailable. Tap Refresh to retry.</p>':'<p class="muted" role="status">Loading notifications…</p>');
 if(status.innerHTML!==statusHTML)status.innerHTML=statusHTML;
 readAll.disabled=!inboxCount;
 reconcileNotificationRows(list,inbox);
 list.hidden=!inbox.length;
 document.getElementById('notification-empty').hidden=!(ready&&!inbox.length);
 more.hidden=!(ready&&inboxMore);more.disabled=expanding;
 const label=expanding?'Loading…':'Load more';if(more.textContent!==label)more.textContent=label;
}
function renderNotifications(){
 main.innerHTML='<button class="secondary" data-inbox-back="1">← Back</button><div class="profile-heading"><h1>Notifications</h1><button id="notification-read-all" class="secondary" data-read-all="1">Mark all as read</button></div><button class="secondary" data-inbox-refresh="1">↻ Refresh</button><div id="notification-status"></div><div class="notification-list" id="notification-list"></div><p class="empty" id="notification-empty" hidden>No notifications yet.</p><button id="notification-more" class="secondary wide" data-inbox-more="1" hidden>Load more</button>';
 patchNotifications();
}
function invalidateNotificationPost(){notificationPostToken++;notificationPostRequest=null;notificationPostState='idle'}
function confirmLeavePost(){
 if(tab!=='create')return true;
 const form=document.getElementById('post');
 if(!form||form.dataset.writeClosed==='1')return true;
 if(pendingPhotoPosts.has(form)){
  return confirm('Publication is still unconfirmed. Leaving will close Check publication. Check your posts before submitting again. Leave anyway?');
 }
 const {text,wind,photo,sport,spot}=form.elements;
 const changed=text?.value||wind?.value||wind?.validity?.badInput||photo?.files?.length||
  sport?.value!==form.dataset.initialSport||spot?.value!==form.dataset.initialSpot;
 return !changed||confirm('Leave this post? Unsaved changes will be lost.');
}
function canUpdate12side(){
 if(busy){alert('Please wait for the current action to finish before updating.');return false}
 return confirmLeavePost();
}
function openInbox(){if(tab==='notifications')return;if(tab==='notification-post'||tab==='notification-session'){invalidateNotificationPost();notificationSessionToken++;notificationPost=null;tab='notifications';render();window.scrollTo(0,0);void refreshInbox();return}if(!confirmLeavePost())return;if(tab==='addspot'||tab==='plan-session'){if(!confirm('Leave this form? Unsaved changes will be lost.'))return}inboxReturn={tab,scroll:window.scrollY,center:map?.getCenter(),zoom:map?.getZoom()};locationRequest++;tab='notifications';if(inboxState!=='ready')inboxState='loading';notice='';render();window.scrollTo(0,0);void refreshInbox()}
function backInbox(){
 const previous=inboxReturn;inboxReturn=null;
 invalidateNotificationPost();notificationSessionToken++;notificationPost=null;
 tab=previous?.tab||'map';
 if(tab==='rider'&&riderState==='loading'&&riderId)void loadRider(riderId);
 else render();
 if(map&&previous?.center)map.setView(previous.center,previous.zoom,{animate:false});
 requestAnimationFrame(()=>window.scrollTo(0,previous?.scroll||0));
}
function renderNotificationSession(){renderSessionDetail('notification')}
function loadNotificationSession(id){return loadSessionDetail('notification',id)}
// A notification is a direct link to one post, not a request to reload the whole community.
function notificationPostEntry(){const p=posts.find(x=>x.id===notificationPost?.post_id);return p?{kind:'post',item:p,key:'post-'+p.id}:null}
function notificationPostStatus(p){
 if(notificationPostState==='error')return '<p class="notice" role="status">'+(p?'Could not refresh this post. Showing previously loaded content.':'Could not load this post.')+'</p><button class="secondary" data-notification-post-retry="1">Retry</button>';
 if(p)return '';
 return !notificationPost?.post_id||notificationPostState==='ready'?'<p class="empty" role="status">This post is no longer available.</p>':'<p class="muted" role="status">Loading post…</p>';
}
function openNotifiedComments(entry){if(entry&&notificationPost?.kind==='comment'){const el=document.getElementById('comments-'+entry.item.id);if(el)el.hidden=false}}
function renderNotificationPost(){
 const entry=notificationPostEntry();
 main.innerHTML='<button class="secondary" data-inbox-list="1">← Notifications</button><h1>Post</h1><div id="notification-post-status">'+notificationPostStatus(entry)+'</div><div id="notification-post-feed">'+(entry?mapActivityItemHTML(entry):'')+'</div>';
 if(entry){primeActivityNodes(document.getElementById('notification-post-feed'),[entry]);openNotifiedComments(entry)}
}
function patchNotificationPostView(){
 if(tab!=='notification-post')return;
 const feed=document.getElementById('notification-post-feed'),status=document.getElementById('notification-post-status');if(!feed||!status){renderNotificationPost();return}
 const entry=notificationPostEntry(),hadCard=!!feed.children.length;
 reconcileActivityGroups([[feed,entry?[entry]:[]]]);
 const html=notificationPostStatus(entry);if(status.innerHTML!==html)status.innerHTML=html;
 if(!hadCard&&entry)openNotifiedComments(entry);
}
function mergeNotificationPost(id,row){
 const old=posts.find(p=>p.id===id);
 if(!row){posts=posts.filter(p=>p.id!==id);return null}
 const same=old?.photo_url===row.photo_url;
 const post={...row,photo:same?old?.photo||'':'',photoExpiresAt:same?old?.photoExpiresAt||0:0};
 if(old)posts=posts.map(p=>p.id===id?post:p);
 else posts=[...posts,post].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||String(b.id).localeCompare(String(a.id)));
 return post;
}
async function loadNotificationPost(){
 if(!user||tab!=='notification-post'||!notificationPost?.post_id)return;
 const n=notificationPost,id=n.post_id,e=epoch,uid=user.id,t=++notificationPostToken,prior=refreshPromise,priorCatalogue=postCatalogueRequest?.epoch===epoch?postCatalogueRequest.promise:null;
 const valid=()=>e===epoch&&user?.id===uid&&t===notificationPostToken&&notificationPost?.id===n.id;
 notificationPostState='loading';patchNotificationPostView();
 const request={promise:null};notificationPostRequest=request;
 request.promise=(async()=>{
  try{
   // Serialize with any full refresh already in progress so an older snapshot cannot overwrite the newly read post.
   if(prior){try{await prior}catch{}}
   if(priorCatalogue){try{await priorCatalogue}catch{}}
   if(!valid())return;
   const read=()=>bounded(()=>db.from('posts').select(POST_FIELDS).eq('id',id).maybeSingle(),'Notification post',8000).then(checked);
   let row;
   try{row=await read()}catch(err){if(!valid()||!expired(err))throw err;if(!await ensureSession(true)||!valid())return;row=await read()}
   if(!valid())return;
   let repaired=false;
   const missing=row?missingActivitySpotIds([row]):[];
   if(missing.length){
    let geography;
    try{geography=await readActivityGeography(missing)}catch(err){if(!valid()||!expired(err))throw err;if(!await ensureSession(true)||!valid())return;geography=await readActivityGeography(missing)}
    if(!valid())return;
    repaired=mergeActivityGeography([row],geography);
   }
   const current=mergeNotificationPost(id,row);notificationPostState='ready';
   if(repaired)patchCatalogueView();
   updateRegionActivityHints();
   if(tab==='notification-post')patchNotificationPostView();else if(tab==='map'||tab==='home')refreshActivityView();
   if(current)void refreshPostPhoto(current,valid,e).catch(err=>console.warn('Notification photo',msg(err)));
  }catch(err){if(valid()){notificationPostState='error';console.warn('Notification post',msg(err));patchNotificationPostView()}}
  finally{if(notificationPostRequest===request)notificationPostRequest=null}
 })();
 return request.promise;
}
async function markNotifications(id=null){
 const uid=user?.id,e=epoch;if(!uid)return;
 const now=new Date().toISOString();
 let q=db.from('notifications').update({read_at:now}).eq('recipient_id',uid).is('read_at',null);
 if(id)q=q.eq('id',id);
 checked(await bounded(()=>q,'Mark notifications read',8000));
 if(e!==epoch||user?.id!==uid)return;
 // A pre-receipt count/list cannot undo the acknowledged read. Update the local
 // presentation immediately, then schedule a fresh read without delaying navigation.
 inboxWriteGeneration++;
 const unread=!!id&&inbox.some(n=>n.id===id&&!n.read_at);
 inbox=inbox.map(n=>(!id||n.id===id)&&!n.read_at?{...n,read_at:now}:n);
 inboxCount=id?Math.max(0,inboxCount-(unread?1:0)):0;
 updateBell();if(tab==='notifications')patchNotifications();
 void refreshInbox(tab!=='notifications');
}
async function openNotification(id){
 const n=inbox.find(x=>x.id===id);if(!n||tab!=='notifications')return;
 invalidateNotificationPost();notificationSessionToken++;notificationPost=n;
 // Do not make navigation wait for the separate read-receipt round trip.
 if(!n.read_at)void markNotifications(id).catch(err=>console.warn('Mark notification',msg(err)));
 if(n.kind==='session_join'){tab='notification-session';window.scrollTo(0,0);await loadNotificationSession(n.session_id);return}
 tab='notification-post';notificationPostState='loading';render();window.scrollTo(0,0);await loadNotificationPost();
}
setInterval(()=>{if(user&&profile&&!document.hidden&&!busy){void refreshInbox(tab!=='notifications');void refreshActiveSessions()}},30000);
// Query all potential local-day active sessions (48h lookback covers all spot time zones),
 // plus older history only on demand. Both ranges populate the same canonical collection.
const SESSION_FIELDS='id,organizer_id,spot_id,sport_id,starts_at,created_at,description,organizer:profiles!sessions_organizer_id_fkey(display_name),members:session_participants(user_id,rider:profiles!session_participants_user_id_fkey(display_name))';
// Resolve referenced geography before publishing session rows. Only incomplete IDs are looked up.
let sessionSpotRequest=null;
async function waitForCatalogueWriters(valid,whenClear=()=>true){
 const waited=new Set();
 while(valid()){
  const pending=[refreshPromise,postCatalogueRequest?.epoch===epoch?postCatalogueRequest.promise:null,notificationPostRequest?.promise].filter(p=>p&&!waited.has(p));
  if(!pending.length)return whenClear();
  pending.forEach(p=>waited.add(p));await Promise.allSettled(pending);
 }
 return false;
}
async function resolveSessionSpots(rows,valid){
 if(!valid())return false;
 if(!missingActivitySpotIds(rows).length)return true;
 const e=epoch,uid=user?.id,current=()=>e===epoch&&user?.id===uid;
 const prior=sessionSpotRequest?.epoch===e?sessionSpotRequest.promise:null;
 const request={epoch:e,promise:null};sessionSpotRequest=request;
 request.promise=(async()=>{
  if(prior){try{await prior}catch{}}
  if(!current()||!valid())return false;
  // A full refresh may already have discovered the spot; do not make a redundant lookup.
  if(!await waitForCatalogueWriters(current)||!valid())return false;
  const ids=missingActivitySpotIds(rows);if(!ids.length)return true;
  let data;
  try{data=await readActivityGeography(ids)}catch(err){if(!current()||!valid()||!expired(err))throw err;if(!await ensureSession(true)||!current()||!valid())return false;data=await readActivityGeography(ids)}
  // Merge synchronously once all older catalogue writers are settled.
  return waitForCatalogueWriters(()=>current()&&valid(),()=>{
   if(mergeActivityGeography(rows,data))patchCatalogueView();
   return true;
  });
 })();
 try{return await request.promise}finally{if(sessionSpotRequest===request)sessionSpotRequest=null}
}
function sessionCursorFilter(row){
 // Match starts_at DESC, id ASC. Preserve database precision, including microseconds.
 const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
 if(!row?.id||!Number.isFinite(Date.parse(row.starts_at)))throw Error('Invalid session cursor');
 const start=quote(row.starts_at),id=quote(row.id);
 return 'starts_at.lt.'+start+',and(starts_at.eq.'+start+',id.gt.'+id+')';
}
async function fetchSessionRange(cutoff,recent,valid){
 const rows=[],ids=new Set(),pageSize=100;
 let cursor=null;
 while(valid()){
  let query=db.from('sessions').select(SESSION_FIELDS);
  query=recent?query.gte('starts_at',cutoff):query.lt('starts_at',cutoff);
  if(cursor)query=query.or(sessionCursorFilter(cursor));
  const batch=checked(await bounded(()=>query.order('starts_at',{ascending:false}).order('id').range(0,pageSize-1),recent?'Active sessions':'Past sessions'));
  if(!valid())return null;
  for(const row of batch){
   if(!row?.id||ids.has(row.id))throw Error('Session pagination returned an invalid or repeated ID');
   ids.add(row.id);rows.push(row);
  }
  if(batch.length<pageSize)return rows;
  cursor=batch[batch.length-1];
 }
 return null;
}
function mergeSessionRange(rows,cutoff,recent){
 const boundary=Date.parse(cutoff);
 const next=new Map(sessions.filter(s=>recent?Date.parse(s.starts_at)<boundary:Date.parse(s.starts_at)>=boundary).map(s=>[s.id,s]));
 for(const row of rows)next.set(row.id,row);
 const ordered=[...next.values()].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const changed=JSON.stringify(sessions)!==JSON.stringify(ordered);
 sessions=ordered;return changed;
}
function sessionById(id){return sessions.find(s=>s.id===id)||null}
function sessionDetailInfo(kind=tab==='shared-session'?'shared':tab==='notification-session'?'notification':null){
 if(!kind)return null;
 const id=kind==='shared'?sharedSessionId:notificationSessionId,state=kind==='shared'?sharedSessionState:notificationSessionState;
 return {kind,id,state,row:sessionById(id)};
}
function setSessionDetailState(kind,state){if(kind==='shared')sharedSessionState=state;else notificationSessionState=state}
function sessionDetailHTML(kind){
 const {state,row}=sessionDetailInfo(kind);
 if(state==='loading')return '<p class="muted" role="status">Loading session…</p>';
 if(state==='error')return '<p class="notice" role="status">'+(row?'Could not refresh this session. Showing previously loaded information.':'Session unavailable. Tap Retry to try again.')+'</p><button class="secondary" data-'+(kind==='shared'?'shared':'notification')+'-session-retry="1">Retry</button>'+(row?sessionCard(row):'');
 return row?sessionCard(row):'<p class="empty" role="status">This session is no longer available.</p>';
}
function renderSessionDetail(kind){
 const html=sessionDetailHTML(kind);
 main.innerHTML=(kind==='shared'?'<button class="secondary" data-tab="sessions">← Sessions</button><h1>Shared session</h1>':'<button class="secondary" data-inbox-list="1">← Notifications</button><h1>Session</h1>')+'<div id="session-detail-content">'+html+'</div>';
 const content=document.getElementById('session-detail-content');if(content)content._detailHTML=html;
}
function patchSessionDetail(){
 const detail=sessionDetailInfo();if(!detail)return;
 const content=document.getElementById('session-detail-content');if(!content){renderSessionDetail(detail.kind);return}
 const html=sessionDetailHTML(detail.kind);
 if(content._detailHTML!==html){content.innerHTML=html;content._detailHTML=html}
}
function mergeSessionDetail(id,row){
 const next=new Map(sessions.map(s=>[s.id,s]));if(row)next.set(id,row);else next.delete(id);
 const ordered=[...next.values()].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const changed=JSON.stringify(sessions)!==JSON.stringify(ordered);sessions=ordered;return changed;
}
async function loadSessionDetail(kind,id,{background=false,force=false}={}){
 if(!user||!id)return;
 if(background&&!force&&sessionDetailRequest?.kind===kind&&sessionDetailRequest.id===id)return sessionDetailRequest.promise;
 if(kind==='shared')sharedSessionId=id;else notificationSessionId=id;
 const t=kind==='shared'?++sharedSessionToken:++notificationSessionToken,e=epoch,uid=user.id;
 const valid=()=>e===epoch&&user?.id===uid&&(kind==='shared'?sharedSessionToken===t&&sharedSessionId===id:notificationSessionToken===t&&notificationSessionId===id);
 const current=()=>sessionDetailInfo()?.kind===kind&&sessionDetailInfo()?.id===id;
 if(!background){setSessionDetailState(kind,'loading');if(current())render()}
 const priorRange=sessionRequest?.promise,priorDetail=sessionDetailRequest?.promise;
 const request={kind,id,promise:null};sessionDetailRequest=request;
 request.promise=(async()=>{
  try{
   // Serialize the direct read with earlier range/detail reads; new ranges wait for this read in turn.
   // A delayed range must never overwrite a newer targeted read, or resurrect a cancelled session.
   if(priorRange){try{await priorRange}catch{}}
   if(priorDetail){try{await priorDetail}catch{}}
   if(!valid())return;
   const read=()=>bounded(()=>db.from('sessions').select(SESSION_FIELDS).eq('id',id).maybeSingle(),'Session detail',8000).then(checked);
   let row;
   try{row=await read()}catch(err){if(!valid()||!expired(err))throw err;if(!await ensureSession(true)||!valid())return;row=await read()}
   if(!valid()||row&&!await resolveSessionSpots([row],valid)||!valid())return;
   const changed=mergeSessionDetail(id,row);setSessionDetailState(kind,'ready');
   if(current()&&kind==='shared'&&!background&&row){const spot=spots.find(x=>x.id===row.spot_id);if(spot?.region){region=spotRegionKey(spot)||'Worldwide';selected=null;localCenter=null;regionMenu();updateSessionBadge()}}
   if(changed)updateSessionViews();else if(current())patchSessionDetail();
  }catch(err){
   if(!valid())return;setSessionDetailState(kind,'error');console.warn('Session detail',msg(err));if(current())patchSessionDetail();
  }finally{if(sessionDetailRequest===request)sessionDetailRequest=null}
 })();
 return request.promise;
}
function updateSessionViews(){
 updateSessionBadge();updateRegionActivityHints();
 if(tab==='map')refreshMapSessionActivity();else if(tab==='sessions')renderSessions();else if(tab==='shared-session'||tab==='notification-session')patchSessionDetail();
}
function pruneSeenSessions(){
 const live=new Set(activeSessions().map(s=>s.id));let changed=false;
 for(const id of seenSessions){if(!live.has(id)){seenSessions.delete(id);changed=true}}
 if(changed)saveSeenSessions();
}
async function refreshSessionSnapshot({history=false,force=false}={}){
 if(!user)return;
 // Reuse a compatible in-flight read; writes force a new generation so stale results cannot win.
 if(sessionRequest&&!force&&(!history||sessionRequest.history))return sessionRequest.promise;
 if(sessionRequest?.history&&sessionHistoryState==='loading')history=true;
 if((tab==='map'||tab==='sessions')&&sessionHistoryState==='idle')history=true;
 const e=epoch,uid=user.id,t=++sessionsToken,cutoff=new Date(Date.now()-48*60*60*1000).toISOString();
 const valid=()=>e===epoch&&t===sessionsToken&&user?.id===uid;
 const priorDetail=sessionDetailRequest?.promise;
 const request={history,promise:null};sessionRequest=request;
 let stateChanged=false;
 if(sessionsState!=='ready'){stateChanged=sessionsState!=='loading';sessionsState='loading'}
 if(history&&sessionHistoryState!=='ready'){stateChanged=stateChanged||sessionHistoryState!=='loading';sessionHistoryState='loading'}
 if(stateChanged)updateSessionViews();
 async function refreshRange(recent){
  const range=recent?'recent':'history';
  try{
   const rows=await fetchSessionRange(cutoff,recent,valid);if(!valid()||rows===null||!await resolveSessionSpots(rows,valid)||!valid())return;
   const changed=mergeSessionRange(rows,cutoff,recent);
   const previous=recent?sessionsState:sessionHistoryState;
   const recovered=sessionRefreshFailed[range];
   sessionRefreshFailed[range]=false;
   if(recent){
    sessionsState='ready';pruneSeenSessions();
    if(sessionSaveWarning){
     if(notice===sessionSaveWarning){notice='';patchActivityNotice()}
     sessionSaveWarning='';
    }
   }else sessionHistoryState='ready';
   // Publish a coherent snapshot before updating any activity surface.
   if(changed||previous!=='ready'||(recovered&&tab==='sessions'))updateSessionViews();
   return true;
  }catch(err){
   if(!valid())return;
   // Failed background reads retain the last complete snapshot, rather than showing false zeroes.
   if(recent&&sessionsState!=='ready'){sessionsState='error';updateSessionViews()}
   else if(!recent&&sessionHistoryState!=='ready'){sessionHistoryState='error';updateSessionViews()}
   // Confirmed writes already supply their own recovery message for the recent range.
   else if(!sessionRefreshFailed[range]&&!(recent&&force)){
    sessionRefreshFailed[range]=true;
    if(tab==='sessions')updateSessionViews();
   }
   // A failed range is not evidence that the open session was cancelled.
   const detail=['shared-session','notification-session'].includes(tab)?sessionDetailInfo():null;
   if(detail?.state==='ready'&&detail.row&&(Date.parse(detail.row.starts_at)>=Date.parse(cutoff))===recent){setSessionDetailState(detail.kind,'error');patchSessionDetail()}
   console.warn(recent?'Active sessions':'Past sessions',msg(err));
  }
 }
 request.promise=(async()=>{
  try{
   if(priorDetail){try{await priorDetail}catch{}}
   if(!valid())return false;
   const [recentOK]=await Promise.all([refreshRange(true),...(history?[refreshRange(false)]:[])]);
   return valid()&&recentOK===true;
  }finally{if(valid()&&sessionRequest===request)sessionRequest=null}
 })();
 return request.promise;
}
function loadSessions(options={}){return refreshSessionSnapshot({history:true,...options})}
function sessionCard(s){
 const spot=spots.find(x=>x.id===s.spot_id),sport=sports.find(x=>x.id===s.sport_id),own=s.organizer_id===user.id,members=s.members||[],joined=members.some(m=>m.user_id===user.id),name=s.organizer?.display_name||'Rider';
 const now=Date.now(),past=!sessionIsActive(s,now),date=sessionTimestamp(s.starts_at,zoneFor(spot),now);
 const riderLink=(id,name)=>'<button class="rider-name" data-rider="'+esc(id)+'">'+esc(name||'Rider')+'</button>';
 return '<article class="card session-card'+(past?' past-session':'')+'"><div class="eyebrow session-date">'+uiIcon('calendar',15)+'<span>'+(past?'Past session · ':'')+esc(date)+'</span></div><div class="profile-heading"><h2>'+esc(sport?.name||'Session')+' at '+esc(spot?.name||'Spot')+'</h2>'+shareButton('session',s.id)+'</div><p class="muted session-location">'+uiIcon('pin',16)+'<span>'+esc([spot?.name,spot?canonicalRegionLabel(spot.country,spot.region):null,spot?canonicalCountryLabel(spot.country):null].filter(Boolean).join(' · ')||'Spot')+'</span></p><p class="muted">Organized by '+riderLink(s.organizer_id,name)+'</p>'+(s.description?'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(s.description)+'</p>':'')+'<div class="session-members"><b>'+(members.length+1)+' '+(members.length?'riders':'rider')+(past?' registered':'')+'</b><div class="session-riders">'+riderLink(s.organizer_id,name)+' <span class="muted">(Organizer)</span>'+members.map(m=>' · '+riderLink(m.user_id,m.rider?.display_name)).join('')+'</div></div>'+(past?'':own?'<button class="secondary wide" data-session-cancel="'+esc(s.id)+'">Cancel session</button>':joined?'<button class="secondary wide" data-session-leave="'+esc(s.id)+'">✓ Joined · Leave session</button>':'<button class="primary wide" data-session-join="'+esc(s.id)+'">Join session</button>')+'</article>';
}
function sessionRefreshStatus(){
 const recent=sessionRefreshFailed.recent&&!(sessionSaveWarning&&notice===sessionSaveWarning);
 const history=sessionRefreshFailed.history;
 if(!recent&&!history)return '';
 const scope=recent&&history?'Sessions':recent?'Recent and upcoming sessions':'Older sessions';
 return '<p class="notice" role="status">'+scope+' could not be refreshed. Showing previously loaded information. Tap Refresh to retry.</p>';
}
function renderSessions(){
 const now=Date.now(),visible=sessions.filter(s=>sessionScope==='mine'?(s.organizer_id===user.id||s.members?.some(m=>m.user_id===user.id)):sessionScope==='all'||sessionInRegion(s));
 const upcoming=visible.filter(s=>sessionIsActive(s,now)).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)),past=visible.filter(s=>!sessionIsActive(s,now)).sort((a,b)=>Date.parse(b.starts_at)-Date.parse(a.starts_at));
 main.innerHTML='<div class="session-toolbar"><button type="button" class="primary map-create-post ui-action" data-plan-session="1">'+uiIcon('calendarPlus',18)+'<span>Plan session</span></button><button type="button" class="secondary ui-action" data-session-refresh="1">'+uiIcon('refresh',16)+'<span>Refresh</span></button></div>'+sessionRefreshStatus()+'<div class="filters">'+[['region',regionLabel(region)],['all','Worldwide'],['mine','My sessions']].filter(([k])=>k!=='region'||region!=='Worldwide').map(([k,label])=>'<button class="chip '+(sessionScope===k||k==='all'&&sessionScope==='region'&&region==='Worldwide'?'active':'')+'" data-session-scope="'+k+'">'+esc(label)+'</button>').join('')+'</div><h2 style="margin-top:20px">Today &amp; upcoming sessions</h2>'+(sessionsState==='loading'?'<p class="muted" role="status">Loading sessions…</p>':sessionsState==='error'?'<p class="notice">Sessions unavailable. Tap Refresh to retry.</p>':(upcoming.map(sessionCard).join('')||'<p class="empty">No active or upcoming sessions. Plan one and invite other riders!</p>')+'<section class="past-sessions"><h2>Past sessions</h2><p class="muted">Previously planned sessions and registered riders. Attendance is not verified.</p>'+sessionHistoryStatus()+(past.slice(0,pastSessionLimit).map(sessionCard).join('')||(sessionHistoryState==='ready'?'<p class="empty">No past sessions yet.</p>':''))+(past.length>pastSessionLimit?'<button class="secondary wide" data-past-sessions-more="1">Show more past sessions</button>':'')+'</section>');
 if(sessionsState==='ready')markDisplayedSessionsSeen(upcoming);
 if(notice)patchActivityNotice();
}
let planFromMap=false,planSpot=null;
// The header region is the destination scope regardless of which screen opened the planner.
const sessionSpotsFor=sport=>postCompatibleSpots(sport).filter(s=>(planSpot===null||s.id===planSpot)&&inRegion(s));
const sessionSportsForRegion=()=>sports.filter(s=>sessionSpotsFor(s.id).length);
function sessionSportOptions(preferred,allowFallback=true){
 const available=sessionSportsForRegion(),choice=available.find(s=>String(s.id)===String(preferred))||(allowFallback?available[0]:null);
 if(!available.length)return '<option value="">No compatible sports</option>';
 return (choice?'':'<option value="" selected>Choose a sport</option>')+available.map(s=>'<option value="'+s.id+'" '+(s===choice?'selected':'')+'>'+esc(s.name)+'</option>').join('');
}
function sessionSpotOptions(sport,preferred){
 const available=sessionSpotsFor(sport);if(!available.length)return '<option value="">No compatible spots</option>';
 const choice=available.find(s=>String(s.id)===String(preferred))||(planSpot!==null?available[0]:null);
 return (planSpot!==null?'':'<option value="" '+(!choice?'selected':'')+'>Choose a spot</option>')+groupSpotOptions(available,choice?.id);

}
function sessionLocationChoice(sport,value){
 if(!sports.some(s=>String(s.id)===String(sport)))throw Error('Choose a sport.');
 const spot=sessionSpotsFor(sport).find(s=>String(s.id)===String(value));
 if(!spot)throw Error('Choose a spot compatible with your sport and selected region.');
 return spot;
}
function sessionRegionLabel(){return 'Spot ('+(region==='Worldwide'?'all regions':regionLabel(region))+')'}
function updateSessionForm(changeSport=false){
 const f=document.getElementById('plan-session');if(!f)return;
 const sport=f.elements.sport,spotField=f.elements.spot,available=sessionSpotsFor(sport.value);
 if(changeSport)spotField.innerHTML=sessionSpotOptions(sport.value,spotField.value);
 const spot=available.find(x=>String(x.id)===spotField.value);
 sport.disabled=!sessionSportsForRegion().length;spotField.disabled=!sport.value||!available.length;
 f.querySelector('button.primary').disabled=!spot;
 f.querySelector('#session-zone').textContent=spot?'Local time at the spot: '+zoneFor(spot):'Choose a spot to see its local time zone.';
 document.getElementById('session-region-empty').hidden=!sport.disabled;
}
function renderPlanSession(){
 const preferredSpot=planFromMap?spots.find(s=>s.id===(planSpot??selected)&&inRegion(s)):null;
 const available=sessionSportsForRegion();
 const preferredSport=(planFromMap&&available.find(s=>String(s.id)===String(filter)&&(!preferredSpot||supportsSport(preferredSpot.id,s.id))))||(preferredSpot&&available.find(s=>supportsSport(preferredSpot.id,s.id)))||available[0];
 main.innerHTML='<button class="secondary" data-tab="'+(planFromMap?'map':'sessions')+'">← Back to '+(planFromMap?'map':'sessions')+'</button><h1>Plan a session</h1><p class="notice" id="session-region-empty" role="status" '+(available.length?'hidden':'')+'>No compatible sports or registered spots available here. Choose another region or add a spot on the map.</p><form id="plan-session" class="card"><label for="session-sport">Sport</label><select id="session-sport" name="sport" required>'+sessionSportOptions(preferredSport?.id)+'</select><label id="session-spot-label" for="session-spot">'+esc(sessionRegionLabel())+'</label><select id="session-spot" name="spot" required>'+sessionSpotOptions(String(preferredSport?.id||''),preferredSpot?.id||'')+'</select><label for="session-when">Date and time at the spot</label><input id="session-when" name="when" type="datetime-local" required><p class="muted" id="session-zone"></p><label for="session-description">Message (optional)</label><textarea id="session-description" name="description" maxlength="1000" placeholder="Tell other riders about your plan..."></textarea><button class="primary wide">Create session</button></form>';updateSessionForm();
}
function changeSessionRegion(next){
 const f=document.getElementById('plan-session');if(!f||next===region)return;
 if(!availableRegion(next))return;
 // Change the two dependent selectors in place: never rebuild the date/time or message inputs.
 // Keep the entered wall-clock time; the chosen spot determines its time zone on submission.
 const previousSport=f.elements.sport.value,previousSpot=f.elements.spot.value;
 locationRequest++;localCenter=null;notice='';region=next;selected=null;planSpot=null;
 regionMenu();
 f.elements.sport.innerHTML=sessionSportOptions(previousSport,false);
 f.elements.spot.innerHTML=sessionSpotOptions(f.elements.sport.value,previousSpot);
 document.getElementById('session-spot-label').textContent=sessionRegionLabel();
 updateSessionForm();updateSessionBadge();if(user&&profile)void refreshActiveSessions();
}
document.addEventListener('change',e=>{if(e.target.matches('#plan-session [name="sport"]'))updateSessionForm(true);else if(e.target.matches('#plan-session [name="spot"]'))updateSessionForm()});
// Convert a local wall-clock date into UTC using the spot timezone, not the phone timezone.
// Reject nonexistent DST times; choose the earlier occurrence of ambiguous fall-back times.
function sessionInstant(value,zone){const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);if(!match)throw Error('Choose a valid date and time.');const [,y,m,d,h,min]=match.map(Number),wall=Date.UTC(y,m-1,d,h,min);const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});const asWall=ms=>{const p=Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)};const offsets=new Set([wall-86400000,wall,wall+86400000].map(ms=>asWall(ms)-ms));const valid=[...offsets].map(o=>wall-o).filter(ms=>asWall(ms)===wall).sort((a,b)=>a-b);if(!valid.length)throw Error('That local time does not exist. Choose another time.');if(valid[0]<=Date.now())throw Error('Choose a future date and time.');return new Date(valid[0]).toISOString()}
function render(){clearMap();if(!user||mode==='recover')return authScreen();regionMenu();updateBell();updateSessionBadge();if(selected!==null&&!compatibleSpots(filter).some(s=>s.id===selected))selected=null;nav.style.display='flex';nav.querySelectorAll('button').forEach(b=>{const active=b.dataset.tab===tab||((tab==='shared-session'||tab==='plan-session'&&!planFromMap)&&b.dataset.tab==='sessions')||(tab==='plan-session'&&planFromMap&&b.dataset.tab==='map')||(tab==='visited'&&visitedReturn?.tab==='profile'&&b.dataset.tab==='profile')||(tab==='addspot'&&b.dataset.tab==='map');b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});const refreshBtn='<button type="button" class="secondary ui-action" data-refresh="1">'+uiIcon('refresh',16)+'<span>Refresh</span></button>';const activityHint='<div id="community-activity-status">'+activityHintHTML()+'</div>';if(tab==='notifications'){renderNotifications()}else if(tab==='notification-post'){renderNotificationPost()}else if(tab==='notification-session'){renderNotificationSession()}else if(tab==='shared-session'){renderSharedSession()}else if(tab==='visited'){renderVisited()}else if(tab==='rider'){renderPublicProfile()}else if(tab==='addspot'){renderAddSpot()}else if(tab==='home'){const entries=beachEntries();main.innerHTML='<div class="session-toolbar"><button type="button" class="primary map-create-post ui-action" data-post-region="1">'+uiIcon('plus',18)+'<span>Create post</span></button>'+refreshBtn+'</div>'+filters()+activityHint+'<div id="beach-feed">'+entries.map(mapActivityItemHTML).join('')+'</div><p class="empty" id="beach-empty" '+(activityState==='ready'&&!entries.length?'':'hidden')+'>No posts yet. Share the first session!</p>';primeActivityNodes(document.getElementById('beach-feed'),entries)}else if(tab==='map'){main.innerHTML='<section class="map-view"><div class="map-tools">'+refreshBtn+' <button type="button" class="secondary ui-action" data-locate="1" aria-label="Center map on my location">'+uiIcon('locate',16)+'<span>My location</span></button> <button type="button" class="secondary ui-action" data-add-spot="1">'+uiIcon('pinPlus',16)+'<span>Add spot</span></button><button type="button" class="map-info-link" data-info-open="1" aria-label="How to use 12side"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7h.01"/></svg><span>Info</span></button></div>'+filters()+'<div class="map-create-actions"><button type="button" class="primary map-create-post ui-action" data-post-region="1">'+uiIcon('plus',18)+'<span>Create post</span></button><button type="button" class="primary map-create-post ui-action" data-plan-session="1">'+uiIcon('calendarPlus',18)+'<span>Plan session</span></button></div><div class="map-frame"><div id="map"></div><div class="map-legend"><span><i class="legend-dot active"></i> Activity</span><span><i class="legend-dot inactive"></i> No activity</span><span><i class="legend-dot pending">…</i> Not loaded</span></div></div></section>'+activityHint+'<div id="spot-list"></div>';if(window.L){map=L.map('map');fitRegionalMap();L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors',maxZoom:19}).addTo(map);compatibleSpots(filter).forEach(s=>{const marker=L.marker([s.latitude,s.longitude],{icon:markerIcon(s.id)}).addTo(map).bindTooltip(esc(s.name)).on('click',()=>selectSpot(s.id,true));markers.set(s.id,marker)});map.on('click',()=>{if(selected!==null)selectSpot(null)});syncMarkerVisibility();if(selected!==null){const spot=spots.find(s=>s.id===selected);if(spot)map.panTo([spot.latitude,spot.longitude],{animate:false})}}renderedDay=daySignature();spotList()}else if(tab==='create'){main.innerHTML=(composeSpot!==null?'<button id="post-create-back" class="secondary" data-tab="map">← Back to spot</button>':composeRegion!==null?(composeReturnTab==='home'?'<button id="post-create-back" class="secondary" data-tab="home">← Back to Beach</button>':'<button id="post-create-back" class="secondary" data-tab="map">← Back to map</button>'):'')+''+'<p id="post-region-empty" class="notice" role="status" '+(composeRegion!==null&&!postRegionHasChoices()?'':'hidden')+'>No registered spots available here. Choose another region or add a spot on the map.</p>'+'<form id="post" class="card"><label for="post-sport">Sport</label><select id="post-sport" name="sport" required>'+postSportOptions()+'</select><label id="post-spot-label" for="post-spot">'+esc(postRegionLabel())+'</label><select id="post-spot" name="spot" required>'+postSpotOptions(composeSport||String(sports[0]?.id||''),composeSpot||selected)+'</select><label for="post-wind">Wind speed (knots, optional)</label><input id="post-wind" name="wind" type="number" min="0" max="200" step="any" inputmode="decimal" placeholder="e.g. 22"><label for="post-text">Your message</label><textarea id="post-text" name="text" required maxlength="1000"></textarea><label for="post-photo">Photo (optional, max 5 MB)</label><input id="post-photo" name="photo" type="file" accept="image/*"><p class="notice" role="status" data-photo-status hidden></p><button class="primary wide" type="submit">Publish</button><button type="button" class="secondary wide" data-new-post-draft="1" hidden>Use as new draft</button></form>';updatePostSpots()}else if(tab==='sessions'){renderSessions()}else if(tab==='plan-session'){renderPlanSession()}else{renderProfile()}if(notice&&tab!=='sessions')patchActivityNotice()}
let refreshPromise=null,resumePending=false,activityState='idle',activityReloadFailed=false,starting=false;
const diagnostic=(phase)=>{console.info('[12side startup]',phase);const el=document.querySelector('#startup-stage');if(el)el.textContent=phase;};
function bounded(task,label,ms=12000){let timer;return Promise.race([Promise.resolve().then(task),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),ms)})]).finally(()=>clearTimeout(timer));}
function startupError(error){nav.style.display='none';main.innerHTML='<p class="notice" role="alert">'+esc(msg(error))+'</p><button id="startup-retry" class="primary wide">Try again</button><button id="startup-login" class="secondary wide" style="margin-top:10px">Back to sign in</button>';document.getElementById('startup-retry').onclick=e=>{e.stopPropagation();location.reload()};document.getElementById('startup-login').onclick=async e=>{e.stopPropagation();e.currentTarget.disabled=true;await resetLocalLogin('Please sign in again.')}} 


/* On-demand bilingual guide. Changing its language does not change the app language. */
const infoDialog=document.getElementById('info-dialog');
const infoTitle=document.getElementById('info-title');
const infoClose=document.getElementById('info-close');
const infoLanguages=[...infoDialog.querySelectorAll('[data-info-language]')];
let infoLanguage=/^it(?:-|$)/i.test(navigator.language||'')?'it':'en',infoOpener=null;
function setInfoLanguage(lang){
 if(!['en','it'].includes(lang))return;
 infoLanguage=lang;infoDialog.lang=lang;
 infoLanguages.forEach(button=>{const active=button.dataset.infoLanguage===lang;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active))});
 document.getElementById('info-en').hidden=lang!=='en';
 document.getElementById('info-it').hidden=lang!=='it';
 infoTitle.textContent=lang==='it'?'Come usare 12side':'How to use 12side';
 infoClose.textContent=lang==='it'?'Chiudi':'Close';
 infoDialog.scrollTop=0;
}
function openInfoDialog(trigger){
 if(infoDialog.open)return;
 infoOpener=trigger;setInfoLanguage(infoLanguage);infoDialog.showModal();infoDialog.scrollTop=0;
}
infoLanguages.forEach(button=>button.addEventListener('click',()=>setInfoLanguage(button.dataset.infoLanguage)));
infoClose.addEventListener('click',()=>infoDialog.close());
infoDialog.addEventListener('close',()=>{if(infoOpener?.isConnected)infoOpener.focus();infoOpener=null});

/* Feedback & support: submit-only inbox for the authenticated rider. */
const supportDialog=document.getElementById('support-dialog');
const supportForm=document.getElementById('support-form');
const supportMessage=document.getElementById('support-message');
const supportSubmit=document.getElementById('support-submit');
const supportClose=document.getElementById('support-close');
const supportStatus=document.getElementById('support-status');
const supportCount=document.getElementById('support-count');
const supportTypes=[...supportForm.querySelectorAll('input[name="request_type"]')];
let supportUid=null,supportOpener=null,supportId=null,supportPending=false,supportSent=false;
function supportControls(){
 supportMessage.disabled=supportPending||supportSent;
 supportTypes.forEach(input=>input.disabled=supportPending||supportSent);
 supportSubmit.disabled=supportPending||supportSent||supportMessage.value.trim().length<3||!supportTypes.some(input=>input.checked);
 supportClose.disabled=supportPending;
 supportForm.setAttribute('aria-busy',String(supportPending));
 supportCount.textContent=supportMessage.value.length+' / 2000';
}
function openSupportDialog(trigger){
 if(!user||busy||supportDialog.open)return;
 supportForm.reset();supportUid=user.id;supportOpener=trigger;supportId=null;supportSent=false;supportPending=false;
 supportStatus.textContent='';supportStatus.dataset.state='';supportClose.textContent='Cancel';
 supportControls();supportDialog.showModal();supportTypes[0].focus();
}
function supportDraftChanged(){
 if(supportPending||supportSent)return;
 supportId=null;supportStatus.textContent='';supportStatus.dataset.state='';supportControls();
}
supportForm.addEventListener('input',supportDraftChanged);
supportClose.addEventListener('click',()=>{if(!supportPending)supportDialog.close()});
supportDialog.addEventListener('cancel',event=>{if(supportPending)event.preventDefault()});
supportDialog.addEventListener('close',()=>{if(supportOpener?.isConnected)supportOpener.focus();supportUid=null;supportOpener=null});
supportForm.addEventListener('submit',async event=>{
 event.preventDefault();
 const body=supportMessage.value.trim(),kind=supportTypes.find(input=>input.checked)?.value;
 if(busy||supportPending||supportSent||!user||user.id!==supportUid||!['feedback','support'].includes(kind)||body.length<3||body.length>2000)return;
 const uid=supportUid;busy=true;supportPending=true;supportControls();
 supportStatus.dataset.state='';supportStatus.textContent='Sending your message…';
 try{
  if(!await ensureSession()||user?.id!==uid)throw Error('Your session has changed. Sign in again.');
  supportId=supportId||crypto.randomUUID();
  const sent=checked(await bounded(()=>db.rpc('submit_support_request',{p_request_id:supportId,p_request_type:kind,p_message:body}),'Submit request',20000));
  if(sent!==supportId)throw Error('Submission could not be confirmed. Please retry.');
  supportSent=true;supportStatus.dataset.state='success';
  supportStatus.textContent='Thank you! Your message has been sent.';
  supportClose.textContent='Close';
 }catch(err){
  supportStatus.dataset.state='error';supportStatus.textContent=err?.code==='PGRST202'?'Feedback and support are not available yet. Please try again later.':msg(err);
 }finally{busy=false;supportPending=false;supportControls()}
});

/* Self-service deletion. No target user ID is sent to either RPC. */
const accountDeletionDialog=document.getElementById('account-deletion-dialog');
const accountDeletionForm=document.getElementById('account-deletion-form');
const accountDeletionInput=document.getElementById('account-deletion-confirmation');
const accountDeletionSubmit=document.getElementById('account-deletion-submit');
const accountDeletionCancel=document.getElementById('account-deletion-cancel');
const accountDeletionStatus=document.getElementById('account-deletion-status');
let deletionUid=null,deletionOpener=null,deletionPending=false;
function openAccountDeletion(trigger){
 if(!user||busy||accountDeletionDialog.open)return;
 deletionUid=user.id;deletionOpener=trigger;accountDeletionInput.value='';
 accountDeletionStatus.textContent='';accountDeletionSubmit.disabled=true;
 accountDeletionDialog.showModal();accountDeletionInput.focus();
}
function accountDeletionControls(pending){
 deletionPending=pending;accountDeletionInput.disabled=pending;accountDeletionCancel.disabled=pending;
 accountDeletionSubmit.disabled=pending||accountDeletionInput.value!=='DELETE';
 accountDeletionForm.setAttribute('aria-busy',String(pending));
}
accountDeletionInput.addEventListener('input',()=>accountDeletionControls(deletionPending));
accountDeletionCancel.addEventListener('click',()=>{if(!deletionPending)accountDeletionDialog.close()});
accountDeletionDialog.addEventListener('cancel',event=>{if(deletionPending)event.preventDefault()});
accountDeletionDialog.addEventListener('close',()=>{if(deletionOpener?.isConnected)deletionOpener.focus();deletionUid=null;deletionOpener=null});
accountDeletionForm.addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy||deletionPending||!user||user.id!==deletionUid||accountDeletionInput.value!=='DELETE')return;
 const uid=deletionUid;busy=true;accountDeletionControls(true);
 let deletionStarted=false;
 try{
  accountDeletionStatus.textContent='Verifying your account…';
  if(!await ensureSession()||user?.id!==uid)throw Error('Your session has changed. Sign in again.');
  const verified=checked(await bounded(()=>db.auth.getUser(),'Account verification'));
  if(verified?.user?.id!==uid)throw Error('Your session has changed. Sign in again.');
  // Preflight checks that the backend migration exists and returns only the current rider's photos.
  const paths=checked(await bounded(()=>db.rpc('account_deletion_files',{p_confirmation:'DELETE'}),'Account deletion preparation'));
  if(!Array.isArray(paths)||paths.some(path=>typeof path!=='string'||!path.startsWith(uid+'/')||path.length<=uid.length+1))throw Error('Unexpected photo paths. Contact support.');
  deletionStarted=true;
  accountDeletionStatus.textContent='Removing your photos…';
  for(let i=0;i<paths.length;i+=100){
   if(user?.id!==uid)throw Error('Your session has changed.');
   checked(await db.storage.from('post-images').remove(paths.slice(i,i+100)));
  }
  if(user?.id!==uid)throw Error('Your session has changed.');
  accountDeletionStatus.textContent='Deleting your account…';
  const deleted=checked(await db.rpc('delete_my_account',{p_confirmation:'DELETE'}));
  if(deleted!==true)throw Error('Account deletion could not be confirmed.');
  try{localStorage.removeItem(sessionSeenKey());consumeShare()}catch{}
  accountDeletionDialog.close();
  await resetLocalLogin('Your 12side account has been deleted.');
 }catch(err){
  accountDeletionStatus.textContent=deletionStarted?'Deletion could not be confirmed. Some photos may already have been removed. If your account still exists, retry or contact support.':(err?.code==='PGRST202'?'Account deletion is not available yet. Please try again later or contact support.':'Could not start account deletion. '+msg(err));
 }finally{
  busy=false;accountDeletionControls(false);
 }
});

async function resetLocalLogin(message){
 mode='login';
 try{if(!db)throw Error('Authentication unavailable');const result=await bounded(()=>db.auth.signOut({scope:'local'}),'Sign out',5000);if(result.error)throw result.error}
 catch(err){try{localStorage.removeItem('12side-dev-auth');localStorage.removeItem('12side-dev-auth-code-verifier');location.replace(redirect);return}catch{startupError(Error('Unable to clear the local session. Please clear site data in your browser and retry.'));return}}
 await initSession(null);notice=message;authScreen();
}
const expired=e=>e?.code==='PGRST301'||/jwt expired|invalid jwt|token has expired|invalid refresh token|refresh token not found|session not found/i.test(msg(e));
const unrecoverable=e=>expired(e)||[400,401,403].includes(e?.status)&&/refresh|session|token/i.test(msg(e));
async function returnToLogin(){mode='login';try{await bounded(()=>db.auth.signOut({scope:'local'}),'Sign out')}catch{}await initSession(null);notice='Your session has expired. Please sign in again.';authScreen()}
async function ensureSession(force=false){
 const result=await bounded(()=>db.auth.getSession(),'Session check');
 if(result.error&&!expired(result.error))throw result.error;
 let session=result.data?.session;
 if(force||result.error||session&&session.expires_at&&session.expires_at<=Date.now()/1000+60){
  const next=await bounded(()=>db.auth.refreshSession(),'Session renewal');
  if(next.error){if(unrecoverable(next.error)){await returnToLogin();return false}throw next.error}
  session=next.data?.session;
 }
 if(!session){await returnToLogin();return false}
 if(session.user.id!==user?.id)return false;
 return true;
}
async function sync(initial=null){
 if(refreshPromise)return refreshPromise;
 const currentEpoch=epoch,priorNotification=notificationPostRequest?.promise,priorCatalogue=postCatalogueRequest?.epoch===epoch?postCatalogueRequest.promise:null;
 refreshPromise=(async()=>{
  if(priorNotification){try{await priorNotification}catch{}}
  if(priorCatalogue){try{await priorCatalogue}catch{}}
  if(currentEpoch!==epoch||!user)return;diagnostic('Checking session');if(!(initial?.user?.id===user.id&&initial.expires_at>Date.now()/1000+60)&&!await ensureSession())return;
  let refreshed;
  try{refreshed=await refresh()}catch(e){
   if(!expired(e))throw e;
   if(!await ensureSession(true))return false;
   try{refreshed=await refresh()}catch(second){if(expired(second)){await returnToLogin();return}throw second}
  }
  if(currentEpoch!==epoch||!user)return;
  if(/jwt expired|session has expired/i.test(notice))notice='';
  if(refreshed===true&&notice.endsWith(savedRefreshNotice)){notice=notice.slice(0,-savedRefreshNotice.length).trim();patchActivityNotice()}
  return refreshed===true;
 })();
 try{return await refreshPromise}finally{refreshPromise=null}
}
const savedRefreshNotice='Your change was saved, but activity could not be refreshed. Refresh to see the latest information.';
async function syncAfterMutation(e,uid){
 const valid=()=>e===epoch&&user?.id===uid;
 if(!valid())return false;
 // Invalidate a snapshot started before the confirmed write, then wait for its
 // coordinator to finish. Do not start overlapping catalogue writers.
 activityWriteGeneration++;
 const prior=refreshPromise;
 if(prior){try{await prior}catch{}}
 if(!valid())return false;
 try{const refreshed=await sync();if(!valid())return false;if(refreshed)return true}
 catch(err){if(valid())console.warn('Activity refresh after saved change',msg(err))}
 // The write already succeeded. Do not report it as failed or invite a duplicate submission.
 if(valid()){
  if(activityState==='ready')activityReloadFailed=true;else activityState='error';
  if(!notice.endsWith(savedRefreshNotice))notice=(notice?notice+' ':'')+savedRefreshNotice;
  patchActivityStatus();patchActivityNotice();
 }
 return false;
}
async function resumeSession(){
 if(starting||!db||!user||mode==='recover'||document.visibilityState==='hidden'||busy||resumePending||refreshPromise)return;
 resumePending=true;
 try{if(tab==='map'||tab==='home')await sync();else await ensureSession();if(user&&profile){void refreshInbox(tab!=='notifications');void refreshActiveSessions()}}catch(e){if(expired(e))await returnToLogin();else console.warn('Session check failed',msg(e))}finally{resumePending=false}
}
document.addEventListener('visibilitychange',resumeSession);window.addEventListener('pageshow',resumeSession);
async function initSession(session){
 pendingTextWrites.clear();legacyTextTables.clear();
 if(sessionSaveWarning&&notice===sessionSaveWarning)notice='';
 sessionSaveWarning='';
 sessionRefreshFailed.recent=sessionRefreshFailed.history=false;
 planSpot=null;planFromMap=false;sharedSessionToken++;sharedSessionId=null;sharedSessionState='idle';resetGeo();starting=true;seenSessions=new Set();sessionsToken++;sessionRequest=null;sessionDetailRequest=null;sessionSpotRequest=null;postCatalogueRequest=null;sessions=[];sessionsState='idle';sessionHistoryState='idle';sessionScope='region';inboxRequest=null;inboxWriteGeneration=0;inboxLimit=50;inboxRequestedLimit=50;inboxReloadFailed=false;inbox=[];inboxCount=0;inboxState='idle';inboxReturn=null;invalidateNotificationPost();notificationPost=null;notificationSessionId=null;notificationSessionState='idle';notificationSessionToken++;inboxMore=false;activityState='idle';activityReloadFailed=false;composeSpot=null;composeRegion=null;composeSport='';composeReturnTab='map';epoch++;locationRequest++;localCenter=null;region='Worldwide';defaultRegion='Worldwide';preferencesReady=false;qualifiedPreferenceReady=false;regionPreferenceNeedsChoice=false;user=session?.user||null;if(user)loadSeenSessions();updateSessionBadge();profile=null;posts=[];spots=[];sports=[];spotSports=[];ownSubmissions=[];submissionsState='idle';profileSettings=false;visitedReturn=null;riderId=null;riderProfile=null;riderTrail=[];riderRequest++;draftPoint=null;addMapCenter=null;tab='map';filter='';selected=null;if(mode==='recover'||!user){starting=false;authScreen();return}main.innerHTML='<p class="empty" id="startup-stage" role="status">Checking session…</p>';const currentEpoch=epoch;try{if(refreshPromise){try{await refreshPromise}catch{}}if(epoch!==currentEpoch)return;await sync(session);if(epoch===currentEpoch&&user&&!profile)throw Error('Community initialization did not complete')}catch(e){if(epoch===currentEpoch){if(e?.code==='TWELVESIDE_PROFILE_MISSING'||unrecoverable(e))await resetLocalLogin('Your account or session is no longer available. Please sign in again.');else startupError(e)}}finally{if(epoch===currentEpoch)starting=false}}
async function photoBlob(file){if(!file?.size)return null;if(file.size>20*1024*1024)throw Error('Choose a photo under 20 MB.');const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();const scale=Math.min(1,1200/image.width,1200/image.height),c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));c.getContext('2d').drawImage(image,0,0,c.width,c.height);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.8));if(!blob||blob.size>5*1024*1024)throw Error('Could not compress photo.');return blob}finally{URL.revokeObjectURL(url)}}
document.addEventListener('submit',async e=>{const f=e.target;
 if(!['auth','post','profile','add-spot','plan-session','region-preference'].includes(f.id)&&!f.dataset.comment&&!f.dataset.commentEdit)return;
 e.preventDefault();
 if(busy||f.isConnected===false||f.dataset.writeClosed==='1')return;
 const initialEpoch=epoch,initialUser=user?.id;
 const button=e.submitter||f.querySelector('button[type="submit"],button.primary')||f.querySelector('button');
 busy=true;
 if(button)button.disabled=true;
 let unlock;
 try{
  const d=new FormData(f);notice='';
  if(f.id==='post'||f.id==='plan-session'||f.id==='add-spot'||f.id==='region-preference'||f.dataset.commentEdit){
   unlock=lockDraftFields(f,button);
  }
  if(f.id==='auth'){if(mode==='signup'){const res=checked(await db.auth.signUp({email:d.get('email'),password:d.get('password'),options:{data:{display_name:d.get('name')},emailRedirectTo:redirect}}));if(!res.session){mode='login';notice='Check your email to confirm your account, then sign in.';authScreen()}}else if(mode==='reset'){checked(await db.auth.resetPasswordForEmail(d.get('email'),{redirectTo:redirect}));notice='If the address is registered, check your email.';mode='login';authScreen()}else if(mode==='recover'){checked(await db.auth.updateUser({password:d.get('password')}));mode='login';notice='Password updated.';await initSession(checked(await db.auth.getSession()).session)}else{checked(await db.auth.signInWithPassword({email:d.get('email'),password:d.get('password')}))}}
  else if(!user){throw Error('Sign in first.')}
  else if(!await ensureSession()||epoch!==initialEpoch||user?.id!==initialUser){return}
  else if(f.id==='plan-session'){
   const spot=sessionLocationChoice(d.get('sport'),d.get('spot'));
   const starts=sessionInstant(String(d.get('when')),zoneFor(spot));
   const values={organizer_id:user.id,spot_id:spot.id,sport_id:Number(d.get('sport')),starts_at:starts,description:String(d.get('description')||'').trim()};
   await createPlannedSession(f,values,spot);
  }
  else if(f.id==='add-spot'){if(coordinatesPending(f))throw Error('Use Find on map or tap the map before creating the spot.');if(!draftPoint)throw Error('Choose a location on the map.');if(!geoResult||geoResult.lat!==draftPoint.lat||geoResult.lng!==draftPoint.lng)throw Error('Wait for a successful location lookup.');const sportIds=d.getAll('sport_ids').map(Number);if(!sportIds.length||!sportIds.every(id=>sports.some(s=>s.id===id)))throw Error('Choose at least one supported sport.');const timezone=geoResult.timezone;try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{throw Error('Enter a valid local time zone, e.g. Europe/Rome.')}if(nearbySpots(draftPoint).length&&d.get('distinct')!=='yes')throw Error('Check nearby spots and confirm this is a different location.');const uid=user.id,e=epoch;const response=checked(await bounded(()=>db.rpc('create_rider_spot',{p_name:String(d.get('name')).trim(),p_country:geoResult.country,p_region:geoResult.region,p_latitude:geoResult.lat,p_longitude:geoResult.lng,p_timezone:timezone,p_description:String(d.get('description')).trim()||null,p_sport_ids:sportIds,p_distinct:d.get('distinct')==='yes'}),'Create spot',15000));const created=Array.isArray(response)?response[0]:response;if(epoch!==e||user?.id!==uid)return;if(!created?.id)throw Error('Spot creation result unavailable. Refresh the map before retrying.');if(refreshPromise){try{await refreshPromise}catch{}}if(epoch!==e||user?.id!==uid)return;spots=[...spots.filter(s=>s.id!==created.id),created];spotSports=[...spotSports.filter(s=>s.spot_id!==created.id),...sportIds.map(id=>({spot_id:created.id,sport_id:id}))];resetGeo();draftPoint=null;addMapCenter=null;region=spotRegionKey(created)||'Worldwide';localCenter=null;selected=created.id;filter='';composeSpot=created.id;composeRegion=null;composeSport=String(sportIds[0]);composeReturnTab='map';tab='create';notice='Spot created! Share the first post, or go back to the map.';render();window.scrollTo(0,0)}
  else if(f.id==='post'){
   const uid=user.id,e=epoch;
   const pending=pendingPhotoPosts.get(f);
   let postedId;
   if(pending){
    // A check only reads the existing upload. Never replay an uncertain write.
    if(pending.uid!==uid||pending.epoch!==e||!await checkPhotoPost(f,pending))return;
    postedId=pending.spotId;
   }else{
    postedId=postLocationChoice(d.get('sport'),d.get('spot'));
    const blob=await photoBlob(d.get('photo'));
    if(epoch!==e||user?.id!==uid)return;
    const values={user_id:uid,spot_id:postedId,sport_id:Number(d.get('sport')),content:String(d.get('text')).trim(),wind_knots:d.get('wind')===''?null:Number(d.get('wind')),photo_url:null};
    if(blob){
     if(!await publishPhotoPost(f,values,blob,e))return;
    }else if(!await saveTextOnce('posts',values,e))return;
   }
   if(epoch!==e||user?.id!==uid)return;
   f.dataset.writeClosed='1';
   pendingPhotoPosts.delete(f);
   const regionalPost=composeRegion!==null;
   composeSpot=null;composeRegion=null;composeSport='';
   tab=postedId===null?'home':composeReturnTab;
   composeReturnTab='map';selected=regionalPost?null:postedId;
   const postedSpot=spots.find(s=>s.id===postedId);
   if(region!=='Worldwide'&&spotRegionKey(postedSpot)&&spotRegionKey(postedSpot)!==region){
    region=spotRegionKey(postedSpot);localCenter=null;
   }
   filter='';render();await syncAfterMutation(e,uid);
  }
  else if(f.id==='region-preference'){
   const status=document.getElementById('region-save-status');
   if(status)status.hidden=true;
   if(!await saveRegionPreference(String(d.get('default_region')||'')))return;
   document.getElementById('region-choice-needed')?.remove();
   if(status){status.textContent='Default region saved.';status.hidden=false}
  }
  else if(f.id==='profile'){const e=epoch,uid=user.id;checked(await db.from('profiles').update({display_name:String(d.get('name')).trim(),username:String(d.get('username')).trim(),bio:d.get('bio')}).eq('id',uid));if(epoch!==e||user?.id!==uid)return;notice='Profile saved.';profileSettings=false;await syncAfterMutation(e,uid)}else if(f.dataset.commentEdit){await changeOwnComment(f.dataset.commentEdit,String(d.get('comment')||''))}
  else{await submitPostComment(f,String(d.get('comment')||''))}
 }catch(err){
  if(initialUser&&initialEpoch!==epoch)return;
  if(expired(err)&&user){
   try{if(await ensureSession(true))alert('Session renewed. Please try the action again.')}
   catch(renewalError){alert(msg(renewalError))}
  }else alert(msg(err));
 }finally{
  unlock?.();
  busy=false;
  if(button&&f.dataset.writeClosed!=='1')button.disabled=f.id==='add-spot'&&(!geoResult||coordinatesPending(f));
 }
});

// The new-comment field intentionally stays editable for the next comment.
function lockDraftFields(form,button){
 const fields=Array.from(form.querySelectorAll?.('input,select,textarea,button[data-cancel-comment]')||[]).filter(field=>!field.disabled);
 const label=button?.textContent;
 form.dataset.saving='1';
 form.setAttribute?.('aria-busy','true');
 for(const field of fields)field.disabled=true;
 if(button&&!pendingPhotoPosts.has(form))button.textContent='Saving…';
 return ()=>{
  delete form.dataset.saving;
  form.removeAttribute?.('aria-busy');
  // The pending-photo recovery screen owns its controls until verification or restart.
  if(pendingPhotoPosts.has(form)||form.dataset.writeClosed==='1')return;
  for(const field of fields)field.disabled=false;
  if(button)button.textContent=label;
 };
}

// Only requests with an unresolved outcome live here. Identical text after a
// confirmed save is a new intent. Never persist rider drafts to browser storage.
const pendingTextWrites=new Map(),legacyTextTables=new Set();
function missingRequestColumn(result){
 const error=result?.error;
 return Number(result?.status)===400&&['PGRST204','42703'].includes(error?.code)&&/\bclient_request_id\b/i.test(error.message||'');
}
async function saveTextOnce(table,values,e){
 const uid=values.user_id,current=()=>epoch===e&&user?.id===uid;
 const key=JSON.stringify([table,values]),prior=pendingTextWrites.get(key);
 const label=table==='posts'?'post':'comment';
 const destination=table==='posts'?'your posts in You':'the comments on this post';
 let requestId=prior?prior.requestId:legacyTextTables.has(table)?null:crypto.randomUUID();
 const complete=()=>{
  if(!current())return false;
  pendingTextWrites.delete(key);
  return true;
 };
 const unconfirmed=()=>{
  if(!current())return false;
  pendingTextWrites.set(key,{requestId});
  alert(requestId?'We could not confirm this '+label+'. Submit it unchanged to check and retry safely.':
   'We could not confirm this '+label+'. Check '+destination+' before starting another. Repeating this submission will not send it again.');
  return false;
 };
 const lookup=async()=>{
  try{
   const result=await bounded(()=>db.from(table).select('id').eq('user_id',uid).eq('client_request_id',requestId).maybeSingle(),'Check '+label,8000);
   if(current()&&missingRequestColumn(result)){
    // Even the first missing-column response may have been lost. Stay
    // read-only until the rider explicitly prepares a separate draft.
    legacyTextTables.add(table);requestId=null;return null;
   }
   const row=checked(result);
   return row?.id?true:row===null?false:null;
  }catch{return null}
 };
 if(prior){
  if(!requestId){
   // A legacy backend cannot identify this operation. Never infer ownership of
   // a write from matching text, or send an automatic second insert.
   if(confirm('This '+label+' may already be published. Check '+destination+'. Prepare a separate draft? Nothing will be sent until you submit again.')){
    pendingTextWrites.delete(key);
   }
   return false;
  }
  const found=await lookup();
  if(!current())return false;
  if(found)return complete();
  if(found===null)return unconfirmed();
 }
 const write=async()=>{
  let waiting=true;
  try{
   return await bounded(async()=>{
    if(!current())return null;
    const response=await db.from(table).insert(requestId?{...values,client_request_id:requestId}:values);
    // Invalidate an overlapping read immediately on acknowledgement, before
    // the timeout wrapper and submit handler return to the event loop.
    if(waiting&&current()&&!response.error&&refreshPromise)activityWriteGeneration++;
    return response;
   },'Publish '+label,15000);
  }catch(error){return {status:0,error}}
  finally{waiting=false}
 };
 let result=await write();
 if(!current())return false;
 // A missing-column response rejects the statement before any row was saved.
 // Never fall back after an ambiguous response, or on a keyed retry.
 if(!prior&&requestId&&missingRequestColumn(result)){
  legacyTextTables.add(table);requestId=null;
  result=await write();
  if(!current())return false;
 }
 if(!result.error)return complete();
 if(prior&&missingRequestColumn(result)){
  legacyTextTables.add(table);requestId=null;return unconfirmed();
 }
 const status=Number(result.status);
 if(status>=400&&status<500&&status!==408&&result.error.code!=='23505'){
  throw result.error;
 }
 // A timeout may race a commit. A retry can hit the unique index instead.
 // Only a read of this rider's exact UUID can convert either into success.
 if(requestId&&await lookup())return complete();
 return unconfirmed();
}

async function submitPostComment(form,raw){
 const id=form.dataset.comment,uid=user.id,e=epoch;
 const current=()=>epoch===e&&user?.id===uid;
 if(tab==='notification-post'&&notificationPostRequest)await notificationPostRequest.promise;
 if(!current())return;
 if(!posts.some(p=>p.id===id))throw Error('This post is no longer available.');
 const content=raw.trim();
 if(!content)throw Error('Enter a comment.');
 if(!await saveTextOnce('comments',{post_id:id,user_id:uid,content},e)||!current())return;
 const comments=()=>document.getElementById('comments-'+id);
 const field=()=>comments()?.querySelector('form[data-comment] input');
 const sent=form.elements.comment,live=field()||sent;
 // The input remains editable in flight. Compare the exact submitted text,
 // including spaces. A background refresh may have replaced the original node.
 for(const input of new Set([sent,live]))if(input.value===raw)input.value='';
 await syncAfterMutation(e,uid);
 if(!current())return;
 const el=comments();if(el)el.hidden=false;
 const next=field();
 if(next&&next!==live&&!next.value&&live.value)next.value=live.value;
}

// Apply only acknowledged mutations to the shared session catalogue. An
// unsuccessful follow-up read must not leave the old action on the screen.
async function changeSession(d,e,uid){
 const current=()=>epoch===e&&user?.id===uid;
 if(!current())return;
 const id=d.sessionJoin||d.sessionLeave||d.sessionCancel;
 const session=sessionById(id);
 if(!session)return;
 if(d.sessionJoin&&!sessionIsActive(session)){render();alert('Registration for this session has closed.');return}
 if(d.sessionCancel){
  if(session.organizer_id!==uid||!confirm('Cancel this session for everyone?'))return;
  checked(await bounded(()=>db.from('sessions').delete().eq('id',id).eq('organizer_id',uid),'Cancel session'));
 }else if(d.sessionJoin){
  checked(await bounded(()=>db.from('session_participants').insert({session_id:id,user_id:uid}),'Join session'));
 }else{
  checked(await bounded(()=>db.from('session_participants').delete().eq('session_id',id).eq('user_id',uid),'Leave session'));
 }
 if(!current())return;
 // Retire reads that started before the acknowledgement, including direct links.
 sessionsToken++;
 if(sharedSessionId===id){sharedSessionToken++;sharedSessionState='ready'}
 if(notificationSessionId===id){notificationSessionToken++;notificationSessionState='ready'}
 const latest=sessionById(id);
 if(d.sessionCancel)mergeSessionDetail(id,null);
 else if(latest){
  const members=(latest.members||[]).filter(m=>m.user_id!==uid);
  if(d.sessionJoin)members.push({user_id:uid,rider:{display_name:profile?.display_name}});
  mergeSessionDetail(id,{...latest,members});
 }
 updateSessionViews();
 const detail=sessionDetailInfo();
 const refreshed=await loadSessions({history:false,force:true});
 if(!current())return;
 if(detail?.id===id){
  void refreshInbox(true);
  if(!d.sessionCancel)await loadSessionDetail(detail.kind,id,{background:true,force:true});
 }
 if(!current()||refreshed)return;
 const action=d.sessionCancel?'Session cancelled.':d.sessionJoin?'You joined this session.':'You left this session.';
 sessionSaveWarning=action+' The list could not be refreshed. Refresh to see the latest information.';
 notice=sessionSaveWarning;patchActivityNotice();
}

// A failed HTTP exchange cannot tell us whether the server committed the insert.
// Only explicit client errors from the database are safe grounds for photo cleanup.
function rejectedInsert(result){
 const status=Number(result?.status),code=result?.error?.code||'';
 return [400,401,403,404,409,422].includes(status)&&/^(?:22|23|42)[A-Z0-9]{3}$/.test(code);
}
async function createPlannedSession(form,values,spot){
 const e=epoch,uid=values.organizer_id,fromMap=planFromMap;
 const current=()=>epoch===e&&user?.id===uid;
 let result;
 try{
  result=await bounded(()=>{
   const insert=db.from('sessions').insert(values);
   // Request the canonical ID and timestamp. A minimal acknowledgement is also a success.
   return insert.select?.('id,created_at')??insert;
  },'Create session');
 }catch(error){result={error,status:0}}
 if(!current())return;
 if(result.error&&((result.status>=400&&result.status<500&&result.status!==408)||expired(result.error)))throw result.error;

 // Retire the planner before the read, including when its old list is already warm.
 // A timeout is also read-only from here on. It must not be reported as a successful write.
 form.dataset.writeClosed='1';
 const confirmed=!result.error;
 const row=confirmed&&(Array.isArray(result.data)?result.data[0]:result.data);
 if(row?.id&&row.created_at){
  mergeSessionDetail(row.id,{...values,id:row.id,created_at:row.created_at,organizer:{display_name:profile?.display_name},members:[]});
 }
 if(fromMap&&confirmed){
  if(selected!==null&&selected!==spot.id)selected=null;
  if(filter&&String(filter)!==String(values.sport_id))filter=String(values.sport_id);
  tab='map';
 }else{tab='sessions';sessionScope='mine'}
 planFromMap=false;planSpot=null;
 const destination=tab;
 render();window.scrollTo(0,0);
 const refreshed=await loadSessions({history:false,force:true});
 if(!current()||tab!==destination)return;
 if(!confirmed){
  notice='We could not confirm the save. Check My sessions before planning it again.';
  patchActivityNotice();
 }else if(!refreshed){
  sessionSaveWarning='Session saved at '+spot.name+' · '+sessionTimestamp(values.starts_at,zoneFor(spot))+'. Tap Refresh to update the list.';
  notice=sessionSaveWarning;patchActivityNotice();
 }
}

// Each uncertain upload belongs to one open composer and one signed-in account.
// Its path is unique. An empty lookup may race an outstanding commit.
const pendingPhotoPosts=new WeakMap();
function photoCheckUI(form,message,canRestart){
 const pending=pendingPhotoPosts.get(form);
 const button=form.querySelector('button[type="submit"],button.primary');
 if(button)button.textContent=pending?'Check publication':'Publish';
 const status=form.querySelector('[data-photo-status]');
 if(status){status.hidden=!pending;status.textContent=message}
 const restart=form.querySelector('[data-new-post-draft]');
 if(restart)restart.hidden=!pending||!canRestart;
 if(pending)pending.canRestart=canRestart;
 for(const field of form.querySelectorAll?.('input,select,textarea')||[])field.disabled=!!pending;
}
function restartPhotoDraft(form){
 const pending=pendingPhotoPosts.get(form);
 if(!pending?.canRestart||pending.epoch!==epoch||pending.uid!==user?.id)return;
 if(!confirm('The original post might still appear. Keep your draft and prepare a separate post?'))return;
 pendingPhotoPosts.delete(form);
 photoCheckUI(form,'',false);updatePostSpots();
}
async function checkPhotoPost(form,pending){
 const {uid,path}=pending;
 const current=()=>pending.epoch===epoch&&user?.id===uid&&pendingPhotoPosts.get(form)===pending;
 if(!current())return false;
 photoCheckUI(form,'Checking whether your post was published…',false);
 let row;
 try{
  row=checked(await bounded(()=>db.from('posts').select('id').eq('user_id',uid).eq('photo_url',path).maybeSingle(),'Check publication',8000));
 }catch{
  if(current())photoCheckUI(form,'Publication unconfirmed. Your photo has been kept. Check again when you are online.',false);
  return false;
 }
 if(!current())return false;
 if(row?.id)return true;
 photoCheckUI(form,'No matching post found yet. Your photo has been kept. Check again before creating another post.',true);
 return false;
}
async function publishPhotoPost(form,values,blob,e){
 const uid=values.user_id,current=()=>epoch===e&&user?.id===uid;
 const path=uid+'/'+crypto.randomUUID()+'.jpg';
 const storage=db.storage.from('post-images');
 checked(await storage.upload(path,blob,{contentType:'image/jpeg',upsert:false}));
 if(!current())return false;
 let result;
 try{
  result=await bounded(()=>db.from('posts').insert({...values,photo_url:path}),'Publish post',15000);
 }catch(error){result={error,status:0}}
 if(!current())return false;
 if(!result.error)return true;
 if(rejectedInsert(result)){
  try{checked(await bounded(()=>storage.remove([path]),'Remove unused photo',8000))}
  catch{console.warn('Unused photo cleanup failed')}
  if(!current())return false;
  throw result.error;
 }
 const pending={epoch:e,uid,path,spotId:values.spot_id};
 pendingPhotoPosts.set(form,pending);
 return checkPhotoPost(form,pending);
}

document.addEventListener('click',async e=>{const b=e.target.closest('button');
 // Native form submission owns validation, authentication and the busy state.
 // The DOM type also covers implicit submit buttons without a type attribute.
 if(!b||(b.form&&b.type==='submit'))return;
 if(b.id==='startup-retry'||b.id==='startup-login'||b.closest('#support-dialog')||b.closest('#info-dialog'))return;const d=b.dataset;if(d.googleLogin){if(busy||user||!db||!['login','signup'].includes(mode))return;busy=true;b.disabled=true;notice='';try{checked(await bounded(()=>db.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}}),'Google sign-in'));}catch(err){notice='Google sign-in could not start. '+msg(err);authScreen()}finally{busy=false;b.disabled=false}return}if(d.mode){mode=d.mode;notice='';authScreen();return}if(!user||mode==='recover'||busy)return;
 if(tab==='create'&&d.tab==='create')return;
 if(d.newPostDraft&&b.form?.id==='post'){restartPhotoDraft(b.form);return}
 if(d.infoOpen&&tab==='map'){openInfoDialog(b);return}if(d.supportOpen&&tab==='profile'&&!profileSettings){openSupportDialog(b);return}if(d.deleteAccount&&tab==='profile'&&profileSettings){openAccountDeletion(b);return}if(d.shareSpot||d.shareSession){await shareDestination(d.shareSpot?'spot':'session',d.shareSpot||d.shareSession);return}if(d.sharedSessionRetry&&tab==='shared-session'&&sharedSessionId){void loadSharedSession(sharedSessionId);return}if(b.id==='notification-bell'){openInbox();return}if(b.id==='area'){chooseRegion();return}if(d.region){if(tab==='create'){document.querySelector('#region-menu')?.remove();changePostRegion(d.region);return}if(tab==='addspot'){alert('Finish or leave your spot submission first.');return}if(tab==='plan-session'){document.querySelector('#region-menu')?.remove();changeSessionRegion(d.region);return}selectCommunityRegion(d.region);return}document.querySelector('#region-menu')?.remove();if(d.pastSessionsMore&&tab==='sessions'){pastSessionLimit+=10;render();return}if(d.sessionScope){pastSessionLimit=10;sessionScope=d.sessionScope;render();void loadSessions();return}if(d.sessionRefresh){void loadSessions();return}if(d.inboxBack){backInbox();return}if(d.inboxList){invalidateNotificationPost();notificationPost=null;notificationSessionToken++;tab='notifications';render();void refreshInbox();return}if(d.notificationPostRetry&&tab==='notification-post'){void loadNotificationPost();return}if(d.notificationSessionRetry&&tab==='notification-session'&&notificationSessionId){void loadNotificationSession(notificationSessionId);return}if(d.inboxRefresh){void refreshInbox();return}if(d.inboxMore){void refreshInbox(false,true);return}if(d.readAll){try{await markNotifications()}catch(err){alert(msg(err))}return}if(d.notification){try{await openNotification(d.notification)}catch(err){alert(msg(err))}return}if(d.geoRetry&&tab==='addspot'){scheduleGeo();return}if(d.visited){openVisited();return}if(d.visitedBack){backVisited();return}if(d.visitedSpot&&tab==='visited'){const spot=spots.find(s=>String(s.id)===d.visitedSpot),marker=spot&&markers.get(spot.id);if(marker&&map){map.setView(marker.getLatLng(),Math.max(map.getZoom(),8));marker.openPopup();document.getElementById('visited-map')?.scrollIntoView({block:'center',behavior:'smooth'})}return}if(d.riderBack){backRider();return}if(d.riderRetry){void loadRider(riderId);return}if(d.rider){openRider(d.rider);return}if(d.profileBack){profileSettings=false;notice='';render();window.scrollTo(0,0);return}if(d.profileSettings){if(tab==='rider'){tab='profile';riderTrail=[];riderRequest++}profileSettings=true;notice='';window.scrollTo(0,0);await loadSubmissions();return}if(d.submissionsRetry&&tab==='profile'&&profileSettings){await loadSubmissions();return}if(d.editComment){showCommentEditor(d.editComment,true);return}if(d.cancelComment){showCommentEditor(d.cancelComment,false);return}if(d.comments){const el=document.getElementById('comments-'+d.comments);el.hidden=!el.hidden;return}if(d.filter!==undefined){filter=d.filter;render();return}if(d.locate){document.querySelector('#region-menu')?.remove();locateUser(true);return}if(d.clearSpot){showAllSpots();return}if(d.spot){selectSpot(Number(d.spot));return}const actionEpoch=epoch,actionUid=user.id;busy=true;b.disabled=true;try{notice='';if(d.logout){try{checked(await db.auth.signOut({scope:'local'}))}catch(e){if(!expired(e))throw e;await returnToLogin()}return}if(!await ensureSession())return;if(d.deleteComment){if(!ownComment(d.deleteComment)||!confirm('Delete this comment?'))return;await changeOwnComment(d.deleteComment,null);return}if(d.planSession){locationRequest++;const fromMap=tab==='map',id=fromMap&&d.planSpot?Number(d.planSpot):null;if(!await refreshPostCatalogue())return;if(id!==null){if(!spots.some(s=>s.id===id&&inRegion(s)))throw Error('This spot is no longer available.');if(!sports.some(s=>supportsSport(id,s.id)))throw Error('No supported sports are configured for this spot.');selected=id}planFromMap=fromMap;planSpot=id;tab='plan-session';render();window.scrollTo(0,0);return}
 if(d.sessionJoin||d.sessionLeave||d.sessionCancel){await changeSession(d,actionEpoch,actionUid);return}
 if(d.postRegion&&(tab==='map'||tab==='home')){locationRequest++;const targetRegion=region,returnTab=tab;if(!await refreshPostCatalogue())return;composeSpot=null;composeRegion=availableRegion(targetRegion)?targetRegion:region;composeSport=filter;composeReturnTab=returnTab;selected=null;tab='create';render();window.scrollTo(0,0);return}if(d.postSpot){locationRequest++;const id=Number(d.postSpot);if(!await refreshPostCatalogue())return;if(!spots.some(s=>s.id===id))throw Error('This spot is no longer available.');if(!sports.some(s=>supportsSport(id,s.id)))throw Error('No supported sports are configured for this spot.');composeSpot=id;composeRegion=null;composeSport=filter;composeReturnTab='map';selected=id;tab='create';render();window.scrollTo(0,0);return}if(d.addSpot){locationRequest++;const center=map?.getCenter();addMapCenter=center?[center.lat,center.lng]:null;draftPoint=null;tab='addspot';render();window.scrollTo(0,0);return}if(d.tab){
  if(!confirmLeavePost())return;
  if(d.tab==='map'&&nav.contains(b))selected=null;planSpot=null;planFromMap=false;composeSpot=null;composeRegion=null;composeSport='';composeReturnTab='map';if(tab==='addspot'){resetGeo();draftPoint=null;addMapCenter=null}locationRequest++;if(d.tab==='create'){const targetRegion=region;if(!await refreshPostCatalogue())return;composeRegion=availableRegion(targetRegion)?targetRegion:region;composeSport=filter;selected=null;}tab=d.tab;riderTrail=[];riderRequest++;profileSettings=false;if(tab==='sessions'){pastSessionLimit=10;sessionScope='region'}render();window.scrollTo(0,0);if(tab==='home'||tab==='map'||tab==='profile')await sync();else if(tab==='sessions')await loadSessions()}else if(d.refresh){if(tab==='rider')await loadRider(riderId);await sync();if(tab==='map'&&map){if(selected===null)fitRegionalMap();else{const spot=spots.find(s=>s.id===selected);if(spot)map.panTo([spot.latitude,spot.longitude],{animate:false})}}}else if(d.like){const e=epoch,uid=user.id;if(tab==='notification-post'&&notificationPostRequest)await notificationPostRequest.promise;if(e!==epoch||user?.id!==uid)return;const p=posts.find(p=>p.id===d.like);if(!p)return;if(p.likes.some(l=>l.user_id===user.id))checked(await db.from('likes').delete().eq('post_id',p.id).eq('user_id',user.id));else checked(await db.from('likes').insert({post_id:p.id,user_id:user.id}));await syncAfterMutation(e,uid)}else if(d.delete){const e=epoch,uid=user.id;if(tab==='notification-post'&&notificationPostRequest)await notificationPostRequest.promise;if(e!==epoch||user?.id!==uid)return;const p=posts.find(p=>p.id===d.delete);if(!p||p.user_id!==user.id||!confirm('Delete this post?'))return;checked(await db.from('posts').delete().eq('id',p.id).eq('user_id',user.id));if(p.photo_url){const result=await db.storage.from('post-images').remove([p.photo_url]);if(result.error&&epoch===e&&user?.id===uid)notice='Post deleted, but photo cleanup failed.'}await syncAfterMutation(e,uid)}}catch(e){if(expired(e)&&user){try{if(await ensureSession(true)){alert('Session renewed. Please try the action again.')}}catch(err){alert(msg(err))}}else alert(msg(e))}finally{busy=false;b.disabled=false}});
(async()=>{nav.style.display='none';main.innerHTML='<p class="empty" id="startup-stage" role="status">Connecting to 12side…</p>';let initialTimer=setTimeout(()=>startupError(Error('Initial authentication timed out')),15000);try{const cfg=window.TWELVESIDE_DEV_CONFIG;if(!cfg?.url||!cfg?.key||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(cfg.url)||cfg.url.includes('jtepjdmrcckhvijmzdqn'))throw Error('DEV backend not configured. Configure a separate Supabase project first.');db=window.supabase.createClient(cfg.url,cfg.key,{auth:{storageKey:'12side-dev-auth'}});db.auth.onAuthStateChange((event,session)=>{if(event==='INITIAL_SESSION'||event==='SIGNED_IN'||event==='PASSWORD_RECOVERY')clearTimeout(initialTimer);if(event==='PASSWORD_RECOVERY'){mode='recover';setTimeout(()=>initSession(session),0)}else if(event==='INITIAL_SESSION'||event==='SIGNED_OUT'||(event==='SIGNED_IN'&&session?.user?.id!==user?.id)){setTimeout(()=>initSession(session),0)}})}catch(e){clearTimeout(initialTimer);startupError(e)}})();
