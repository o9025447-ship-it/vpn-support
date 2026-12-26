import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const day = 86400000
export function parseAdmins(value='') {
  const ids=value.split(',').map(x=>x.trim())
  if(ids.some(x=>!/^[1-9][0-9]{0,15}$/.test(x) || !Number.isSafeInteger(Number(x)))) throw Error('Проверьте ID операторов')
  return [...new Set(ids.map(Number))]
}

const button=(text,callback_data)=>({text,callback_data})
const menu=button('🏠 Главное меню','home')
const keyboard=(...rows)=>({inline_keyboard:rows})
const list=button('📋 Активные тикеты','list:0')
const back=keyboard([menu])
const topics={vpn:'🌐 Подключение',pay:'💳 Оплата',setup:'⚙️ Настройка',other:'💬 Другой вопрос'}
const controls=(key,staff)=>keyboard(
  [button(staff?'✍️ Ответить':'✍️ Дополнить','write:'+key),button('🔒 Закрыть','close:'+key)],
  staff?[list,menu]:[menu])
const status=t=>t.answered?'🟢 Есть ответ':'🟡 Ждёт ответа'

export async function handle(m, admins, tickets, send, now = Date.now(), action='') {
  if (m?.chat?.type !== 'private' || m.from?.id !== m.chat.id) return
  const id=m.chat.id, staff=admins.includes(id)
  const say=(text,markup=back)=>send(id,text,markup)
  const t=m.text?.trim()
  const keys=Object.keys(tickets).filter(k=>now-tickets[k].time<day)
    .sort((a,b)=>tickets[b].time-tickets[a].time)
  const old=keys.find(k=>tickets[k].id===id)
  const open=button('🎫 Открыть тикет','open')
  const mine=button('📨 Мой тикет','view:'+old)
  const home=()=>staff
    ? say('🛡 VODKA VPN  ·  Панель оператора\n\nВы оператор. Активных тикетов: '+keys.length+'\nОткройте очередь или ответьте на сообщение клиента.',keyboard([list]))
    : say('🧊 VODKA VPN  ·  Поддержка\n\n'+(old?'Ваш тикет #'+old+'\n'+status(tickets[old]):'Чем помочь? Выберите тему и опишите проблему.')+'\n\n🔐 Операторы видят номер тикета и текст. Telegram и сервер знают ваш ID. Не отправляйте пароли, ключи VPN и личные данные.',keyboard([old?mine:open],[button('💡 Как это работает?','help')]))
  if(t==='/start'||t==='/menu'||action==='home') return home()
  if(t==='/id') return say('Ваш ID: '+id)
  async function notify(text,markup=keyboard([list])) {
    const results=await Promise.allSettled(admins.filter(a=>a!==id).map(async a=>send(a,text,markup)))
    return results.some(r=>r.status==='fulfilled')
  }
  async function close(key){
    const client=tickets[key].id
    delete tickets[key]
    await notify('🔒 Тикет #'+key+' закрыт '+(staff?'оператором':'клиентом')+'.')
    if(staff) await send(client,'🔒 Тикет #'+key+' закрыт поддержкой.',keyboard([open]))
    return say('✅ Тикет #'+key+' закрыт.',keyboard([staff?list:open]))
  }
  const prompt=text=>say(text,{force_reply:true,input_field_placeholder:'Напишите сообщение…'})
  const expired=()=>say('⌛ Тикет закрыт или недоступен.',keyboard([staff?list:menu]))
  if(action){
    const [cmd,key]=action.split(':')
    if(cmd==='help') return say('💡 Как получить помощь\n\n1. Выберите тему.\n2. Напишите модель устройства и текст ошибки.\n3. Ответ придёт в этот чат.\n\nМожно открыть один тикет. Он закроется через 24 часа после вашего последнего сообщения.')
    if(!staff && cmd==='open' && !old)
      return say('🎫 Новый тикет\n\nВыберите тему обращения.',keyboard(
        [button(topics.vpn,'topic:vpn'),button(topics.pay,'topic:pay')],
        [button(topics.setup,'topic:setup'),button(topics.other,'topic:other')],[menu]))
    if(!staff && cmd==='topic' && !old && Object.hasOwn(topics,key))
      return prompt(topics[key]+'\n\nОпишите проблему одним сообщением. После отправки откроется тикет.')
    if(staff && cmd==='list' && /^\d+$/.test(key)){
      const i=Number(key)
      const rows=keys.slice(i,i+8).map(k=>[button(status(tickets[k])+' · #'+k,'view:'+k)])
      const nav=[]
      if(i>0) nav.push(button('← Назад','list:'+Math.max(0,i-8)))
      if(i+8<keys.length) nav.push(button('Далее →','list:'+(i+8)))
      if(nav.length) rows.push(nav)
      return say('📋 Активные тикеты · '+keys.length+'\n\n'+(rows.length?'Выберите номер тикета.':'Очередь пуста.'),keyboard(...rows,[list,menu]))
    }
    if(!keys.includes(key)||(!staff && old!==key)) return expired()
    if(cmd==='write') return prompt('✍️ Тикет #'+key+'\n\nОтветьте на это сообщение.')
    if(cmd==='close') return say('Закрыть тикет #'+key+'?',keyboard([button('Да, закрыть','confirm:'+key),button('Отмена','view:'+key)]))
    if(cmd==='confirm') return close(key)
    if(cmd==='view'){
      const ticket=tickets[key]
      return say('🎫 Тикет #'+key+'\n\n'+(topics[ticket.topic]||topics.other)+'\n'+status(ticket)+'\n⏱ До автозакрытия: '+Math.ceil((day-now+ticket.time)/3600000)+' ч.'+(staff?'\n\nНайдите переписку в чате по номеру #'+key+'.':''),controls(key,staff))
    }
    return home()
  }
  const r=m.reply_to_message
  const reply=r?.from?.is_bot?r.text||'':''
  const target=/^(?:Заявка|✍️ Тикет|🎫 Тикет|Поддержка|🧊 Поддержка) #([a-f0-9]{12})(?:\n|$)/.exec(reply)?.[1]
  if(target && (!keys.includes(target)||(!staff && old!==target))) return expired()
  if(!t || m.forward_origin || m.via_bot) return say('Принимаю только текст без пересылки.')
  if(t.length>3900) return say('Разделите текст на части до 3900 символов.')
  if(staff){
    if(!target) return say('Выберите тикет и нажмите «Ответить».',keyboard([list]))
    if(t==='/close') return close(target)
    const ticket=tickets[target]
    await send(ticket.id,'🧊 Поддержка #'+target+'\n\n'+t,controls(target,false))
    ticket.answered=true
    await notify('🎫 Тикет #'+target+'\nОтвет коллеги: '+t,controls(target,true))
    return say('✅ Ответ доставлен.',controls(target,true))
  }
  if(t==='/close') return old?close(old):home()
  if(old && now-tickets[old].time<5000) return say('Подождите 5 секунд и повторите.',controls(old,false))
  const key=old||randomBytes(6).toString('hex')
  const topic=tickets[key]?.topic||Object.keys(topics).find(k=>reply.startsWith(topics[k]+'\n'))||'other'
  if(!await notify('🎫 Тикет #'+key+'\n'+topics[topic]+'\n\n'+t,controls(key,true)))
    return say('Нет доступных операторов. Попробуйте позже.')
  tickets[key]={id,time:now,topic,answered:false}
  await say('✅ '+(old?'Сообщение доставлено':'Тикет открыт')+' · #'+key+'\n\n'+topics[topic]+'\nОтвет придёт в этот чат.',controls(key,false))
}

async function main() {
  const {TOKEN,ADMIN_ID}=process.env
  const admins=parseAdmins(ADMIN_ID)
  if (!TOKEN) throw Error('Проверьте настройки')
  const file='state.json'
  const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{offset:0,tickets:{}}
  function save(){
    fs.writeFileSync(file+'.tmp',JSON.stringify(state),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
  }
  async function api(method,body){
    const res=await fetch('https://api.telegram.org/bot'+TOKEN+'/'+method,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(45000)
    })
    const data=await res.json()
    if(!data.ok) throw Object.assign(Error(),{status:res.status})
    return data.result
  }
  const send=(chat_id,text,reply_markup)=>api('sendMessage',{chat_id,text,reply_markup,entities:[{type:'bold',offset:0,length:text.split('\n')[0].length}],protect_content:true,link_preview_options:{is_disabled:true}})
  for(;;){
    try{
      const updates=await api('getUpdates',{offset:state.offset,timeout:25,allowed_updates:['message','callback_query']})
      for(const [k,v] of Object.entries(state.tickets)){
        if(Date.now()-v.time>=day){delete state.tickets[k];save()}
      }
      for(const u of updates){
        const q=u.callback_query
        const msg=q?{chat:q.message?.chat,from:q.from}:u.message
        try{
          if(q) await api('answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{})
          await handle(msg,admins,state.tickets,send,Date.now(),q?.data)
        }catch(e){
          console.error('Ошибка доставки',e.status||0)
          if(msg?.chat?.type==='private') await send(msg.chat.id,'Не удалось подтвердить доставку. Повторите позже.').catch(()=>{})
        }
        state.offset=u.update_id+1
        save()
      }
    }catch(e){
      if(e.code && !e.status && e.syscall) process.exit(1)
      console.error('Ошибка опроса',e.status||0)
      await new Promise(resolve=>setTimeout(resolve,5000))
    }
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(()=>{console.error('Ошибка запуска');process.exit(1)})
