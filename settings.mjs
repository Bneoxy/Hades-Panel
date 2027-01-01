import {relayPort} from './relay-auth.mjs'
import {domainName} from './subscriptions.mjs'
import {edgeHost,edgePort,edgeTls,subscriptionOrigin} from './subscription-edge.mjs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs'
import {randomBytes,timingSafeEqual,scrypt,createPrivateKey,X509Certificate} from 'node:crypto'
import {promisify} from 'node:util'
import {execFileSync} from 'node:child_process'
import {isIPv4} from 'node:net'
import {DatabaseSync} from 'node:sqlite'

const path='/var/lib/hades/web.json'
const random=()=>randomBytes(24).toString('hex')
const derive=(text,salt)=>promisify(scrypt)(text,salt,32,{N:65536,r:8,p:1,maxmem:96*1024*1024})
export const loadSettings=()=>JSON.parse(fs.readFileSync(path,'utf8'))
function save(config,previous){
  if(previous && JSON.stringify(loadSettings())!==JSON.stringify(previous))throw Error('Settings changed. Retry.')
  const temp=path+'.'+random()
  fs.writeFileSync(temp,JSON.stringify(config),{flag:'wx',mode:0o600})
  fs.renameSync(temp,path)
}
export async function password(text){
  if(typeof text!=='string'||text.trim().length<8||text.length>128)
    throw Error('Use 8 to 128 characters.')
  const salt=random()
  return {salt,hash:(await derive(text,salt)).toString('hex'),setup:null}
}
export function sessions(config){
  const tokens=new Map()
  let running=false, failures=0, windowStart=0
  function accepted(key){
    const t=tokens.get(key)
    if(!t||Date.now()>=t){tokens.delete(key);return false}
    return true
  }
  async function login(p){
    const bad={error:'Invalid username or password'}
    if(Date.now()-windowStart>60000){failures=0;windowStart=Date.now()}
    if(running||failures>=30)return {error:'Login busy. Try again shortly.'}
    failures++
    if(p.user!==config.user||typeof p.password!=='string'||p.password.length>128)return bad
    running=true
    try{
      if(config.setup){
        if(p.password!=='admin')return bad
      }else if(!timingSafeEqual(await derive(p.password,config.salt),Buffer.from(config.hash,'hex')))return bad
      failures=0
      for(const key of tokens.keys())accepted(key)
      if(tokens.size>=100)tokens.delete(tokens.keys().next().value)
      const session=random()
      tokens.set(session,Date.now()+8*3600000)
      return {session}
    }finally{running=false}
  }
  return {login,accepted,logout:key=>tokens.delete(key)}
}
export function certificate(ip){
  if(!isIPv4(ip))throw Error('Expected IPv4')
  const key=execFileSync('openssl',['genpkey','-algorithm','EC','-pkeyopt','ec_paramgen_curve:prime256v1'],{encoding:'utf8'})
  const folder=fs.mkdtempSync(join(tmpdir(),'hades-tls-'))
  const file=join(folder,'key.pem')
  try{
  fs.writeFileSync(file,key,{mode:0o600})
  const cert=execFileSync('openssl',['req','-new','-x509','-key',file,'-days','365','-subj','/CN='+ip,'-addext','subjectAltName=IP:'+ip,'-addext','basicConstraints=critical,CA:FALSE'],{encoding:'utf8'})
  return {key,cert,ip}
  }finally{fs.rmSync(file,{force:true});fs.rmdirSync(folder)}
}
export function panelHostname(value){
  const host=domainName(value.trim().replace(/^https?:\/\//i,'').replace(/(?::[0-9]{1,5})?\/?$/,''))
  if(!host||host.length>240)throw Error('Enter a valid panel hostname')
  return host
}
export function panelOrigin(c){
  return 'https://'+(c.domain||c.ip)+':'+c.port
}
export function trustedPair(domain,key,cert){
  const leaf=new X509Certificate(cert)
  if(!leaf.checkHost(domain)||!leaf.checkPrivateKey(createPrivateKey(key))||
    Date.parse(leaf.validFrom)>Date.now()||Date.parse(leaf.validTo)<=Date.now())throw Error('Certificate mismatch or expired')
  return {domain,key,cert}
}
async function cli([op,arg,port,localPort]){
  const old=fs.existsSync(path)?loadSettings():null
  if(op==='init'&&old)throw Error('Already configured')
  if(!old&&op!=='init')throw Error('Run the panel upgrade first')
  const c=old?{...old}:{user:'admin',setup:true}
  if(op==='subscription'){
    if(arg==='off'){
      delete c.subscription
      save(c,old)
      return
    }
    const db=new DatabaseSync('/var/lib/hades/db',{readOnly:true})
    let rows
    try{
      rows=db.prepare("SELECT instances.*,coalesce(inbound_domains.host,'') AS tunnel FROM instances LEFT JOIN inbound_domains USING(slot)").all()
    }finally{db.close()}
    const host=edgeHost(rows,fs.readFileSync('/etc/openvpn/server/client-common.txt','utf8'),c,port||'auto')
    const external=edgePort(arg),local=edgePort(localPort||arg)
    if(local===relayPort||local===c.port||rows.some(x=>x.port===local&&x.proto==='tcp'))throw Error('Local subscription port conflicts with a panel or VPN listener')
    if(local!==old.subscription?.localPort&&execFileSync('ss',['-Hlnt','sport = :'+local],{encoding:'utf8'}).trim())throw Error('Local TCP port already in use')
    c.subscription={host,publicPort:external,localPort:local}
    edgeTls(c)
    save(c,old)
    console.log('Customer URL: '+subscriptionOrigin(c.subscription)+'/')
    console.log('On the tunnel server, forward TCP '+external+' -> 127.0.0.1:'+local+' on this VPS.')
    console.log('Confirm public HTTPS access before sharing links.')
    return
  }
  if(op==='subscription-status'){
    if(!c.subscription){
      try{
        const r=JSON.parse(fs.readFileSync('/var/lib/hades/relay-status.json','utf8'))
        if(r.until>Math.floor(Date.now()/1000)){
          console.log('Automatic subscription URL: https://'+r.host+':'+r.port+'/')
          console.log('BackPack relay verified recently. Test from a customer network.')
          return
        }
      }catch{}
      console.log('Automatic relay waiting for an authenticated Iran relay (local TCP '+relayPort+').')
      const db=new DatabaseSync('/var/lib/hades/db',{readOnly:true})
      try{
        const rows=db.prepare("SELECT instances.*,coalesce(inbound_domains.host,'') AS tunnel FROM instances LEFT JOIN inbound_domains USING(slot)").all()
        console.log('Detected tunnel host: '+edgeHost(rows,fs.readFileSync('/etc/openvpn/server/client-common.txt','utf8'),c))
      }catch(err){console.log(err.message)}finally{db.close()}
      console.log('No active automatic relay or manual subscription endpoint.')
      return
    }
    console.log('Customer URL: '+subscriptionOrigin(c.subscription)+'/')
    console.log('Forward TCP '+c.subscription.publicPort+' -> 127.0.0.1:'+c.subscription.localPort)
    edgeTls(c)
    console.log('Local certificate matches. Verify the public tunnel /health URL from outside.')
    return
  }
  if(op==='validate-domain'||op==='domain'||op==='renew'){
    if(op==='renew'&&(!c.domain||arg!=='/etc/letsencrypt/live/hades-'+c.domain))return
    const host=panelHostname(op==='renew'?c.domain:arg)
    if(op==='validate-domain'){console.log(host);return}
    const dir='/etc/letsencrypt/live/hades-'+host+'/'
    const pair=trustedPair(host,fs.readFileSync(dir+'privkey.pem','utf8'),fs.readFileSync(dir+'fullchain.pem','utf8'))
    const next={...c,...pair}
    if(op!=='renew'&&c.subscription)edgeTls(next)
    save(next,old)
    return
  }
  if(op==='remove-domain'){
    const next={...c,...certificate(c.ip),domain:null}
    if(c.subscription)edgeTls(next)
    save(next,old)
    return
  }
  if(op==='info'){
    console.log('Panel URL       '+panelOrigin(c)+'/')
    console.log('Panel TCP port  '+c.port+' (allow in VPS and provider firewall)')
    if(c.subscription)console.log('Subscription    '+subscriptionOrigin(c.subscription)+'/')
    console.log('Admin username  '+c.user)
    console.log(c.setup?'Password        admin (public default; change with sudo hades panel)':'Password        custom (reset via sudo hades panel)')
    console.log('Certificate     '+(c.domain?"Let's Encrypt":'Self-signed IP')+' / expires '+new X509Certificate(c.cert).validTo)
    console.log('TLS SHA-256     '+new X509Certificate(c.cert).fingerprint256)
    console.log('Compare the browser certificate fingerprint before entering credentials.')
    return
  }
  if(op==='init'||op==='ip')Object.assign(c,certificate(arg),{domain:null})
  if(op==='init'||op==='port'){
    const n=Number(op==='port'?arg:port)
    if(!Number.isInteger(n)||n<1024||n>65535)throw Error('Choose a TCP port from 1024 to 65535')
    if(n===old?.port)throw Error('Already using this port')
    if(n===relayPort||n===old?.subscription?.localPort)throw Error('Port reserved for subscriptions')
    if(fs.existsSync('/var/lib/hades/db')){
      const db=new DatabaseSync('/var/lib/hades/db',{readOnly:true})
      const conflict=db.prepare("SELECT slot FROM instances WHERE proto='tcp' AND port=?").get(n)
      db.close()
      if(conflict)throw Error('TCP port reserved by a VPN instance')
    }
    const busy=execFileSync('ss',['-Hlnt','sport = :'+n],{encoding:'utf8'}).trim()
    if(busy&&!(op==='init'&&n===8787&&busy.split('\n').length===1&&busy.includes('127.0.0.1:8787 ')))throw Error('Port in use')
    c.port=n
  }else if(op==='user'){
    if(!/^[A-Za-z0-9_.-]{1,48}$/.test(arg||''))throw Error('Use 1-48 letters, digits, dot, dash or underscore')
    c.user=arg
  }else if(op==='password')Object.assign(c,await password(fs.readFileSync(0,'utf8')))
  else if(op!=='ip')throw Error('Unknown option')
  if(c.subscription)edgeTls(c)
  save(c,old)
}
if(process.argv[1]===import.meta.filename)cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
