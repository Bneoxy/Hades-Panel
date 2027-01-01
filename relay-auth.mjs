import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHmac,randomBytes,timingSafeEqual,X509Certificate,createPrivateKey} from 'node:crypto'
import {join} from 'node:path'
import {endpointHost} from './subscriptions.mjs'

export const relayPort=18787
export const relayName='hades-relay.internal'
export const relayFingerprint=cert=>new X509Certificate(cert).fingerprint256.replaceAll(':','').toLowerCase()
const mac=(key,value)=>createHmac('sha256',key).update(value).digest('hex')
const equal=(a,b)=>typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))
export const relayKey=token=>mac(token,'hades-subscription-relay/v1')
export function relayPayload(p){
 return ['hades-relay-v1',p.action,p.control,p.host,p.port,p.fingerprint,p.nonce,p.time].join('\n')
}
export const relaySign=(key,p)=>mac(Buffer.from(key,'hex'),relayPayload(p))
export function relayClients(){
 // Only root reads BackPack tokens; never pass them to the web process or logs.
 try{
  return JSON.parse(execFileSync('python3',['/opt/hades/relay-manager.py','clients'],{encoding:'utf8',timeout:5000,maxBuffer:65536,stdio:['ignore','pipe','ignore']}))
 }catch{return null}
}
export function localRelayTls(home){
 const dir=join(home,'relay-tls')
 fs.mkdirSync(dir,{mode:0o700,recursive:true})
 fs.chmodSync(dir,0o700)
 const keyPath=join(dir,'key.pem'),certPath=join(dir,'cert.pem')
 const read=()=>{
  const key=fs.readFileSync(keyPath,'utf8'),cert=fs.readFileSync(certPath,'utf8'),leaf=new X509Certificate(cert)
  if(!leaf.checkHost(relayName,{subject:'never'})||!leaf.checkPrivateKey(createPrivateKey(key))||Date.parse(leaf.validTo)<Date.now()+86400000)throw Error('Relay TLS needs renewal')
  return {key,cert,port:relayPort}
 }
 try{return read()}catch{}
 const tmp=fs.mkdtempSync(join(dir,'new-'))
 try{
  execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-days','825','-subj','/CN='+relayName,'-addext','subjectAltName=DNS:'+relayName,'-addext','basicConstraints=critical,CA:FALSE','-keyout',join(tmp,'key.pem'),'-out',join(tmp,'cert.pem')],{timeout:10000,stdio:'ignore'})
  fs.chmodSync(join(tmp,'key.pem'),0o600)
  fs.renameSync(join(tmp,'key.pem'),keyPath)
  fs.renameSync(join(tmp,'cert.pem'),certPath)
  return read()
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
export function relayControl({cert,clients=relayClients,clock=()=>Math.floor(Date.now()/1000),persist=()=>{}}){
 const fingerprint=relayFingerprint(cert),seen=new Map()
 let lease=null
 const state=()=>lease&&lease.until>clock()?lease:null
 return {state,handle(p){
  const n=clock()
  for(const [nonce,expiry] of seen)if(expiry<n)seen.delete(nonce)
  let host=''
  try{host=endpointHost(p?.host)}catch{}
  if(!p||!['probe','activate'].includes(p.action)||!Number.isInteger(p.control)||p.control<1||p.control>65535||
     !Number.isInteger(p.port)||p.port<1024||p.port>65535||!host||host!==p.host||
     p.fingerprint!==fingerprint||!(/^[a-f0-9]{64}$/.test(p.nonce||''))||!Number.isInteger(p.time)||Math.abs(n-p.time)>90||
     seen.has(p.nonce)||seen.size>=512)return {error:'Relay request rejected'}
  const candidates=(clients()||[]).filter(c=>c.active!==false&&c.control===p.control&&equal(p.mac,relaySign(c.key,p)))
  if(candidates.length!==1)return {error:'Relay authentication failed'}
  const c=candidates[0]
  seen.set(p.nonce,n+180)
  if(p.action==='activate'){
   // Prevent two different tunnels from silently replacing a live public origin.
   if(state()&&(lease.control!==p.control||lease.host!==p.host||lease.port!==p.port))return {error:'Relay already active'}
   const next={host:p.host,port:p.port,control:p.control,until:n+180}
   persist(next)
   lease=next
  }
  return {ok:true,mac:mac(Buffer.from(c.key,'hex'),'response\n'+relayPayload(p))}
 }}
}
