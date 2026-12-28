import assert from 'node:assert/strict'
import {main} from './panel.mjs'
import {DatabaseSync} from 'node:sqlite'
import {initInboundDomains,checkProfile,hostMonitor,domainName,managedProfile,remoteHost} from './subscriptions.mjs'
import fs from 'node:fs'
import vm from 'node:vm'

const src=main(true),dst=main(true)
const admin=(server,action,p={})=>server.api(server.admin,{action,...p})
const newUser=name=>admin(src,'save',{name,gb:3,hours:7,exp:0})
const a=newUser('Alex')
const id=a.users[0].id
newUser('B')
const {link}=admin(src,'link',{id})
assert.equal(admin(src,'link',{id}).link,link)
const sub=(action,p={})=>src.api('sub:'+link,{action,...p})
const other=admin(src,'list').users.find(x=>x.id!==id)
assert.equal(sub('list',{id:other.id}).name,'Alex')
for(const action of ['exportSubs','importSub','rotateLink','replaceProfile','kick','delete','link']){
 assert.equal(sub(action,{id:other.id}).error,'Forbidden')
 if(action!=='kick')assert.equal(src.api(a.issued,{action,id}).error,'Forbidden')
}
assert.equal(sub('list').metrics,undefined)
assert.equal(src.api(a.issued,{action:'list'}).metrics,undefined)
assert.ok(!JSON.stringify(admin(src,'list')).includes(link))
const file='client\ndev tun\nproto udp\nremote vpn.example.org 1194\n'
assert.ok(checkProfile(file))
assert.ok(!checkProfile(file+'script-security 2\nup bad'))
assert.ok(!checkProfile(file+'config other'))
assert.ok(!checkProfile(file+'auth-user-pass filename'))
assert.ok(admin(src,'replaceProfile',{id,profile:file}).ok)
assert.equal(sub('profile',{id:other.id}).profile,file)
assert.equal(domainName(' VPN.Example.COM '),'vpn.example.com')
for(const invalid of ['vpn.example.com:1194','vpn.test\nup x','/path','bad..name','999.0.0.1','https://vpn.test','-bad.test','a'.repeat(64)+'.test'])assert.throws(()=>domainName(invalid))
assert.equal(sub('domain',{id,host:'vpn.example.org'}).error,'Forbidden')
assert.ok(admin(src,'domain',{id,host:'vpn.test:99'}).error)
const demo='client\nproto udp\nremote 192.0.2.1 1194\n'
assert.equal(managedProfile(demo,'udp',1194,''),demo)
assert.equal(managedProfile(demo,'tcp',443,'edge.example.org'),'client\nproto tcp\nremote edge.example.org 443\n')
const inline='<cert>\r\nremote secret.test 1194\r\n</cert>\r\n'
assert.equal(remoteHost('remote 192.0.2.1 1194 tcp\r\n'+inline,'edge.example.org'),'remote edge.example.org 1194 tcp\r\n'+inline)
const change={proto:'udp',port:1194,slot:8,editDomain:true}
assert.equal(admin(src,'port',{...change,tunnel:'udp.example.org'}).instances[0].tunnel,'udp.example.org')
assert.ok(admin(src,'port',{...change,tunnel:'bad:123'}).error)
assert.equal(admin(src,'port',{proto:'tcp',port:1194,binding:'all',tuning:'latency',dns:'8.8.8.8,8.8.4.4',tunnel:'tcp.example.org'}).instances[1].tunnel,'tcp.example.org')
assert.equal(sub('profile').profile,file)
assert.equal(admin(src,'port',{...change,tunnel:''}).instances[0].tunnel,'')
assert.equal(admin(src,'list').instances[1].tunnel,'tcp.example.org')
assert.equal(admin(src,'link',{id}).tunnel,undefined)
const updated=file.replace('1194','5500')
admin(src,'replaceProfile',{id,profile:updated})
assert.equal(sub('profile').profile,updated)
admin(src,'toggle',{id})
assert.ok(sub('profile').error)
admin(src,'toggle',{id})
src.meter(id,'a',12,34,2)
admin(src,'save',{id,name:'Alex',gb:3,hours:7,exp:0,maxConnections:3})
const plan={id,name:'Alex',gb:3,hours:7,exp:0,maxConnections:3}
assert.ok(admin(src,'save',{...plan,inbounds:[]}).error)
assert.ok(admin(src,'save',{...plan,inbounds:['tcp:1111']}).error)
assert.ok(!admin(src,'save',{...plan,inbounds:['tcp:1194']}).error)
assert.ok(!src.admit(id,8,'192.0.2.2:1111'))
assert.ok(src.admit(id,9,'192.0.2.2:1111'))
assert.equal(src.api(a.issued,{action:'list'}).instances.length,1)
assert.ok(admin(src,'port',{proto:'tcp',port:1194,remove:true}).error)
admin(src,'port',{proto:'udp',port:7001,enabled:0,tunnel:'stopped.example.org'})
assert.ok(admin(src,'port',{proto:'udp',port:1234,dns:'1.1.1.1\ninvalid'}).error)
assert.equal(admin(src,'port',{...change,editDomain:false,editInbound:true,previousProto:'udp',previousPort:1194,dns:'9.9.9.9'}).instances[0].dns,'9.9.9.9')
const backup=admin(src,'exportSubs')
const {records}=backup
assert.equal(backup.inbounds.length,3)
assert.equal(backup.version,2)
assert.ok(admin(dst,'importSub',{record:records[0]}).error)
assert.equal(admin(dst,'list').users.length,0)
assert.ok(!JSON.stringify(records).includes('vpn.example.org'))
const html=fs.readFileSync('index.html','utf8')
const script=html.split('<script>')[1].split('</script>')[0]
const ids=new Map([...html.matchAll(/ id=([a-zA-Z]+)/g)].map(([,id])=>[id,{value:'',children:[{},{},{},{},{}],lastElementChild:{},firstElementChild:{}}]))
const context=vm.createContext({document:{getElementById:id=>ids.get(id)},setInterval(){},Blob,crypto,TextEncoder,TextDecoder,Uint8Array})
vm.runInContext(script,context)
const encrypt=context.cryptBackup
const encoded=new TextEncoder().encode(JSON.stringify(backup))
const blob=await encrypt('demo-test-password',encoded)
let downloaded,clicks=0
context.URL={createObjectURL:b=>{downloaded=b;return 'blob:test'}}
context.document.createElement=()=>({click(){clicks++}})
context.setTimeout=()=>{}
context.fetch=async()=>({ok:true,json:async()=>backup})
await ids.get('exportSubs').onclick()
assert.equal(clicks,1)
assert.deepEqual(JSON.parse(await downloaded.text()),backup)
assert.equal((await context.decodeBackup(downloaded,'')).records.length,records.length)
assert.equal((await context.decodeBackup(blob,'demo-test-password')).records.length,records.length)
const bytes=new Uint8Array(await blob.arrayBuffer())
const plain=await encrypt('demo-test-password',bytes,true)
await assert.rejects(encrypt('incorrect-password',bytes,true))
bytes[bytes.length-1]^=1
await assert.rejects(encrypt('demo-test-password',bytes,true))
const payload=context.readBackup(JSON.parse(new TextDecoder().decode(plain)))
assert.throws(()=>context.readBackup({...payload,inbounds:payload.inbounds.slice(0,1)}))
assert.equal(context.readBackup(records).legacy,true)
const send=(action,p)=>{
 const res=admin(dst,action,p)
 if(res.error)throw Error(res.error)
 return res
}
send('port',{proto:'tcp',port:2222})
const restore=keep=>context.restoreInbounds(payload.inbounds,send('list').instances,keep,send,()=>{})
await restore(true)
const listeners=send('list').instances
assert.equal(listeners.length,4)
assert.equal(listeners.find(x=>x.slot===10).binding,'all')
assert.equal(listeners.find(x=>x.slot===10).tuning,'latency')
assert.equal(listeners.find(x=>x.slot===10).dns,'8.8.8.8,8.8.4.4')
assert.equal(listeners.find(x=>x.slot===8).dns,'9.9.9.9')
assert.equal(listeners.find(x=>x.slot===9).dns,'1.1.1.1,1.0.0.1')
assert.equal(listeners.find(x=>x.slot===10).tunnel,'tcp.example.org')
assert.equal(listeners.find(x=>x.port===7001).enabled,0)
await restore(false)
assert.ok(send('list').instances.every(x=>!x.tunnel))
assert.equal(send('list').instances.length,4)
for(const record of payload.records){
 assert.ok(admin(dst,'importSub',{record}).restored)
 assert.ok(admin(dst,'importSub',{record}).skipped)
}
const imported=dst.api('sub:'+link,{action:'list'})
assert.equal(dst.api(a.issued,{action:'list'}).users[0].maxConnections,3)
assert.deepEqual(imported.options,[{proto:'tcp',port:1194}])
const migrated=dst.api(a.issued,{action:'list'}).users[0]
assert.deepEqual(migrated.inbounds,['tcp:1194'])
assert.equal(dst.admit(migrated.id,9,'192.0.2.2:2222'),false)
assert.equal(dst.admit(migrated.id,10,'192.0.2.2:2222'),true)
assert.equal(dst.admit(migrated.id,8,'192.0.2.2:2222'),false)
assert.equal(imported.used,46)
assert.equal(imported.name,'Alex')
assert.ok(!imported.external)
assert.equal(dst.api(a.issued,{action:'list'}).users.length,1)
assert.ok(admin(dst,'importSub',{record:{...records[0],link:'bad'}}).error)
assert.ok(admin(dst,'list').users.length===2)
admin(src,'rotateLink',{id})
assert.ok(sub('list').error)
const next=admin(src,'link',{id}).link
assert.notEqual(link,next)
admin(src,'delete',{id})
assert.ok(src.api('sub:'+next,{action:'list'}).error)
const samples=[{total:0,idle:0},{total:1000,idle:610,cores:1,ram:100,used:60}]
const m=hostMonitor(()=>samples.shift())()
assert.equal(m.cpu,39)
assert.match(context.meters(m),/60%/)
context.portal({...imported,demo:false})
for(const ext of ['msi','apk'])assert.ok(ids.get('portal').innerHTML.includes('href="/downloads/openvpn.'+ext+'"'))
assert.match(ids.get('portal').innerHTML,/Download .ovpn/)
assert.doesNotMatch(ids.get('portal').innerHTML,/New customer/)
console.log('Inbound recreation, remapping, admission, link isolation, replacement, rotation, encrypted migration, deduplication, CPU and RAM passed')

const legacy=new DatabaseSync(':memory:')
legacy.exec("CREATE TABLE instances(slot INTEGER PRIMARY KEY);INSERT INTO instances VALUES(8),(9);CREATE TABLE tunnel_hosts(owner TEXT,host TEXT);INSERT INTO tunnel_hosts VALUES('*','old.example.org'),('alice','alice.example.org')")
initInboundDomains(legacy)
assert.equal(legacy.prepare('SELECT COUNT(*) AS n FROM inbound_domains WHERE host=?').get('old.example.org').n,2)
legacy.exec("DELETE FROM instances WHERE slot=9;UPDATE inbound_domains SET host='' WHERE slot=8")
initInboundDomains(legacy)
assert.equal(legacy.prepare("SELECT COUNT(*) AS n FROM inbound_domains WHERE host<>''").get().n,0)
legacy.close()
console.log('Inbound domain migration and clearing passed')

{
const header='client\ndev tun\nproto tcp\nremote 192.0.2.1 1443\nresolv-retry infinite\nnobind\npersist-key\npersist-tun\nremote-cert-tls server\nauth SHA512\nignore-unknown-option block-outside-dns\nverb 3\n'
const blocks='\n<cert>\nCertificate:\n    Data:\nTEST\n</cert>\n\n<key>\nKEY\n</key>\n\n<ca>\nCA\n</ca>\n\n<tls-crypt>\nSTATIC\n</tls-crypt>\n'
const inline='# Easy-RSA Inline file\n# fingerprint\n'+blocks.replace('STATIC','# Easy-RSA TLS-CRYPT Key\n#\nSTATIC')
for(const protocol of ['tcp','udp']){
 const original=managedProfile(header,protocol,1443,'',inline)
 assert.equal(original,header.replace('proto tcp','proto '+protocol)+blocks)
 assert.equal(managedProfile(header,protocol,1443,'edge.example.org',inline),original.replace('192.0.2.1','edge.example.org'))
}
console.log('Nyr formatting and byte-for-byte domain-only changes passed')
}

assert.equal(context.profileFilename('A/B:C'),'A_B_C.ovpn')
assert.equal(context.profileFilename('NUL'),'_NUL.ovpn')
assert.equal(context.profileFilename('Alex.ovpn'),'Alex.ovpn')
let filename
context.document.createElement=()=>({click(){filename=this.download}})
context.fetch=async()=>({json:async()=>({profile:'sample'})})
for(const [state,fields,expected] of [
 [{users:[{id:'a',name:'Alex'},{id:'b',name:'mobin'}]},{id:'b',proto:'tcp'},'mobin.ovpn'],
 [{subscription:true,name:'Mina'},{proto:'custom'},'Mina.ovpn'],
 [{subscription:true,name:'Sam'},{proto:'udp'},'Sam.ovpn']
]){
 context.state=state
 vm.runInContext('data=state',context)
 assert.ok(await context.api('profile',fields))
 assert.equal(filename,expected)
 assert.equal(await downloaded.text(),'sample')
}
console.log('Client filenames and unchanged profile contents passed')
