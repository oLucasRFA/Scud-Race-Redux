'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { unpack, filename, MAX_BYTES } = require('./overlay/replay-format');

function directory(app, env=process.env, executable=process.execPath) {
  // electron-builder's portable executable unpacks process.execPath in TEMP.
  const root=env.PORTABLE_EXECUTABLE_DIR || (app.isPackaged ? path.dirname(executable) : app.getPath('userData'));
  return path.join(root,'Scud Race Replays');
}
const valid=name=>typeof name==='string' && /^[^\\/:*?"<>|\x00-\x1f]{1,240}\.srr$/i.test(name);
async function request(folder,op,name,data) {
  await fs.mkdir(folder,{recursive:true});
  if (!(await fs.lstat(folder)).isDirectory()) throw Error('Invalid replay directory.');
  if (op==='list') {
    const files=(await fs.readdir(folder,{withFileTypes:true})).filter(f=>f.isFile() && valid(f.name)).map(f=>f.name);
    return {folder,files};
  }
  if (!valid(name)) throw Error('Invalid replay name.');
  const file=path.join(folder,name);
  if (op==='write') {
    if (typeof data!=='string'||data.length>MAX_BYTES) throw Error('Invalid replay.');
    const {record}=await unpack(data);
    if (name!==filename(record,data) && name!=='SRR-'+data.slice(5,37)+'.srr') throw Error('Invalid replay name.');
    const handle=await fs.open(file,'wx');
    try { await handle.writeFile(data); }
    catch (error) { await fs.unlink(file).catch(()=>{}); throw error; }
    finally { await handle.close(); }
    return true;
  }
  const stat=await fs.lstat(file);
  if (!stat.isFile() || stat.size>MAX_BYTES) throw Error('Not a replay file.');
  const text=await fs.readFile(file,'utf8');
  if (op==='read') return text;
  if (op==='rename') {
    const {record}=await unpack(text);
    if (name!=='SRR-'+text.slice(5,37)+'.srr' || data!==filename(record,text)) throw Error('Invalid migration.');
    // Exclusive creation works on portable drives without hard links.
    await request(folder,'write',data,text);
    await fs.unlink(file);
    return true;
  }
  if (op==='delete') {
    await unpack(text);
    await fs.unlink(file);
    return true;
  }
  throw Error('Unsupported replay action.');
}
module.exports={directory,request};
