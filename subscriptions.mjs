import os from 'node:os'
import {isIPv4} from 'node:net'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'

export function sampleHost(){
  const cpus=os.cpus()
  const ticks=cpus.reduce((a,{times})=>({
    idle:a.idle+times.idle,
    total:a.total+Object.values(times).reduce((x,y)=>x+y,0)
  }),{idle:0,total:0})
  let total=os.totalmem(),free=os.freemem()
  if(process.platform==='linux'){
    try{
      const kB=fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)/m)
      if(kB)free=Number(kB[1])*1024
    }catch{}
  }
  return {...ticks,cores:cpus.length,ram:total,used:Math.max(0,total-free),uptime:Math.floor(os.uptime())}
}
export function hostMonitor(read=sampleHost){
  let previous=read(),cpu=null,trend=[]
  return ()=>{
    const current=read(),elapsed=current.total-previous.total
    if(elapsed>=Math.max(1,current.cores)*800){
      cpu=Math.max(0,Math.min(100,Math.round(100*(1-(current.idle-previous.idle)/elapsed))))
      trend=[...trend,cpu].slice(-30)
      previous=current
    }
    const {cores,used,ram,uptime}=current
    return {cpu,cores,used,ram,uptime,trend}
  }
}

const random=()=>randomBytes(32).toString('hex')
const validKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
export function validRecord(x){
  return x&&typeof x.name==='string'&&x.name.trim().length>0&&x.name.length<=60&&
    Number.isInteger(x.maxConnections??0)&&(x.maxConnections??0)>=0&&(x.maxConnections??0)<=65535&&
    validKey(x.link)&&validKey(x.secret)&&[0,1].includes(x.disabled)&&
    [x.cap,x.up,x.down,x.seconds,x.exp].every(n=>Number.isSafeInteger(n)&&n>=0)&&
    Number.isFinite(x.hours)&&x.hours>=0&&x.hours<=1e6&&x.exp<=253402300799
}

// External profiles are delivered as downloads only. Never invoke OpenVPN with an upload.
export function checkProfile(raw){
  if(typeof raw!=='string'||raw.length>65536||/[^\x09\x0a\x0d\x20-\x7e]/.test(raw))return false
  let block='',remote=false,client=false
  const allowed=new Set('client dev dev-type proto remote remote-random resolv-retry nobind persist-key persist-tun remote-cert-tls verify-x509-name auth auth-nocache cipher data-ciphers data-ciphers-fallback tls-version-min tls-cipher tls-ciphersuites key-direction verb mute mute-replay-warnings explicit-exit-notify keepalive ping ping-restart tun-mtu mssfix pull route-delay'.split(' '))
  for(const src of raw.split(/\r\n?|\n/)){
    const line=src.trim()
    if(!line||/^[#;]/.test(line))continue
    if(block){
      if(line==='</'+block+'>')block=''
      else if(/[<>\\]/.test(line))return false
      continue
    }
    const tag=line.match(/^<(ca|cert|key|tls-crypt|tls-auth|tls-crypt-v2)>$/)
    if(tag){block=tag[1];continue}
    if(/[\\<>]/.test(line))return false
    if(line==='ignore-unknown-option block-outside-dns'||line==='block-outside-dns'||line==='auth-user-pass')continue
    const name=line.split(/\s+/)[0]
    if(!allowed.has(name))return false
    if(line==='client')client=true
    if(name==='remote'&&/^remote\s+[a-z0-9.:-]+(\s+\d{1,5})?(\s+[a-z0-9-]+)?$/i.test(line))remote=true
  }
  return !block&&client&&remote
}

export function domainName(value){
  if(typeof value!=='string'||/[\x00-\x1f\x7f]/.test(value))throw Error('Invalid domain')
  const host=value.trim().toLowerCase()
  if(!host)return ''
  const labels=host.split('.')
  if(host.length>253||labels.length<2||!/[a-z]/.test(labels.at(-1))||
     !labels.every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)))
    throw Error('Enter a hostname such as vpn.example.com without a protocol, path or port.')
  return host
}

// A VPN endpoint can be a bare IPv4 or hostname, unlike an ACME domain.
export function endpointHost(value){
  if(typeof value==='string'&&isIPv4(value.trim()))return value.trim()
  return domainName(value)
}

// Preserve original line endings, inline keys, comments and per-remote port/protocol.
export function remoteHost(profile,value){
  const domain=endpointHost(value)
  if(!domain)return profile
  let block=''
  return profile.split(/(\r\n|\r|\n)/).map(line=>{
    if(block){
      if(line.trim()==='</'+block+'>')block=''
      return line
    }
    const start=line.trim().match(/^<([\w-]+)>$/)
    if(start){block=start[1];return line}
    return line.replace(/^([ \t]*remote[ \t]+)\S+/,(_,prefix)=>prefix+domain)
  }).join('')
}

export function managedProfile(template,protocol,port,host,inline=''){
  const client=template.replace(/^proto .+$/m,'proto '+protocol)
    .replace(/^(remote \S+) \d+/m,(_,remote)=>remote+' '+port)
  return (remoteHost(client,host)+inline).replace(/^#[^\n]*(?:\n|$)/gm,'')
}

export function subscriptions(db){
  db.exec('CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, replacement TEXT)')
  const lookup=db.prepare('SELECT * FROM links WHERE id=?')
  function ensure(id){
    let row=lookup.get(id)
    if(!row){
      db.prepare('INSERT INTO links(id,token) VALUES(?,?)').run(id,random())
      row=lookup.get(id)
    }
    return row
  }
  return {
    find:key=>validKey(key)?db.prepare('SELECT users.* FROM links JOIN users USING(id) WHERE token=?').get(key):null,
    lookup:id=>lookup.get(id),
    issue(id,rotate=false){
      if(rotate)db.prepare('UPDATE links SET token=? WHERE id=?').run(random(),id)
      return ensure(id).token
    },
    replace(id,raw){
      if(raw!==null&&!checkProfile(raw))return {error:'Use a self-contained .ovpn file up to 64 KiB with supported client directives.'}
      ensure(id)
      db.prepare('UPDATE links SET replacement=? WHERE id=?').run(raw,id)
      return {ok:true}
    },
    remove:id=>{db.prepare('DELETE FROM links WHERE id=?').run(id)},
    exportAll(){
      return db.prepare('SELECT * FROM users ORDER BY id').all().map(({id,...user})=>{
        const entry=ensure(id)
        return {...user,link:entry.token,external:!!entry.replacement}
      })
    },
    restore(record,issueCertificate){
      if(!validRecord(record))return {error:'Invalid customer record'}
      if(db.prepare('SELECT id FROM links WHERE token=?').get(record.link)||
         db.prepare('SELECT id FROM users WHERE secret=?').get(record.secret))return {skipped:true}
      const id='h'+random().slice(0,24)
      issueCertificate(id)
      db.exec('BEGIN IMMEDIATE')
      try{
        const {name,secret,cap,hours,exp,disabled,up,down,seconds,link}=record
        db.prepare('INSERT INTO users(id,name,secret,cap,hours,exp,disabled,up,down,seconds) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,name,secret,cap,hours,exp,disabled,up,down,seconds)
        db.prepare('INSERT INTO links(id,token) VALUES(?,?)').run(id,link)
        db.prepare('UPDATE users SET maxConnections=?,inboundKeys=?,lockedIp=? WHERE id=?').run(record.maxConnections??1,JSON.stringify(record.inbounds),record.lockedIp??'',id)
        db.exec('COMMIT')
        return {restored:true}
      }catch(e){db.exec('ROLLBACK');throw e}
    }
  }
}

export function initInboundDomains(db){
  db.exec('PRAGMA foreign_keys=ON')
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='inbound_domains'").get())return
  db.exec('BEGIN IMMEDIATE')
  try{
    db.exec("CREATE TABLE inbound_domains(slot INTEGER PRIMARY KEY REFERENCES instances(slot) ON DELETE CASCADE,host TEXT NOT NULL)")
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='tunnel_hosts'").get()){
      const global=db.prepare("SELECT host FROM tunnel_hosts WHERE owner='*'").get()
      if(global?.host)db.prepare('INSERT INTO inbound_domains SELECT slot,? FROM instances').run(endpointHost(global.host))
    }
    db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
}
