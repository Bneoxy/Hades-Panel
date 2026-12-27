import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {main,reason} from './panel.mjs'
import {config,rebind,vpsDns} from './instances.mjs'
const {admin,api,meter,one,recordStatus}=main(true)
const call=(action,args={})=>api(admin,{action,...args})
const a=call('save',{name:'Sam',gb:1,hours:10,exp:0})
const id=a.users[0].id
const tcp={port:1194,proto:'tcp'}
assert.equal(call('port',tcp).instances.length,2)
assert.ok(call('port',tcp).error)
assert.ok(call('port',{proto:'udp',port:8787}).error)
assert.match(config({slot:9,...tcp}),/proto tcp4-server/)
assert.match(config({slot:8,port:1194,proto:'udp'}),/control8 unix/)
assert.equal(call('port',{...tcp,toggle:true}).instances[1].enabled,0)
assert.equal(call('port',{...tcp,toggle:true}).instances[1].enabled,1)
meter(id,'a',500000000,0,10,false,8)
meter(id,'b',0,500000000,10,false,9)
meter(id,'b',0,500000000,10,true,9)
meter(id,'b',0,500000000,10,true,9)
assert.equal(one(id).seconds,20)
assert.equal(reason(one(id)),'Data limit')
call('topup',{gb:1,id})
assert.equal(reason(one(id)),'')
call('renew',{id,days:10})
assert.ok(one(id).exp>Date.now()/1000)
call('reset',{id})
assert.equal(call('list').history[0].up,500000000)
assert.equal(one(id).down,0)
assert.equal(api(a.issued,{action:'port',...tcp,remove:true}).error,'Forbidden')
assert.equal(api(a.issued,{action:'list'}).audit.length,0)
const html=fs.readFileSync('index.html','utf8')
const ids=new Map([...html.matchAll(/ id=([a-zA-Z]+)/g)].map(([,id])=>[id,{value:'',children:[{},{},{},{},{}],lastElementChild:{},firstElementChild:{}}]))
const context=vm.createContext({document:{getElementById:id=>ids.get(id)},setInterval(){},result:call('list')})
vm.runInContext(html.split('<script>')[1].split('</script>')[0],context)
vm.runInContext("data=result;$('ports').value='8';render()",context)
assert.match(ids.get('list').innerHTML,/Sam/)
assert.equal(ids.get('meters').hidden,true)
vm.runInContext('view=4;render()',context)
assert.equal(ids.get('list').hidden,true)
assert.equal(ids.get('hero').hidden,false)
assert.equal(ids.get('meters').hidden,false)
vm.runInContext('view=0;render()',context)
assert.equal(ids.get('list').hidden,false)
assert.equal(ids.get('hero').hidden,true)
assert.doesNotMatch(html,/Live connections/i)
assert.match(ids.get('list').innerHTML,/badge Unknown/)
recordStatus(8,'END')
recordStatus(9,'END')
const draw=view=>{
 context.result=call('list')
 vm.runInContext('data=result;view='+view+';render()',context)
}
draw(0)
assert.match(ids.get('list').innerHTML,/badge Offline/)
recordStatus(9,['CLIENT_LIST',id,'peer','10.9.0.2','',1,2,'date',Math.floor(Date.now()/1000)].join('\t'))
draw(0)
assert.match(ids.get('list').innerHTML,/badge Online/)
assert.match(ids.get('list').innerHTML,/tcp\/1194/)
draw(1)
assert.match(ids.get('routes').innerHTML,/10\.9\.0\.0\/24/)
assert.match(ids.get('routes').innerHTML,/Running<\/span><\/td><td>1</)
assert.doesNotMatch(ids.get('routes').innerHTML,/data-slot="8" data-op="remove"/)
recordStatus(9,'END')
draw(0)
assert.match(ids.get('list').innerHTML,/badge Offline/)
call('port',{...tcp,toggle:true})
draw(1)
assert.match(ids.get('routes').innerHTML,/Stopped/)
assert.doesNotMatch(ids.get('ports').innerHTML,/TCP/)
context.result=api(a.issued,{action:'list'})
vm.runInContext("data=result;render()",context)
assert.equal(ids.get('tabs').children[1].hidden,true)
assert.equal(ids.get('inbounds').hidden,true)
assert.doesNotMatch(ids.get('list').innerHTML,/Delete/)
vm.runInContext("view=2;render()",context)
assert.match(ids.get('history').innerHTML,/Daily traffic/)
console.log('Instance, concurrent usage, history, renewal and simulated DOM checks passed')

const handlers=[ids.get('list').onclick,ids.get('plan').onsubmit]
for(const path of ['/client','/dashboard','/clients']){
 const ctx=vm.createContext({document:context.document,location:{pathname:path,hash:''},window:{addEventListener(){}},setInterval(){}})
 vm.runInContext(html.split('<script>')[1].split('</script>')[0],ctx)
 assert.doesNotMatch(html,/Client login|Customer access key/)
 if(path==='/clients')assert.equal(ctx.route(),0)
 if(path==='/dashboard')assert.equal(ctx.route(),4)
}
console.log('Route selection passed')

const sim=main(true)
const adminCall=(action,fields)=>sim.api(sim.admin,{action,...fields})
const plan={name:'Trial',gb:5,exp:0,hours:0,maxConnections:2}
const user=adminCall('save',plan).users[0].id
adminCall('port',{proto:'tcp',port:443})
const firstPeer='192.0.2.1:1234',nextPeer='192.0.2.1:1235'
assert.ok(sim.admit(user,8,firstPeer))
assert.ok(sim.admit(user,8,nextPeer))
assert.equal(sim.one(user).maxConnections,2)
assert.equal(adminCall('list').users[0].connected,2)
assert.ok(!sim.admit(user,9,firstPeer))
sim.meter(user,firstPeer,20,10,5)
sim.meter(user,nextPeer,20,20,5)
sim.depart(user,8,firstPeer,21,11,6)
assert.equal(sim.one(user).up,41)
assert.equal(sim.one(user).down,31)
assert.ok(sim.admit(user,9,firstPeer))
assert.ok(!sim.admit(user,8,firstPeer))
assert.ok(adminCall('save',{...plan,id:user,maxConnections:-1}).error)
adminCall('save',{...plan,id:user,maxConnections:0})
assert.ok(sim.admit(user,8,firstPeer))
assert.equal(adminCall('list').users[0].connected,3)
assert.match(config({slot:9,...tcp}),/duplicate-cn/)
assert.match(ids.get('routes').innerHTML,/Tunneled domain/)
assert.doesNotMatch(html,/Subscription settings|id=hostSettings/)
console.log('Same-inbound and cross-inbound admission limits and independent counters passed')

const scoped=adminCall('save',{...plan,name:'Scoped',inbounds:['tcp:443','udp:1194']})
const scopedId=scoped.users.find(x=>x.name==='Scoped').id
assert.ok(sim.admit(scopedId,8,'192.0.2.3:4321'))
assert.ok(sim.admit(scopedId,9,'192.0.2.3:4321'))
assert.equal(sim.api(scoped.issued,{action:'save',id:scopedId,inbounds:['tcp:443']}).error,'Forbidden')
adminCall('save',{...plan,id:scopedId,name:'Scoped',inbounds:['tcp:443']})
assert.ok(!sim.admit(scopedId,8,'192.0.2.3:4321'))
ids.get('edit').showModal=()=>{}
context.result=adminCall('list')
vm.runInContext("data=result;edit(data.users.find(x=>x.name==='Scoped'))",context)
assert.match(ids.get('choices').innerHTML,/tcp:443" checked/)
assert.doesNotMatch(ids.get('choices').innerHTML,/udp:1194" checked/)
console.log('Client create, selection, editing and access checks passed')

;[ids.get('list').onclick,ids.get('plan').onsubmit]=handlers
context.fetch=async(_,options)=>({json:async()=>sim.api(sim.admin,JSON.parse(options.body))})
context.confirm=()=>true
ids.get('edit').close=()=>{}
ids.get('list').onclick({target:{dataset:{id:scopedId,action:'edit'}}})
ids.get('customer').value='Edited'
ids.get('choices').querySelectorAll=()=>[{value:'udp:1194'}]
await ids.get('plan').onsubmit({preventDefault(){}})
assert.equal(sim.one(scopedId).name,'Edited')
const change={editInbound:true,slot:8,previousProto:'udp',previousPort:1194,proto:'tcp',port:8443,tunnel:'vpn.example.org'}
assert.ok(adminCall('port',{...change,port:443}).error)
const changed=adminCall('port',change)
assert.deepEqual(changed.users.find(x=>x.id===scopedId).inbounds,['tcp:8443'])
assert.equal(changed.instances[0].tunnel,change.tunnel)
assert.ok(adminCall('port',change).error)
ids.get('list').onclick({target:{dataset:{id:scopedId,action:'delete'},textContent:'Remove'}})
await new Promise(resolve=>setImmediate(resolve))
assert.ok(!sim.one(scopedId))
const old={slot:8,proto:'udp',port:1194,enabled:1}
let body=config(old)
const io={existsSync:()=>true,readFileSync:()=>body,writeFileSync:(_,v)=>{body=v}}
const ops=[]
assert.throws(()=>rebind(old,change,()=>assert.fail(),io,(x,op)=>{
 ops.push(op+x.port)
 if(x===change&&op==='start')throw Error('failed')
},()=>''),/restored/)
assert.equal(body,config(old))
assert.deepEqual(ops,['stop1194','start8443','stop8443','start1194'])
console.log('Client edit and removal, primary reassignment and simulated rollback passed')

assert.match(config({...old,dns:'9.9.9.9'}),/dhcp-option DNS 9.9.9.9/)
assert.doesNotMatch(config({...old,dns:'9.9.9.9'}),/1\.1\.1\.1/)
assert.match(html,/class=actions.*btn\('edit'.*btn\('delete'/)
assert.match(html,/rel=icon href="\/logo.svg"/)
assert.doesNotMatch(html,/href="\/client"|New key/)

assert.equal(vpsDns(path=>path==='/etc/resolv.conf'?'nameserver 127.0.0.53':'nameserver ::1\nnameserver 10.1.1.1\nnameserver 10.1.1.1\nnameserver 8.8.8.8'),'10.1.1.1,8.8.8.8')
assert.equal(vpsDns(()=>'nameserver 127.0.0.1\nnameserver 169.254.169.254'),'')
assert.match(config({...old,dns:'vps:8.8.8.8'}),/dhcp-option DNS 8.8.8.8/)
assert.match(html,/94\.140\.14\.14,94\.140\.15\.15/)
console.log('AdGuard and VPS resolver fallback passed')

const clientSim=main(true)
const adminIps=(action,fields={})=>clientSim.api(clientSim.admin,{action,...fields})
const client=adminIps('save',plan).users[0]
const peer='192.0.2.44:1122'
const started=Math.floor(Date.now()/1000)
assert.ok(clientSim.admit(client.id,8,peer))
clientSim.recordStatus(8,['CLIENT_LIST',client.id,peer,'10.8.0.2','',1,2,'date',started].join('\t'))
const ips=()=>adminIps('clientIps',{id:client.id})
assert.equal(ips().live[0].ip,'192.0.2.44')
assert.equal(ips().recent[0].endpoint,'udp:1194')
const subToken=adminIps('link',{id:client.id}).link
assert.equal(clientSim.api('sub:'+subToken,{action:'clientIps',id:client.id}).error,'Forbidden')
assert.ok(!JSON.stringify(adminIps('exportSubs')).includes('192.0.2.44'))
clientSim.depart(client.id,8,peer,1,2,1)
assert.equal(ips().live.length,0)
assert.equal(ips().recent.length,1)
const clock=Date.now
try{Date.now=()=>clock()+8*86400000;assert.equal(ips().recent.length,0)}finally{Date.now=clock}
console.log('Admin-only IP history, live disconnect, export exclusion and expiry passed')
