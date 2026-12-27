import assert from 'node:assert/strict'
import {main} from './panel.mjs'
import {checkProfile,hostMonitor} from './subscriptions.mjs'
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
const updated=file.replace('1194','5500')
admin(src,'replaceProfile',{id,profile:updated})
assert.equal(sub('profile').profile,updated)
admin(src,'toggle',{id})
assert.ok(sub('profile').error)
admin(src,'toggle',{id})
src.meter(id,'a',12,34,2)
const {records}=admin(src,'exportSubs')
assert.ok(!JSON.stringify(records).includes('vpn.example.org'))
const html=fs.readFileSync('index.html','utf8')
const script=html.split('<script>')[1].split('</script>')[0]
const ids=new Map([...html.matchAll(/ id=([a-zA-Z]+)/g)].map(([,id])=>[id,{value:'',children:[{},{},{},{}],lastElementChild:{},firstElementChild:{}}]))
const context=vm.createContext({document:{getElementById:id=>ids.get(id)},setInterval(){},Blob,crypto,TextEncoder,TextDecoder,Uint8Array})
vm.runInContext(script,context)
const encrypt=context.cryptBackup
const encoded=new TextEncoder().encode(JSON.stringify(records))
const blob=await encrypt('demo-test-password',encoded)
const bytes=new Uint8Array(await blob.arrayBuffer())
const plain=await encrypt('demo-test-password',bytes,true)
await assert.rejects(encrypt('incorrect-password',bytes,true))
bytes[bytes.length-1]^=1
await assert.rejects(encrypt('demo-test-password',bytes,true))
for(const record of JSON.parse(new TextDecoder().decode(plain))){
 assert.ok(admin(dst,'importSub',{record}).restored)
 assert.ok(admin(dst,'importSub',{record}).skipped)
}
const imported=dst.api('sub:'+link,{action:'list'})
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
assert.match(ids.get('portal').innerHTML,/Download .ovpn/)
assert.doesNotMatch(ids.get('portal').innerHTML,/New customer/)
console.log('Link isolation, replacement, rotation, encrypted migration, deduplication, CPU and RAM passed')
