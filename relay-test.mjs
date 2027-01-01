import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {relayControl,relayKey,relaySign,relayFingerprint,localRelayTls} from './relay-auth.mjs'
const tmp=fs.mkdtempSync(join(tmpdir(),'hades-relay-test-'))
try{
 const tls=localRelayTls(tmp)
 const key=relayKey('example-token-for-regression-test-only-0000')
 const python=execFileSync('python3',['-c',"import importlib.util; s=importlib.util.spec_from_file_location('r','relay-manager.py'); m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(m.key('example-token-for-regression-test-only-0000').hex())"],{encoding:'utf8'}).trim()
 assert.equal(python,key)
 const fp=relayFingerprint(tls.cert)
 assert.equal(localRelayTls(tmp).cert,tls.cert)
 let now=1000, written
 const r=relayControl({cert:tls.cert,clock:()=>now,clients:()=>[{control:10445,key}],persist:x=>written=x})
 const p={action:'probe',control:10445,host:'gateway.example.org',port:28001,fingerprint:fp,time:now,nonce:'a'.repeat(64)}
 p.mac=relaySign(key,p)
 assert.equal(r.handle(p).ok,true)
 assert.equal(r.state(),null)
 assert.ok(r.handle(p).error)
 const activation={...p,action:'activate',nonce:'b'.repeat(64)}
 activation.mac=relaySign(key,activation)
 assert.ok(r.handle({...activation,port:28002}).error)
 assert.ok(r.handle({...activation,fingerprint:'0'.repeat(64)}).error)
 assert.ok(r.handle({...activation,host:'bad;host'}).error)
 assert.equal(r.handle(activation).ok,true)
 assert.equal(r.state().port,28001)
 assert.equal(written.host,'gateway.example.org')
 const conflict={...activation,port:28002,nonce:'c'.repeat(64)}
 conflict.mac=relaySign(key,conflict)
 assert.ok(r.handle(conflict).error)
 now+=181
 assert.equal(r.state(),null)
 assert.ok(r.handle(activation).error)
 console.log('Relay certificate, cross-language key derivation, HMAC, replay, origin conflict and lease tests passed')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
