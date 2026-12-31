'use strict';
// A four-stroke inline four fires twice per revolution. Add intake and
// exhaust colour to the stereo monitor, upstream of the cabinet volume,
// limiter and mute. No second audio clock, sample files or writes to RAM.
(function(root){
  const radiansPerRPM=2*Math.PI/(30*44100);
  const pcm=x=>Math.max(-32768,Math.min(32767,Math.round(x)));
  root.createCompactAudio=function(){
    let phase=0, speed=0, level=0;
    return (heap,stereo,start,count)=>{
      const shell=root.ScudRedux, engine=root.ScudAP?.engine, ram=engine?.ram;
      if(root.ScudReduxCars?.vehicle?.id!=='mini-cooper-s-gt' ||
          shell?.phase!=='play' || shell.mode!=='local' || shell.demo ||
          shell.ghost?.active || shell.replays?.watching || !ram ||
          engine.memory?.buffer!==heap.buffer || ram+0x181348>heap.length ||
          heap[ram+0x104004]!==21 || heap[ram+0x181205]!==4){
        phase=speed=level=0;
        return;
      }
      const rpm=new DataView(heap.buffer,ram).getUint32(0x181344);
      const throttle=(heap[engine.input+5]||0)/255;
      const target=rpm>=500 && rpm<=9000 ? (135+490*throttle)*(.65+rpm/20000) : 0;
      if(!speed && target) speed=rpm;
      if(!target && !level)return;
      // Follow shifts without phase resets. Mix in mono so the cabinet's
      // stereo positioning of other cars and roadside sounds is preserved.
      const mask=stereo.length/2-1;
      for(let i=0;i<count;i++){
        if(target)speed+=(rpm-speed)*.0018;
        level+=(target-level)*.002;
        phase+=radiansPerRPM*speed;
        if(phase>=2*Math.PI)phase-=2*Math.PI;
        const note=level*(Math.sin(phase)+.37*Math.sin(phase*2+.4)+
          .24*Math.sin(phase*3)+.13*Math.sin(phase*5+1.1));
        const index=((start+i)&mask)*2;
        stereo[index]=pcm(stereo[index]+note);
        stereo[index+1]=pcm(stereo[index+1]+note);
      }
      if(level<.01)level=0;
    };
  };
})(window);
