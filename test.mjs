import {handle,parseAdmins,databasePanel,parseDatabase} from './bot.mjs'
import assert from 'node:assert/strict'
const tickets={}, out=[]
const run=(id,text,reply,type='private')=>handle({chat:{id,type},from:{id},text,reply_to_message:{from:{is_bot:true},text:reply}},[99],tickets,async(id,text)=>out.push({id,text}))
await run(1,'тест',null,'group')
assert.equal(out.length,0)
await run(123456,'ошибка')
await run(2,'вопрос')
assert.match(out[0].text,/^🎫 Тикет #[a-f0-9]{12}\n💬 Другой вопрос\n👤 Без username · ID 123456\n\nошибка$/)
assert.equal(out[0].id,99)
await run(99,'ответ',out[0].text)
assert.equal(out[4].id,123456)
await run(123456,'/close')
await run(99,'проверка',out[0].text)
assert.equal(out.at(-1).id,99)
assert.equal(Object.keys(tickets).length,1)
console.log('OK')

assert.deepEqual(parseAdmins('99, 88,99'),[99,88])
assert.deepEqual(parseAdmins('99'),[99])
for(const invalid of ['','0','99,','99,abc','-2','9999999999999999']) assert.throws(()=>parseAdmins(invalid))
const team={}, messages=[]
const chat=(id,text,reply,offline=[])=>handle({chat:{id,type:'private'},from:{id},text,reply_to_message:{from:{is_bot:true},text:reply}},[99,88],team,async(a,s)=>{
  if(offline.includes(a)) throw Error()
  messages.push([a,s])
})
await chat(3,'вопрос')
assert.deepEqual(messages.map(x=>x[0]),[99,88,3])
const request=messages[0][1]
await chat(88,'ответ',request)
assert.deepEqual(messages.slice(3).map(x=>x[0]),[3,99,88])
await chat(99,'/close',request)
assert.equal(Object.keys(team).length,0)
await chat(4,'тест',null,[99])
assert.deepEqual(messages.slice(-2).map(x=>x[0]),[88,4])
await chat(5,'тест',null,[99,88])
assert.match(messages.at(-1)[1],/Нет доступных/)
assert.equal(Object.keys(team).length,1)
console.log('Team OK')

const queue={}, log=[]
const click=(id,action,text,reply)=>handle({chat:{id,type:'private'},from:{id},text,reply_to_message:{from:{is_bot:true},text:reply}},[99,88],queue,async(to,body,markup)=>log.push({to,body,markup}),100000,action)
const last=()=>log.at(-1)
const firstButton=()=>last().markup.inline_keyboard[0][0].callback_data
await click(1,'','/start')
assert.equal(firstButton(),'open')
await click(1,firstButton())
await click(1,firstButton())
assert.equal(last().markup.force_reply,true)
await click(1,'','Ошибка <VPN>',last().body)
const key=Object.keys(queue)[0]
assert.equal(queue[key].topic,'vpn')
await click(2,'confirm:'+key)
assert.ok(queue[key])
await click(2,'view:'+key)
assert.match(last().body,/недоступен/)
await click(88,'list:0')
assert.equal(firstButton(),'view:'+key)
await click(88,firstButton())
assert.equal(firstButton(),'write:'+key)
await click(88,firstButton())
await click(88,'','Проверьте сеть',last().body)
assert.equal(log.at(-3).to,1)
assert.ok(queue[key].answered)
await click(1,'close:'+key)
assert.ok(queue[key])
await click(1,firstButton())
assert.equal(queue[key],undefined)
await click(1,'','Новый вопрос')
await click(1,'confirm:'+key)
assert.equal(Object.keys(queue).length,1)
console.log('Ticket buttons OK')

const bans={}, shifts=[], active={}, events=[]
const mod=(id,action='',text,reply,blocked=bans,now=Date.parse('2026-01-05T07:00:00Z'))=>
  handle({chat:{id,type:'private'},from:{id,username:'test_user'},text,reply_to_message:{from:{is_bot:true},text:reply}},[99,88],active,
    async(to,body,markup)=>events.push({to,body,markup}),now,action,blocked,shifts)
const recent=()=>events.at(-1)
await mod(12,'','тест')
assert.match(events[0].body,/@test_user · ID 12/)
const ref=Object.keys(active)[0]
await mod(12,'banok:'+ref)
assert.ok(active[ref])
await mod(99,'ban:'+ref)
assert.equal(recent().markup.inline_keyboard[0][0].callback_data,'banok:'+ref)
await mod(88,'banok:'+ref)
assert.equal(active[ref],undefined)
assert.equal(bans[12].ref,ref)
await mod(12,'unban:'+ref)
assert.ok(bans[12])
await mod(12,'','снова',null,JSON.parse(JSON.stringify(bans)))
assert.match(recent().body,/заблокированы/)
assert.equal(Object.keys(active).length,0)
await mod(99,'blocked:0')
assert.match(recent().markup.inline_keyboard[0][0].text,/test_user/)
await mod(99,'unban:'+ref)
await mod(12,'','повтор')
assert.equal(Object.keys(active).length,1)
await mod(12,'set:all:full')
assert.equal(shifts.length,0)
await mod(99,'time:week')
const prompt=recent().body
await mod(99,'','19:00-10:00',prompt)
assert.equal(shifts.length,0)
await mod(99,'','10:00–19:00',prompt)
assert.match(recent().body,/Сегодня работаем до 19:00/)
await mod(88,'set:end:off')
assert.deepEqual(shifts,[...Array(5).fill('10:00-19:00'),'off','off'])
await mod(12,'hours',null,null,bans,Date.parse('2026-01-09T16:00:00Z'))
assert.match(recent().body,/Пн, 10:00/)
assert.equal(recent().markup.inline_keyboard.length,1)
await mod(99,'set:all:full')
assert.match(recent().body,/работает круглосуточно/)
console.log('Moderation and schedule OK')
assert.doesNotMatch(recent().body,/🟢|⚪|🕒|Пн  ·/)
const dbState={offset:55,tickets:{},week:[],blocked:{}}
const archive={tickets:{abcdef123456:{id:123,time:Date.now(),username:'client',topic:'vpn',answered:false}},blocked:{456:{id:456,username:null,ref:'112233445566'}},week:[null,'off','10:00-17:00']}
let raw=JSON.stringify(archive),fail=false
const uploads=[], responses=[]
const db=databasePanel({state:dbState,admins:[99,88],
  send:async(id,text,markup)=>responses.push({id,text,markup}),
  upload:async(text,kind)=>{if(fail)throw Error(); uploads.push({text,kind})},
  download:async()=>raw,commit:data=>Object.assign(dbState,data)})
const call=(action,id=99,document)=>db({from:{id},chat:{id,type:'private'},document},action)
const file={file_name:'state.json',file_id:'ok'}
const prepare=async()=>{
  await call('db:import')
  await call('',99,file)
  return responses.at(-1).markup.inline_keyboard[0][0].callback_data
}
assert.equal(await call('db:export',88),false)
assert.equal(await call('db:export',123),false)
assert.equal(uploads.length,0)
await call('db:export')
assert.deepEqual(JSON.parse(uploads[0].text),{tickets:{},week:[],blocked:{}})
const stale=await prepare()
dbState.week=['off']
await call(stale)
assert.match(responses.at(-1).text,/устарело/)
fail=true
await call(await prepare())
assert.equal(Object.keys(dbState.tickets).length,0)
fail=false
const confirm=await prepare()
await call(confirm)
assert.equal(uploads.at(-1).kind,'before-restore')
assert.deepEqual(JSON.parse(uploads.at(-1).text).week,['off'])
assert.deepEqual(dbState,{offset:55,...archive})
await call(confirm)
assert.match(responses.at(-1).text,/устарело/)
assert.throws(()=>parseDatabase(raw,[123]))
assert.throws(()=>parseDatabase(raw.replace('10:00','25:00'),[99]))
assert.throws(()=>parseDatabase('{"tickets":{"__proto__":{}}}',[99]))
assert.deepEqual(parseDatabase('{"tickets":{},"offset":777}',[99]),{tickets:{},week:[],blocked:{}})
assert.deepEqual(parseDatabase(raw,[99],Date.now()+86400001).tickets,{})
raw='not json'
await call('db:import')
await call('',99,file)
assert.match(responses.at(-1).text,/Не удалось проверить/)
assert.deepEqual(dbState,{offset:55,...archive})
console.log('Database export and restore OK')
