'use strict';
// The main window alone owns input, game state and IPC. Auxiliary windows
// are blank same-origin drawing surfaces, one per secondary display.
function installDisplays(win,screen,origin,shell) {
  const children=new Map();
  function list() {
    const current=screen.getDisplayMatching(win.getBounds());
    return [current,...screen.getAllDisplays().filter(d=>d.id!==current.id)]
      .slice(0,4).map((d,i)=>({id:d.id,name:d.label||'Display '+(i+1),bounds:d.bounds}));
  }
  function lookup(name) {
    return list().slice(1).find(d=>name==='redux-display-'+d.id);
  }
  win.webContents.setWindowOpenHandler(({url,frameName})=>{
    if(url==='about:blank') {
      const display=lookup(frameName);
      if(display&&!children.has(frameName)&&win.webContents.getURL().startsWith(origin+'/')) {
        return {action:'allow',overrideBrowserWindowOptions:{
          ...display.bounds,show:false,frame:false,focusable:false,resizable:false,
          backgroundColor:'#02091a',skipTaskbar:true,autoHideMenuBar:true,
          webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}
        }};
      }
    } else if(!url.startsWith(origin)&&/^https?:/.test(url)) shell.openExternal(url);
    return {action:'deny'};
  });
  win.webContents.on('did-create-window',(child,{frameName})=>{
    const display=lookup(frameName);
    if(!display||children.has(frameName)) return child.destroy();
    children.set(frameName,child);
    child.on('closed',()=>children.delete(frameName));
    child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    child.webContents.on('will-navigate',e=>e.preventDefault());
    child.setBounds(display.bounds);
    child.showInactive();
  });
  function close() {
    for(const child of children.values()) if(!child.isDestroyed()) child.destroy();
    children.clear();
  }
  function removed(_,display) {children.get('redux-display-'+display.id)?.destroy();}
  screen.on('display-removed',removed);
  win.webContents.on('did-start-navigation',(_e,_url,inPlace,main)=>{if(main&&!inPlace)close();});
  win.webContents.on('render-process-gone',close);
  win.on('closed',()=>{screen.removeListener('display-removed',removed);close();});
  return list;
}
module.exports={installDisplays};
