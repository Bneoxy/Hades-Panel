import {isIPv4,isIPv6} from 'node:net'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const run=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8',timeout:15000})
export function vpsDns(read=path=>fs.readFileSync(path,'utf8')){
 for(const path of ['/etc/resolv.conf','/run/systemd/resolve/resolv.conf']){
  let text
  try{text=read(path)}catch{continue}
  const addresses=new Set()
  for(const line of text.split('\n')){
   const ip=line.match(/^\s*nameserver\s+([^\s#;]+)/)?.[1]
   if(!ip||!isIPv4(ip)||/^(0|127|169\.254)\./.test(ip)||Number(ip.split('.')[0])>=224)continue
   addresses.add(ip)
   if(addresses.size===2)break
  }
  if(addresses.size)return [...addresses].join(',')
 }
 return ''
}
export function routes(exec=run){
 const source=(family,target)=>{
  try{return exec('ip',family,'route','get',target).match(/\bsrc\s+(\S+)/)?.[1]}catch{return ''}
 }
 const local=source('-4','1.1.1.1')
 const v6=source('-6','2606:4700:4700::1111')
 return {local:isIPv4(local)?local:'',ipv6:isIPv6(v6)&&/^[23]/.test(v6)?v6:''}
}
export const subnet6=slot=>'fddd:1194:1194:'+(0x1194+slot-8).toString(16)+'::/64'
function legacyConfig(x){
 return config({...x,local:'',ipv6:''})
  .replace(/^proto .+$/m,'proto '+(x.proto==='tcp'?'tcp4-server':'udp4'))
  .replace('verb 3\n','').replace('explicit-exit-notify\n','')
}
export function managedConfig(body,x){
 // Normalize only the broken DNS line before the full managed-file comparison.
 if(body.includes('push "dhcp-option DNS vps"\n')){
   const lines=config(x).split('\n').filter(line=>line.startsWith('push "dhcp-option DNS ')).join('\n')
   body=body.replace('push "dhcp-option DNS vps"\n',lines+'\n')
 }
 const legacy=legacyConfig(x)
 if(body===legacy||body===legacy.replace('duplicate-cn\n',''))return true
 const local=body.match(/^local (\S+)\n/)?.[1]||''
 if(local&&!isIPv4(local))return false
 const expected=config({...x,binding:'route',local,ipv6:body.includes('\nserver-ipv6 ')})
 return body===expected||(x.proto==='tcp'&&x.tuning!=='latency'&&body===expected.replace('proto tcp\n','proto tcp\ntcp-nodelay\n'))
}
// Adopt DNS drift only when every other directive still identifies our managed file.
export function reconciledDns(body,x){
 if(managedConfig(body,x))return x.dns
 const lines=body.match(/^push "dhcp-option DNS [^"\n]+"$/gm)||[]
 const dns=lines.map(line=>line.slice('push "dhcp-option DNS '.length,-1))
 if(!dns.length||dns.length>2||!dns.every(isIPv4)||new Set(dns).size!==dns.length)return null
 const candidate=dns.join(',')
 return managedConfig(body,{...x,dns:candidate})?candidate:null
}
export function config({slot,proto,port,local,ipv6,binding='route',tuning='standard',dns="1.1.1.1,1.0.0.1"}){
if(!dns.replace(/^vps:/,'').split(',').every(isIPv4))throw Error('Invalid DNS resolver')
const flags=proto==='tcp'?(tuning==='latency'?'tcp-nodelay\n':''):
  tuning==='fast'?'fast-io\n':tuning==='small'?'mssfix 1360\n':''
return (binding!=='all'&&local?'local '+local+'\n':'')+`port ${port}
proto ${proto}
${flags}dev hades${slot}
dev-type tun
${tuning==='nyr'?'':'duplicate-cn\n'}ca ca.crt
cert server.crt
key server.key
dh dh.pem
auth SHA512
tls-crypt tc.key
topology subnet
server 10.${slot}.0.0 255.255.255.0
${ipv6?'server-ipv6 '+subnet6(slot)+'\n':''}push "redirect-gateway def1 ${ipv6?'ipv6 ':''}bypass-dhcp"
${tuning==='nyr'?'ifconfig-pool-persist ipp-hades'+slot+'.txt\n':''}${dns.replace(/^vps:/,'').split(',').map(ip=>'push "dhcp-option DNS '+ip+'"').join('\n')}
push "block-outside-dns"
keepalive 10 120
user nobody
group nogroup
persist-key
persist-tun
verb 3
crl-verify crl.pem
${proto==='udp'?'explicit-exit-notify\n':''}management /run/hades/control${slot} unix
management-client-user root
script-security 2
client-connect "/opt/hades/hook up ${slot}"
client-disconnect "/opt/hades/hook down ${slot}"
`
}
export function available(slot,proto,port){
 const net='10.'+slot+'.0.0/24'
 return !run('ss','-Hln'+proto[0],'sport = :'+port).trim() &&
 !run('ip','-4','route','show','root',net).trim() &&
 !run('ip','-4','route','show','match',net).split('\n').some(x=>x&&!x.startsWith('default'))
}
export function service(x,op){
 const unit='openvpn-server@hades'+x.slot
 const path='/etc/openvpn/server/hades'+x.slot+'.conf'
 const firewall=action=>run('/opt/hades/firewall',action,String(x.slot),x.proto,String(x.port),x.local||'',x.ipv6||'',subnet6(x.slot),x.tuning||'standard')
 if(op==='start'){
  const drop='/etc/systemd/system/'+unit+'.service.d'
  if(!fs.existsSync(drop+'/hades.conf')){
   fs.mkdirSync(drop,{recursive:true})
   fs.writeFileSync(drop+'/hades.conf','[Unit]\nBindsTo=hades.service\nAfter=hades.service\n')
   run('systemctl','daemon-reload')
  }
  const body=config(x)
  if(fs.existsSync(path)){
    const old=fs.readFileSync(path,'utf8')
    if(!managedConfig(old,x))throw Error('Configuration conflict')
  }
  fs.writeFileSync(path,body,{mode:0o600})
  run('systemctl','start',unit)
  try{firewall('up')}catch(e){run('systemctl','stop',unit);try{firewall('down')}catch{};throw e}
 }else{
  run('systemctl','stop',unit)
  firewall('down')
  if(op==='remove')fs.rmSync(path,{force:true})
 }
}

export function rebind(old,next,commit,io=fs,apply=service,exec=run){
 const path='/etc/openvpn/server/hades'+old.slot+'.conf'
 const previous=io.existsSync(path)?io.readFileSync(path,'utf8'):null
 if(previous!==null&&!managedConfig(previous,old))throw Error('Configuration conflict')
 if((old.port!==next.port||old.proto!==next.proto)&&exec('ss','-Hln'+next.proto[0],'sport = :'+next.port).trim())throw Error('Port busy')
 let starting=false
 try{
  if(old.enabled)apply(old,'stop')
  io.writeFileSync(path,config(next),{mode:0o600})
  if(old.enabled){starting=true;apply(next,'start')}
  commit()
 }catch(err){
  try{
   if(starting)apply(next,'stop')
   if(previous===null)io.rmSync(path,{force:true})
   else io.writeFileSync(path,previous)
   if(old.enabled)apply(old,'start')
  }catch{throw Error('Rollback failed. Check OpenVPN service and firewall.')}
  throw Error('Could not apply endpoint. Previous settings restored.')
 }
}

export function checkNyrTcp(x,exec=run){
 const port=String(x.port)
 const lines=exec('ss','-Hlnpt4','sport = :'+port)
 if(!lines.split('\n').some(line=>line.includes('"openvpn"')&&line.trim().split(/\s+/)[3]==='0.0.0.0:'+port))
   throw Error('OpenVPN wildcard listener not found')
 // The bundled Node runtime also works on hosts without netcat.
 exec(process.execPath,'-e',`
   const socket=require('node:net').connect(+process.argv[1],'127.0.0.1')
   socket.setTimeout(1800,()=>process.exit(1))
   socket.on('error',()=>process.exit(1)).on('connect',()=>socket.destroy())
 `,port)
}

export function repairNyr(x,save,io=fs,apply=service,probe=checkNyrTcp){
 if(!x?.enabled||x.proto!=='tcp'||x.tuning!=='nyr')throw Error('Select an active Nyr TCP inbound')
 const path='/etc/openvpn/server/hades'+x.slot+'.conf'
 const body=io.readFileSync(path,'utf8')
 if(!managedConfig(body,x))throw Error('Configuration conflict')
 if(x.binding==='all'&&!/^local /m.test(body)){
   try{probe(x);return false}catch{}
 }
 io.writeFileSync(path+'.bak',body,{mode:0o600})
 rebind(x,{...x,binding:'all'},()=>{probe(x);save()},io,apply)
 return true
}
