import {handle} from './bot.mjs'
import assert from 'node:assert/strict'
const tickets={}, out=[]
const run=(id,text,reply,type='private')=>handle({chat:{id,type},from:{id},text,reply_to_message:{from:{is_bot:true},text:reply}},99,tickets,async(id,text)=>out.push({id,text}))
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
