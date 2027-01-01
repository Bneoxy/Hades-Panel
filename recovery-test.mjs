import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {X509Certificate} from 'node:crypto'
import {config,reconciledDns} from './instances.mjs'
import {edgeHost,edgePort,edgeTls,subscriptionOrigin,edgeAllowed} from './subscription-edge.mjs'
import {clientBundle} from './certificates.mjs'
import {managedProfile,endpointHost} from './subscriptions.mjs'

const x={slot:8,port:5050,proto:'tcp',binding:'all',tuning:'nyr',dns:'vps:9.9.9.9,149.112.112.112',ipv6:'2001:db8::1'}
const drift=config({...x,dns:'1.1.1.1,1.0.0.1'})
assert.equal(reconciledDns(drift,x),'1.1.1.1,1.0.0.1')
assert.equal(reconciledDns(config(x),x),x.dns)
assert.equal(reconciledDns(drift+'script-security 3\n',x),null)
assert.equal(reconciledDns(drift.replace('1.1.1.1','not-a-resolver'),x),null)
assert.equal(reconciledDns(drift.replace('port 5050','port 5051'),x),null)
assert.equal(endpointHost('198.51.100.11'),'198.51.100.11')
assert.match(managedProfile('proto tcp\nremote vpn.example.org 5050\n','tcp',5050,'198.51.100.11'),/remote 198\.51\.100\.11 5050/)
const rows=[{enabled:1,tunnel:'edge.example.org'},{enabled:1,tunnel:'edge.example.org'}]
const settings={ip:'192.0.2.1',domain:'panel.example.org',port:8787}
assert.equal(edgeHost(rows,'',settings),'edge.example.org')
assert.equal(edgeHost([],'remote 198.51.100.2 5050\n',settings),'198.51.100.2')
assert.throws(()=>edgeHost([],'remote 192.0.2.1 5050\n',settings))
assert.throws(()=>edgeHost([...rows,{enabled:1,tunnel:'other.example.org'}],'',settings))
assert.equal(edgeHost(rows,'',settings,'sub.example.org'),'sub.example.org')
assert.throws(()=>edgePort('8788.5'))
assert.throws(()=>edgePort('80'))
assert.equal(subscriptionOrigin({host:'edge.example.org',publicPort:8788}),'https://edge.example.org:8788')
const token='sub:'+'a'.repeat(64)
for(const action of ['login','logout','delete','port','link','exportSubs'])assert.equal(edgeAllowed(token,{action}),false)
assert.equal(edgeAllowed('admin-session',{action:'list'}),false)
assert.equal(edgeAllowed(token,{action:'profile'}),true)
assert.equal(edgeAllowed(token,{action:'list'}),true)
console.log('DNS conflict repair, endpoint discovery and subscriber-only permissions passed')

const dir=fs.mkdtempSync(join(tmpdir(),'hades-recovery-'))
try{
 const pki=join(dir,'easy-rsa','pki'), ca=join(dir,'ca.crt')
 for(const d of ['issued','private','inline/private','reqs','newcerts'])fs.mkdirSync(join(pki,d),{recursive:true})
 const key=join(pki,'private','ca.key')
 fs.writeFileSync(join(pki,'index.txt'),'')
 fs.writeFileSync(join(pki,'serial'),'1000\n')
 fs.writeFileSync(join(pki,'crlnumber'),'1000\n')
 const configFile=join(dir,'openssl.cnf')
 fs.writeFileSync(configFile,`[ca]
default_ca=CA_default
[CA_default]
database=${pki}/index.txt
new_certs_dir=${pki}/newcerts
serial=${pki}/serial
crlnumber=${pki}/crlnumber
certificate=${ca}
private_key=${key}
default_md=sha256
default_days=365
default_crl_days=30
policy=policy
[policy]
commonName=supplied
[client]
basicConstraints=CA:FALSE
extendedKeyUsage=clientAuth
[server]
basicConstraints=CA:FALSE
extendedKeyUsage=serverAuth
subjectAltName=DNS:edge.example.org
`)
 const openssl=(...args)=>execFileSync('openssl',args,{stdio:'ignore'})
 openssl('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout',key,'-out',ca,'-subj','/CN=Fixture CA','-days','365','-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign')
 fs.copyFileSync(ca,join(pki,'ca.crt'))
 function issue(id,server=false){
  const destKey=server?join(dir,'server.key'):join(pki,'private',id+'.key')
  const destCert=server?join(dir,'server.crt'):join(pki,'issued',id+'.crt')
  const req=join(pki,'reqs',id+'.req')
  openssl('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout',destKey,'-out',req,'-subj','/CN='+id)
  openssl('ca','-batch','-config',configFile,'-extensions',server?'server':'client','-in',req,'-out',destCert)
 }
 issue('server',true)
 openssl('ca','-config',configFile,'-gencrl','-out',join(dir,'crl.pem'))
 const tc='-----BEGIN OpenVPN Static key V1-----\n'+'a'.repeat(512)+'\n-----END OpenVPN Static key V1-----\n'
 fs.writeFileSync(join(dir,'tc.key'),tc)
 const id='h'+'1'.repeat(24), missing='h'+'2'.repeat(24), revoked='h'+'3'.repeat(24)
 issue(id)
 const first=clientBundle(dir,id,assert.fail)
 assert.ok(first.repaired)
 assert.match(first.inline,/<tls-crypt>/)
 assert.match(first.inline,/<key>/)
 assert.equal(clientBundle(dir,id,assert.fail).repaired,false)
 const caBefore=fs.readFileSync(ca,'utf8')
 let issued=0
 const generated=clientBundle(dir,missing,id=>{issued++;issue(id)})
 assert.ok(generated.repaired)
 assert.equal(issued,1)
 assert.equal(clientBundle(dir,missing,assert.fail).repaired,false)
 assert.equal(fs.readFileSync(ca,'utf8'),caBefore)
 fs.rmSync(join(pki,'private',missing+'.key'))
 assert.throws(()=>clientBundle(dir,missing,assert.fail),/Incomplete client PKI/)
 issue(revoked)
 openssl('ca','-config',configFile,'-revoke',join(pki,'issued',revoked+'.crt'))
 openssl('ca','-config',configFile,'-gencrl','-out',join(dir,'crl.pem'))
 assert.throws(()=>clientBundle(dir,revoked,assert.fail),/mismatch|Command failed/)
 const pair={...settings,subscription:{host:'edge.example.org',publicPort:8788,localPort:8788},
  key:fs.readFileSync(join(dir,'server.key'),'utf8'),cert:fs.readFileSync(join(dir,'server.crt'),'utf8')}
 assert.equal(edgeTls(pair,assert.fail,()=>{}).port,8788)
 const priorTrust=process.env.SSL_CERT_FILE
 try{
  process.env.SSL_CERT_FILE=ca
  assert.equal(edgeTls(pair,assert.fail).port,8788)
 }finally{
  if(priorTrust===undefined)delete process.env.SSL_CERT_FILE
  else process.env.SSL_CERT_FILE=priorTrust
 }
 assert.throws(()=>edgeTls({...pair,subscription:{...pair.subscription,host:'wrong.example.org'}},assert.fail,()=>{}))
 assert.throws(()=>edgeTls({...pair,key:fs.readFileSync(key,'utf8')},assert.fail,()=>{}))
 assert.throws(()=>edgeTls({...pair,subscription:{...pair.subscription,localPort:8787}},assert.fail,()=>{}))
 // Test CA mismatch: no automatic rotation or duplicate issue attempts.
 fs.copyFileSync(join(dir,'server.crt'),join(pki,'ca.crt'))
 assert.throws(()=>clientBundle(dir,'h'+'4'.repeat(24),assert.fail),/CA mismatch/)
 console.log('Real OpenSSL client signing, bundle recovery, CA preservation, revoked/partial rejection and TLS-name checks passed')
}finally{fs.rmSync(dir,{recursive:true,force:true})}
