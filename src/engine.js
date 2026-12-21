/*
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Resident initialization adapted from Alexis Lours' ltd-save-editor
 * src/lib/mii/ownership/{addMii,relations,populated}.ts, commit
 * d2afc2cf8774374e8f5365d15130a1e4fa5cc1d5. The new importer uses
 * the incoming character block instead of distributing a default character.
 */
import { DataType, murmur3_x86_32, parseSav, decode, createMaterializedAccessor, encode, writeSav } from '@alexislours/ltd-savedata';
import { MII_SCHEMA, PLAYER_SCHEMA } from '@alexislours/ltd-savedata/schema';
import { applyMii, decodeLtdMii, decodeUtf16Name, listMiiSlots, MII_SLOTS } from '@alexislours/ltd-sharemii';

const M = MII_SCHEMA.Mii;
const REL = MII_SCHEMA.Relation.Info;
const D = REL.DirectionalInfo;
const hash = s => murmur3_x86_32(s) >>> 0;
const max = MII_SLOTS;
const zero = bytes => bytes instanceof Uint8Array && bytes.length === 152 && bytes.every(b=>b===0);
const nonzero = bytes => bytes instanceof Uint8Array && bytes.length === 152 && bytes.some(b=>b!==0);
function fail(message) { throw new Error(message); }
function requireLeaf(acc, leaf, length, label) {
  if (!leaf || !acc.has(leaf)) fail('Missing required save field: '+label);
  const arr = acc.get(leaf);
  if (!Array.isArray(arr) || arr.length!==length) fail('Unexpected field capacity: '+label);
  return arr;
}
function getPath(obj, path) { return path.split('.').reduce((a,b)=>a?.[b],obj); }
function put(acc, tree, path, index, value) {
  const l = getPath(tree,path);
  if (!l || !acc.has(l)) return;
  const arr = acc.get(l);
  if (!Array.isArray(arr) || index<0 || index>=arr.length) fail('Out of range: '+path+' at '+index);
  acc.setElement(l,index,value);
}
function leaves(node) {
  if (node && typeof node==='object' && 'hash' in node && 'type' in node) return [node];
  return node && typeof node==='object' ? Object.values(node).flatMap(leaves) : [];
}
const belongingLeaves=leaves(M.Belongings);
function clearBelongings(acc,i,capacity) {
  for(const leaf of belongingLeaves) {
    if(!acc.has(leaf))continue;
    const arr=acc.get(leaf);
    if(!Array.isArray(arr)||arr.length%capacity)continue;
    let v;
    switch(leaf.type) {
      case DataType.BoolArray:v=false;break;
      case DataType.Int64Array:case DataType.UInt64Array:v=0n;break;
      case DataType.IntArray:v=-1;break;
      case DataType.UIntArray:case DataType.EnumArray:v=0;break;
      default:continue;
    }
    const stride=arr.length/capacity;
    for(let j=0;j<stride;j++)acc.setElement(leaf,i*stride+j,v);
  }
}
function link(acc,a,b,capacity,now) {
  if(!acc.has(REL.RelationId.Id_a)||!acc.has(REL.RelationId.Id_b))return;
  const k=a*(2*capacity-a-1)/2+b-a-1;
  const set=(p,v)=>put(acc,REL,p,k,v);
  set('RelationId.Id_a',a);set('RelationId.Id_b',b);
  set('TypeSetTime',now);set('IsFight',false);set('IsNotifiedBloodTypeCouple',false);
  for(const j of [k*2,k*2+1]){
    const setD=(p,v)=>put(acc,D,p,j,v);
    setD('Meter',100);setD('BaseRelationType',hash('Other'));setD('BloodType',hash('Other'));
    setD('BitFlag',0);setD('NickNameToOtherType',hash('SecondPerson'));
    setD('SecondPersonRegionLanguageID',hash('JPja'));setD('ThirdPersonRegionLanguageID',hash('JPja'));
    setD('UpdateTimeRanking',0n);
    if(acc.has(D.NameSetBin)){const bytes=acc.getElement(D.NameSetBin,j);if(bytes)setD('NameSetBin',new Uint8Array(bytes.length));}
    const unknown=MII_SCHEMA.Unknown?.['0xFA21F70E'];
    if(unknown&&acc.has(unknown))acc.setElement(unknown,j,false);
  }
}
export function inspectSlots(saves,review=false) {
  const names=requireLeaf(saves.mii,M.Name.Name,max,'Mii names');
  const chars=requireLeaf(saves.mii,M.CharInfoEx,max,'Mii appearance');
  const slots=listMiiSlots(saves).filter(s=>s.slot>0);
  for(let i=0;i<max;i++){
    if(!zero(chars[i])&&!nonzero(chars[i]))fail('Unexpected character data at slot '+(i+1));
    if(review&&zero(chars[i])&&names[i])Object.assign(slots[i],{stale:true,name:names[i]});
    else if(zero(chars[i])&&names[i])fail('Slot '+(i+1)+' has a name but no appearance; repair this save before importing.');
    if(slots[i].empty!==zero(chars[i]))fail('Occupancy mismatch at slot '+(i+1));
  }
  return slots;
}
export function inspectShare(bytes, fileName) {
  const ltd=decodeLtdMii(bytes);
  const raw=ltd.miiBlock.subarray(4);
  if(!nonzero(raw))fail('Empty or invalid appearance block');
  if((raw[8]&192)!==128)fail('Unusual Mii Create ID. Import blocked as a precaution.');
  if(ltd.hasCanvas!==ltd.hasUgcTex)fail('Incomplete facepaint textures');
  const original=ltd.originalVersion;
  const name=(original>=2?decodeUtf16Name(ltd.name):'') || fileName.replace(/\.ltd$/i,'');
  return {name,version:original,facepaint:ltd.hasCanvas&&ltd.hasUgcTex,raw};
}
export function parsePair(files,review=false) {
  const p=files.get('Player.sav'),m=files.get('Mii.sav'),map=files.get('Map.sav');
  if(!p||!m||!map)fail('Select a complete save folder containing Player.sav, Mii.sav and Map.sav.');
  const pp=parseSav(p),mp=parseSav(m),mapParsed=parseSav(map);
  if(pp.version!==mp.version||mp.version!==mapParsed.version)fail('Save files have mismatched format versions');
  const pd=decode(PLAYER_SCHEMA,pp),md=decode(MII_SCHEMA,mp);
  const saves={player:createMaterializedAccessor(PLAYER_SCHEMA,pd),mii:createMaterializedAccessor(MII_SCHEMA,md)};
  return {saves,pd,md,version:mp.version,slots:inspectSlots(saves,review)};
}
function displayName(name) {
  let out='';
  for(const ch of name.trim()) {if(out.length+ch.length>31)break;out+=ch;}
  return out||'New Mii';
}
function initialize(acc,i,existing,raw,name) {
  const now=BigInt(Math.floor(Date.now()/1000));
  clearBelongings(acc,i,max);
  const set=(p,v)=>put(acc,M,p,i,v);
  // Reset worn items and personal references on previously occupied slots.
  // Based on ltd-save-editor mii/ownership/resetMii.ts.
  for(const key of ['All','Tops','Topslong','BottomsA','BottomsB','Shoes','Headwear','Accessory']){
    for(const field of ['KeyHash','ColorIndex'])set('MiiMisc.ClothInfo.'+key+'.'+field,0);
  }
  for(const key of ['TopsUGCIndex','BottomsUGCIndex','HeadwearUGCIndex'])set('MiiMisc.ClothInfo.'+key,-1);
  const blood=M.MiiMisc.EntryInfo.BloodMiiIndex;
  if(acc.has(blood)){
    const stride=acc.get(blood).length/max;
    if(!Number.isInteger(stride))fail('Unexpected family reference layout');
    for(let j=0;j<stride;j++)acc.setElement(blood,i*stride+j,-1);
  }
  const misc='MiiMisc.';
  for(const [p,v] of Object.entries({
    'HomeLiveTime.CacheOwnerNum':0,'HomeLiveTime.StartLiveTogetherTime':0n,'HomeLiveTime.CacheMapId':-1,
    'Location.HouseMapId':-1,'Location.RoomIndex':-1,'Feeling.Type':0,'Feeling.FeelingEndGameTime':0n,
    'MiiMisc.ClothInfo.Coordinate.ColorIndex':0,'MiiMisc.ClothInfo.IsTopsIn':false,
    'MiiMisc.EntryInfo.IsChildInGame':false,'MiiMisc.EntryInfo.PlayerNickName':'','MiiMisc.EntryInfo.HowToCallPlayerNickName':'',
    'MiiMisc.UgcInfo.NetworkUuid':'','MiiMisc.UgcInfo.IsCopy':false,'MiiMisc.UgcInfo.IsEdit':false,
    'MiiMisc.UgcInfo.IslandName':'','MiiMisc.UgcInfo.PlayerName':'','Name.FirstPerson':'','Name.HowToCallFirstPerson':'',
    'MiiMisc.BalloonTalkInfo.LastTalkGameTime':0n,'MiiMisc.BalloonTalkInfo.LastTalkHistoryId':0n,
    'MiiMisc.ClothInfo.NextClothWantGameTime':0n,'MiiMisc.EatInfo.EatFullness':0,
    'MiiMisc.EatInfo.LastEatId.Id':0,'MiiMisc.EatInfo.LastEatId.UgcIndex':-1,'MiiMisc.EatInfo.LastFoodGiveTime':0n,
    'MiiMisc.EatInfo.TasteType':0,'MiiMisc.PatInfo.LastPatGameTime':0n,
    'MiiMisc.SatisfyInfo.Level':0,'MiiMisc.SatisfyInfo.Meter':0,
    'MiiMisc.SatisfyInfo.LastMiiTouchGameTime':0n,'MiiMisc.SatisfyInfo.DepressGameTime':0n,
    'Name.HowToCallName':'','Name.FirstPersonRegionLanguageID':hash('JPja'),
    'Name.NameRegionLanguageID':hash('USen'),'Name.PronounType':hash('He'),
    'CharacterParam.Activeness':4,'CharacterParam.Audaciousness':4,'CharacterParam.Commonsense':4,
    'CharacterParam.Gaiety':4,'CharacterParam.Sociability':4,
    'MiiMisc.BirthdayInfo.Day':1,'MiiMisc.BirthdayInfo.Month':1,'MiiMisc.BirthdayInfo.Year':2008,
    'MiiMisc.BondInfo.Meter':30,'MiiMisc.ClothInfo.ClothStyle':hash('Male'),
    'MiiMisc.ClothInfo.Coordinate.KeyHash':6956255,
    'MiiMisc.EatInfo.BestId':483471761,'MiiMisc.EatInfo.WorstId':265872936,
    'MiiMisc.EatInfo.UltraBestId':845726879,'MiiMisc.EatInfo.UltraWorstId':2599070240,
    'MiiMisc.EntryInfo.NewEntryGameTime':now,'MiiMisc.EntryInfo.SortIndex':existing.length,
    'MiiMisc.FaceInfo.Gender':hash('Male'),'MiiMisc.FaceInfo.HairChangeOrdered':0,
    'Trouble.Info.NextGameTime':now,'Voice.Formant':28,'Voice.Pitch':28,
    'Voice.Speed':25,'Voice.Tension':5,'Voice.PresetType':hash('Boy')
  }))set(p,v);
  for(let j=0;j<3;j++){
    put(acc,M,misc+'EatInfo.RankedFoodId.Id',i*3+j,0);
    put(acc,M,misc+'EatInfo.RankedFoodId.UgcIndex',i*3+j,-1);
    put(acc,M,misc+'FaceInfo.IsLoveGender',i*3+j,j===1);
  }
  set(misc+'EatInfo.GivenFlag',new Uint8Array(128));
  set(misc+'EatInfo.GivenUgcFlag',new Uint8Array(16));
  set(misc+'FaceInfo.PrevHairChangeCharInfo',new Uint8Array(152));
  set('CharInfoEx',raw.slice());set('Name.Name',displayName(name));
  for(const sub of [77,246,339,382])put(acc,M,'Belongings.ClothOwnInfo',i*1200+sub,1);
  put(acc,M,'Belongings.CoordinateOwnInfo',i*400,1);
  for(const j of existing)link(acc,Math.min(j,i),Math.max(j,i),max,now);
}
const sameBytes=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export async function bulkImport(files, queue, onProgress=()=>{}) {
  const bundle=parsePair(files);
  const {saves,slots,pd,md}=bundle;
  const vacant=slots.filter(s=>s.empty).map(s=>s.slot-1);
  if(!queue.length)fail('Select at least one .ltd file.');
  if(queue.length>vacant.length)fail('Only '+vacant.length+' free resident slots; remove '+(queue.length-vacant.length)+' imports.');
  const existing=slots.filter(s=>!s.empty).map(s=>s.slot-1);
  const ids=new Set(existing.map(i=>saves.mii.getElement(M.CharInfoEx,i).slice(0,16).join()));
  const originals=existing.map(i=>({i,name:saves.mii.getElement(M.Name.Name,i),raw:saves.mii.getElement(M.CharInfoEx,i).slice()}));
  const sidecar={origin:'folder',files:new Map()};
  for(const [path,bytes] of files)if(/^Ugc\/[^/]+$/i.test(path))sidecar.files.set(path.split('/').pop(),bytes);
  const result=new Map(files),imported=[];
  for(let n=0;n<queue.length;n++){
    const q=queue[n],info=inspectShare(q.bytes,q.name),i=vacant[n];
    const id=info.raw.slice(0,16).join();if(ids.has(id))fail("Duplicate Mii Create ID for "+info.name);ids.add(id);
    const fpLeaf=M.MiiMisc.FaceInfo.FacePaintIndex;
    if(!saves.mii.has(fpLeaf)||saves.mii.getElement(fpLeaf,i)!==-1)fail('Vacant slot '+(i+1)+' has a stale facepaint reference; refusing to overwrite it.');
    initialize(saves.mii,i,existing,info.raw,info.name);
    const res=applyMii(saves,i+1,q.bytes,sidecar);
    // Version 1 shares have no personal data; versions 2+ sometimes have an empty name.
    if(!saves.mii.getElement(M.Name.Name,i))saves.mii.setElement(M.Name.Name,i,displayName(info.name));
    if(!sameBytes(saves.mii.getElement(M.CharInfoEx,i),info.raw))fail('Appearance verification failed at slot '+(i+1));
    for(const f of res.facepaintWrites){
      if(!/^UgcFacePaint\d+\.(canvas|ugctex)\.zs$/i.test(f.name))fail('Unexpected facepaint filename');
      const path='Ugc/'+f.name;
      if(result.has(path)&&!sameBytes(result.get(path),f.bytes))fail('Facepaint file already exists: '+path);
      result.set(path,f.bytes);
    }
    existing.push(i);
    imported.push({slot:i+1,name:saves.mii.getElement(M.Name.Name,i),facepaint:info.facepaint});
    onProgress(n+1,queue.length,imported.at(-1));
    await new Promise(r=>setTimeout(r,0));
  }
  for(const o of originals)if(saves.mii.getElement(M.Name.Name,o.i)!==o.name||!sameBytes(saves.mii.getElement(M.CharInfoEx,o.i),o.raw))fail('Existing Mii verification failed');
  result.set('Mii.sav',writeSav(encode(MII_SCHEMA,md)));
  result.set('Player.sav',writeSav(encode(PLAYER_SCHEMA,pd)));
  const verify=parsePair(result);
  if(verify.slots.filter(s=>!s.empty).length!==existing.length)fail('Reopened save has an incorrect population');
  for(const o of originals)if(!sameBytes(verify.saves.mii.getElement(M.CharInfoEx,o.i),o.raw)||verify.saves.mii.getElement(M.Name.Name,o.i)!==o.name)fail('Existing resident changed after encoding');
  for(const q of imported)if(verify.slots[q.slot-1].empty||verify.slots[q.slot-1].name!==q.name)fail('Imported resident did not survive reopening');
  return {files:result,imported,slots:verify.slots,version:verify.version};
}

