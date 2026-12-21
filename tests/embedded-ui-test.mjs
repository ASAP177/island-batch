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
const context=vm.createContext({document,console,Uint8Array,Uint32Array,DataView,ArrayBuffer,TextEncoder,TextDecoder,Blob,DecompressionStream,URL,setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);if(ms>1000)t.unref();return t},clearTimeout,Date});
const modules=new Map();
function moduleFor(key){
 if(!imports[key])throw Error('Missing embedded module '+key);
 if(!modules.has(key))modules.set(key,new vm.SourceTextModule(Buffer.from(imports[key].split(',')[1],'base64').toString(),{context,identifier:key}));
 return modules.get(key);
}
const root=moduleFor('@island-batch/src/app.js');await root.link(key=>moduleFor(key));await root.evaluate();
const [save,miis]=process.argv.slice(2);
const inputs=async(path)=>{const b=await readFile(path);return [{name:'test.zip',size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}]};
const wait=async f=>{for(let i=0;i<2000;i++){if(f())return;await new Promise(r=>setTimeout(r,5))}throw Error('Timed out: '+ids.get('saveStatus').textContent+' / '+ids.get('queueStatus').textContent);};
ids.get('saveZip').onchange({target:{files:await inputs(save)}});
await wait(()=>ids.get('saveStatus').classList.contains('good'));
ids.get('miiFiles').onchange({target:{files:await inputs(miis)}});
await wait(()=>ids.get('queueStatus').classList.contains('good'));
assert.equal(ids.get('current').textContent,1);
assert.equal(ids.get('after').textContent,69);
ids.get('backup').checked=true;ids.get('backup').onchange();assert.equal(ids.get('run').disabled,false);
await ids.get('run').onclick();assert.equal(ids.get('progressTitle').textContent,'Import complete',ids.get('log').textContent);
ids.get('download').onclick();assert(downloadURL.startsWith('blob:'));
URL.revokeObjectURL(downloadURL);
console.log('PASS: embedded module graph, simulated upload controls, queue, import and download action.');
