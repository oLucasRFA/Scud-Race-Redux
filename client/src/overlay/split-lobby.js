'use strict';
// A seat belongs to its input device until it leaves. Layout order never
// changes the seat number, cabinet ID or profile that receives results.
(function(root) {
  function layouts(count, displays=1) {
    const options=[];
    const add=(name,areas)=>options.push({name,areas});
    if (count===2) {
      add('Vertical','"p0 p1"');
      add('Horizontal','"p0" "p1"');
    } else if (count===3) {
      for (let i=0;i<3;i++) {
        const [a,b]=[0,1,2].filter(n=>n!==i);
        add('P'+(i+1)+' • Large','"p'+i+' p'+a+'" "p'+i+' p'+b+'"');
      }
      add('Grid + spectator','"p0 p1" "p2 tv"');
    } else if (count===4) add('Four equal views','"p0 p1" "p2 p3"');
    if (options.length && displays>=count) options.push({name:'One monitor per driver',multi:true});
    return options;
  }
  const cycle=(i,d,n)=>(i+d+n)%n;
  function lobby(profiles,active) {
    const seats=[];
    let stage='layout', index=0, displays=1;
    function reset() {
      stage='layout';
      for (const s of seats) Object.assign(s,{view:'profile',row:0,ready:false});
    }
    function join(device,kind) {
      if(stage!=='layout'||seats.length>=4||seats.some(s=>s.device===device)) return false;
      const profile=[profiles.find(p=>p.id===active),...profiles].find(p=>p&&!seats.some(s=>s.profile===p.id));
      seats.push({device,kind,profile:profile?.id??null,view:'profile',row:0,ready:false,paint:true,car:0,guest:[]});
      index=0;
      return true;
    }
    function leave(device) {
      const i=seats.findIndex(s=>s.device===device);
      if(i<0 || stage==='race') return;
      seats.splice(i,1);
      index=0;
      reset();
    }
    function choices(s) {
      return [...profiles.filter(p=>!seats.some(t=>t!==s&&t.profile===p.id)),{id:null,name:'Guest '+(seats.indexOf(s)+1)}];
    }
    function moveProfile(s,d) {
      if(stage!=='drivers'||s.view!=='profile') return;
      const list=choices(s);
      s.profile=list[cycle(list.findIndex(p=>p.id===s.profile),d,list.length)].id;
    }
    function ready(s) {
      if(stage!=='drivers'||s.view!=='options'||!seats.includes(s)) return false;
      s.ready=!s.ready;
      if(!seats.every(t=>t.ready)) return false;
      stage='race';
      return true;
    }
    const options=()=>layouts(seats.length,displays);
    const layout=()=>options()[index];
    return {seats,reset,join,leave,choices,moveProfile,ready,options,layout,
      get stage(){return stage;},
      setDisplays(count){displays=count;if(!layout()) index=0;},
      move(d){if(stage==='layout'&&layout()) index=cycle(index,d,options().length);},
      confirm(){if(stage!=='layout'||!layout()) return false;stage='drivers';return true;}
    };
  }
  const api={lobby,layouts,cycle};
  if(typeof module!=='undefined') module.exports=api;
  else root.ScudSplit=api;
})(globalThis);
