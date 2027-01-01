import fs from 'node:fs'
import {X509Certificate,createPrivateKey,randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'

const read=p=>fs.readFileSync(p,'utf8')
const pem=(text,type)=>text.match(new RegExp('-----BEGIN '+type+'-----[\\s\\S]+?-----END '+type+'-----'))?.[0]
const block=(text,tag)=>text.match(new RegExp('(?:^|\\n)<'+tag+'>\\r?\\n([\\s\\S]*?)\\r?\\n</'+tag+'>(?:\\r?\\n|$)'))?.[1]
const keyMaterial=text=>text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#')).join('\n')
const sameCert=(a,b)=>new X509Certificate(a).fingerprint256===new X509Certificate(b).fingerprint256
const exists=p=>fs.existsSync(p)

export function clientBundle(dir,id,issue,exec=execFileSync){
 if(!/^h[a-f0-9]{24}$/.test(id))throw Error('Invalid managed customer ID')
 const pki=join(dir,'easy-rsa','pki'), cert=join(pki,'issued',id+'.crt'), key=join(pki,'private',id+'.key'),
   inline=join(pki,'inline','private',id+'.inline'), req=join(pki,'reqs',id+'.req')
 const ca=join(dir,'ca.crt'), crl=join(dir,'crl.pem'), tc=read(join(dir,'tc.key'))
 const index=()=>read(join(pki,'index.txt')).split(/\r?\n/).filter(l=>l.split('\t').at(-1)?.endsWith('/CN='+id))
 const verify=(path,purpose)=>exec('openssl',['verify','-purpose',purpose,'-CAfile',ca,'-CRLfile',crl,'-crl_check',path],{timeout:5000,stdio:'ignore'})
 // Check that the issuing CA is the one the live OpenVPN instances trust.
 const authority=new X509Certificate(read(ca))
 if(!authority.ca||!sameCert(read(join(pki,'ca.crt')),read(ca)))throw Error('VPN CA mismatch; restore the matching PKI backup')
 const records=index()
 let repaired=false
 if(!exists(cert)||!exists(key)){
  // Do not create a second certificate for a recorded identity or overwrite partial keys.
  if(records.some(l=>l.startsWith('R\t')))throw Error('Client certificate revoked; administrator recovery required')
  if(records.length||[cert,key,inline,req].some(exists))throw Error('Incomplete client PKI; restore the missing files from backup')
  if(!authority.checkPrivateKey(createPrivateKey(read(join(pki,'private','ca.key')))))throw Error('CA signing key mismatch')
  verify(join(dir,'server.crt'),'sslserver')
  if(!new X509Certificate(read(join(dir,'server.crt'))).checkPrivateKey(createPrivateKey(read(join(dir,'server.key')))))throw Error('VPN server key mismatch')
  issue(id)
  repaired=true
 }
 const leaf=new X509Certificate(read(cert)), privateKey=read(key)
 if(!leaf.subject.split('\n').includes('CN='+id)||!leaf.checkPrivateKey(createPrivateKey(privateKey))||
   !index().some(l=>l.startsWith('V\t')&&l.split('\t')[3]?.replace(/^0+/,'').toUpperCase()===leaf.serialNumber.replace(/^0+/,'').toUpperCase()))
   throw Error('Client certificate identity, key or PKI record mismatch')
 verify(cert,'sslclient')
 if(!/^-----BEGIN OpenVPN Static key V1-----\n[0-9a-fA-F\n]+\n-----END OpenVPN Static key V1-----$/.test(keyMaterial(tc))||keyMaterial(tc).split('\n').slice(1,-1).join('').length!==512)throw Error('Invalid VPN TLS-crypt key')
 let existing=''
 try{existing=read(inline)}catch(err){if(err.code!=='ENOENT')throw err}
 try{
  if(sameCert(block(existing,'ca'),read(ca))&&sameCert(block(existing,'cert'),read(cert))&&
   leaf.checkPrivateKey(createPrivateKey(block(existing,'key')))&&keyMaterial(block(existing,'tls-crypt'))===keyMaterial(tc))
    return {inline:existing,repaired}
 }catch{}
 const result='<ca>\n'+pem(read(ca),'CERTIFICATE')+'\n</ca>\n<cert>\n'+pem(read(cert),'CERTIFICATE')+'\n</cert>\n<key>\n'+privateKey.trim()+'\n</key>\n<tls-crypt>\n'+tc.trim()+'\n</tls-crypt>\n'
 fs.mkdirSync(join(pki,'inline','private'),{recursive:true,mode:0o700})
 const tmp=inline+'.'+randomBytes(8).toString('hex')+'.new'
 try{
  fs.writeFileSync(tmp,result,{flag:'wx',mode:0o600})
  fs.renameSync(tmp,inline)
 }finally{if(exists(tmp))fs.rmSync(tmp)}
 return {inline:result,repaired:true}
}
