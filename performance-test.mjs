import {main} from './panel.mjs'
const s=main(true),call=(action,p={})=>s.api(s.admin,{action,...p})
for(let i=1;i<=200;i++){
const record={name:'user'+i,secret:String(i).padStart(64,'a'),link:String(i).padStart(64,'b'),disabled:0,cap:0,up:0,down:0,seconds:0,exp:0,hours:0}
if(!call('importSub',{record}).restored)throw Error('seed')
}
const users=call('list').users,start=Math.floor(Date.now()/1000)-10
const times=[[],[]]
for(let n=1;n<=13;n++){
 const data=users.map(({id},i)=>['CLIENT_LIST',id,'192.0.2.'+(i+1)+':1212','','',n,n,'',start].join('\t')).join('\n')
 const a=performance.now();s.recordStatus(8,data);const b=performance.now();const list=call('list');const c=performance.now()
 if(list.users.some(x=>x.up!==n||x.connected!==1))throw Error('meter')
 if(n>2){times[0].push(b-a);times[1].push(c-b)}
}
const [status,list]=times.map(t=>t.sort((a,b)=>a-b)[5].toFixed(2))
console.log('200 simulated sessions, median ms',{status,list})
