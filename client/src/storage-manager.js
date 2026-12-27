'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const folders=['Profiles','Replays','Garage','ROM','Settings','Archipelago','Logs','Cache'];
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
// Run before Chromium opens IndexedDB, Local Storage or the single-instance lock.
// Renames stay on the same volume. If interrupted, the next launch resumes at
// the inner folder. Never merge two independently populated profiles.
function configureWindowsStorage(app) {
  const disk=require('node:fs');
  const base=app.getPath('appData');
  const old=path.join(base,'ScudRaceAP');
  const root=path.join(base,'Scud Race Redux');
  const current=app.getPath('userData');
  if (path.relative(old,current) && path.relative(root,current)) return current;
  function relocate(from,to) {
    if (!disk.existsSync(from)) return;
    if (!disk.lstatSync(from).isDirectory()) throw Error('Unexpected data path: '+from);
    if (disk.existsSync(to)) {
      if (!disk.lstatSync(to).isDirectory()) throw Error('Unexpected data path: '+to);
      if (disk.readdirSync(to).length) return;
      disk.rmdirSync(to); // Only an empty directory created at startup.
    }
    disk.renameSync(from,to);
  }
  relocate(old,root);
  disk.mkdirSync(root,{recursive:true});
  if (!disk.lstatSync(root).isDirectory()) throw Error('Unexpected data path: '+root);
  relocate(path.join(root,'Scud Race Redux'),path.join(root,'Game Data'));
  app.setPath('userData',root);
  app.setPath('sessionData',root);
  return root;
}
function createStorage(user,legacyReplays) {
  const root=path.join(user,process.platform==='win32'?'Game Data':'Scud Race Redux');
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
  let queue=Promise.resolve();
  async function snapshot(id,file) {
    if (!/^(default|[a-f0-9-]{36})$/.test(id) || file?.format!=='scud-redux-driver' ||
        file.version!==1 || typeof file.name!=='string' || !file.values) throw Error('Invalid driver snapshot.');
    const body=JSON.stringify(file,null,2);
    if (Buffer.byteLength(body)>4*1024*1024) throw Error('Driver snapshot too large.');
    const dir=await directory(path.join(backups,id));
    const versions=(await fs.readdir(dir)).filter(name=>/^auto-[0-9]{13}-[a-f0-9]{12}[.]json$/.test(name)).sort();
    const hash=createHash('sha256').update(body).digest('hex').slice(0,12);
    const last=versions.at(-1);
    if (last?.endsWith('-'+hash+'.json') && await fs.readFile(path.join(dir,last),'utf8')===body) return false;
    const stamp=Math.max(Date.now(),Number(last?.slice(5,18)||0)+1);
    const settings={},garage={};
    for (const [k,v] of Object.entries(file.values)) {
      if (k.startsWith('scudap.paint.') || k.startsWith('scudap.gtPreset.')) garage[k]=v;
      else if (!k.startsWith('scudredux.')) settings[k]=v;
    }
    await atomic(at('Garage',id+'.json'),JSON.stringify(garage,null,2));
    await atomic(at('Settings',id+'.json'),JSON.stringify(settings,null,2));
    await atomic(path.join(dir,'auto-'+stamp+'-'+hash+'.json'),body);
    for (const old of versions.slice(0,-4)) await fs.unlink(path.join(dir,old));
    return true;
  }
  function backup(id,file) {
    const result=queue.then(()=>snapshot(id,file));
    queue=result.catch(()=>log('Profile backup failed.'));
    return result;
  }
  return {root,at,backups,init,report,schedule,log,backup};
}
// Electron returns an error string. Only picker cancellation should resolve
// with a falsy result in the driver panel.
async function openDataFolder(shell,folder) {
  const error=await shell.openPath(folder);
  if (error) throw Error(error);
  return true;
}
module.exports={createStorage,configureWindowsStorage,openDataFolder};

