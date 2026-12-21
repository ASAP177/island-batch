/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Offline build; Node.js 24+ required. Source dependencies are vendored.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {stripTypeScriptTypes} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
process.chdir(root);
async function walk(dir){const out=[];for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.posix.join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else out.push(p);}return out;}
const sources=(await walk('vendor')).filter(p=>p.endsWith('.ts'));
const aliases={
  '@alexislours/ltd-savedata':'vendor/packages/ltd-savedata/src/index.js',
  '@alexislours/ltd-savedata/schema':'vendor/packages/ltd-savedata/src/schema/index.js',
  '@alexislours/ltd-sharemii':'vendor/packages/ltd-sharemii/src/index.js'
};
const appSources=(await walk('src')).filter(p=>p.endsWith('.js'));
const all=[...sources,...appSources];
const mapping={};
const resolve=(p,s)=>{
  if(aliases[s])return aliases[s];
  if(s.startsWith('.'))return path.posix.normalize(path.posix.join(path.posix.dirname(p),s));
  throw Error('Unexpected import '+s+' in '+p);
};
const key=p=>'@island-batch/'+p;
function rewrite(code,p,mode){
  return code.replace(/(\bfrom\s*|\bimport\s*)(["'])([^"']+)\2/g,(all,prefix,q,s)=>{
    const dest=resolve(p,s);
    if(mode==='browser')return prefix+q+key(dest)+q;
    let rel=path.posix.relative(path.posix.dirname(p),dest);if(!rel.startsWith('.'))rel='./'+rel;
    return prefix+q+rel+q;
  });
}
// Node 26 removed transform mode. Lower only the explicit numeric wire enum.
// Reject schema changes instead of silently assigning different on-disk tags.
function compile(input,src){
 if(src.endsWith('/dataType.ts')){
   input=input.replace(/export enum DataType\s*\{([^}]+)\}/,(_,body)=>{
     const tags={};
     const rows=body.split(',').map(s=>s.trim()).filter(Boolean);
     if(rows.length!==33)throw Error('Review changed wire types');
     rows.forEach((row,i)=>{
       const m=/^(\w+)\s*=\s*(\d+)$/.exec(row);
       if(!m||Number(m[2])!==i||Object.hasOwn(tags,m[1]))throw Error('Unexpected wire type '+row);
       tags[m[1]]=i;tags[i]=m[1];
     });
     return 'export const DataType = '+JSON.stringify(tags)+';';
   });
 }
 return stripTypeScriptTypes(input,{mode:'strip'});
}
for(const src of all){
  const p=src.replace(/\.ts$/,'.js'),input=await fs.readFile(src,'utf8');
  const js=src.endsWith('.ts')?compile(input,src):input;
  const local=rewrite(js,p,'node'),browser=rewrite(js,p,'browser');
  const target='build/'+p;
  await fs.mkdir(path.dirname(target),{recursive:true});
  await fs.writeFile(target,local);
  mapping[key(p)]='data:text/javascript;base64,'+Buffer.from(browser).toString('base64');
}
await fs.writeFile('build/package.json','{"type":"module"}\n');
let html;
try{html=await fs.readFile('src/template.html','utf8');}catch{}
if(html){
  let map=JSON.stringify({imports:mapping}).replace(/</g,'\\u003c');
  html=html.replace('<!--FZSTD-->','<!-- '+await fs.readFile('FZSTD-LICENSE','utf8')+' -->');
  html=html.replace('<!--IMPORTMAP-->', '<script type="importmap">'+map+'</script>');
  await fs.writeFile('index.html',html);
  console.log('index.html:',Buffer.byteLength(html),'bytes; '+all.length+' modules embedded.');
}

