/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Runs on private input archives provided explicitly as arguments.
 */
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {readZip,writeZip,normalizeSave} from '../build/src/zip.js';
import {bulkImport,parsePair,inspectShare} from '../build/src/engine.js';
import {MII_SCHEMA} from '../build/vendor/packages/ltd-savedata/src/schema/index.js';
const [savePath,ltdPath,output]=process.argv.slice(2);
if(!savePath||!ltdPath)throw Error('Usage: node tests/import-test.mjs save.zip collection.zip [output.zip]');
const save=normalizeSave(await readZip(new Uint8Array(await readFile(savePath))));
const archive=await readZip(new Uint8Array(await readFile(ltdPath)));
const queue=[...archive].filter(([n])=>n.toLowerCase().endsWith('.ltd')).map(([n,bytes])=>({name:n.split('/').at(-1),bytes}));
const before=parsePair(save),existing=before.slots.filter(s=>!s.empty);
assert(queue.length>0);
const valid=queue.map(q=>inspectShare(q.bytes,q.name));
const result=await bulkImport(save,queue,(n,t)=>{if(n%10===0||n===t)console.log(n+'/'+t+' imported')});
const outBytes=new Uint8Array(await writeZip(result.files).arrayBuffer());
const reopened=normalizeSave(await readZip(outBytes));
const final=parsePair(reopened);
assert.equal(final.slots.filter(s=>!s.empty).length,existing.length+queue.length);
assert.deepEqual(reopened.get('Map.sav'),save.get('Map.sav'));
for(const r of existing){
 const i=r.slot-1;
 assert.equal(final.slots[i].name,r.name);
 for(const leaf of [MII_SCHEMA.Mii.CharInfoEx,MII_SCHEMA.Mii.MiiMisc.SatisfyInfo.Level,MII_SCHEMA.Mii.Location.HouseMapId]){
  assert.deepEqual(final.saves.mii.getElement(leaf,i),before.saves.mii.getElement(leaf,i));
 }
}
let facepaints=0;
for(let n=0;n<result.imported.length;n++){
 const {slot,name}=result.imported[n];
 assert.equal(final.slots[slot-1].name,name);
 assert.deepEqual(final.saves.mii.getElement(MII_SCHEMA.Mii.CharInfoEx,slot-1),valid[n].raw);
 if(valid[n].facepaint){
  const fp=final.saves.mii.getElement(MII_SCHEMA.Mii.MiiMisc.FaceInfo.FacePaintIndex,slot-1);
  assert(fp>=0&&fp<70);
  for(const ext of ['canvas','ugctex'])assert(reopened.has('Ugc/UgcFacePaint'+String(fp).padStart(3,'0')+'.'+ext+'.zs'));
  facepaints++;
 }
}
await assert.rejects(bulkImport(save,Array.from({length:71},()=>queue[0])),/free resident slots/);
await assert.rejects(bulkImport(save,[{name:'broken.ltd',bytes:new Uint8Array(3)}]));
console.log(JSON.stringify({inputResidents:existing.length,imported:queue.length,outputResidents:final.slots.filter(s=>!s.empty).length,facepaintResidents:facepaints,sidecarFiles:[...reopened.keys()].filter(p=>p.startsWith('Ugc/')).length,mapByteIdentical:true,originalMiiNameAppearanceLevelHousePreserved:true,oversubscriptionRejected:true,invalidShareRejected:true,zipReopened:true},null,2));
if(output)await writeFile(output,outBytes);
