'use strict';
const $=id=>document.getElementById(id);
const TZ='Asia/Tokyo', dateKey=d=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const today=()=>dateKey(new Date());
const dayKey=v=>!v?null:/^\d{4}-\d{2}-\d{2}$/.test(v)?v:!isNaN(Date.parse(v))?dateKey(new Date(v)):null;
const fresh=()=>({tasks:[],overrides:{}});
const sources=['canvas','reminders','calendar'];
const names={canvas:'Canvas',reminders:'Apple Reminders',calendar:'Apple Calendar',manual:'My task'};
let repo='',token='',manual=fresh(),snapshots={},view='today',selected=null,busy=false,lastFetch=0;
const storeKey='lifework-local-v1'; // keep old local tasks and session keys
const deviceKey='hibiflow-device-v1', sessionKey='lifework-session';
const defaultRepo='SangharshaSubedi/HibiFlow-Data';
let connectionState='local', lastRenderDay='';
function readSaved(storage,key){try{return JSON.parse(storage.getItem(key))}catch{return null}}
function rememberConnection(remember){
 const value=JSON.stringify({repo,token});
 try{sessionStorage.setItem(sessionKey,value)}catch{}
 try{if(remember)localStorage.setItem(deviceKey,value);else localStorage.removeItem(deviceKey);return true}catch{return false}
}
function forgetConnection(){try{localStorage.removeItem(deviceKey)}catch{}try{sessionStorage.removeItem(sessionKey)}catch{}}
function showCredentials(show){
 $('credentials').hidden=!show;
 for(const id of ['repo','token'])$(id).disabled=!show;
 $('changeConnection').hidden=show||!token;
}
function updateConnectionUI(){
 const label={connected:'Connected',local:'Not connected · local tasks',waiting:'Connecting…',error:'Connection needs attention'}[connectionState];
 const dot=$('connectionDot');dot.className='indicator'+({connected:' ok',waiting:' waiting',error:' error'}[connectionState]||'');
 $('settings').title=label+' · Settings';$('settings').setAttribute('aria-label',label+' · Settings');
 $('connectionStatus').textContent=label;$('disconnect').hidden=!token;
}
try{manual=JSON.parse(localStorage.getItem(storeKey))||fresh()}catch{}
const demo=()=>!token;
const status=(msg='')=>{$('status').hidden=!msg;$('status').textContent=msg};
function apiPath(path){return 'https://api.github.com/repos/'+repo+path}
async function api(path,options={}){
 const res=await fetch(apiPath(path),{...options,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28',...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},cache:'no-store'});
 if(!res.ok)throw Object.assign(new Error('GitHub request failed ('+res.status+'). Check repository, token and permissions.'),{status:res.status});
 return res.status===204?null:res.json();
}
function decode(s){return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0))))}
function encode(obj){const bytes=new TextEncoder().encode(JSON.stringify(obj,null,2)+'\n');let chunks=[];for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));return btoa(chunks.join(''))}
async function readFile(name){const f=await api('/contents/data/'+name+'.json');return {sha:f.sha,data:decode(f.content)}}
async function load(){
 if(demo()){connectionState='local';snapshots={};try{manual=JSON.parse(localStorage.getItem(storeKey))||fresh()}catch{manual=fresh()}render();return}
 try{
  const info=await api('');if(!info.private)throw new Error('Data repository must be private.');
  const result=await Promise.all([readFile('manual'),...sources.map(readFile)]);
  manual=result[0].data;snapshots=Object.fromEntries(sources.map((s,i)=>[s,result[i+1].data]));lastFetch=Date.now();connectionState='connected';render();
 }catch(e){connectionState='error';throw e}
}
async function mutate(fn){
 if(demo()){fn(manual);localStorage.setItem(storeKey,JSON.stringify(manual));render();return}
 if(connectionState!=='connected')throw new Error('Reconnect before editing synced tasks.');
 for(let attempt=0;attempt<3;attempt++){
  const {sha,data}=await readFile('manual');fn(data);
  try{await api('/contents/data/manual.json',{method:'PUT',body:JSON.stringify({message:'Update HibiFlow tasks',content:encode(data),sha})});manual=data;render();return}
  catch(e){if(e.status!==409&&e.status!==422||attempt===2)throw e}
 }
}
function merge(){return [...(manual.tasks||[]),...sources.flatMap(s=>snapshots[s]?.tasks||[])].map(t=>({...t,done:manual.overrides?.[t.id]?.done??!!t.done})).filter(t=>!manual.overrides?.[t.id]?.hidden)}
function state(t){const d=dayKey(t.due);return t.done?'completed':!d?'undated':d<today()?'overdue':d===today()?'today':'upcoming'}
function taskItems(){return merge().filter(t=>t.source!=='reminders')}
function tomorrow(){return dateKey(new Date(Date.parse(today()+'T12:00:00+09:00')+86400000))}
function nearReminders(){const a=today(),b=tomorrow();return merge().filter(t=>t.source==='reminders'&&!t.done&&[a,b].includes(dayKey(t.due))).sort((x,y)=>dayKey(x.due).localeCompare(dayKey(y.due))||x.title.localeCompare(y.title))}
function currentTasks(){return taskItems().filter(t=>(view==='all'||(view==='date'?!t.done&&dayKey(t.due)===selected:state(t)===view))&&($('filter').value==='all'||t.source===$('filter').value)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title))}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n}
function formatDue(d){const k=dayKey(d);if(!k)return 'No date';let value=k===today()?'Today':k===tomorrow()?'Tomorrow':new Intl.DateTimeFormat('en',{timeZone:TZ,month:'short',day:'numeric'}).format(new Date(k+'T12:00:00+09:00'));if(d.includes('T'))value+=' · '+new Intl.DateTimeFormat('en',{timeZone:TZ,hour:'numeric',minute:'2-digit'}).format(new Date(d));return value}
function render(){
 lastRenderDay=today();updateConnectionUI();
 const tasks=taskItems();for(const s of ['Today','Upcoming','Overdue'])$('count'+s).textContent=tasks.filter(t=>state(t)===s.toLowerCase()).length;
 document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 $('listTitle').textContent=view==='date'?selected:{today:'Today',upcoming:'Upcoming',overdue:'Overdue',all:'All tasks',completed:'Completed'}[view];
 $('date').textContent=new Intl.DateTimeFormat('en',{timeZone:TZ,weekday:'long',month:'long',day:'numeric'}).format(new Date());
 $('captureNote').textContent=demo()?'Local mode — tasks stay in this browser. Connect GitHub for synchronization.':'Connected · Add with AI, or set a due date manually.';
 if(!demo()&&connectionState!=='connected')$('captureNote').textContent='Connection needs attention. Check settings before adding tasks.';
 $('tasks').replaceChildren();const filtered=currentTasks();if(!filtered.length)$('tasks').append(el('div','empty',view==='today'?'Nothing due today. Add a task or sync your sources.':'No tasks in this view.'));
 for(const t of filtered){const row=el('article','task'+(t.done?' done':''));const check=el('input');check.type='checkbox';check.checked=t.done;check.setAttribute('aria-label','Complete '+t.title);check.addEventListener('change',()=>act(async()=>{await mutate(m=>{m.overrides??={};m.overrides[t.id]={...m.overrides[t.id],done:check.checked}})}));const body=el('div','taskbody');body.append(el('strong','',t.title));const meta=el('div','meta');meta.append(el('span','tag',names[t.source]||t.source),el('span','',formatDue(t.due)),el('span','',t.category||'Personal'));if(t.priority==='high')meta.append(el('span','tag high','High'));if(t.needs_review)meta.append(el('span','tag high','Review date'));body.append(meta);row.append(check,body);
 if(t.url){try{const u=new URL(t.url);if(u.protocol==='https:'){const a=el('a','','Open ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';row.append(a)}}catch{}}
 if(t.source==='manual'){const edit=el('button','','Edit');edit.addEventListener('click',()=>{const title=prompt('Task title',t.title);if(title===null||!title.trim())return;const due=prompt('Due date (YYYY-MM-DD, or blank)',dayKey(t.due)||'');if(due===null)return;if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due)){status('Use YYYY-MM-DD for a date.');return}act(()=>mutate(m=>{const x=m.tasks.find(x=>x.id===t.id);if(x){x.title=title.trim();x.due=due||null;x.needs_review=false}}))});row.append(edit);const del=el('button','','Delete');del.addEventListener('click',()=>{if(confirm('Delete this task?'))act(()=>mutate(m=>{m.tasks=m.tasks.filter(x=>x.id!==t.id);delete m.overrides[t.id]}))});row.append(del)}$('tasks').append(row)}
 const panel=$('dailyReminders');panel.replaceChildren();const notices=view==='today'?nearReminders():[];panel.hidden=!notices.length;
 if(notices.length){panel.append(el('h2','','Special reminders'));for(const t of notices){const row=el('article','notice'),isToday=dayKey(t.due)===today();row.append(el('strong','',t.title),el('span','tag'+(isToday?' today-notice':''),isToday?'Today':'Tomorrow'));panel.append(row)}}
 const monday=new Date(today()+'T12:00:00+09:00');const jstWeekday=(monday.getUTCDay()+6)%7;monday.setUTCDate(monday.getUTCDate()-jstWeekday);$('week').replaceChildren();$('month').textContent=new Intl.DateTimeFormat('en',{timeZone:TZ,month:'short',year:'numeric'}).format(monday);
 for(let i=0;i<7;i++){const d=new Date(monday.getTime()+i*864e5),k=dateKey(d),b=el('button','day'+(k===today()?' today':'')+(selected===k?' selected':'')+(tasks.some(t=>!t.done&&dayKey(t.due)===k)?' has':''));b.append(el('span','',['M','T','W','T','F','S','S'][i]),el('b','',k.slice(-2)),el('i'));b.addEventListener('click',()=>{selected=k;view='date';render()});$('week').append(b)}$('selectedDate').textContent=selected&&view==='date'?'Showing '+selected:'Select a date to see tasks.';
 $('connections').replaceChildren();for(const s of sources){const row=el('div','connection'),ts=snapshots[s]?.synced_at;row.append(el('div','source-icon',({canvas:'C',reminders:'R',calendar:'D'})[s]));const desc=el('div','details');desc.append(el('strong','',names[s]),el('small','',ts?'Synced '+new Intl.DateTimeFormat('en',{timeZone:TZ,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(ts)):'Not connected / no sync yet'));row.append(desc,el('i','indicator'+(ts?' ok':'')));$('connections').append(row)}
}
async function act(fn){if(busy)return;busy=true;status();try{await fn()}catch(e){status(e.message);render();if($('settingsDialog').open)$('connectionStatus').textContent=e.message}finally{busy=false}}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.view;selected=null;render()}));$('filter').addEventListener('change',render);
$('refresh').addEventListener('click',()=>act(async()=>{await load();status(demo()?'Local tasks refreshed.':'Latest saved data loaded from GitHub. Source integrations follow their own schedule.')}));
$('settings').addEventListener('click',()=>{
 $('repo').value=repo||localStorage.getItem('lifework-repo')||defaultRepo;
 $('token').value='';$('remember').checked=!!readSaved(localStorage,deviceKey);
 showCredentials(connectionState!=='connected');updateConnectionUI();$('settingsDialog').showModal();
});
$('closeSettings').addEventListener('click',()=>$('settingsDialog').close());
$('changeConnection').addEventListener('click',()=>{showCredentials(true);$('token').focus()});
$('remember').addEventListener('change',()=>{
 if(token&&connectionState==='connected'&&$('credentials').hidden){
  if(!rememberConnection($('remember').checked)){$('remember').checked=false;$('connectionStatus').textContent='Browser could not save your preference.'}
 }
});
$('connectForm').addEventListener('submit',e=>{
 e.preventDefault();if($('credentials').hidden)return;
 act(async()=>{
  const newRepo=$('repo').value.trim(),newToken=$('token').value.trim();
  if(!/^[-\w.]+\/[-\w.]+$/.test(newRepo)||!newToken)throw new Error('Enter owner/repository and a token.');
  const old=[repo,token,connectionState];repo=newRepo;token=newToken;connectionState='waiting';updateConnectionUI();
  try{await load()}
  catch(e){[repo,token,connectionState]=old;$('connectionStatus').textContent=e.message;throw e}
  try{localStorage.setItem('lifework-repo',repo)}catch{}
  const saved=rememberConnection($('remember').checked);
  $('token').value='';showCredentials(false);$('settingsDialog').close();status(saved?'Connected to your private repository.':'Connected for this visit. Browser could not save your preference.');
 })
});
$('disconnect').addEventListener('click',()=>act(async()=>{
 token='';repo='';forgetConnection();$('token').value='';$('remember').checked=false;await load();showCredentials(true);$('settingsDialog').close();status('Disconnected. Local tasks are separate from GitHub tasks.');
}));
$('capture').addEventListener('submit',e=>{e.preventDefault();if(voiceSession)return;act(async()=>{const input=$('taskInput').value.trim(),due=$('due').value;if(!input)return;if(!demo()&&connectionState!=='connected')throw new Error('Reconnect before adding synced tasks.');const id=crypto.randomUUID();if(!demo()&&!due){await api('/dispatches',{method:'POST',body:JSON.stringify({event_type:'capture-task',client_payload:{id,text:input}})});view='all';render();status('AI capture queued. Check the task list after the workflow completes.');setTimeout(()=>act(load),20000);setTimeout(()=>act(load),60000)}else{await mutate(m=>m.tasks.push({id:'manual:'+id,title:input,source:'manual',category:$('category').value,due:due||null,priority:$('priority').value,done:false,needs_review:!due}));view=due&&due===today()?'today':'all';render();status('Task saved.')} $('taskInput').value='';$('due').value=''})});
// Voice input is a draft only; it never saves a task on its own.
let voiceSession=null;
const voiceLanguageNames={'en-US':'English','ja-JP':'Japanese','ne-NP':'Nepali'};
function voiceUI(state,message){
 const active=state==='starting'||state==='listening'||state==='stopping';
 const button=$('mic'),note=$('voiceStatus');
 button.dataset.state=state;button.setAttribute('aria-pressed',String(active));
 button.title=active?'Stop voice input':'Start voice input';
 $('micLabel').textContent=state==='starting'?'Cancel':state==='listening'?'Stop':state==='stopping'?'Stopping…':'Speak';
 $('speechLang').disabled=active;$('addTask').disabled=active;
 $('taskInput').classList.toggle('voice-active',state==='listening');
 note.dataset.state=state;note.textContent=message;note.hidden=!message;
}
function finishVoice(session,state,message){
 if(voiceSession!==session)return;
 clearTimeout(session.timer);voiceSession=null;voiceUI(state,message);
}
function cancelVoiceForEdit(){
 const session=voiceSession;if(!session)return;
 finishVoice(session,'ready','Voice stopped. You can edit your text now.');
 try{session.recognition.abort()}catch{}
}
function stopVoice(session){
 if(voiceSession!==session)return;
 if(session.phase==='starting'){
  finishVoice(session,'idle','Voice input cancelled.');
  try{session.recognition.abort()}catch{}
  return;
 }
 if(session.phase==='stopping')return;
 session.phase='stopping';voiceUI('stopping','Finishing transcription…');
 clearTimeout(session.timer);
 session.timer=setTimeout(()=>{
  finishVoice(session,'ready',session.transcript?'Voice stopped. Edit the text before adding your task.':'No speech was captured. Tap Speak to try again.');
  try{session.recognition.abort()}catch{}
 },4000);
 try{session.recognition.stop()}catch{finishVoice(session,'ready','Voice stopped. You can edit your text now.')}
}
function voiceErrorMessage(code,lang){
 if(code==='not-allowed'||code==='service-not-allowed')return 'Microphone or speech recognition access was denied. Check browser permissions, then tap Speak again.';
 if(code==='language-not-supported')return lang+' speech recognition is not supported by this browser. Try another language or type your task.';
 if(code==='no-speech')return 'No speech detected. Tap Speak and speak clearly after Listening appears.';
 if(code==='audio-capture')return 'Microphone unavailable. Check your microphone access.';
 if(code==='network')return 'Speech recognition could not connect. Check your internet connection and try again.';
 return 'Voice recognition stopped ('+(code||'unknown error')+'). Try again, or type your task.';
}
$('mic').addEventListener('click',()=>{
 if(voiceSession){stopVoice(voiceSession);return}
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 const language=$('speechLang').value,lang=voiceLanguageNames[language]||language;
 if(!Speech){voiceUI('error','This browser does not offer speech recognition. Try typing or your keyboard microphone if available.');return}
 let recognition;
 try{recognition=new Speech()}catch{voiceUI('error','Unable to start microphone recognition.');return}
 const session={recognition,phase:'starting',base:$('taskInput').value,transcript:'',timer:null};
 voiceSession=session;voiceUI('starting','Starting '+lang+' voice input. Allow microphone access if asked…');
 recognition.lang=language;recognition.interimResults=true;recognition.continuous=false;recognition.maxAlternatives=1;
 recognition.onstart=()=>{
  if(voiceSession!==session){try{recognition.abort()}catch{}return}
  if(session.phase!=='starting')return;
  clearTimeout(session.timer);session.phase='listening';
  voiceUI('listening','Listening in '+lang+'… Speak now. Tap Stop when finished.');
 };
 recognition.onresult=e=>{
  if(voiceSession!==session)return;
  const parts=[];for(let i=0;i<e.results.length;i++){const word=e.results[i][0]?.transcript;if(word)parts.push(word.trim())}
  session.transcript=parts.join(' ').trim();
  if(session.transcript)$('taskInput').value=session.base+(session.base&&!/\s$/.test(session.base)?' ':'')+session.transcript;
  // Some engines provide a transcript before onstart, or only a final result.
  if(session.phase==='starting'){
   clearTimeout(session.timer);session.phase='listening';
   voiceUI('listening','Listening in '+lang+'… Speak now. Tap Stop when finished.');
  }
 };
 recognition.onerror=e=>{
  if(voiceSession!==session)return;
  finishVoice(session,'error',voiceErrorMessage(e.error,lang)+(session.transcript?' Your captured text is still in the box.':''));
 };
 recognition.onend=()=>{
  if(voiceSession!==session)return;
  finishVoice(session,session.transcript?'ready':'error',session.transcript?'Voice stopped. Review or edit your text, then tap Add task.':'No speech was captured. Tap Speak to try again.');
 };
 session.timer=setTimeout(()=>{
  finishVoice(session,'error','Microphone did not start. Check permissions or try another language.');
  try{recognition.abort()}catch{}
 },15000);
 try{recognition.start()}catch(e){finishVoice(session,'error',voiceErrorMessage(e.name==='NotAllowedError'?'not-allowed':e.name,lang))}
});
$('taskInput').addEventListener('input',()=>{if(voiceSession)cancelVoiceForEdit()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&voiceSession)cancelVoiceForEdit()});

render();
const savedConnection=readSaved(localStorage,deviceKey)||readSaved(sessionStorage,sessionKey);
if(savedConnection?.token&&/^[-\w.]+\/[-\w.]+$/.test(savedConnection.repo)){
 ({repo,token}=savedConnection);connectionState='waiting';render();
 act(async()=>{
  try{await load()}
  catch(e){connectionState='error';if(e.status===401||e.status===404){forgetConnection();token='';repo='';await load();connectionState='error'}else if(!e.status&&e.message==='Data repository must be private.'){forgetConnection();token='';repo='';await load();connectionState='error'}throw e}
 });
}
function autoRefresh(){
 if(document.hidden||busy)return;
 if(lastRenderDay!==today())render();
 if(!demo()&&Date.now()-lastFetch>120000)act(load);
}
document.addEventListener('visibilitychange',autoRefresh);
setInterval(autoRefresh,60000);
