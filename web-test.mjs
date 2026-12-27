import assert from 'node:assert/strict'
import {X509Certificate,randomBytes} from 'node:crypto'
import {certificate,sessions,password} from './settings.mjs'
import https from 'node:https'
import {once} from 'node:events'
import os from 'node:os'
import {join} from 'node:path'

const code=randomBytes(24).toString('hex')
const config={user:'admin',setup:code}
let saved
const auth=sessions(config,c=>{saved=c})
const first={user:'admin',password:'admin',code,next:'test1234'}
assert.ok((await auth.login({...first,code:''})).error)
assert.ok((await auth.login({...first,next:'admin'})).error)
assert.ok((await auth.login({...first,user:'someone'})).error)
const skipped=await auth.login({...first,next:''})
assert.ok(auth.accepted(skipped.session))
assert.equal(saved,undefined)
assert.ok((await auth.login({...first,next:undefined})).session)
assert.ok((await auth.login({...first,next:'',code:''})).error)
assert.ok((await auth.login({...first,next:'1234567'})).error)
const {session}=await auth.login(first)
assert.ok(!auth.accepted(skipped.session))
assert.ok(auth.accepted(session))
assert.equal(saved.setup,null)
assert.ok(!JSON.stringify(saved).includes(first.next))
assert.ok((await auth.login(first)).error)
auth.logout(session)
assert.ok(!auth.accepted(session))
const updated=sessions({...saved,user:'operator',...await password('second-test-password')})
assert.ok((await updated.login({user:'admin',password:first.next})).error)
assert.ok((await updated.login({user:'operator',password:'second-test-password'})).session)
const tls=certificate('192.0.2.31')
const cert=new X509Certificate(tls.cert)
assert.equal(cert.checkIP(tls.ip),tls.ip)
assert.ok(!cert.checkIP('192.0.2.32'))
console.log('First-login gate, password changes, session revocation and IP certificate passed')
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
