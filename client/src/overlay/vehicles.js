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
  // Only the Mini has a confirmed expansion race number. Model codes
  // distinguish repeated countries without inventing race numbers.
  const identities=new Map([
    ['Porsche 911 GT2',['GER','911']],['Ferrari F40',['ITA','F40']],
    ['Dodge Viper GTS-R',['USA','VPR']],['McLaren F1 GTR',['GBR','F1']],
    ['mini-cooper-s-gt',['GBR','96']],['skyline-r33-gt-r-lm',['JPN','R33']],
    ['lotus-elise-gt1',['GBR','GT1']],['bmw-m3-e36-gt2',['GER','M3']]
  ]);
  const flags={
    GBR:'<rect width="30" height="18" fill="#143477"/><path stroke="white" stroke-width="4" d="M0 0L30 18M0 18L30 0"/><path stroke="#d71939" stroke-width="1.6" d="M0 0L30 18M0 18L30 0"/><path stroke="white" stroke-width="6" d="M15 0V18M0 9H30"/><path stroke="#d71939" stroke-width="3.5" d="M15 0V18M0 9H30"/>',
    GER:'<path fill="#151515" d="M0 0H30V6H0Z"/><path fill="#d71927" d="M0 6H30V12H0Z"/><path fill="#ffcd00" d="M0 12H30V18H0Z"/>',
    ITA:'<path fill="#009246" d="M0 0H10V18H0Z"/><path fill="#ce2b37" d="M20 0H30V18H20Z"/>',
    JPN:'<circle cx="15" cy="9" r="5.5" fill="#bc002d"/>',
    USA:'<path stroke="#b22234" stroke-width="1.38" d="M0 .7H30M0 3.46H30M0 6.23H30M0 9H30M0 11.77H30M0 14.54H30M0 17.3H30"/><path fill="#314277" d="M0 0H13V9.7H0Z"/><path stroke="white" stroke-dasharray="1 1" d="M1 2H12M2 4H12M1 6H12M2 8H12"/>'
  };
  function recordName(race){
    return (resolve(race.vehicleId)||resolve(race.car))?.name || race.car;
  }
  function badge(race){
    const id=resolve(race.vehicleId)?.id || resolve(race.car)?.id || race.car;
    const pair=identities.get(id);
    if(!pair)return '';
    const [country,code]=pair;
    const mini=id==='mini-cooper-s-gt';
    // All markup comes from the fixed catalog. Never interpolate profile text.
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 62 20" role="img" aria-label="${country} ${code}" style="stroke:none;stroke-linecap:butt;width:3.72em;height:1.2em;vertical-align:middle;margin-right:.38em;flex:none"><rect width="62" height="20" fill="${mini?'#fff8e9':'#11274a'}"/><g transform="translate(1 1)"><rect width="30" height="18" fill="white"/>${flags[country]}</g><text x="46" y="15" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="${code.length===2?15:12}" fill="${mini?'#b60c24':'white'}">${code}</text></svg>`;
  }
  // Body, roof/bonnet stripes and optional spoke tint. Null retains
  // the embedded gold finish. P1 always uses the untouched asset.
  const factoryMini=Object.freeze([
    [0x165b33,0xf3efe2,null], [0xd92128,0xffffff,0xd2d6db],
    [0x174bc1,0xffffff,null], [0xffce16,0x18191d,0x52565e],
    [0xf5f0dc,0x165b33,null], [0x7136a5,0xffffff,0xd2d6db],
    [0xf46b16,0x18191d,0x52565e], [0x20232b,0xd92128,null]
  ].map(Object.freeze));
  function miniPaintIndex(race){
    const n=race?.playerNumber;
    return race?.customPaint===0 && Number.isInteger(n) && n>=1 && n<=8?n-1:0;
  }
  const catalog=Object.freeze({expansion,resolve,badge,recordName,factoryMini,miniPaintIndex});
  if(typeof module==='object')module.exports=catalog;
  else root.ReduxVehicles=catalog;
})(globalThis);
