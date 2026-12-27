import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {X509Certificate} from 'node:crypto'
import {certificate,sessions,password,panelHostname,panelOrigin,trustedPair} from './settings.mjs'
import https from 'node:https'
import {once} from 'node:events'
import os from 'node:os'
import {join} from 'node:path'

const first={user:'admin',password:'admin'}
for(const setup of [true,'legacy-private-code']){
 const auth=sessions({user:'admin',setup})
 assert.ok((await auth.login({...first,password:'wrong'})).error)
 assert.ok((await auth.login({...first,user:'wrong'})).error)
 const {session}=await auth.login(first)
 assert.ok(auth.accepted(session))
 auth.logout(session)
 assert.ok(!auth.accepted(session))
}
const updated=sessions({user:'operator',...await password('second-test-password')})
assert.ok((await updated.login(first)).error)
assert.ok((await updated.login({user:'operator',password:'admin'})).error)
assert.ok((await updated.login({user:'operator',password:'second-test-password'})).session)
const tls=certificate('192.0.2.31')
const cert=new X509Certificate(tls.cert)
assert.equal(cert.checkIP(tls.ip),tls.ip)
assert.ok(!cert.checkIP('192.0.2.32'))
console.log('Default login, password changes, session revocation and IP certificate passed')
const socketPath=process.platform==='win32'?String.raw`\\.\pipe\hades-test-`+process.pid:join(os.tmpdir(),'hades-test-'+process.pid+'.sock')
const server=https.createServer(tls,(_,res)=>res.end('ok'))
server.listen(socketPath)
try{
 await once(server,'listening')
 const req=https.get({socketPath,ca:tls.cert,hostname:tls.ip,agent:false,checkServerIdentity:(_,peer)=>peer.fingerprint256===cert.fingerprint256?undefined:Error('Fingerprint mismatch')})
 const [res]=await once(req,'response')
 assert.equal(res.statusCode,200)
 res.resume()
 await once(res,'end')
 console.log('Local HTTPS handshake passed')
}finally{server.close()}

assert.equal(panelOrigin({domain:'panel.example.org',port:9443}),'https://panel.example.org:9443')
assert.equal(panelOrigin({ip:'192.0.2.1',port:8787}),'https://192.0.2.1:8787')
const work=fs.mkdtempSync(join(os.tmpdir(),'hades-domain-'))
try{
 const file=join(work,'key.pem')
 fs.writeFileSync(file,tls.key,{mode:0o600})
 const chain=execFileSync('openssl',['req','-new','-x509','-key',file,'-days','1','-subj','/CN=panel.example.org','-addext','subjectAltName=DNS:panel.example.org'],{encoding:'utf8'})
 assert.equal(trustedPair('panel.example.org',tls.key,chain).cert,chain)
 assert.throws(()=>trustedPair('other.example.org',tls.key,chain))
 assert.throws(()=>trustedPair('panel.example.org',certificate('192.0.2.3').key,chain))
}finally{fs.rmSync(work,{recursive:true,force:true})}
console.log('Domain TLS key matching, wrong host rejection and HTTPS origin passed')

assert.equal(panelHostname('v2-v.kravio.ir'),'v2-v.kravio.ir')
assert.equal(panelHostname(' https://V2-V.kravio.ir:8787/ '),'v2-v.kravio.ir')
assert.throws(()=>panelHostname('https://user@example.com/path'))
