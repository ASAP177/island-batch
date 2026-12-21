/* SPDX-License-Identifier: AGPL-3.0-or-later */
// Minimal standard ZIP reader and stored-entry writer. No remote dependencies.
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const limit=512*1024*1024, maxEntries=10000;
const dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
const u16=(v,p)=>v.getUint16(p,true),u32=(v,p)=>v.getUint32(p,true);
const set16=(v,p,x)=>v.setUint16(p,x,true),set32=(v,p,x)=>v.setUint32(p,x,true);
const table=Uint32Array.from({length:256},(_,i)=>{for(let b=0;b<8;b++)i=(i&1)?(0xedb88320^(i>>>1)):(i>>>1);return i;});
export function crc32(a){let c=0xffffffff;for(const b of a)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function safePath(path){
  const s=String(path).replace(/\\/g,'/');
  if(!s||s.startsWith('/')||/^[a-z]:/i.test(s)||s.split('/').some(x=>!x||x==='.'||x==='..'||/[\u0000-\u001f]/.test(x)))throw Error('Unsafe file path: '+s);
  return s;
}
export function junk(path){return path.split('/').some(x=>x.startsWith('.')||x==='__MACOSX');}
async function inflate(bytes,n){
  if(!globalThis.DecompressionStream)throw Error('Your browser cannot unzip compressed files. Extract the ZIP and select its folder.');
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader=stream.getReader(),out=new Uint8Array(n);let pos=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if(pos+value.length>n)throw Error('Compressed file exceeds its declared size');out.set(value,pos);pos+=value.length;}}finally{await reader.cancel().catch(()=>{});}
  if(pos!==n)throw Error('ZIP size mismatch');return out;
}
export async function readZip(bytes){
  if(bytes.length>limit)throw Error('ZIP exceeds 512 MiB limit.');
  const v=dv(bytes);let e=-1;
  for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(u32(v,p)===0x06054b50&&p+22+u16(v,p+20)===bytes.length){e=p;break;}
  if(e<0)throw Error('Not a supported ZIP file');
  if(u16(v,e+4)||u16(v,e+6)||u16(v,e+8)!==u16(v,e+10))throw Error('Split ZIP files are not supported');
  const count=u16(v,e+10),csize=u32(v,e+12),start=u32(v,e+16);
  if(count>maxEntries||start+csize>e)throw Error('Invalid ZIP directory or ZIP64 archive');
  let p=start,total=0;const out=new Map();
  for(let i=0;i<count;i++){
    if(p+46>e||u32(v,p)!==0x02014b50)throw Error('Invalid ZIP central directory');
    const flags=u16(v,p+8),method=u16(v,p+10),crc=u32(v,p+16),packed=u32(v,p+20),size=u32(v,p+24);
    const nl=u16(v,p+28),xl=u16(v,p+30),cl=u16(v,p+32),off=u32(v,p+42),end=p+46+nl+xl+cl;
    if(end>e)throw Error('Truncated ZIP entry');
    let name=dec.decode(bytes.subarray(p+46,p+46+nl));p=end;
    if(name.endsWith('/'))continue;
    name=safePath(name);if(junk(name))continue;
    if(flags&1)throw Error('Encrypted ZIP files are not supported');
    if(size>limit||total+size>limit)throw Error('ZIP expands beyond 512 MiB limit');
    total+=size;if(off+30>start||u32(v,off)!==0x04034b50)throw Error('Bad ZIP local header');
    const data=off+30+u16(v,off+26)+u16(v,off+28);
    if(data+packed>start)throw Error('Truncated ZIP data');
    if(out.has(name))throw Error('Duplicate ZIP path: '+name);
    const raw=bytes.subarray(data,data+packed);let a;
    if(method===0)a=raw.slice();else if(method===8)a=await inflate(raw,size);else throw Error('Unsupported ZIP compression method '+method);
    if(a.length!==size||crc32(a)!==crc)throw Error('ZIP integrity check failed: '+name);
    out.set(name,a);
  }
  return out;
}
export function writeZip(files){
  const parts=[],central=[];let offset=0,total=0,centralSize=0;
  if(files.size>maxEntries)throw Error('Too many files');
  for(const [path,bytes] of files){
    const name=enc.encode(safePath(path)),size=bytes.length,crc=crc32(bytes);total+=size;
    if(name.length>65535||total>limit)throw Error('Archive too large');
    const lh=new Uint8Array(30+name.length),l=dv(lh);
    set32(l,0,0x04034b50);set16(l,4,20);set16(l,6,0x800);set16(l,12,33);
    set32(l,14,crc);set32(l,18,size);set32(l,22,size);set16(l,26,name.length);lh.set(name,30);
    parts.push(lh,bytes);
    const ch=new Uint8Array(46+name.length),c=dv(ch);
    set32(c,0,0x02014b50);set16(c,4,20);set16(c,6,20);set16(c,8,0x800);set16(c,14,33);
    set32(c,16,crc);set32(c,20,size);set32(c,24,size);set16(c,28,name.length);set32(c,42,offset);ch.set(name,46);
    central.push(ch);centralSize+=ch.length;offset+=lh.length+size;
  }
  const footer=new Uint8Array(22),f=dv(footer);set32(f,0,0x06054b50);set16(f,8,files.size);set16(f,10,files.size);set32(f,12,centralSize);set32(f,16,offset);
  return new Blob([...parts,...central,footer],{type:'application/zip'});
}
export function normalizeSave(files){
  const paths=[...files.keys()];
  const possible=paths.filter(p=>p.split('/').at(-1)==='Mii.sav').map(p=>p.slice(0,-7)).filter(prefix=>files.has(prefix+'Player.sav')&&files.has(prefix+'Map.sav'));
  if(possible.length!==1)throw Error('Choose a folder or ZIP with exactly one complete save (Player.sav, Mii.sav, Map.sav).');
  const prefix=possible[0],out=new Map();
  for(const [p,b] of files)if(p.startsWith(prefix)){const path=safePath(p.slice(prefix.length));if(!junk(path))out.set(path,b);}
  return out;
}
