'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const folders=['Profiles','Replays','Music','Garage','ROM','Settings','Archipelago','Logs','Cache'];
const caches=['Code Cache','Cache','GPUCache','DawnWebGPUCache','DawnGraphiteCache','ShaderCache','GrShaderCache'];
const exists=async file=>fs.lstat(file).catch(e=>{if(e.code!=='ENOENT') throw e;return null;});
async function directory(dir) {
  await fs.mkdir(dir,{recursive:true});
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('Unexpected linked directory.');
  return dir;
}
async function size(file) {
  const stat=await exists(file);
  if (!stat || stat.isSymbolicLink()) return 0;
  if (stat.isFile()) return stat.size;
  if (!stat.isDirectory()) return 0;
  let bytes=0;
  for(const name of await fs.readdir(file)) bytes+=await size(path.join(file,name));
  return bytes;
}
async function atomic(file,data) {
  const temp=file+'.'+randomUUID()+'.tmp';
  try {
    await fs.writeFile(temp,data,{flag:'wx'});
    await fs.rename(temp,file);
  } finally { await fs.unlink(temp).catch(()=>{}); }
}
function createStorage(user,legacyReplays) {
  const root=path.join(user,'Scud Race Redux');
  const at=(group,name='')=>path.join(root,group,name);
  const marker=at('Cache','clear-on-start');
  const backups=at('Profiles','Backups');
  const journal=at('Logs','storage.log');
  const log=async text=>fs.appendFile(journal,new Date().toISOString()+' '+text+'\n').catch(()=>{});
  async function migrate(source,group,accept) {
    if (!(await exists(source))?.isDirectory()) return;
    const index=createHash('sha256').update(source).digest('hex').slice(0,20);
    const done=at('Settings','migration-'+index+'.json');
    if(await exists(done)) return;
    let copied=0;
    for (const entry of await fs.readdir(source,{withFileTypes:true})) {
      if (!entry.isFile() || !accept(entry.name)) continue;
      const from=path.join(source,entry.name);
      let to=at(group,entry.name);
      if (await exists(to)) {
        if ((await exists(to)).isFile() && (await fs.readFile(to)).equals(await fs.readFile(from))) continue;
        to=at(group,'legacy-'+index+'-'+entry.name);
        if(await exists(to)) continue;
      }
      await fs.copyFile(from,to,fs.constants.COPYFILE_EXCL);
      copied++;
    }
    await atomic(done,JSON.stringify({group,copied}));
    await log('Copied '+copied+' legacy files to '+group+'. Originals retained.');
  }
  async function init() {
    await directory(root);
    for (const f of folders) await directory(at(f));
    await directory(backups);
    if (await exists(marker)) {
      let failed=0;
      for (const name of caches) {
        const target=path.join(user,name);
        try {
          if ((await exists(target))?.isDirectory()) await fs.rm(target,{recursive:true,force:true});
        } catch {failed++;}
      }
      await fs.unlink(marker);
      await log('Cache cleanup finished. Unavailable folders: '+failed);
    }
    const old=path.join(user,'addresses.json');
    if ((await exists(old))?.isFile() && !(await exists(at('Archipelago','addresses.json'))))
      await fs.copyFile(old,at('Archipelago','addresses.json'),fs.constants.COPYFILE_EXCL);
    await migrate(path.join(user,'Profiles'),'Profiles',n=>n.toLowerCase().endsWith('.json'));
    await migrate(legacyReplays,'Replays',n=>n.toLowerCase().endsWith('.srr'));
  }
  async function report() {
    const bytes={};
    for (const name of folders) bytes[name]=await size(at(name));
    bytes.Cache=0;
    for (const name of caches) bytes.Cache+=await size(path.join(user,name));
    bytes.Databases=0;
    for (const name of ['IndexedDB','Local Storage','Service Worker']) bytes.Databases+=await size(path.join(user,name));
    return {bytes,pending:!!await exists(marker)};
  }
  async function schedule(clear) {
    if (clear) await atomic(marker,'clear');
    else if (await exists(marker)) await fs.unlink(marker);
  }
  return {root,at,backups,init,report,schedule,log};
}
module.exports={createStorage};

