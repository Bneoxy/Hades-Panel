import {hostMonitor,subscriptions,managedProfile,endpointHost,initInboundDomains} from './subscriptions.mjs'
import https from 'node:https'
import {loadSettings,sessions,panelOrigin} from './settings.mjs'
import {available,service,rebind,repairNyr,vpsDns,routes,reconciledDns} from './instances.mjs'
import {clientBundle} from './certificates.mjs'
import {edgeTls,edgeAllowed,subscriptionOrigin} from './subscription-edge.mjs'
import {relayPort,relayClients,localRelayTls,relayControl} from './relay-auth.mjs'
import fs from 'node:fs'
import net from 'node:net'
import http from 'node:http'
import {fork,execFileSync as run} from 'node:child_process'
import {randomBytes,createHash,X509Certificate} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
const token=()=>randomBytes(32).toString('hex'), hash=s=>createHash('sha256').update(s).digest('hex')
const read=p=>fs.readFileSync(p,'utf8')
const now=()=>Math.floor(Date.now()/1000)
export function reason(u,t=now()){
 if(!u||u.disabled)return 'Disabled'
 if(u.exp && t>=u.exp)return 'Expired'
 if(u.cap && u.up+u.down>=u.cap)return 'Data limit'
 if(u.hours && u.seconds>=3600*u.hours)return 'Time limit'
 return ''
}
export function delta(old,a,b,t){
 return [Math.max(0,a-old.a),Math.max(0,b-old.b),Math.max(0,t-old.t)]
}
if(process.argv[2]==='web')process.once('message',web)
else if(process.argv[1]===import.meta.filename)main()
function web(tls){
 const attempts=new Map()
 const pending=new Map(), html=read('index.html')
 process.on('message',({id,result})=>pending.get(id)?.(result))
 const serve=async(req,res,edge=false,relay=false)=>{
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
 if(tls && ['GET','HEAD'].includes(req.method) && ['/downloads/openvpn.msi','/downloads/openvpn.apk'].includes(req.url)){
   const file=req.url.slice(1)
   let handle
   try{
     handle=await fs.promises.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
     const stat=await handle.stat()
     if(!stat.isFile()||stat.uid!==0||(stat.mode&0o022))throw Error()
     res.setHeader('Content-Type',file.endsWith('.apk')?'application/vnd.android.package-archive':'application/octet-stream')
     res.setHeader('Content-Disposition','attachment; filename="'+file.slice(10)+'"')
     res.setHeader('Content-Length',stat.size)
     if(req.method==='HEAD'){await handle.close();return res.end()}
     const stream=handle.createReadStream()
     res.on('close',()=>stream.destroy())
     return stream.on('error',()=>res.destroy()).pipe(res)
   }catch{
     if(handle)await handle.close().catch(()=>{})
     return res.writeHead(404).end('Installer unavailable. Please contact your provider.')
   }
 }
 if(req.url==='/logo.svg'&&req.method==='GET'){
   res.setHeader('Content-Type','image/svg+xml')
   return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#141019"/><path fill="#fa435a" d="M32 4 57 13v17Q56 48 32 60 8 48 7 30V13Z"/><path fill="#300e1e" d="M32 9 52 16v14Q51 44 32 54 13 44 12 30V16Z"/><path fill="#fff" d="m20 16 7 5v8h10v-8l7-5v21l-7 7v-9H27v9l-7-7Z"/></svg>')
 }
 if(req.url==='/vpn.jpg'&&req.method==='GET'){
   res.setHeader('Content-Type','image/jpeg')
   return fs.createReadStream('vpn.jpg').on('error',()=>res.destroy()).pipe(res)
 }
 if(req.url==='/health'&&req.method==='GET'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(edge?{ok:true,subscription:true}:{ok:true}))}
 if((edge?req.url==='/':['/','/dashboard','/clients','/inbounds','/traffic','/activity'].includes(req.url))&&req.method==='GET'){res.setHeader('Content-Type','text/html');return res.end(edge?html.replace('<script>','<script>globalThis.subscriptionOnly=true;'):html)}
 const control=relay&&req.url==='/relay-control'&&req.method==='POST'
 if((!control&&(req.url!=='/api'||req.method!=='POST'||!req.headers.authorization))||pending.size>100)return res.writeHead(403).end()
 try{
 if(attempts.size>5000)attempts.clear()
 const source=(edge?'subscription:':'panel:')+req.socket.remoteAddress, minute=Math.floor(Date.now()/60000)
 const count=attempts.get(source)
 if(count?.minute===minute&&count.n>=12)return res.writeHead(429).end(JSON.stringify({error:'Too many failures. Try again next minute.'}))
 req.setEncoding('utf8')
 let body=''
 for await(const chunk of req){body+=chunk;if(body.length>145000)throw Error()}
 const p=JSON.parse(body)
 if(!control&&edge&&!edgeAllowed(req.headers.authorization,p))return res.writeHead(403).end(JSON.stringify({error:'Forbidden'}))
 const id=token()
 const result=await new Promise(resolve=>{
 const timer=setTimeout(()=>{pending.delete(id);resolve({error:'Timeout'})},30000)
 pending.set(id,x=>{clearTimeout(timer);pending.delete(id);resolve(x)})
 process.send({id,key:req.headers.authorization,p,edge,control})
 })
 if(result.error?.startsWith('Invalid'))attempts.set(source,{minute,n:count?.minute===minute?count.n+1:1})
 res.setHeader('Content-Type','application/json')
 res.end(JSON.stringify(result))
 }catch{res.writeHead(400).end()}
 }
 const listener=(pair,edge=false,relay=false)=>{
   const handler=(req,res)=>serve(req,res,edge,relay)
   const server=pair?https.createServer({key:pair.key,cert:pair.cert,minVersion:'TLSv1.2'},handler):http.createServer(handler)
   server.requestTimeout=15000
   server.headersTimeout=10000
   server.maxConnections=150
   if(relay)server.on('error',()=>{console.error('Automatic subscription relay listener unavailable');process.send({relayFailed:true})})
   server.listen(pair?.port||8787,edge||!pair?'127.0.0.1':'0.0.0.0')
   return server
 }
 const server=listener(tls)
 const edge=tls?.edge?listener(tls.edge,true):null
 if(tls?.relay)listener(tls.relay,true,true)
 if(tls)process.on('message',msg=>{
  if(msg.renew)server.setSecureContext(msg.renew)
  if(edge&&msg.edgeRenew)edge.setSecureContext(msg.edgeRenew)
 })
}
export function main(test=false){
 const demo=test||process.argv.includes("--demo")
 const home=demo?'./demo-data/':'/var/lib/hades/', dir='/etc/openvpn/server/',runtime='/run/hades/'
 if(!test)fs.mkdirSync(home,{recursive:true,mode:0o700})
 if(demo&&!test&&!fs.existsSync(home+'admin'))fs.writeFileSync(home+'admin',token()+'\n',{mode:0o600})
 const settings=demo?null:loadSettings()
 const auth=demo?null:sessions(settings)
 let subscription=null
 if(settings?.subscription)try{subscription=edgeTls(settings)}catch(err){console.error('Subscription endpoint unavailable:',err.message)}
 let relay=null, relayTls=null, candidates=[]
 const admin=test||!demo?token():read(home+'admin').trim()
 if(demo&&!test)console.log('Demo http://127.0.0.1:8787',admin)
 const db=new DatabaseSync(test?":memory:":home+'db')
 db.exec('CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT,secret TEXT,cap INTEGER,hours REAL,exp INTEGER,disabled INTEGER DEFAULT 0,up INTEGER DEFAULT 0,down INTEGER DEFAULT 0,seconds INTEGER DEFAULT 0); CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,peer TEXT,a INTEGER,b INTEGER,t INTEGER)')
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='maxConnections'))
   db.exec('ALTER TABLE users ADD COLUMN maxConnections INTEGER NOT NULL DEFAULT 1')
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='inboundKeys'))
   db.exec('ALTER TABLE users ADD COLUMN inboundKeys TEXT')
 const links=subscriptions(db),metrics=hostMonitor()
 const userRow=db.prepare('SELECT * FROM users WHERE id=?')
 const one=id=>userRow.get(id)
 let template=demo?'proto udp\nremote example.org 1194\n':read(dir+'client-common.txt')
 const primary=+template.match(/^remote \S+ (\d+)/m)[1]; let proto=template.match(/^proto (\w+)/m)[1]
 db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS instances(slot INTEGER PRIMARY KEY,proto TEXT,port INTEGER,enabled INTEGER DEFAULT 1,UNIQUE(proto,port)); CREATE TABLE IF NOT EXISTS usage(day TEXT,id TEXT,up INTEGER,down INTEGER,seconds INTEGER,PRIMARY KEY(day,id));CREATE TABLE IF NOT EXISTS audit(at INTEGER,action TEXT,target TEXT);PRAGMA user_version=1")
 if(!db.prepare('PRAGMA table_info(instances)').all().some(c=>c.name==='dns'))
   db.exec("ALTER TABLE instances ADD COLUMN dns TEXT NOT NULL DEFAULT '1.1.1.1,1.0.0.1'")
 if(!db.prepare('PRAGMA table_info(instances)').all().some(c=>c.name==='binding')){
   db.exec("BEGIN IMMEDIATE; ALTER TABLE instances ADD COLUMN binding TEXT NOT NULL DEFAULT 'route'; ALTER TABLE instances ADD COLUMN tuning TEXT NOT NULL DEFAULT 'standard'")
   try{
     if(!demo)for(const {slot} of db.prepare('SELECT slot FROM instances').all()){
       const path=dir+'hades'+slot+'.conf'
       if(fs.existsSync(path)&&!/^local\s/m.test(read(path)))
         db.prepare("UPDATE instances SET binding='all' WHERE slot=?").run(slot)
     }
     db.exec('COMMIT')
   }catch(err){db.exec('ROLLBACK');throw err}
 }
 const network=demo?{}:routes()
 const defaultDns=()=>{
   const dns=demo?'':vpsDns()
   if(dns)return 'vps:'+dns
   if(!demo)console.warn('No usable VPS IPv4 DNS. Using Cloudflare for this new inbound.')
   return '1.1.1.1,1.0.0.1'
 }
 if(!db.prepare('SELECT 1 FROM instances WHERE slot=8').get())
   db.prepare("INSERT INTO instances(slot,proto,port,enabled,dns,binding) VALUES(8,?,?,1,?,'all')").run(proto,primary,defaultDns())
 if(db.prepare("SELECT 1 FROM instances WHERE dns='vps'").get())
   db.prepare("UPDATE instances SET dns=? WHERE dns='vps'").run(defaultDns())
 initInboundDomains(db)
 const instances=()=>db.prepare("SELECT instances.*,coalesce(inbound_domains.host,'') AS tunnel FROM instances LEFT JOIN inbound_domains USING(slot) ORDER BY slot").all().map(row=>({...row,...network}))
 if(!demo){
  fs.rmSync(home+'relay-status.json',{force:true})
  const refresh=()=>{const found=relayClients();if(found)candidates=found}
  refresh()
  setInterval(refresh,30000).unref()
  if(settings.port!==relayPort&&settings.subscription?.localPort!==relayPort&&!instances().some(x=>x.proto==='tcp'&&x.port===relayPort)){
   try{
    relayTls=localRelayTls(home)
    const status=home+'relay-status.json'
    relay=relayControl({cert:relayTls.cert,clients:()=>candidates,persist:value=>{
     fs.writeFileSync(status+'.new',JSON.stringify(value),{mode:0o600})
     fs.renameSync(status+'.new',status)
    }})
   }catch{console.error('Automatic subscription relay TLS unavailable')}
  }else if(candidates.length)console.error('Automatic subscription relay TCP port '+relayPort+' is already reserved')
 }
 // Reconcile known, structurally intact DNS edits; do not adopt arbitrary configs.
 function syncDns(x){
  if(demo)return x
  const path=dir+'hades'+x.slot+'.conf'
  if(!fs.existsSync(path))return x
  const dns=reconciledDns(read(path),x)
  if(dns===null||dns===x.dns)return x
  db.prepare('UPDATE instances SET dns=? WHERE slot=?').run(dns,x.slot)
  console.info('Reconciled managed DNS on inbound',x.slot)
  return {...x,dns}
 }
 const setHost=(slot,host)=>db.prepare('INSERT OR REPLACE INTO inbound_domains VALUES(?,?)').run(slot,host)
 const endpointKey=x=>x.proto+':'+x.port
 const assignments=user=>user.inboundKeys==null?instances().map(endpointKey):JSON.parse(user.inboundKeys)
 const allowed=(user,x)=>user&&x&&(user.inboundKeys==null||assignments(user).includes(endpointKey(x)))
 const validSelection=keys=>{
   const known=new Set(instances().map(endpointKey))
   return Array.isArray(keys)&&keys.length>0&&keys.length<=known.size&&new Set(keys).size===keys.length&&keys.every(k=>known.has(k))
 }
 const visible=user=>instances().filter(x=>allowed(user,x))
 const seen=new Map(),last=new Map(),activePeers=new Map()
 db.exec('CREATE TABLE IF NOT EXISTS peer_history(client TEXT,endpoint TEXT,ip TEXT,connected INTEGER,PRIMARY KEY(client,endpoint,ip)); CREATE INDEX IF NOT EXISTS peer_age ON peer_history(connected)')
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='lockedIp'))
    db.exec("ALTER TABLE users ADD COLUMN lockedIp TEXT NOT NULL DEFAULT ''")
 db.exec('CREATE TABLE IF NOT EXISTS ip_blocks(client TEXT,endpoint TEXT,ip TEXT,at INTEGER,PRIMARY KEY(client,endpoint,ip));CREATE INDEX IF NOT EXISTS block_age ON ip_blocks(at)')
 function rejectPeer(u,slot,peer){
   const ip=peer.split(':')[0]
   if(!u.lockedIp||ip===u.lockedIp)return false
   const x=instances().find(i=>i.slot===slot)
   if(x&&net.isIPv4(ip))db.prepare('INSERT OR REPLACE INTO ip_blocks VALUES(?,?,?,?)').run(u.id,endpointKey(x),ip,now())
   return true
 }
 const cutoff=()=>now()-7*86400
 const prune=()=>{db.prepare('DELETE FROM peer_history WHERE connected<?').run(cutoff());db.prepare('DELETE FROM ip_blocks WHERE at<?').run(cutoff())}
 prune()
 if(!test)setInterval(prune,3600000).unref()
 function rememberPeer(id,slot,peer,started){
   const ip=peer.split(':')[0]
   if(!net.isIPv4(ip)||!Number.isSafeInteger(started)||started<cutoff()||started>now())return
   const x=instances().find(x=>x.slot===slot)
   if(x)db.prepare('INSERT INTO peer_history VALUES(?,?,?,?) ON CONFLICT(client,endpoint,ip) DO UPDATE SET connected=max(connected,excluded.connected)').run(id,endpointKey(x),ip,started)
 }
 const sessionId=(id,slot,peer)=>id+':'+slot+':'+peer
 function admit(id,slot,peer){
   const u=one(id)
   if(!u||reason(u)||!visible(u).some(x=>x.slot===slot&&x.enabled)||!/^([0-9.]+):[0-9]+$/.test(peer))return false
   const sid=sessionId(id,slot,peer)
   if(!net.isIPv4(peer.split(':')[0])||rejectPeer(u,slot,peer))return false
   if(activePeers.has(sid))return true
   if(u.maxConnections>0&&[...activePeers.values()].filter(x=>x.id===id).length>=u.maxConnections)return false
   db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,0,0,0)').run(sid,peer)
   rememberPeer(id,slot,peer,now())
   activePeers.set(sid,{id,slot,peer,ip:peer.split(':')[0],started:now(),until:now()+12})
   return true
 }
 function depart(id,slot,peer,a,b,t){
   const sid=sessionId(id,slot,peer)
   meter(id,peer,a,b,t,true,slot)
   activePeers.delete(sid)
   if(![...activePeers.values()].some(x=>x.slot===slot&&x.id===id))seen.get(slot)?.delete(id)
 }
 const online=id=>instances().filter(x=>x.enabled&&now()-(last.get(x.slot)||0)<9&&seen.get(x.slot)?.has(id))
 const sessionRow=db.prepare('SELECT * FROM sessions WHERE id=?')
 const totals=db.prepare('UPDATE users SET up=up+?,down=down+?,seconds=seconds+? WHERE id=?')
 const daily=db.prepare("INSERT INTO usage VALUES(date('now'),?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET up=up+excluded.up,down=down+excluded.down,seconds=seconds+excluded.seconds")
 const endRow=db.prepare('DELETE FROM sessions WHERE id=?')
 const saveRow=db.prepare('INSERT OR REPLACE INTO sessions VALUES(?,?,?,?,?)')
 function meter(id,peer,a,b,t,finish=false,slot=8){
   if(!one(id))return
   db.exec('BEGIN')
   try{
     writeMeter(id,peer,a,b,t,finish,slot)
     db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
 }
 function writeMeter(id,peer,a,b,t,finish,slot){
   if(![a,b,t].every(n=>Number.isSafeInteger(n)&&n>=0))return
   const sid=sessionId(id,slot,peer),old=sessionRow.get(sid)
   if(finish&&(!old||old.peer!==peer))return
   const d=delta(old?.peer===peer?old:{a:0,b:0,t:0},a,b,t)
   if(d.some(Boolean)){
     totals.run(...d,id)
     daily.run(id,...d)
   }else if(old&&!finish)return
   if(finish)endRow.run(sid)
   else saveRow.run(sid,peer,Math.max(a,old?.a||0),Math.max(b,old?.b||0),Math.max(t,old?.t||0))
 }
 function control(slot,cmd,cb){
 if(demo)return
 let buffer=''
 const s=net.createConnection(runtime+'control'+slot,()=>s.write(cmd+'\n'))
 s.setTimeout(1800,()=>s.destroy()).on('error',()=>s.destroy()).on('data',data=>{
 const offset=Math.max(0,buffer.length-8)
 buffer+=data
 const tail=buffer.slice(offset)
 if((!cb&&/SUCCESS|ERROR/.test(tail))||/\nEND\r?\n/.test(tail)){s.destroy();cb?.(buffer)}
 })
 }
 function kick(id){if(/^h[a-f0-9]{24}$/.test(id))for(const x of instances())if(x.enabled)control(x.slot,'kill '+id)}
 if(!demo){
 fs.rmSync(runtime+'events',{force:true})
 net.createServer(s=>{
 let buf=''
 s.setTimeout(3000,()=>s.destroy()).on('error',()=>s.destroy()).on('data',c=>{
 buf+=c
 if(buf.length>1024)return s.destroy()
 if(!buf.includes('\n'))return
 try{
 const [op,num,id,ip,port,a,b,t]=JSON.parse(buf)
 const slot=Number(num)
 if(!instances().some(x=>x.slot===slot&&x.enabled))return s.end('0')
 if(op==='up')return s.end(admit(id,slot,ip+':'+port)?'1':'0')
 if(op==='down'){depart(id,slot,ip+':'+port,+a,+b,+t);return s.end()}
 s.end('0')
 }catch{s.destroy()}
 })
 }).listen(runtime+'events',()=>{fs.chownSync(runtime+'events',+run('id',['-u','nobody']),0);fs.chmodSync(runtime+'events',0o600)})
 for(const x of instances())if(x.enabled)try{service(syncDns(x),'start')}catch(err){console.error('Failed to start instance',x.slot,err.message)}
 setInterval(()=>instances().filter(x=>x.enabled).forEach(({slot})=>control(slot,'status 3',data=>recordStatus(slot,data))),3000)
 }
 function recordStatus(slot,data){
 const listener=instances().find(x=>x.slot===slot&&x.enabled)
 if(!listener)return
 const active=new Set(),current=new Set(),updates=new Map()
 db.exec('BEGIN')
 try{
 for(const line of data.split('\n')){
 const [kind,id,peer,,,a,b,,start]=line.split('\t')
 if(kind!=='CLIENT_LIST')continue
 const account=one(id)
 if(!account)continue
 if(rejectPeer(account,slot,peer)){
   if(/^[0-9.]+:[0-9]+$/.test(peer))control(slot,'kill '+peer)
   else kick(id)
   continue
 }
 active.add(id)
 const sid=sessionId(id,slot,peer)
 current.add(sid)
 if(!activePeers.has(sid))rememberPeer(id,slot,peer,Number(start))
 updates.set(sid,{id,slot,peer,ip:peer.split(':')[0],started:Number(start),until:0})
 writeMeter(id,peer,+a,+b,now()-Number(start),false,slot)
 if(reason(one(id)))kick(id)
 else if(!allowed(account,listener))control(slot,'kill '+id)
 }
 db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 for(const [sid,x] of updates)activePeers.set(sid,x)
 for(const [sid,x] of activePeers){
   if(x.slot===slot&&!current.has(sid)&&now()>=x.until)activePeers.delete(sid)
 }
 seen.set(slot,active);last.set(slot,now())
 }
 function rsa(...args){run('./easyrsa',['--batch',...args],{cwd:dir+'easy-rsa',env:{...process.env,EASYRSA_PKI:dir+'easy-rsa/pki'},timeout:25000,stdio:'ignore'})}
 function api(key,p){
 const root=demo?key===admin:auth.accepted(key)
 const subscriber=typeof key==='string'&&key.startsWith('sub:')?links.find(key.slice(4)):null
 const me=root?null:subscriber||(test&&db.prepare('SELECT * FROM users WHERE secret=?').get(hash(key)))
 if(!p||typeof p.action!=='string')return {error:'Invalid request'}
 if(!root&&!me)return {error:'Invalid access key'}
 if(subscriber&&!['list','profile'].includes(p.action))return {error:'Forbidden'}
 const u=root?one(String(p.id)):me
 if(root&&p.action==='lockIp'){
   if(!u)return {error:'Client unavailable'}
   if(p.ip!==''&&!net.isIPv4(p.ip))return {error:'Enter one IPv4 address without a port.'}
   if(p.previous!==u.lockedIp)return {error:'IP lock changed. Reopen IPs and retry.'}
   db.prepare('UPDATE users SET lockedIp=? WHERE id=?').run(p.ip,u.id)
   db.prepare('INSERT INTO audit VALUES(?,?,?)').run(now(),p.ip?'Lock IP':'Unlock IP',u.name)
   if(p.ip){
     for(const x of activePeers.values())if(x.id===u.id&&x.ip!==p.ip&&/^([0-9.]+):[0-9]+$/.test(x.peer))
       control(x.slot,'kill '+x.peer)
   }
   return {ok:true}
 }
 if(root&&p.action==='ipLog'){
   return {entries:db.prepare(`
    SELECT users.name,events.* FROM (
      SELECT client,endpoint,ip,connected AS at,'Connected' AS outcome FROM peer_history WHERE connected>=?
      UNION ALL SELECT client,endpoint,ip,at,'IP blocked' FROM ip_blocks WHERE at>=?
    ) events JOIN users ON users.id=events.client ORDER BY at DESC LIMIT 100`).all(cutoff(),cutoff())}
 }
 if(root&&p.action==='clientIps'){
   if(!u)return {error:'Client unavailable'}
   const live=[]
   for(const x of activePeers.values()){
     if(x.id!==u.id||!x.ip||!net.isIPv4(x.ip)||!online(u.id).some(i=>i.slot===x.slot))continue
     const endpoint=endpointKey(instances().find(i=>i.slot===x.slot))
     if(!live.some(y=>y.ip===x.ip&&y.endpoint===endpoint))live.push({ip:x.ip,endpoint,connected:x.started})
   }
   const recent=db.prepare('SELECT ip,endpoint,connected FROM peer_history WHERE client=? AND connected>=? ORDER BY connected DESC LIMIT 100').all(u.id,cutoff())
   return {live,recent,lockedIp:u.lockedIp}
 }
 if(root&&p.action==='exportSubs')return {version:2,inbounds:instances().map(({port,proto,tunnel,enabled,binding,tuning,dns})=>({port,proto,tunnel,enabled,binding,tuning,dns:dns.startsWith('vps:')?'vps':dns})),records:links.exportAll().map(({inboundKeys,...r})=>({...r,inbounds:assignments({inboundKeys})}))}
 if(root&&p.action==='importSub'){
 if(p.record?.lockedIp!==undefined&&p.record.lockedIp!==''&&!net.isIPv4(p.record.lockedIp))return {error:'Invalid IP lock'}
 const keys=p.record?.inbounds===undefined?instances().map(endpointKey):p.record.inbounds
 if(!validSelection(keys))return {error:'Invalid client assignment. Restore the required inbounds first.'}
 return links.restore({...p.record,inbounds:keys},id=>{
   if(!demo)rsa('--days=3650','build-client-full',id,'nopass')
 })
 }
 if(root&&['link','rotateLink','replaceProfile'].includes(p.action)){
   if(!u)return {error:'Customer unavailable'}
   if(p.action==='replaceProfile')return links.replace(u.id,p.profile)
   if(settings?.subscription&&(!subscription||Date.parse(new X509Certificate(subscription.cert).validTo)<=Date.now()))return {error:'Subscription TLS unavailable. Run sudo hades subscription status.'}
   const automatic=relay?.state()
   if(!subscription&&candidates.length&&!automatic)return {error:'Automatic subscription relay is waiting for the Iran server. Run sudo hades subscription status.'}
   return {origin:subscription?subscriptionOrigin(settings.subscription):automatic?'https://'+automatic.host+':'+automatic.port:settings?.domain?panelOrigin(settings):undefined,tunneled:!!(subscription||automatic),link:links.issue(u.id,p.action==='rotateLink')}
 }
 if(subscriber&&p.action==='list'){
   return {subscription:true,name:u.name,used:u.up+u.down,cap:u.cap,exp:u.exp,limit:reason(u),external:!!links.lookup(u.id)?.replacement,demo,
     options:visible(u).filter(x=>x.enabled).map(({proto,port,tuning})=>tuning==='nyr'?{proto,port,tuning}:{proto,port})}
 }
 if(!root&&!['list','profile','kick'].includes(p.action))return {error:'Forbidden'}
 if(!root&&p.action==='kick')kick(me.id)
 const port=Number(p.port),protocol=p.proto??proto
 const endpoint=instances().find(x=>x.port===port&&x.proto===protocol)
 if(root&&p.action==='repairNyr'){
   if(!endpoint||endpoint.slot!==p.slot||!endpoint.enabled||endpoint.tuning!=='nyr'||protocol!=='tcp')return {error:'Select an active Nyr TCP inbound'}
   if(demo)return {error:'Requires a live VPN server'}
   try{
     const changed=repairNyr(syncDns(endpoint),()=>db.prepare("UPDATE instances SET binding='all' WHERE slot=?").run(endpoint.slot))
     if(changed){
       for(const [sid,x] of activePeers)if(x.slot===endpoint.slot)activePeers.delete(sid)
       seen.delete(endpoint.slot);last.delete(endpoint.slot)
     }
     db.prepare('INSERT INTO audit VALUES(?,?,?)').run(now(),p.action,protocol+port)
     return {changed}
   }catch(err){return {error:err.message}}
 }
 if(p.action==='profile'){
 if(subscriber&&!reason(u)){
  const replacement=links.lookup(u.id)?.replacement
  if(replacement)return {profile:replacement}
 }
 if(!u||reason(u)||!endpoint?.enabled||!allowed(u,endpoint)||demo)return {error:'Profile unavailable'}
 try{
   const bundle=clientBundle(dir,u.id,id=>rsa('--days=3650','build-client-full',id,'nopass'))
   if(bundle.repaired){
     db.prepare('INSERT INTO audit VALUES(?,?,?)').run(now(),'Repair client certificate',u.id)
     console.info('Repaired client certificate bundle:',u.id)
   }
   return {profile:managedProfile(template,protocol,port,endpoint.tunnel,bundle.inline)}
 }catch(err){
   console.error('Client PKI recovery failed:',u.id,err.message)
   return {error:'Client certificate unavailable. Contact your provider to check the VPN PKI.'}
 }
 }
 let issued
 if(root&&p.action==='domain')return {error:'Use inbound settings'}
 if(root&&p.action==='port'){
 let tunnel
 try{tunnel=endpointHost(p.tunnel??'')}catch{return {error:'Enter a hostname or IPv4 address without a port, or leave blank.'}}
 if(!Number.isInteger(port)||port<1||port>65535||port===(settings?.port??8787)||port===settings?.subscription?.localPort||(!demo&&protocol==='tcp'&&port===relayPort)||!['udp','tcp'].includes(protocol))return {error:'Invalid endpoint'}
 if(p.remove&&endpoint&&db.prepare('SELECT inboundKeys FROM users WHERE inboundKeys IS NOT NULL').all().some(row=>allowed(row,endpoint)))return {error:'Reassign clients using this inbound before removing it.'}
 let dns=p.dns===undefined?'1.1.1.1,1.0.0.1':p.dns
 if(dns==='vps'){
  const resolved=vpsDns()
  if(!resolved)return {error:'No usable VPS IPv4 DNS found. Select another provider or enter custom DNS.'}
  dns='vps:'+resolved
 }else if(typeof dns!=='string'||dns.split(',').length>2||!dns.split(',').every(ip=>net.isIPv4(ip)))return {error:'Choose one or two valid IPv4 DNS servers.'}
 if(p.binding!==undefined&&!['route','all'].includes(p.binding))return {error:'Invalid listener address'}
 if(p.tuning!==undefined&&!['standard','nyr',...(protocol==='tcp'?['latency']:['fast','small'])].includes(p.tuning))return {error:'Invalid performance setting'}
 if(p.editInbound){
 let old=instances().find(x=>x.slot===p.slot)
 if(!old||old.proto!==p.previousProto||old.port!==p.previousPort)return {error:'Inbound changed. Refresh and retry.'}
 if(endpoint&&endpoint.slot!==old.slot)return {error:'Endpoint exists'}
 old=syncDns(old)
 const tuning=p.tuning??(protocol===old.proto?old.tuning:'standard')
 const binding=p.binding??old.binding
 if(endpoint&&binding===old.binding&&tuning===old.tuning&&(p.dns===undefined||dns===old.dns))setHost(old.slot,tunnel)
 else{
 const next={...old,proto:protocol,port,binding,tuning,dns:p.dns===undefined?old.dns:dns}
 const updated=template.replace(/^proto .+$/m,'proto '+protocol).replace(/^(remote \S+) \d+/m,'$1 '+port)
 const primaryEdit=old.slot===8&&!endpoint
 const commit=()=>{
  db.exec('BEGIN IMMEDIATE')
  try{
   db.prepare('UPDATE instances SET proto=?,port=?,dns=?,binding=?,tuning=? WHERE slot=?').run(protocol,port,next.dns,binding,tuning,old.slot)
   for(const row of db.prepare('SELECT id,inboundKeys FROM users WHERE inboundKeys IS NOT NULL').all()){
    const keys=assignments(row)
    if(keys.includes(endpointKey(old)))db.prepare('UPDATE users SET inboundKeys=? WHERE id=?').run(JSON.stringify(keys.map(k=>k===endpointKey(old)?endpointKey(next):k)),row.id)
   }
   setHost(old.slot,tunnel)
   if(primaryEdit&&!demo)fs.writeFileSync(dir+'client-common.txt',updated)
   db.exec('COMMIT')
  }catch(err){
   db.exec('ROLLBACK')
   if(primaryEdit&&!demo)fs.writeFileSync(dir+'client-common.txt',template)
   throw err
  }
 }
 try{if(demo)commit();else rebind(old,next,commit)}catch(err){return {error:err.message}}
 if(primaryEdit){template=updated;proto=protocol}
 for(const [sid,x] of activePeers)if(x.slot===old.slot)activePeers.delete(sid)
 seen.delete(old.slot);last.delete(old.slot)
 }
 }else if(p.editDomain){
 if(!endpoint||p.slot!==endpoint.slot||typeof p.tunnel!=='string')return {error:'Inbound unavailable. Refresh and retry.'}
 setHost(endpoint.slot,tunnel)
 }else if(p.remove||p.toggle){
 if(!endpoint||p.remove&&endpoint.slot===8)return {error:'Primary instance cannot be removed'}
 if(!demo&&!endpoint.enabled&&!p.remove&&!available(endpoint.slot,protocol,port))return {error:'Port or subnet busy'}
 if(!demo)service(syncDns(endpoint),p.remove?'remove':endpoint.enabled?'stop':'start')
 for(const [sid,x] of activePeers)if(x.slot===endpoint.slot)activePeers.delete(sid)
 seen.delete(endpoint.slot);last.delete(endpoint.slot)
 db.prepare(p.remove?'DELETE FROM instances WHERE slot=?':'UPDATE instances SET enabled=1-enabled WHERE slot=?').run(endpoint.slot)
 }else{
 if(endpoint)return {error:'Endpoint exists'}
 const slot=Array.from({length:200},(_,i)=>i+9).find(n=>!instances().some(x=>x.slot===n))
 if(!slot||!demo&&!available(slot,protocol,port))return {error:'Port or subnet busy'}
 if(p.dns===undefined)dns=defaultDns()
 const tuning=p.tuning??'standard',binding=p.binding??'all'
 const enabled=p.enabled===0?0:1
 if(!demo&&enabled)service({...network,slot,proto:protocol,port,dns,binding,tuning},'start')
 db.exec('BEGIN IMMEDIATE')
 try{
 db.prepare('INSERT INTO instances(slot,proto,port,enabled,dns,binding,tuning) VALUES(?,?,?,?,?,?,?)').run(slot,protocol,port,enabled,dns,binding,tuning)
 setHost(slot,tunnel)
 db.exec('COMMIT')
 }catch(err){db.exec('ROLLBACK');throw err}
 }
 }
 if(root&&p.action==='save'){
 const {name,gb,hours,expiryDays}=p
 let exp=p.exp
 if(expiryDays===null)exp=u?.exp??0
 else if(expiryDays!==undefined){
   if(!Number.isSafeInteger(expiryDays)||expiryDays<0||expiryDays>36500)return {error:'Enter whole days from 0 to 36500'}
   exp=expiryDays?now()+86400*expiryDays:0
 }
 const maxConnections=p.maxConnections??u?.maxConnections??1
 if(!Number.isSafeInteger(maxConnections)||maxConnections<0||maxConnections>65535)return {error:'Connection limit must be a whole number from 0 to 65535'}
 if(typeof name!=='string'||!name.trim()||name.length>60||![gb,hours,exp].every(n=>Number.isFinite(n)&&n>=0)||gb>1e6||hours>1e6||!Number.isInteger(exp))return {error:'Invalid plan'}
 if(p.inbounds!==undefined&&!validSelection(p.inbounds))return {error:'Select at least one valid inbound.'}
 const inboundKeys=p.inbounds===undefined?(u?.inboundKeys??null):JSON.stringify(p.inbounds)
 const values=[name,Math.round(gb*1e9),hours,exp,maxConnections,inboundKeys]
 if(p.id&&u){
 db.prepare('UPDATE users SET name=?,cap=?,hours=?,exp=?,maxConnections=?,inboundKeys=? WHERE id=?').run(...values,u.id)
 const updated=one(u.id)
 if(reason(updated))kick(u.id)
 else for(const listener of instances())if(allowed(u,listener)&&!allowed(updated,listener))control(listener.slot,'kill '+u.id)
 }else if(!p.id){
 const id='h'+token().slice(0,24)
 if(!demo)rsa('--days=3650','build-client-full',id,'nopass')
 issued=token()
 db.prepare('INSERT INTO users(name,cap,hours,exp,maxConnections,inboundKeys,id,secret) VALUES(?,?,?,?,?,?,?,?)').run(...values,id,hash(issued))
 }else throw Error()
 }
 if(root&&u){
 if(p.action==='renew'){
 if(!Number.isInteger(p.days)||p.days<1||p.days>3650)return {error:'Invalid days'}
 db.prepare('UPDATE users SET exp=? WHERE id=?').run(Math.max(now(),u.exp)+86400*p.days,u.id)
 }
 if(p.action==='topup'){
 if(!u.cap||!Number.isFinite(p.gb)||p.gb<=0||p.gb>100000)return {error:'Enter positive GB for a capped plan'}
 db.prepare('UPDATE users SET cap=cap+? WHERE id=?').run(Math.round(p.gb*1e9),u.id)
 }
 if(p.action==='reset')db.prepare('UPDATE users SET up=0,down=0,seconds=0 WHERE id=?').run(u.id)
 if(p.action==='toggle'||p.action==='delete'){
 const off=p.action==='delete'||!u.disabled?1:0
 db.prepare('UPDATE users SET disabled=? WHERE id=?').run(off,u.id)
 if(off)kick(u.id)
 }
 if(p.action==='delete'){
 if(!demo){
 if(!read(dir+'easy-rsa/pki/index.txt').split('\n').some(l=>l.startsWith('R\t')&&l.endsWith('/CN='+u.id)))rsa('revoke',u.id)
 rsa('--days=3650','gen-crl')
 fs.copyFileSync(dir+'easy-rsa/pki/crl.pem',dir+'crl.new')
 fs.chmodSync(dir+'crl.new',0o644)
 fs.renameSync(dir+'crl.new',dir+'crl.pem')
 fs.rmSync(dir+'easy-rsa/pki/inline/private/'+u.id+'.inline',{force:true})
 }
 for(const [sid,x] of activePeers)if(x.id===u.id)activePeers.delete(sid)
 db.prepare('DELETE FROM ip_blocks WHERE client=?').run(u.id)
 db.prepare('DELETE FROM peer_history WHERE client=?').run(u.id)
 links.remove(u.id)
 db.prepare('DELETE FROM users WHERE id=?').run(u.id)
 db.prepare('DELETE FROM sessions WHERE id LIKE ?').run(u.id+':%')
 }
 if(p.action==='kick')kick(u.id)
 if(p.action==='rotate'){issued=token();db.prepare('UPDATE users SET secret=? WHERE id=?').run(hash(issued),u.id)}
 }
 if(root&&['save','reset','renew','topup','toggle','rotate','kick','delete','port'].includes(p.action))db.prepare('INSERT INTO audit VALUES(?,?,?)').run(now(),p.action,u?.id|| (p.action==='port'?protocol+port:'new'))
 const history=db.prepare("SELECT day,sum(up) up,sum(down) down FROM usage WHERE (? OR id=?) GROUP BY day ORDER BY day DESC LIMIT 30").all(+root,me?.id||'')
 const audit=root?db.prepare('SELECT * FROM audit ORDER BY rowid DESC LIMIT 30').all():[]
 const all=instances(),listeners=root?all:all.filter(i=>allowed(me,i))
 const counts=new Map(),connections=new Map()
 for(const {id} of activePeers.values())counts.set(id,(counts.get(id)||0)+1)
 const snapshot=now()
 let unknown=false
 for(const x of all){
   if(!x.enabled)continue
   if(snapshot-(last.get(x.slot)||0)>=9){unknown=true;continue}
   for(const id of seen.get(x.slot)||[]){
     if(!connections.has(id))connections.set(id,[])
     connections.get(id).push(endpointKey(x).replace(':','/'))
   }
 }
 const keys=all.map(endpointKey)
 const rows=root?db.prepare('SELECT users.*,links.replacement IS NOT NULL AS custom FROM users LEFT JOIN links USING(id) ORDER BY users.name').all():[me]
 const users=rows.map(({secret,inboundKeys,custom,...x})=>{
   const live=connections.get(x.id)||[]
   return {...x,inbounds:inboundKeys==null?keys:JSON.parse(inboundKeys),connected:counts.get(x.id)||0,external:!!custom,limit:reason(x),status:live.length?'Online':unknown?'Unknown':'Offline',connections:live}
 })
 return {root,issued:test?issued:undefined,demo,metrics:root?metrics():undefined,history,audit,instances:listeners.map(({local,ipv6,...x})=>({...x,health:!x.enabled?'Stopped':snapshot-(last.get(x.slot)||0)<9?'Running':'Unknown'})),proto,ports:listeners.map(x=>x.port),users}
 }
 if(test)return {admin,api,meter,one,recordStatus,admit,depart}
 const child=fork(import.meta.filename,['web'],demo?{}:{uid:+run('id',['-u','hadesweb']),gid:+run('id',['-g','hadesweb'])})
 const hasEdgeListener=!!subscription
 child.send(settings?{key:settings.key,cert:settings.cert,port:settings.port,edge:subscription,relay:relayTls}:false)
 child.on('exit',()=>process.exit(1))
 if(settings)process.on('SIGHUP',()=>{
   try{
    const c=loadSettings()
    if(c.domain&&c.domain===settings.domain&&c.port===settings.port)child.send({renew:{key:c.key,cert:c.cert}})
    if(settings.subscription&&JSON.stringify(c.subscription)===JSON.stringify(settings.subscription)){
      try{
       const renewed=edgeTls(c)
       if(hasEdgeListener&&renewed)child.send({edgeRenew:{key:renewed.key,cert:renewed.cert}})
       subscription=hasEdgeListener?renewed:null
      }catch(err){subscription=null;console.error('Subscription TLS renewal unavailable:',err.message)}
    }
   }catch{console.error('Unable to reload panel certificate')}
 })
 child.on('message',async({id,key,p,edge,control,relayFailed})=>{
 try{
  if(relayFailed){relay=null;fs.rmSync(home+'relay-status.json',{force:true});return}
  if(control)return child.send({id,result:edge&&relay?relay.handle(p):{error:'Relay unavailable'}})
  if(edge&&!edgeAllowed(key,p))return child.send({id,result:{error:'Forbidden'}})
  if(auth&&p?.action==='login'){
    const result=await auth.login(p)
    child.send({id,result})
  }else if(auth&&p?.action==='logout'){
    auth.logout(key)
    child.send({id,result:{ok:true}})
  }else child.send({id,result:api(key,p)})
 }catch(err){console.error('Hades API operation failed:',err.message);child.send({id,result:{error:'Operation failed. Check service logs.'}})}
 })
}
