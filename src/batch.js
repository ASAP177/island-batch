/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Field conventions from ltd-save-editor miiFields.ts and residents.svelte.ts.
 */
import {decode,parseSav,createMaterializedAccessor,encode,writeSav} from '@alexislours/ltd-savedata';
import {MII_SCHEMA as S,MAP_SCHEMA as G} from '@alexislours/ltd-savedata/schema';
import {parsePair} from './engine.js';
const M=S.Mii,L=M.Location,T=M.MiiMisc.SatisfyInfo;
const check=(ok,message)=>{if(!ok)throw Error(message)};
export function roster(files,pair=parsePair(files,true)){
 const m=pair.saves.mii,rows=pair.slots.filter(s=>!s.empty).map(s=>{
  const get=l=>m.getElement(l,s.slot-1);
  return {slot:s.slot,name:s.name,level:get(T.Level)+1,xp:get(T.Meter),house:get(L.HouseMapId),room:get(L.RoomIndex)};
 });
 const map=createMaterializedAccessor(G,decode(G,parseSav(files.get('Map.sav'))));
 const ids=map.get(G.House.MapId),links=map.get(G.MapObject.MapLink.LinkedMapId),actors=map.get(G.MapObject.ActorKey);
 const houses=links.filter((id,j)=>id>=0&&actors[j]===0xef367ada&&
   ids.indexOf(id)>=0&&ids.indexOf(id)===ids.lastIndexOf(id)&&
   links.filter((x,k)=>x===id&&actors[k]).length===1&&
   rows.filter(r=>r.house===id).length<=1&&!rows.some(r=>r.house===id&&r.room!==0)).sort((a,b)=>a-b);
 return {rows,houses};
}
export function plan({rows,houses},edits){
 const used=new Set();
 for(const [slot,e] of edits){
  check(rows.some(r=>r.slot===slot),'Unknown resident #'+slot);
  for(const k of Object.keys(e))check(['level','xp','house'].includes(k),'Unknown edit');
 }
 return rows.map(r=>{
  const e=edits.get(r.slot)||{},v={...r,...e};
  if('level' in e)check(Number.isInteger(v.level)&&v.level>=1&&v.level<=999,'Choose a level from 1 to 999.');
  if('xp' in e)check(Number.isInteger(v.xp)&&v.xp>=0&&v.xp<=100,'Choose progress from 0 to 100%.');
  if(v.house!==r.house){
   check(r.house===-1||houses.includes(r.house),'Shared or unsupported home for #'+r.slot);
   check(v.house===-1||houses.includes(v.house),'Unavailable house for #'+r.slot);
   v.room=v.house===-1?-1:0;
  }
  if(houses.includes(v.house)){
   check(!used.has(v.house),'House '+v.house+' already has a resident.');
   used.add(v.house);
  }
  return v;
 });
}
export function stage(model,edits,picks,{level,xp,move}){
 const all=plan(model,edits),group=all.filter(r=>picks.has(r.slot));
 check(group.length&&group.length===picks.size,'Select residents to edit.');
 const free=model.houses.filter(h=>!all.some(r=>r.house===h));
 if(move==='rotate')check(group.length>=2&&group.every(r=>r.house>=0),'Select at least two housed residents to swap or rotate.');
 if(move==='auto')check(free.length>=group.length,'Not enough empty single homes. Try swapping instead.');
 if(move?.startsWith('to:'))check(group.length===1&&free.includes(Number(move.slice(3))),'Choose one resident and an empty house.');
 const next=new Map(edits);
 group.forEach((r,i)=>{
  const v={...r},orig=model.rows.find(x=>x.slot===r.slot);
  if(level!=='')v.level=Number(level);
  if(xp!=='')v.xp=Number(xp);
  if(move==='rotate')v.house=group[(i+1)%group.length].house;
  if(move==='auto')v.house=free[i];
  if(move==='out')v.house=-1;
  if(move?.startsWith('to:'))v.house=Number(move.slice(3));
  const patch={};
  for(const k of ['level','xp','house'])if(orig[k]!==v[k])patch[k]=v[k];
  if(Object.keys(patch).length)next.set(r.slot,patch);else next.delete(r.slot);
 });
 plan(model,next);
 return next;
}
export function applyEdits(files,edits){
 if(!edits.size)return files;
 const pair=parsePair(files),model=roster(files,pair),target=plan(model,edits),m=pair.saves.mii;
 // Apply only changed bytes, preserving unrelated serializer normalization differences.
 const before=writeSav(encode(S,pair.md)),out=files.get('Mii.sav').slice();
 for(const v of target){
  const set=(l,val)=>m.setElement(l,v.slot-1,val),e=edits.get(v.slot)||{};
  if('level' in e)set(T.Level,v.level-1);
  if('xp' in e)set(T.Meter,v.xp);
  if('house' in e){set(L.HouseMapId,v.house);set(L.RoomIndex,v.room)}
 }
 const after=writeSav(encode(S,pair.md));
 check(before.length===out.length&&after.length===out.length,'Unexpected save layout');
 for(let i=0;i<after.length;i++)if(before[i]!==after[i]){
  check(out[i]===before[i],'Ambiguous save field. Export stopped.');
  out[i]=after[i];
 }
 const result=new Map(files).set('Mii.sav',out),reopened=roster(result,parsePair(result));
 check(JSON.stringify(reopened.rows)===JSON.stringify(target),'Resident edit verification failed');
 return result;
}
