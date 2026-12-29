'use strict';
// Run on the relay host only. Never bundle the shared secret with Redux.
const crypto=require('node:crypto');
const fs=require('node:fs');
const config=fs.readFileSync(process.argv[2],'utf8');
const secret=/^static-auth-secret=([0-9a-f]{64})$/m.exec(config)?.[1];
if(!secret)throw Error('Expected a generated 32-byte hex secret');
const username=Math.floor(Date.now()/1000)+14400+':redux-'+crypto.randomBytes(8).toString('hex');
const password=crypto.createHmac('sha1',secret).update(username).digest('base64');
console.log('Username:',username,'\nPassword:',password);
