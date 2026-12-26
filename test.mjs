import {handle,parseAdmins} from './bot.mjs'
import assert from 'node:assert/strict'
const tickets={}, out=[]
const run=(id,text,reply,type='private')=>handle({chat:{id,type},from:{id},text,reply_to_message:{from:{is_bot:true},text:reply}},[99],tickets,async(id,text)=>out.push({id,text}))
await run(1,'тест',null,'group')
assert.equal(out.length,0)
await run(123456,'ошибка')
await run(2,'вопрос')
assert.match(out[0].text,/^Заявка #[a-f0-9]{12}\nошибка$/)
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
