'use strict';
// Redux keys are persistent. Neither the menu position nor a guest slot
// identifies a custom vehicle. Reserved entries have no selectable adapter.
(function(root){
  const expansion=Object.freeze([
    {id:'mini-cooper-s-gt',name:'Mini Cooper S GT',slot:4,asset:'mini-cooper-s-gt.glb'},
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
