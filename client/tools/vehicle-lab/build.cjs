'use strict';
// Build a self-contained inspection page. No runtime dependency in Redux.
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(process.argv[2],name),'utf8');
if(JSON.parse(read('package.json')).version!=='0.180.0')throw Error('Expected three@0.180.0');
const modules={
  core:read('build/three.core.min.js'),
  three:read('build/three.module.min.js').replaceAll('./three.core.min.js','core'),
  geometry:read('examples/jsm/utils/BufferGeometryUtils.js'),
  loader:read('examples/jsm/loaders/GLTFLoader.js').replace('../utils/BufferGeometryUtils.js','geometry'),
  orbit:read('examples/jsm/controls/OrbitControls.js')
};
const imports={};
for(const [id,src] of Object.entries(modules))
  imports[id]='data:text/javascript;base64,'+Buffer.from(src).toString('base64');
const template=fs.readFileSync(path.join(__dirname,'lab.html'),'utf8');
fs.writeFileSync(process.argv[3],template.replace('FIXTURE_DATA',fs.readFileSync(process.argv[4]).toString('base64')).replace('<!-- dependencies -->',()=>
  '<!--'+read('LICENSE')+'-->\n<script type="importmap">'+JSON.stringify({imports})+'</script>'));
