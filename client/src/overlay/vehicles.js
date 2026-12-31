'use strict';
// Redux keys are persistent. Neither the menu position nor a guest slot
// identifies a custom vehicle. Reserved entries have no selectable adapter.
(function(root){
  // Fictional GT tune. Metres, kg, engine RPM, torque in Nm, speed in
  // cabinet travel per field. The rig and the wheel contacts share pivots.
  const compact=Object.freeze({
    bounds:Object.freeze([-.84,.84,.13,1.4,-1.64,1.63]),
    mass:960,inertia:Object.freeze([1.31,1.56,.40]),
    axle:1.018,halfTrack:.731,radius:.263,tread:.23,
    springs:Object.freeze([37500,35000]),dampers:Object.freeze([360,340]),
    driveScale:2.65,grip:.085,automatic:1.34,manual:1.38,finalDrive:3,
    ratios:Object.freeze([2.52,1.34,.925,.785]),
    idle:1100,powerPeak:6350,torquePeak:5700,shift:6660,redline:7200,cutoff:7500,
    torque:Object.freeze([[0,165],[1800,252],[3700,340],[5200,363],[6400,333],[7200,275],[7500,0]].map(Object.freeze))
  });
  const expansion=Object.freeze([
    {id:'mini-cooper-s-gt',name:'Mini Cooper S GT',slot:4,asset:'mini-cooper-s-gt.glb',physics:compact},
    {id:'skyline-r33-gt-r-lm',name:'Nissan Skyline GT-R LM'},
    {id:'lotus-elise-gt1',name:'Lotus Elise GT1'},
    {id:'bmw-m3-e36-gt2',name:'BMW M3 E36 GT2'}
  ].map(Object.freeze));
  function resolve(key){
    return expansion.find(v=>v.id===key || v.name===key)??null;
  }
  const catalog=Object.freeze({expansion,resolve});
  if(typeof module==='object')module.exports=catalog;
  else root.ReduxVehicles=catalog;
})(globalThis);
