/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Verify embedded modules and UI event wiring in a small DOM simulation.
 * This is not a real-browser rendering test.
 */
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const imports=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]).imports;
let downloadURL='';
class E {
  constructor(){this.className='';this.textContent='';this.children=[];this.style={};this.disabled=false;this.checked=false;this.classList={add:s=>{this.className+=' '+s},remove:s=>{this.className=this.className.split(' ').filter(x=>x!==s).join(' ')},toggle:(s,b)=>{if(b)this.classList.add(s);else this.classList.remove(s)},contains:s=>this.className.split(' ').includes(s)};}
  append(...v){this.children.push(...v)} replaceChildren(...v){this.children=v}
  setAttribute(k,v){this[k]=v}
  click(){if(this.href)downloadURL=this.href;else return this.onclick?.();}
}
const ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new E()]));
const document={getElementById:id=>ids.get(id),createElement:()=>new E()};
const context=vm.createContext({document,confirm:()=>approve,console,Uint8Array,Uint32Array,DataView,ArrayBuffer,TextEncoder,TextDecoder,Blob,DecompressionStream,URL,setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);if(ms>1000)t.unref();return t},clearTimeout,Date});
const modules=new Map();
function moduleFor(key){
 if(!imports[key])throw Error('Missing embedded module '+key);
 if(!modules.has(key))modules.set(key,new vm.SourceTextModule(Buffer.from(imports[key].split(',')[1],'base64').toString(),{context,identifier:key}));
 return modules.get(key);
}
const root=moduleFor('@island-batch/src/app.js');await root.link(key=>moduleFor(key));await root.evaluate();
let approve=false;
const [save,cloth,mii]=process.argv.slice(2),get=id=>ids.get(id);
async function file(path){const bytes=await readFile(path);return {name:path.split('/').pop(),size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)}}
async function load(id,paths){
 get(id).onchange({target:{files:await Promise.all(paths.map(file))}});
 for(let j=0;j<500&&get('pickSave').disabled;j++)await new Promise(r=>setTimeout(r,10));
}
await load('saveZip',[save]);
assert.equal(get('current').textContent,68,get('saveStatus').textContent);
assert.match(get('stale').textContent,/#42.*#46/);
function pick(i){
 const input=get('residents').children[i].children[2].children[0];
 input.checked=true;input.onchange();
}
get('search').value='#70 ';get('search').oninput();
assert.equal(get('residents').children.length,1);
get('pickAll').onclick();get('level').value='13';get('stage').onclick();
assert.match(get('changes').children[0].textContent,/Lv. 13/);
get('undo').onclick();assert.equal(get('changes').children.length,0);
get('search').value='';get('search').oninput();
pick(2);pick(3);get('level').value='55';get('housing').value='rotate';get('stage').onclick();
assert.equal(get('changes').children.length,2);
assert.match(get('changes').children[0].textContent,/Lv. 55.*House 4/);
assert(get('residents').children[2].children[3].children[0].disabled);
await load('miiFiles',[cloth,mii]);
assert.equal(get('queue').children.length,2,get('queueStatus').textContent);
get('backup').checked=true;get('backup').onchange();
assert(get('run').disabled);
get('repair').checked=true;get('repair').onchange();
const box=get('residents').children[1].children[3].children[0];
box.checked=true;box.onchange();
assert.equal(get('after').textContent,68);
await get('run').onclick();assert(get('downloadArea').classList.contains('hidden'));
approve=true;await get('run').onclick();
assert.equal(get('progressTitle').textContent,'Import complete',get('log').textContent);
get('download').onclick();assert(downloadURL.startsWith('blob:'));URL.revokeObjectURL(downloadURL);
get('clearQueue').onclick();assert(get('downloadArea').classList.contains('hidden'));
console.log('PASS embedded UI, repair gate, deletion confirmation, mixed queue and download');
