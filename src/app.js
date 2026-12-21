/* SPDX-License-Identifier: AGPL-3.0-or-later */
import { parsePair,inspectShare,bulkImport } from './engine.js';
import { readZip,writeZip,normalizeSave,safePath,junk } from './zip.js';
const $=id=>document.getElementById(id);
const state={files:null,slots:[],queue:[],output:null,busy:false,version:null};
const saveLimit=512*1024*1024;
function status(id,msg,type=''){const el=$(id);el.textContent=msg;el.className='notice'+(type?' '+type:'');}
const fmt=bytes=>bytes>=1024*1024?(bytes/1024/1024).toFixed(1)+' MB':(bytes/1024).toFixed(1)+' KB';
const asBytes=async f=>new Uint8Array(await f.arrayBuffer());
const fileBase=f=>f.split('/').at(-1);
function setBusy(v){state.busy=v;render()}
function resetOutput(){state.output=null;$('downloadArea').classList.add('hidden');$('progress').classList.remove('show');}
function cell(row,txt){const c=document.createElement('td');c.textContent=txt;row.append(c);return c}
function render(){
 const existing=state.slots.filter(s=>!s.empty),vacant=state.slots.filter(s=>s.empty);
 const n=state.queue.length,loaded=!!state.files,after=existing.length+n;
 $('current').textContent=loaded?existing.length:'—';$('free').textContent=loaded?vacant.length:'—';$('after').textContent=loaded?after:'—';
 $('capacityMeter').style.width=loaded?Math.min(100,after/70*100)+'%':'0%';
 $('capacityText').textContent=loaded?after+' / 70':'70 residents max';
 $('residents').replaceChildren();for(const s of existing){const row=document.createElement('tr');cell(row,'#'+s.slot);cell(row,s.name||'(Unnamed)');$('residents').append(row)}
 $('residentWrap').classList.toggle('hidden',!existing.length);
 $('queue').replaceChildren();state.queue.forEach((q,i)=>{const row=document.createElement('tr');cell(row,loaded?(vacant[i]?'#'+vacant[i].slot:'No slot'):'—');const m=cell(row,q.info.name);const sub=document.createElement('span');sub.className='sub';sub.textContent=q.name+' · v'+q.info.version+(q.info.facepaint?' · Facepaint':'');m.append(sub);const action=cell(row,'');const b=document.createElement('button');b.type='button';b.className='remove';b.textContent='×';b.title='Remove '+q.info.name;b.setAttribute('aria-label',b.title);b.disabled=state.busy;b.onclick=()=>{state.queue.splice(i,1);resetOutput();render();queueMessage();};action.append(b);$('queue').append(row)});
 $('queueWrap').classList.toggle('hidden',!n);
 const permitted=loaded&&n>0&&n<=vacant.length&&!state.busy&&$('backup').checked;
 $('run').disabled=!permitted;$('run').textContent=n?'Import '+n+' Mii'+(n===1?'':'s'):'Import Miis';
 $('clearQueue').disabled=state.busy||!n;for(const id of ['pickSave','pickFolder','pickMiis'])$(id).disabled=state.busy;
 $('backup').disabled=state.busy;
}
function queueMessage(extra=''){
 const slots=state.slots.filter(s=>s.empty).length;
 const n=state.queue.length;
 if(state.files&&n>slots){status('queueStatus',n+' queued, but only '+slots+' free slots. Remove '+(n-slots)+' files. '+extra,'error');return;}
 status('queueStatus',n?n+' Mii'+(n===1?'':'s')+' ready · '+state.queue.filter(q=>q.info.facepaint).length+' with facepaint.'+(extra?' '+extra:''):'No Miis queued.'+(extra?' '+extra:''),n?'good':'');
}
async function loadSave(list){
 if(state.busy||!list.length)return;
 setBusy(true);resetOutput();state.files=null;state.slots=[];status('saveStatus','Reading and validating save…');
 try{
  if([...list].reduce((a,f)=>a+f.size,0)>saveLimit)throw Error('Save exceeds 512 MiB limit');
  let files;
  if(list.length===1&&list[0].name.toLowerCase().endsWith('.zip'))files=await readZip(await asBytes(list[0]));
  else {files=new Map();for(const f of list){const p=safePath(f.webkitRelativePath||f.name);if(junk(p))continue;if(files.has(p))throw Error('Duplicate path '+p);files.set(p,await asBytes(f));}}
  const chosen=normalizeSave(files),parsed=parsePair(chosen);
  state.files=chosen;state.slots=parsed.slots;state.version=parsed.version;
  status('saveStatus',list[0].name.toLowerCase().endsWith('.zip')?list[0].name+' · Format '+parsed.version+' · '+chosen.size+' files verified.':'Save folder · Format '+parsed.version+' · '+chosen.size+' files verified.','good');
  $('backup').checked=false;
 }catch(e){status('saveStatus',e.message,'error');}
 finally{setBusy(false);queueMessage();}
}
async function loadMiis(list){
 if(state.busy||!list.length)return;
 setBusy(true);resetOutput();const errors=[];let added=0;
 try{
 const add=(name,bytes)=>{if(!name.toLowerCase().endsWith('.ltd'))return;if(state.queue.length>=70){errors.push('Queue is limited to 70 files');return;}try{const info=inspectShare(bytes,name);state.queue.push({name,bytes,info});added++;}catch(e){errors.push(name+': '+e.message);}};
 let total=0;
 for(const f of list){
   total+=f.size;if(total>saveLimit)throw Error('Selected files exceed 512 MiB limit');
   if(f.name.toLowerCase().endsWith('.zip')){try{for(const [p,b] of await readZip(await asBytes(f)))add(fileBase(p),b);}catch(e){errors.push(f.name+': '+e.message);}}
   else if(f.name.toLowerCase().endsWith('.ltd'))add(f.name,await asBytes(f));
   else errors.push(f.name+': unsupported file');
 }
 }catch(e){errors.push(e.message);}
 finally{setBusy(false);queueMessage(errors.length?errors.join(' · '):'');if(errors.length) $('queueStatus').classList.add('error');}
}
for(const [btn,input] of [['pickSave','saveZip'],['pickFolder','saveFolder'],['pickMiis','miiFiles']])$(btn).onclick=()=>$(input).click();
for(const id of ['saveZip','saveFolder'])$(id).onchange=e=>{loadSave([...e.target.files]);e.target.value=''};
$('miiFiles').onchange=e=>{loadMiis([...e.target.files]);e.target.value=''};
for(const [id,load] of [['saveDrop',loadSave],['miiDrop',loadMiis]]){$(id).ondragover=e=>{e.preventDefault();if(!state.busy)$(id).classList.add('drag')};$(id).ondragleave=()=>$(id).classList.remove('drag');$(id).ondrop=e=>{e.preventDefault();$(id).classList.remove('drag');load([...e.dataTransfer.files])}}
$('backup').onchange=render;$('clearQueue').onclick=()=>{state.queue=[];resetOutput();queueMessage();render();};
function progress(done,total,msg){const percent=total?Math.round(done/total*100):0;$('progressFill').style.width=percent+'%';$('progressBar').setAttribute('aria-valuenow',String(percent));$('progressCount').textContent=done+' / '+total;$('log').textContent=msg;}
$('run').onclick=async()=>{
 if($('run').disabled)return;
 resetOutput();setBusy(true);$('progress').classList.add('show');$('progressTitle').textContent='Importing residents';
 progress(0,state.queue.length,'Preparing a fresh copy of the original save…');
 try{
 const result=await bulkImport(state.files,state.queue,(n,t,item)=>progress(n,t,'Slot #'+item.slot+' · '+item.name+' imported'+(item.facepaint?' with facepaint':'')));
 const zip=writeZip(result.files);state.output=zip;
 $('progressTitle').textContent='Import complete';progress(result.imported.length,state.queue.length,'Reopened the patched save and checked population, resident names and preserved original appearances.');
 $('resultTitle').textContent=result.imported.length+' imported · '+result.slots.filter(s=>!s.empty).length+' total residents';
 $('resultDetail').textContent=fmt(zip.size)+' · Ready to extract into a new JKSV backup folder';
 $('downloadArea').classList.remove('hidden');
 }catch(e){$('progressTitle').textContent='Import stopped';$('log').textContent=e.message+'\nNo output was produced. The original save was not modified.';}
 finally{setBusy(false);}
};
$('download').onclick=()=>{if(!state.output)return;const url=URL.createObjectURL(state.output),a=document.createElement('a');a.href=url;a.download='Island-Batch-Patched-Save.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)};
render();
