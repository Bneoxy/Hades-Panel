import fs from 'node:fs'
import {isIPv4} from 'node:net'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {X509Certificate,createPrivateKey} from 'node:crypto'
import {endpointHost} from './subscriptions.mjs'

export function edgeHost(instances,template,settings,override='auto'){
 if(override!=='auto'){
  const host=endpointHost(override)
  if(!host)throw Error('Enter a subscription hostname or IPv4 address')
  return host
 }
 const hosts=new Set(instances.filter(x=>x.enabled&&x.tunnel).map(x=>endpointHost(x.tunnel)))
 if(hosts.size===1)return [...hosts][0]
 if(hosts.size>1)throw Error('Multiple tunnel hosts. Specify a subscription hostname explicitly.')
 const remote=template.match(/^remote\s+(\S+)\s+\d+/m)?.[1]
 const host=remote?endpointHost(remote):''
 if(!host||host===settings.ip||host===settings.domain)throw Error('No distinct tunnel endpoint found. Specify its hostname or IPv4 address.')
 return host
}

export function subscriptionOrigin(edge){
 return 'https://'+edge.host+':'+edge.publicPort
}

export function edgePort(value){
 const n=Number(value)
 if(!/^\d+$/.test(String(value))||!Number.isInteger(n)||n<1024||n>65535)throw Error('Choose a TCP port from 1024 to 65535')
 return n
}

// The separate cert may be supplied by an operator (e.g. ACME DNS validation).
// Never send private profiles over HTTP or silently use a wrong-name certificate.
function verifyChain(host,cert){
 const dir=fs.mkdtempSync(join(tmpdir(),'hades-subscription-'))
 try{
  const path=join(dir,'chain.pem')
  fs.writeFileSync(path,cert,{mode:0o600})
  execFileSync('openssl',['verify','-purpose','sslserver',isIPv4(host)?'-verify_ip':'-verify_hostname',host,'-untrusted',path,path],{stdio:'ignore',timeout:5000})
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export function edgeTls(settings,read=p=>fs.readFileSync(p,'utf8'),verify=verifyChain){
 const edge=settings.subscription
 if(!edge)return null
 const host=endpointHost(edge.host)
 if(!host)throw Error('Invalid subscription hostname')
 const localPort=edgePort(edge.localPort),publicPort=edgePort(edge.publicPort)
 if(localPort===settings.port)throw Error('Subscription and panel ports conflict')
 const valid=(key,cert)=>{
  const leaf=new X509Certificate(cert)
  const match=isIPv4(host)?leaf.checkIP(host):leaf.checkHost(host,{subject:"never"})
  if(!match||!leaf.checkPrivateKey(createPrivateKey(key))||
    Date.parse(leaf.validFrom)>Date.now()||Date.parse(leaf.validTo)<=Date.now()||
    leaf.subject===leaf.issuer)throw Error('Subscription needs a valid browser-trusted certificate for '+host)
  verify(host,cert)
  return {key,cert,port:localPort,host,publicPort}
 }
 try{return valid(settings.key,settings.cert)}catch{}
 const dir='/etc/letsencrypt/live/hades-subscription-'+host+'/'
 try{return valid(read(dir+'privkey.pem'),read(dir+'fullchain.pem'))}
 catch{throw Error('Install a trusted TLS certificate for '+host+' at '+dir+' (privkey.pem and fullchain.pem), or use a matching panel certificate.')}
}

export function edgeAllowed(key,p){
 return typeof key==='string'&&/^sub:[a-f0-9]{64}$/.test(key)&&['list','profile'].includes(p?.action)
}
