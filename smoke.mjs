import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {main,reason} from './panel.mjs'
import {config,rebind,vpsDns,routes,managedConfig,subnet6} from './instances.mjs'
const {admin,api,meter,one,recordStatus}=main(true)
const call=(action,args={})=>api(admin,{action,...args})
const a=call('save',{name:'Sam',gb:1,hours:10,exp:0})
const id=a.users[0].id
const tcp={port:1194,proto:'tcp'}
assert.equal(call('port',tcp).instances.length,2)
assert.ok(call('port',tcp).error)
assert.ok(call('port',{proto:'udp',port:8787}).error)
assert.match(config({slot:9,...tcp}),/proto tcp\n/)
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

const lock=(ip,previous='')=>adminIps('lockIp',{id:client.id,ip,previous})
assert.ok(lock('999.1.1.1').error)
assert.ok(lock('192.0.2.44').ok)
assert.ok(lock('192.0.2.45').error)
assert.equal(ips().lockedIp,'192.0.2.44')
adminIps('port',{proto:'tcp',port:1443})
assert.equal(clientSim.admit(client.id,8,'192.0.2.45:1122'),false)
assert.equal(clientSim.admit(client.id,9,'192.0.2.45:1122'),false)
assert.ok(clientSim.admit(client.id,9,'192.0.2.44:9844'))
assert.ok(ips().recent.every(x=>x.ip==='192.0.2.44'))
assert.equal(adminIps('ipLog').entries.filter(x=>x.outcome==='IP blocked').length,2)
for(const action of ['lockIp','ipLog'])assert.equal(clientSim.api('sub:'+subToken,{action,id:client.id,previous:'192.0.2.44',ip:''}).error,'Forbidden')
const portable=adminIps('exportSubs')
assert.equal(portable.records[0].lockedIp,'192.0.2.44')
assert.ok(!JSON.stringify(portable).includes('192.0.2.45'))
const restored=main(true)
restored.api(restored.admin,{action:'port',proto:'tcp',port:1443})
assert.ok(restored.api(restored.admin,{action:'importSub',record:portable.records[0]}).restored)
const moved=restored.api(restored.admin,{action:'list'}).users[0]
assert.equal(moved.lockedIp,'192.0.2.44')
assert.ok(!restored.admit(moved.id,8,'192.0.2.45:1122'))
assert.ok(lock('','192.0.2.44').ok)
assert.ok(clientSim.admit(client.id,8,'192.0.2.45:1122'))
adminIps('delete',{id:client.id})
assert.equal(adminIps('ipLog').entries.length,0)
console.log('IP lock, rejection logs, authorization, restore, unlock and deletion passed')

const detected=routes((_,family)=>family==='-4'?'default dev eth0 src 192.0.2.1':'default dev eth0 src 2001:db8::1')
const dual={...old,...detected}
const generated=config(dual)
assert.match(generated,/^local 192\.0\.2\.1\nport 1194\nproto udp\n/)
assert.match(generated,/server-ipv6 fddd:1194:1194:1194::\/64/)
assert.notEqual(subnet6(8),subnet6(9))
assert.match(generated,/redirect-gateway def1 ipv6 bypass-dhcp/)
assert.match(generated,/verb 3\ncrl-verify crl.pem\nexplicit-exit-notify/)
assert.doesNotMatch(config({...old,proto:'tcp'}),/explicit-exit-notify|server-ipv6/)
const previousBody=config(old).replace('proto udp','proto udp4').replace('verb 3\n','').replace('explicit-exit-notify\n','')
assert.ok(managedConfig(previousBody,dual))
assert.ok(managedConfig(generated,old))
assert.ok(!managedConfig(previousBody+'custom\n',dual))
assert.match(html,/select id=dns><option value="vps">Default VPS DNS/)
console.log('Nyr listener defaults, IPv6 subnets and legacy configuration checks passed')

const tcpConfig={...dual,proto:'tcp'}
const tcpBody=config(tcpConfig)
assert.match(tcpBody,/proto tcp\ndev /)
assert.doesNotMatch(generated,/tcp-nodelay/)
const priorTcp=tcpBody.replace('proto tcp\n','proto tcp\ntcp-nodelay\n')
assert.ok(managedConfig(priorTcp,tcpConfig))
assert.ok(!managedConfig(priorTcp+'custom\n',tcpConfig))
assert.match(html,/select id=protocol><option value=tcp>/)
console.log('TCP rollback, default and config upgrade checks passed')

const repaired={...tcpConfig,dns:'vps:9.9.9.9,1.1.1.1'}
const malformed=config(repaired).replace('push "dhcp-option DNS 9.9.9.9"\npush "dhcp-option DNS 1.1.1.1"','push "dhcp-option DNS vps"')
assert.ok(malformed.includes('DNS vps'))
assert.ok(managedConfig(malformed,repaired))
assert.ok(!managedConfig(malformed+'custom\n',repaired))
assert.throws(()=>config({...repaired,dns:'vps'}))
console.log('Broken VPS DNS detection and repair checks passed')

const wildcard={...tcpConfig,binding:'all',tuning:'latency'}
assert.doesNotMatch(config(wildcard),/^local /m)
assert.match(config(wildcard),/tcp-nodelay/)
assert.ok(managedConfig(tcpBody.replace(/^local .*\n/,''),{...tcpConfig,binding:'all'}))
assert.ok(managedConfig(config(wildcard),wildcard))
assert.match(config({...dual,tuning:'fast'}),/fast-io/)
assert.match(config({...dual,tuning:'small'}),/mssfix 1360/)
const tuneSim=main(true)
const tune=p=>tuneSim.api(tuneSim.admin,{action:'port',...p})
const editUdp={slot:8,port:1194,proto:'udp',editInbound:true,previousProto:'udp',previousPort:1194}
assert.ok(tune({...editUdp,tuning:'latency'}).error)
assert.ok(tune({...editUdp,binding:'bogus'}).error)
assert.equal(tune({...editUdp,tuning:'fast',binding:'all'}).instances[0].tuning,'fast')
assert.equal(tune({...editUdp,tuning:'standard'}).instances[0].binding,'all')
assert.equal(tune({...editUdp,proto:'tcp',tuning:'latency'}).instances[0].tuning,'latency')
console.log('Backhaul binding and per-protocol performance settings passed')

for(const proto of ['tcp','udp']){
 const n={proto,port:2083,binding:'all',tuning:'nyr',tunnel:'vpn.example.org'}
 const added=tune(n).instances.at(-1)
 assert.equal(added.tuning,'nyr')
 assert.ok(tune({...n,tuning:'standard'}).error)
 const body=config({...added,local:'192.0.2.1'})
 assert.ok(managedConfig(body,added))
 assert.ok(body.includes('ifconfig-pool-persist ipp-hades'+added.slot+'.txt'))
 assert.doesNotMatch(body,/duplicate-cn|^local |tcp-nodelay|fast-io/m)
 assert.match(body,/client-connect /)
 assert.equal(tune({...n,toggle:true}).instances.at(-1).enabled,0)
 assert.equal(tune({...n,toggle:true}).instances.at(-1).enabled,1)
}
assert.match(config(tcpConfig),/duplicate-cn/)
console.log('Nyr TCP and UDP coexistence and isolated defaults passed')

import {managedProfile as nyrProfile} from './subscriptions.mjs'
{
ids.get('createInbound').reset=()=>{}
ids.get('inbound').showModal=()=>{}
const context=vm.createContext({document:{getElementById:id=>ids.get(id)},setInterval(){}})
vm.runInContext(html.split('<script>')[1].split('</script>')[0],context)
context.capture=(_action,p)=>{context.payload=p;return false}
vm.runInContext("api=capture;editingInbound=null;$('protocol').value='nyr';$('protocol').onchange()",context)
assert.equal(ids.get('nyrField').hidden,false)
assert.equal(ids.get('performanceField').hidden,true)
ids.get('nyrTransport').value='udp'
ids.get('portNumber').value='2083'
ids.get('binding').value='all'
ids.get('dns').value='1.1.1.1'
ids.get('tunnel').value='vpn.example.org'
await ids.get('createInbound').onsubmit({preventDefault(){}})
assert.equal(context.payload.proto,'udp')
assert.equal(context.payload.tuning,'nyr')
const fixture=main(true)
const adminAction=(action,p)=>fixture.api(fixture.admin,{action,...p})
const listener=adminAction('port',context.payload).instances.at(-1)
const client=adminAction('save',{name:'Nyr test',inbounds:['udp:2083'],gb:1,hours:1,exp:0})
assert.ok(client.issued)
assert.ok(!fixture.admit(client.users[0].id,8,'192.0.2.3:4321'))
assert.ok(fixture.admit(client.users[0].id,listener.slot,'192.0.2.3:4321'))
assert.equal(adminAction('exportSubs',{}).inbounds.at(-1).tuning,'nyr')
context.openInbound(listener)
assert.equal(ids.get('protocol').value,'nyr')
assert.equal(ids.get('nyrTransport').value,'udp')
assert.equal(nyrProfile('proto tcp\nremote old.example.org 1194\n',listener.proto,listener.port,listener.tunnel),'proto udp\nremote vpn.example.org 2083\n')
console.log('Nyr web form, customer creation, export and profile passed')
}

import {repairNyr,checkNyrTcp} from './instances.mjs'
{
 const x={slot:12,proto:'tcp',port:2083,enabled:1,tuning:'nyr',local:'192.0.2.1',binding:'route'}
 const path='/etc/openvpn/server/hades12.conf'
 const files={[path]:config(x)}
 const mock={existsSync:p=>p in files,readFileSync:p=>files[p],writeFileSync:(p,v)=>files[p]=v}
 const ops=[]
 const apply=(i,op)=>ops.push([i.slot,op])
 const fail=()=>{throw Error('refused')}
 assert.throws(()=>repairNyr(x,assert.fail,mock,apply,fail),/restored/)
 assert.equal(files[path],config(x))
 assert.equal(files[path+'.bak'],config(x))
 ops.length=0
 let saved=false
 assert.ok(repairNyr(x,()=>saved=true,mock,apply,()=>{}))
 assert.ok(saved)
 assert.deepEqual(ops,[[12,'stop'],[12,'start']])
 assert.doesNotMatch(files[path],/^local /m)
 assert.equal(repairNyr({...x,binding:'all'},assert.fail,mock,assert.fail,()=>{}),false)
 assert.throws(()=>repairNyr({...x,tuning:'standard'},assert.fail),/Nyr TCP/)
 assert.throws(()=>repairNyr({...x,proto:'udp'},assert.fail),/Nyr TCP/)
 checkNyrTcp(x,(bin,...args)=>{
   if(bin==='ss')return 'LISTEN 0 32 0.0.0.0:2083 0.0.0.0:* users:(("openvpn",pid=123,fd=6))'
   assert.equal(args.at(-1),'2083')
 })
 assert.equal(api(a.issued,{action:'repairNyr',...tcp}).error,'Forbidden')
 assert.match(call('repairNyr',{...tcp,slot:9}).error,/Nyr TCP/)
 console.log('Nyr localhost repair, rollback and isolation passed')
}

{
 const sim=main(true)
 const add=p=>sim.api(sim.admin,{action:'port',tuning:'nyr',...p}).instances.at(-1)
 for(const port of [1193,2083]){
   const x=add({proto:'tcp',port})
   assert.equal(x.binding,'all')
   assert.doesNotMatch(config({...x,local:'192.0.2.1'}),/^local /m)
   assert.ok(managedConfig(config({...x,local:'192.0.2.1',binding:'route'}),x))
   assert.equal(add({proto:'tcp',port,slot:x.slot,editInbound:true,previousProto:'tcp',previousPort:port}).binding,'all')
 }
 assert.equal(add({proto:'udp',port:1193}).binding,'all')
 assert.equal(add({proto:'tcp',port:443,tuning:'standard'}).binding,'all')
 assert.equal(add({proto:'udp',port:443,tuning:'standard'}).binding,'all')
 assert.equal(add({proto:'tcp',port:1443,binding:'route'}).binding,'route')
 console.log('All inbound defaults and explicit route binding passed')
}
