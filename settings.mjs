import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs'
import {randomBytes,timingSafeEqual,scrypt,X509Certificate} from 'node:crypto'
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
export function sessions(config,persist=save){
  const tokens=new Map()
  let running=false, failures=0, windowStart=0
  function accepted(key){
    const t=tokens.get(key)
    if(!t||Date.now()>=t){tokens.delete(key);return false}
    return true
  }
  async function login(p){
    const bad={error:'Invalid username, password or setup code'}
    if(Date.now()-windowStart>60000){failures=0;windowStart=Date.now()}
    if(running||failures>=30)return {error:'Login busy. Try again shortly.'}
    failures++
    if(p.user!==config.user||typeof p.password!=='string'||p.password.length>128)return bad
    running=true
    try{
      if(config.setup){
        if(p.password!=='admin'||typeof p.code!=='string'||!/^[a-f0-9]{48}$/.test(p.code)||
           !timingSafeEqual(Buffer.from(p.code),Buffer.from(config.setup)))return bad
        if(p.next!==undefined&&p.next!==''){
        if(typeof p.next!=='string'||p.next.trim().length<8||p.next.length>128)return {error:'Choose a new password of 8 to 128 characters.'}
        const next={...config,...await password(p.next)}
        persist(next,config)
        Object.assign(config,next)
        tokens.clear()
        }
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
async function cli([op,arg,port]){
  const old=fs.existsSync(path)?loadSettings():null
  if(op==='init'&&old)throw Error('Already configured')
  if(!old&&op!=='init')throw Error('Run the panel upgrade first')
  const c=old?{...old}:{user:'admin',setup:random()}
  if(op==='info'){
    console.log('Panel URL       https://'+c.ip+':'+c.port+'/')
    console.log('Panel TCP port  '+c.port+' (allow in VPS and provider firewall)')
    console.log('Admin username  '+c.user)
    console.log(c.setup?'Initial password: admin | use sudo hades panel, option 4 for setup code':'Password        custom (reset via sudo hades panel)')
    console.log('TLS SHA-256     '+new X509Certificate(c.cert).fingerprint256)
    console.log('Compare the browser certificate fingerprint before entering credentials.')
    return
  }
  if(op==='code'){
    if(!process.stdout.isTTY)throw Error('Private terminal required')
    console.log(c.setup?'Default login code: '+c.setup:'Setup complete. Use option 2 to reset your password.')
    return
  }
  if(op==='init'||op==='ip')Object.assign(c,certificate(arg))
  if(op==='init'||op==='port'){
    const n=Number(op==='port'?arg:port)
    if(!Number.isInteger(n)||n<1024||n>65535)throw Error('Choose a TCP port from 1024 to 65535')
    if(n===old?.port)throw Error('Already using this port')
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
  save(c,old)
}
if(process.argv[1]===import.meta.filename)cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1})
