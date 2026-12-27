import {isIPv4} from 'node:net'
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
export function config({slot,proto,port,dns="1.1.1.1,1.0.0.1"}){
return `port ${port}
proto ${proto==='tcp'?'tcp4-server':'udp4'}
dev hades${slot}
dev-type tun
duplicate-cn
ca ca.crt
cert server.crt
key server.key
dh dh.pem
auth SHA512
tls-crypt tc.key
topology subnet
server 10.${slot}.0.0 255.255.255.0
push "redirect-gateway def1 bypass-dhcp"
${dns.replace(/^vps:/,'').split(',').map(ip=>'push "dhcp-option DNS '+ip+'"').join('\n')}
push "block-outside-dns"
keepalive 10 120
user nobody
group nogroup
persist-key
persist-tun
crl-verify crl.pem
management /run/hades/control${slot} unix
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
 const firewall=action=>run('/opt/hades/firewall',action,String(x.slot),x.proto,String(x.port))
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
    if(old!==body&&old!==body.replace('duplicate-cn\n',''))throw Error('Configuration conflict')
  }
  fs.writeFileSync(path,body,{mode:0o600})
  run('systemctl','start',unit)
  try{firewall('up')}catch(e){run('systemctl','stop',unit);throw e}
 }else{
  run('systemctl','stop',unit)
  firewall('down')
  if(op==='remove')fs.rmSync(path,{force:true})
 }
}

export function rebind(old,next,commit,io=fs,apply=service,exec=run){
 const path='/etc/openvpn/server/hades'+old.slot+'.conf'
 const previous=io.existsSync(path)?io.readFileSync(path,'utf8'):null
 if(previous!==null&&previous!==config(old)&&previous!==config(old).replace('duplicate-cn\n',''))throw Error('Configuration conflict')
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
