/* SPDX-License-Identifier: AGPL-3.0-or-later */
import {applyEdits} from './batch.js';
import {parsePair,bulkImport} from './engine.js';
import {DataType,parseSav,decode,createMaterializedAccessor,encode,writeSav,murmur3_x86_32} from '@alexislours/ltd-savedata';
import {MII_SCHEMA as S,PLAYER_SCHEMA as P,MAP_SCHEMA as G} from '@alexislours/ltd-savedata/schema';
import {applyUgc,extractUgc,decodeLtdUgc,decodeUtf16Name,FACEPAINT_HASHES,leafByHashOrThrow} from '@alexislours/ltd-sharemii';
import {removeRefs} from './removal.js';
import {decompress} from '../vendor/fzstd.js';
const M=S.Mii,C=P.UGC.Cloth,F=M.MiiMisc.FaceInfo.FacePaintIndex;
const hash=s=>murmur3_x86_32(s)>>>0;
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function check(ok,msg){if(!ok)throw Error(msg)}
function side(files){return {origin:'folder',files:new Map([...files].filter(([k])=>k.startsWith('Ugc/')).map(([k,v])=>[k.slice(4),v]))}}
function texture(b,size){
 const error='Invalid or unsupported clothing texture';
 check(b.length>=9&&b.length<size+4096&&new DataView(b.buffer,b.byteOffset).getUint32(0,true)===0xfd2fb528,error);
 const f=b[4],single=f&32,n=[single?1:0,2,4,8][f>>6];
 check(!(f&27)&&n>0&&n<=4&&(single||b[5]<=80),error);
 let i=single?5:6,declared=n===2?256:0;
 for(let j=0;j<n;j++)declared+=b[i++]*256**j;
 check(declared===size,error);
 let last=false,blocks=0;
 while(!last){
  check(i+3<=b.length&&++blocks<=256,error);
  const h=b[i]|b[i+1]<<8|b[i+2]<<16,t=h>>1&3;
  check(t!==3&&(h>>3)<=131072,error);
  last=h&1;i+=3+(t===1?1:h>>3);
 }
 check(i+(f&4?4:0)===b.length&&decompress(b).length===size,error);
}
export function inspectCloth(bytes){
 const d=decodeLtdUgc(bytes),f=d.fieldsAndVectors;
 check(d.kindIndex===1&&!bytes.slice(1,4).some(Boolean)&&f.length===60&&d.namesBlock.length===256,'Expected a ShareMii clothing file');
 const v=new DataView(f.buffer,f.byteOffset),u=i=>v.getUint32(i*4,true);
 const types=[C.UgcClothType,C.ClothSeasonType,C.UgcClothGenreType,C.ClothGender,,,,C.WordAttrCount,C.WordAttrGrammaticality];
 types.forEach((leaf,i)=>check(leaf.options.some(s=>s!=='Invalid'&&hash(s)===u(i)),'Unknown clothing setting '+i));
 check(!f.slice(40).some(Boolean)&&Number.isFinite(v.getFloat32(16,true))&&u(6)<=1&&u(9)<=2147483647,'Unsupported clothing metadata');
 const name=decodeUtf16Name(d.namesBlock.slice(0,128));
 check(name.trim(),'Missing clothing name');
 texture(d.canvasTex,262144);texture(d.ugcTex,131072);texture(d.thumbTex,65536);
 return {name,cloth:true,type:C.UgcClothType.options.find(s=>hash(s)===u(0))};
}
function clothes(files,items){
 const {saves,pd}=parsePair(files),p=saves.player,sc=side(files),out=new Map(files),added=[];
 const paths=new Set([...files.keys()].map(k=>k.toLowerCase()));
 for(const q of items){
  const info=inspectCloth(q.bytes);
  const i=p.get(C.State).findIndex((v,j)=>j<299&&v===hash('Lock')&&!p.getElement(C.Name,j)&&!p.getElement(C.Hash,j)&&p.getElement(C.UgcClothType,j)===hash('Invalid')&&
   ![...paths].some(k=>k.startsWith('ugc/ugccloth'+String(j).padStart(3,'0'))));
  check(i>=0,'No unused clothing slot');
  const r=applyUgc(saves,i+1,'Cloth',q.bytes,true,sc);
  for(const w of r.textureWrites){
   const k='Ugc/'+w.name;
   check(!paths.has(k.toLowerCase()),'Texture collision at '+k);
   out.set(k,w.bytes);paths.add(k.toLowerCase());
  }
  added.push({slot:i+1,name:info.name,cloth:true});
 }
 out.set('Player.sav',writeSav(encode(P,pd)));
 const reopened=parsePair(out),textures=side(out);
 added.forEach(({slot},j)=>check(eq(extractUgc(reopened.saves,slot,'Cloth',textures).bytes,items[j].bytes),'Clothing verification failed'));
 return {files:out,slots:reopened.slots,imported:added};
}
function dropPaint(files,{mii,player},i){
 const fp=mii.getElement(F,i);
 if(fp===-1)return;
 check(fp>=0&&fp<70&&mii.get(F).filter(x=>x===fp).length===1,'Shared or invalid face paint. Remove this Mii in game.');
 for(const ext of ['canvas','ugctex'])check(files.delete('Ugc/UgcFacePaint'+String(fp).padStart(3,'0')+'.'+ext+'.zs'),'Missing face paint. Load the full backup.');
 for(const [k,v] of Object.entries({price:0,textureSourceType:hash('None'),state:hash('Lock'),unknown:0,hash:0}))
  player.setElement(leafByHashOrThrow(P,FACEPAINT_HASHES[k],k,k==='price'?DataType.IntArray:['state','textureSourceType'].includes(k)?DataType.EnumArray:DataType.UIntArray),fp,v);
 mii.setElement(F,i,-1);
}
export function editResidents(files,remove,repair){
 const out=new Map(files),{saves,slots,md,pd}=parsePair(files,true),m=saves.mii;
 const stale=slots.filter(s=>s.stale);
 check(!stale.length||repair,'Review and approve the leftover names first');
 const live=slots.filter(s=>!s.empty);
 check(new Set(remove).size===remove.length&&remove.every(n=>live.some(s=>s.slot===n)),'Invalid deletion selection');
 check(!remove.length||live.length>remove.length,'Keep at least one resident');
 const mapData=decode(G,parseSav(files.get('Map.sav'))),map=createMaterializedAccessor(G,mapData);
 const A=G.MapObject.ActorKey,L=G.MapObject.MapLink.LinkedMapId,H=G.House.MapId,T=G.House.RoomSettings.BaseStyleId;
 let changedMap=false;
 for(const s of [...stale,...live.filter(s=>remove.includes(s.slot))]){
  const i=s.slot-1,id=m.getElement(M.Location.HouseMapId,i);
  const links=map.get(L).flatMap((x,j)=>id>=0&&x===id&&map.getElement(A,j)?[j]:[]);
  const row=map.get(H).indexOf(id);
  let style=0;
  if(s.stale){
   check(m.getElement(F,i)===-1&&!links.length&&(id<0||row<0),'Slot '+s.slot+' still has paint or housing. Use a clean backup.');
  }else{
   if(id>=0){
    check(!live.some(r=>r.slot!==s.slot&&m.getElement(M.Location.HouseMapId,r.slot-1)===id),'Shared home. Move the resident out in game before deletion.');
    const stride=map.get(T).length/map.get(H).length;
    check(links.length===1&&map.getElement(A,links[0])===0xef367ada&&row>=0&&Number.isInteger(stride)&&stride>1&&m.getElement(M.Location.RoomIndex,i)===0,'Unsupported house layout. Delete this resident in game.');
    style=map.getElement(T,row*stride+1);
    map.setElement(A,links[0],0);changedMap=true;
   }
   dropPaint(out,saves,i);
  }
  removeRefs(m,saves.player,i,style,!s.stale);
  for(const [leaf,value] of [[M.Name.HowToCallName,''],[M.Location.HouseMapId,-1],[M.Location.RoomIndex,-1],[M.HomeLiveTime.CacheMapId,-1],[M.HomeLiveTime.CacheOwnerNum,0],[M.HomeLiveTime.StartLiveTogetherTime,0n],[M.MiiMisc.EntryInfo.SortIndex,-1],[M.MiiMisc.EntryInfo.NewEntryGameTime,0n]])
   if(m.has(leaf))m.setElement(leaf,i,value);
 }
 if(changedMap){
  const serialized=writeSav(encode(G,mapData));
  const reopened=createMaterializedAccessor(G,decode(G,parseSav(serialized)));
  check(eq(reopened.get(A),map.get(A)),'House removal verification failed');
  out.set('Map.sav',serialized);
 }
 out.set('Mii.sav',writeSav(encode(S,md)));
 out.set('Player.sav',writeSav(encode(P,pd)));
 const after=parsePair(out),a=after.saves.mii,original=parsePair(files,true).saves.mii;
 for(const s of [...stale,...live.filter(s=>remove.includes(s.slot))]){
  const i=s.slot-1,R=S.Relation.Info.RelationId;
  for(const l of [R.Id_a,R.Id_b,M.MiiMisc.EntryInfo.BloodMiiIndex,S.Childcare.Pending.ParentMiiIndex,S.Childcare.Reserve.ParentMiiIndex]){
   check(!a.has(l)||!a.get(l).includes(i),'Remaining relationship reference for slot '+s.slot);
  }
  check(a.getElement(M.Location.HouseMapId,i)===-1&&!a.getElement(M.Name.Name,i)&&after.slots[i].empty,'Slot cleanup failed');
 }
 for(const s of live){
  const i=s.slot-1;
  if(remove.includes(s.slot))check(after.slots[i].empty&&a.getElement(F,i)===-1,'Deletion failed');
  else check(after.slots[i].name===s.name&&[M.CharInfoEx,M.Location.HouseMapId,F,M.MiiMisc.SatisfyInfo.Level].every(l=>l===M.CharInfoEx?eq(a.getElement(l,i),original.getElement(l,i)):a.getElement(l,i)===original.getElement(l,i)),'Unexpected resident change');
 }
 return out;
}
export async function manage(files,queue,remove=[],repair=false,progress=()=>{},edits=new Map()){
 let out=remove.length||repair?editResidents(files,remove,repair):files;
 out=applyEdits(out,edits);
 const miis=queue.filter(q=>!q.info.cloth),wear=queue.filter(q=>q.info.cloth);
 const r=miis.length?await bulkImport(out,miis,progress):{files:out,slots:parsePair(out).slots,imported:[]};
 if(!wear.length)return r;
 const c=clothes(r.files,wear);
 return {...c,imported:[...r.imported,...c.imported]};
}
