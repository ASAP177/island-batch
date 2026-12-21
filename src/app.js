/* SPDX-License-Identifier: AGPL-3.0-or-later */
import {stage,plan,roster} from './batch.js';
import {inspectCloth,manage} from './manage.js';
import { parsePair,inspectShare } from './engine.js';
import { readZip,writeZip,normalizeSave,safePath,junk } from './zip.js';
import {MII_SCHEMA} from '@alexislours/ltd-savedata/schema';
const M=MII_SCHEMA.Mii;
const $=id=>document.getElementById(id);
const state={remove:new Set(),files:null,slots:[],queue:[],output:null,busy:false,version:null};
const saveLimit=512*1024*1024;
function status(id,msg,type=''){const el=$(id);el.textContent=msg;el.className='notice'+(type?' '+type:'');}
const fmt=bytes=>bytes>=1024*1024?(bytes/1024/1024).toFixed(1)+' MB':(bytes/1024).toFixed(1)+' KB';
const asBytes=async f=>new Uint8Array(await f.arrayBuffer());
const fileBase=f=>f.split('/').at(-1);
function setBusy(v){state.busy=v;render()}
function resetOutput(){state.output=null;$('downloadArea').classList.add('hidden');$('progress').classList.remove('show');}
function cell(row,txt){const c=document.createElement('td');c.textContent=txt;row.append(c);return c}
const stale=()=>state.slots.filter(s=>s.stale);
const selected=()=>state.slots.filter(s=>state.remove.has(s.slot));
const repair=()=>stale().length>0&&$('repair').checked;
const labels=list=>list.map(s=>'#'+s.slot+' '+s.name).join(', ');
const miiCount=()=>state.queue.filter(q=>!q.info.cloth).length;
const picks=new Set(),history=[];
let model={rows:[],houses:[]},edits=new Map();
function clearForm(){
 $('level').value='';$('xp').value='';$('housing').value='';
}
function resetEditor(){
 model={rows:[],houses:[]};picks.clear();edits=new Map();history.length=0;clearForm();$('editStatus').textContent='';
}
function visible(s){
 const filter=$('search').value?.trim().toLowerCase()||'';
 return !s.empty&&(!filter||('#'+s.slot+' '+s.name).toLowerCase().includes(filter));
}
function describe(r){return 'Lv. '+r.level+' · '+r.xp+'% · '+(r.house<0?'Unhoused':'House '+r.house)}
function updateEditor(){
 const rows=plan(model,edits),options=$('housing'),prev=options.value;
 const free=model.houses.filter(h=>!rows.some(r=>r.house===h));
 const hidden=state.slots.filter(s=>picks.has(s.slot)&&!visible(s)).length;
 $('picked').textContent=picks.size+' selected'+(hidden?' ('+hidden+' hidden)':'');
 options.replaceChildren();
 function option(value,label){const o=document.createElement('option');o.value=value;o.textContent=label;options.append(o)}
 option('','Keep current house');
 option('rotate',picks.size>2?'Rotate homes in slot order':'Swap two residents’ homes');
 option('auto','Assign empty homes ('+free.length+' free)');
 option('out','Move out and leave homes empty');
 for(const h of free)option('to:'+h,'Move one resident to house '+h);
 options.value=prev||'';
 if(!options.value)options.value='';
 $('moveHint').textContent='Check Edit beside one or more residents. Blank fields keep their values. Homes rotate in slot order. Shared homes stay protected.';
 for(const id of ['level','xp','housing','stage','pickAll','deselect','undo','resetEdits'])$(id).disabled=state.busy;
 $('stage').disabled=state.busy||!picks.size;
 $('undo').disabled=state.busy||!history.length;
 $('resetEdits').disabled=state.busy||!edits.size;
 $('changes').replaceChildren();
 $('previewEdits').classList.toggle('hidden',!edits.size);
 $('editCount').textContent='Review edits · '+edits.size+' residents';
 for(const [i,r] of rows.entries())if(edits.has(r.slot)){
  const item=document.createElement('p');
  item.textContent='#'+r.slot+' '+r.name+' · '+describe(model.rows[i])+' → '+describe(r);
  $('changes').append(item);
 }
}
$('pickAll').onclick=()=>{for(const s of state.slots)if(visible(s)&&!state.remove.has(s.slot))picks.add(s.slot);render()};
$('deselect').onclick=()=>{picks.clear();render()};
$('stage').onclick=()=>{
 try{
  const level=$('level').value,xp=$('xp').value,move=$('housing').value;
  if($('level').validity?.badInput||$('xp').validity?.badInput)throw Error('Enter whole numbers.');
  if(!level&&!xp&&!move)throw Error('Choose a level, progress or housing action first.');
  const next=stage(model,edits,picks,{level,xp,move});
  history.push(edits);edits=next;
  $('editStatus').textContent='Applied to the preview. Export to save your changes.';
  $('previewEdits').open=true;
  picks.clear();clearForm();changed();
 }catch(e){$('editStatus').textContent=e.message}
};
$('undo').onclick=()=>{if(history.length)edits=history.pop();$('editStatus').textContent='Last edit undone.';changed()};
$('resetEdits').onclick=()=>{edits=new Map();history.length=0;clearForm();$('editStatus').textContent='Edits cleared.';changed()};
function residentRows(){
 const filter=$('search').value?.trim().toLowerCase()||'';
 const current=plan(model,edits);
 const wrap=$('residentWrap'),scroll=wrap.scrollTop;
 $('residents').replaceChildren();
 for(const s of state.slots.filter(s=>!s.empty)){
  if(filter&&!('#'+s.slot+' '+s.name).toLowerCase().includes(filter))continue;
  const row=document.createElement('tr');
  cell(row,'#'+s.slot);const title=cell(row,s.name||'(Unnamed)');
  const sub=document.createElement('span');sub.className='sub';sub.textContent=describe(current.find(r=>r.slot===s.slot))+(s.detail?' · '+s.detail:'');
  if(edits.has(s.slot)){sub.className+=' edited';sub.textContent+=' · Edited'}title.append(sub);
  const pick=document.createElement('input');pick.type='checkbox';pick.className='pick';pick.checked=picks.has(s.slot);
  pick.setAttribute('aria-label','Edit #'+s.slot+' '+s.name);pick.disabled=state.busy||state.remove.has(s.slot);
  pick.onchange=()=>{if(pick.checked)picks.add(s.slot);else picks.delete(s.slot);updateEditor()};
  cell(row,'').append(pick);
  const box=document.createElement('input');box.className='delete';box.type='checkbox';box.checked=state.remove.has(s.slot);
  box.setAttribute('aria-label','Delete #'+s.slot+' '+s.name);box.disabled=state.busy||edits.has(s.slot);
  if(edits.has(s.slot))box.title='Undo the edit before deleting this resident.';
  box.onchange=()=>{if(box.checked){state.remove.add(s.slot);picks.delete(s.slot);}else state.remove.delete(s.slot);changed()};
  cell(row,'').append(box);$('residents').append(row);
 }
 wrap.scrollTop=scroll;
}
function changed(){resetOutput();render();queueMessage()}
function render(){
 const existing=state.slots.filter(s=>!s.empty),vacant=state.slots.filter(s=>s.empty||state.remove.has(s.slot));
 const loaded=!!state.files,n=state.queue.length,after=existing.length-state.remove.size+miiCount();
 const fixes=stale(),del=selected(),wear=n-miiCount();
 $('tools').classList.toggle('hidden',!loaded);
 $('repairBox').classList.toggle('hidden',!fixes.length);
 $('repair').disabled=state.busy;$('original').disabled=state.busy;
 $('stale').textContent=labels(fixes)+'. No appearance data. Repair clears stale references and allows reuse.';
 $('diagnostics').textContent=state.diagnostics||'';
 $('summary').textContent=loaded?[
   edits.size?edits.size+' resident edits':'',del.length?'Delete '+labels(del):'',repair()?'Repair '+labels(fixes):'',
   miiCount()?miiCount()+' resident imports':'',wear?wear+' clothing imports':'',
   fixes.length&&!repair()?'Approve repair to continue':'',
   del.length&&del.length>=existing.length?'Keep at least one existing resident':''
 ].filter(Boolean).join(' · ')||'No changes selected.':'';
 $('current').textContent=loaded?existing.length:'—';$('free').textContent=loaded?70-existing.length-fixes.length:'—';$('after').textContent=loaded?after:'—';
 $('capacityMeter').style.width=loaded?Math.min(100,after/70*100)+'%':'0%';
 $('capacityText').textContent=loaded?after+' / 70':'70 residents max';
 updateEditor();residentRows();$('residentWrap').classList.toggle('hidden',!existing.length);
 let j=0;
 $('queue').replaceChildren();state.queue.forEach((q,i)=>{const row=document.createElement('tr');const slot=q.info.cloth?null:vacant[j++];cell(row,q.info.cloth?'Clothing':loaded?(slot?'#'+slot.slot:'No slot'):'—');const m=cell(row,q.info.name);const sub=document.createElement('span');sub.className='sub';sub.textContent=q.info.cloth?q.name+' · '+q.info.type:q.name+' · v'+q.info.version+(q.info.facepaint?' · Facepaint':'');m.append(sub);const action=cell(row,'');const b=document.createElement('button');b.type='button';b.className='remove';b.textContent='×';b.title='Remove '+q.info.name;b.setAttribute('aria-label',b.title);b.disabled=state.busy;b.onclick=()=>{state.queue.splice(i,1);resetOutput();render();queueMessage();};action.append(b);$('queue').append(row)});
 $('queueWrap').classList.toggle('hidden',!n);
 const permitted=loaded&&(n||edits.size||del.length||repair())&&(!fixes.length||repair())&&(!del.length||del.length<existing.length)&&after<=70&&!state.busy&&$('backup').checked;
 $('run').disabled=!permitted;$('run').textContent=edits.size||del.length||repair()?'Review changes':wear?'Import items':'Import Miis';
 $('clearQueue').disabled=state.busy||!n;for(const id of ['pickSave','pickFolder','pickMiis'])$(id).disabled=state.busy;
 $('backup').disabled=state.busy;
}
function queueMessage(extra=''){
 const slots=state.slots.filter(s=>s.empty).length+state.remove.size;
 const n=miiCount();
 if(state.files&&n>slots){status('queueStatus',n+' queued, but only '+slots+' free slots. Remove '+(n-slots)+' files. '+extra,'error');return;}
 if(state.queue.length>n){status('queueStatus',n+' Miis · '+(state.queue.length-n)+' clothing items. '+extra,'good');return;}
 status('queueStatus',n?n+' Mii'+(n===1?'':'s')+' ready · '+state.queue.filter(q=>q.info.facepaint).length+' with facepaint.'+(extra?' '+extra:''):'No Miis queued.'+(extra?' '+extra:''),n?'good':'');
}
async function loadSave(list){
 if(state.busy||!list.length)return;
 setBusy(true);resetOutput();state.files=null;state.original=null;state.slots=[];state.remove.clear();resetEditor();$('repair').checked=false;$('search').value='';state.diagnostics='';status('saveStatus','Reading and validating save…');
 try{
  if([...list].reduce((a,f)=>a+f.size,0)>saveLimit)throw Error('Save exceeds 512 MiB limit');
  let files;
  if(list.length===1&&list[0].name.toLowerCase().endsWith('.zip'))files=await readZip(await asBytes(list[0]));
  else {files=new Map();for(const f of list){const p=safePath(f.webkitRelativePath||f.name);if(junk(p))continue;if(files.has(p))throw Error('Duplicate path '+p);files.set(p,await asBytes(f));}}
  const chosen=normalizeSave(files),parsed=parsePair(chosen,true);
  model=roster(chosen,parsed);
  const m=parsed.saves.mii;
  const ids=new Set();let unusual=0,dupes=0;
  for(const s of parsed.slots.filter(x=>!x.empty)){
   const get=l=>m.getElement(l,s.slot-1),raw=get(M.CharInfoEx),id=raw.slice(0,16).join();
   const warn=(raw[8]&192)!==128,dup=ids.has(id);ids.add(id);
   unusual+=Number(warn);dupes+=Number(dup);
   s.detail=[get(M.MiiMisc.FaceInfo.FacePaintIndex)>=0?'Face paint':'',warn?'Check Create ID':'',dup?'Duplicate ID':''].filter(Boolean).join(' · ');
  }
  state.diagnostics=parsed.slots.filter(s=>s.stale).length+' leftover names · '+unusual+' unusual IDs · '+dupes+' repeated IDs';

  state.original=writeZip(chosen);state.files=chosen;state.slots=parsed.slots;state.version=parsed.version;
  status('saveStatus',list[0].name.toLowerCase().endsWith('.zip')?list[0].name+' · Format '+parsed.version+' · '+chosen.size+' files verified.':'Save folder · Format '+parsed.version+' · '+chosen.size+' files verified.','good');
  $('backup').checked=false;
 }catch(e){status('saveStatus',e.message,'error');}
 finally{setBusy(false);queueMessage();}
}
async function loadMiis(list){
 if(state.busy||!list.length)return;
 setBusy(true);resetOutput();const errors=[];const start=state.queue.length;
 try{
 const add=(name,bytes)=>{if(!/\.ltdc?$/i.test(name))return;if(state.queue.length>=369){errors.push('Queue is limited to 369 files');return;}try{const info=/\.ltdc$/i.test(name)?inspectCloth(bytes):inspectShare(bytes,name);state.queue.push({name,bytes,info});}catch(e){errors.push(name+': '+e.message);}};
 let total=0;
 for(const f of list){
   total+=f.size;if(total>saveLimit)throw Error('Selected files exceed 512 MiB limit');
   if(f.name.toLowerCase().endsWith('.zip')){try{for(const [p,b] of await readZip(await asBytes(f)))add(fileBase(p),b);}catch(e){errors.push(f.name+': '+e.message);}}
   else if(/\.ltdc?$/i.test(f.name))add(f.name,await asBytes(f));
   else errors.push(f.name+': unsupported file');
 }
 }catch(e){errors.push(e.message);}
 finally{
  if(state.queue.length===start&&!errors.length)errors.push('No .ltd or .ltdc files found');
  if(errors.length)state.queue.splice(start);
  setBusy(false);queueMessage(errors.length?'Selection rejected. '+errors.join(' · '):'');if(errors.length) $('queueStatus').classList.add('error');}
}
for(const [btn,input] of [['pickSave','saveZip'],['pickFolder','saveFolder'],['pickMiis','miiFiles']])$(btn).onclick=()=>$(input).click();
for(const id of ['saveZip','saveFolder'])$(id).onchange=e=>{loadSave([...e.target.files]);e.target.value=''};
$('miiFiles').onchange=e=>{loadMiis([...e.target.files]);e.target.value=''};
for(const [id,load] of [['saveDrop',loadSave],['miiDrop',loadMiis]]){$(id).ondragover=e=>{e.preventDefault();if(!state.busy)$(id).classList.add('drag')};$(id).ondragleave=()=>$(id).classList.remove('drag');$(id).ondrop=e=>{e.preventDefault();$(id).classList.remove('drag');load([...e.dataTransfer.files])}}
$('backup').onchange=render;$('clearQueue').onclick=()=>{state.queue=[];resetOutput();queueMessage();render();};
function progress(done,total,msg){const percent=total?Math.round(done/total*100):0;$('progressFill').style.width=percent+'%';$('progressBar').setAttribute('aria-valuenow',String(percent));$('progressCount').textContent=done+' / '+total;$('log').textContent=msg;}
$('run').onclick=async()=>{
 if($('run').disabled)return;
 if((edits.size||repair()||state.remove.size)&&!confirm($('summary').textContent+(state.remove.size?'\nDeletion removes associated records and single-resident homes.':'')+'\nContinue on a copy?'))return;
 resetOutput();setBusy(true);$('progress').classList.add('show');$('progressTitle').textContent='Checking changes';
 progress(0,state.queue.length,'Preparing a fresh copy of the original save…');
 try{
 const result=await manage(state.files,state.queue,[...state.remove],repair(),(n,t,item)=>progress(n,t,'Slot #'+item.slot+' · '+item.name+' imported'+(item.facepaint?' with facepaint':'')),edits);
 const zip=writeZip(result.files);
 const reopened=normalizeSave(await readZip(new Uint8Array(await zip.arrayBuffer())));
 if(reopened.size!==result.files.size)throw Error('ZIP file count changed');
 for(const [path,b] of result.files){
  const a=reopened.get(path);
  if(!a||a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error('ZIP verification failed for '+path);
 }
 parsePair(reopened);state.output=zip;
 $('progressTitle').textContent=state.queue.length?'Import complete':'Changes verified';progress(1,1,'Reopened the ZIP and verified all files. '+result.imported.map(x=>(x.cloth?'Clothing ':'Mii ')+'#'+x.slot+' '+x.name).join(' · '));
 $('resultTitle').textContent=edits.size+' edited · '+state.remove.size+' deleted · '+(repair()?stale().length:0)+' repaired · '+result.imported.length+' imported · '+result.slots.filter(s=>!s.empty).length+' total residents';
 $('resultDetail').textContent=fmt(zip.size)+' · Ready to extract into a new JKSV backup folder';
 $('downloadArea').classList.remove('hidden');
 }catch(e){$('progressTitle').textContent='Import stopped';$('log').textContent=e.message+'\nNo output was produced. The original save was not modified.';}
 finally{setBusy(false);}
};
function download(zip,name){
 if(!zip)return;
 const url=URL.createObjectURL(zip),a=document.createElement('a');
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('original').onclick=()=>{if(state.files)download(state.original,'Island-Batch-Original.zip')};
$('download').onclick=()=>download(state.output,'Island-Batch-Patched-Save.zip');
$('search').oninput=()=>{residentRows();updateEditor()};
$('repair').onchange=changed;
render();
