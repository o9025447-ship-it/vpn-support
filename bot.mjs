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
  ...(staff?[[button('🚫 Заблокировать','ban:'+key)]]:[]),
  staff?[list,menu]:[menu])
const status=t=>t.answered?'🟢 Есть ответ':'🟡 Ждёт ответа'

const blacklist=button('🚫 Заблокированные','blocked:0')
const hours=button('График работы','hours')
const who=({username,id})=>(username?'@'+username:'Без username')+' · ID '+id
const privacy='Операторы видят ваш @username, Telegram ID и текст обращения.'
const days=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const groups={all:[0,1,2,3,4,5,6],week:[0,1,2,3,4],end:[5,6]}
const names={all:'Все дни',week:'Будни',end:'Выходные'}
const label=i=>names[i]||days[i]
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3))
const shiftText=v=>v==='off'?'выходной':v==='00:00-24:00'?'круглосуточно':v?.replace('-','–')||'не задано'
export function workHours(now,week){
  if(!week.some(Boolean)) return 'Заявки принимаются 24/7. Часы ответов пока не указаны.'
  const date=new Date(now+3*3600000)
  const today=(date.getUTCDay()+6)%7, time=date.getUTCHours()*60+date.getUTCMinutes()
  if(days.every((_,i)=>week[i]==='00:00-24:00')) return 'Поддержка работает круглосуточно'
  for(let n=0;n<=7;n++){
    const i=(today+n)%7, shift=week[i]
    if(!shift||shift==='off') continue
    const [start,end]=shift.split('-')
    if(n===0 && time>=minutes(end)) continue
    if(n===0 && time>=minutes(start)) return 'Сегодня работаем до '+end+' МСК'
    return '🌙 Ближайшая смена — '+(n===0?'сегодня':n===1?'завтра':days[i])+', '+start+' МСК'
  }
  return '🌙 Ближайшая смена не указана'
}
async function schedulePanel({staff,week,now,say,action,t,reply}){
  const show=()=>{
    const rows=staff?[
      [button('✏️ Все дни','edit:all'),button('24/7','set:all:full')],
      [button('Пн–Пт','edit:week'),button('Сб–Вс','edit:end')],
      ...[days.slice(0,4),days.slice(4)].map(row=>row.map(d=>button(d,'edit:'+days.indexOf(d))))
    ]:[]
    const lines=days.map((d,i)=>d+'  ·  '+shiftText(week[i])).join('\n')
    const always=days.every((_,i)=>week[i]==='00:00-24:00')
    const summary=always?'График работы · 24/7\n\nПоддержка работает круглосуточно':week.some(Boolean)?
      'График работы · Москва (UTC+3)\n\n'+workHours(now,week)+'\n\n'+lines+'\n\nОставить заявку можно в любое время.':
      'График работы\n\n'+workHours(now,week)
    return say(summary+(staff?'\n\nВыберите дни для изменения.':''),keyboard(...rows,[menu]))
  }
  if(!staff||action==='hours'||t==='/hours') return show()
  const match=/^🕒 Настройка (all|week|end|[0-6])\n/.exec(reply)
  const [cmd,key,val]=action?action.split(':'):['input',match?.[1]]
  if(!/^(all|week|end|[0-6])$/.test(key)) return show()
  const target=groups[key]||[Number(key)]
  if(cmd==='edit') return say('🕒 '+label(key),keyboard(
    [button('✏️ Указать часы','time:'+key)],
    [button('Выходной','set:'+key+':off'),button('24 часа','set:'+key+':full')],[hours]))
  const ask=()=>say('🕒 Настройка '+key+'\n'+label(key)+' · Ответьте временем по Москве, например 09:00-18:00. Конец смены должен быть позже начала. Для полуночи укажите 24:00.',{force_reply:true,input_field_placeholder:'09:00-18:00'})
  if(cmd==='time') return ask()
  let value
  if(cmd==='set'&&['off','full'].includes(val)) value=val==='off'?'off':'00:00-24:00'
  else if(cmd==='input'&&match){
    value=t?.replace(/\s/g,'').replace(/[–—]/,'-')
    if(!/^([01]\d|2[0-3]):[0-5]\d-(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(value)||minutes(value.slice(0,5))>=minutes(value.slice(6))) return ask()
  } else return show()
  for(const i of target) week[i]=value
  return show()
}

export async function handle(m, admins, tickets, send, now = Date.now(), action='', blocked={}, week=[]) {
  if (m?.chat?.type !== 'private' || m.from?.id !== m.chat.id) return
  const id=m.chat.id, staff=admins.includes(id)
  const say=(text,markup=back)=>send(id,text,markup)
  const t=m.text?.trim()
  if(!staff && Object.hasOwn(blocked,id)) return send(id,'🚫 Обращения в поддержку заблокированы. Это не влияет на подписку VPN.')
  const schedule=workHours(now,week)
  const keys=Object.keys(tickets).filter(k=>now-tickets[k].time<day)
    .sort((a,b)=>tickets[b].time-tickets[a].time)
  const old=keys.find(k=>tickets[k].id===id)
  const open=button('🎫 Открыть тикет','open')
  const mine=button('📨 Мой тикет','view:'+old)
  const home=()=>staff
    ? say('🛡 VODKA VPN  ·  Панель оператора\n\nВы оператор. Активных тикетов: '+keys.length+'\nОткройте очередь или ответьте на сообщение клиента.',keyboard([list],[blacklist],[hours],...(id===admins[0]?[[dbButton]]:[])))
    : say('🧊 VODKA VPN  ·  Поддержка\n\n'+(old?'Ваш тикет #'+old+'\n'+status(tickets[old]):'Чем помочь? Выберите тему и опишите проблему.')+'\n\n'+schedule+'\n\n🔐 '+privacy+' Не отправляйте пароли, ключи VPN и личные данные.',keyboard([old?mine:open],[hours],[button('💡 Как это работает?','help')]))
  if(t==='/start'||t==='/menu'||action==='home') return home()
  const source=m.reply_to_message
  const promptText=source?.from?.is_bot?source.text||'':''
  if(t==='/hours'||action==='hours'||(staff&&(/^(edit|time|set):/.test(action)||(!action&&promptText.startsWith('🕒 Настройка ')))))
    return schedulePanel({staff,week,now,say,action,t,reply:promptText})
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
    if(staff && cmd==='blocked' && /^\d+$/.test(key)){
      const ids=Object.keys(blocked), i=Number(key)
      const rows=ids.slice(i,i+8).map(uid=>[button('🔓 '+who(blocked[uid]),'release:'+blocked[uid].ref)])
      const nav=[]
      if(i) nav.push(button('← Назад','blocked:'+Math.max(i-8,0)))
      if(i+8<ids.length) nav.push(button('Далее →','blocked:'+(i+8)))
      return say('🚫 Заблокированные · '+ids.length+(ids.length?'\n\nВыберите пользователя для разблокировки.':''),keyboard(...rows,...(nav.length?[nav]:[]),[blacklist,menu]))
    }
    if(staff && ['release','unban'].includes(cmd)){
      const entry=Object.values(blocked).find(v=>v.ref===key)
      if(!entry) return say('Блокировка уже снята.',keyboard([blacklist]))
      if(cmd==='release') return say('Разблокировать '+who(entry)+'?',keyboard([button('🔓 Да','unban:'+key),blacklist]))
      delete blocked[entry.id]
      return say('✅ Разблокирован · '+who(entry),keyboard([blacklist,menu]))
    }
    if(cmd==='help') return say('💡 Как получить помощь\n\n1. Выберите тему.\n2. Напишите модель устройства и текст ошибки.\n3. Ответ придёт в этот чат.\n\nМожно открыть один тикет. Он закроется через 24 часа после вашего последнего сообщения.')
    if(!staff && cmd==='open' && !old)
      return say('🎫 Новый тикет\n\nВыберите тему обращения. '+privacy,keyboard(
        [button(topics.vpn,'topic:vpn'),button(topics.pay,'topic:pay')],
        [button(topics.setup,'topic:setup'),button(topics.other,'topic:other')],[menu]))
    if(!staff && cmd==='topic' && !old && Object.hasOwn(topics,key))
      return prompt(topics[key]+'\n\nОпишите проблему одним сообщением. '+privacy)
    if(staff && cmd==='list' && /^\d+$/.test(key)){
      const i=Number(key)
      const rows=keys.slice(i,i+8).map(k=>[button(status(tickets[k])+' · '+(tickets[k].username?'@'+tickets[k].username:tickets[k].id)+' · #'+k,'view:'+k)])
      const nav=[]
      if(i>0) nav.push(button('← Назад','list:'+Math.max(0,i-8)))
      if(i+8<keys.length) nav.push(button('Далее →','list:'+(i+8)))
      if(nav.length) rows.push(nav)
      return say('📋 Активные тикеты · '+keys.length+'\n\n'+(rows.length?'Выберите номер тикета.':'Очередь пуста.'),keyboard(...rows,[list,menu]))
    }
    if(!keys.includes(key)||(!staff && old!==key)) return expired()
    if(staff && (cmd==='ban'||cmd==='banok')){
      const ticket=tickets[key]
      if(admins.includes(ticket.id)) return say('Нельзя блокировать операторов.')
      if(cmd==='ban') return say('🚫 Заблокировать '+who(ticket)+'?\n\nТикет закроется. Клиент не сможет писать в поддержку до разблокировки.',keyboard([button('Заблокировать','banok:'+key),button('Отмена','view:'+key)]))
      blocked[ticket.id]={id:ticket.id,username:ticket.username,ref:key}
      delete tickets[key]
      await notify('🚫 Заблокирован · '+who(ticket)+'\nТикет #'+key+' закрыт.',keyboard([blacklist]))
      return say('🚫 Заблокирован · '+who(ticket),keyboard([button('🔓 Разблокировать','release:'+key)],[menu]))
    }
    if(cmd==='write') return prompt('✍️ Тикет #'+key+'\n\nОтветьте на это сообщение.')
    if(cmd==='close') return say('Закрыть тикет #'+key+'?',keyboard([button('Да, закрыть','confirm:'+key),button('Отмена','view:'+key)]))
    if(cmd==='confirm') return close(key)
    if(cmd==='view'){
      const ticket=tickets[key]
      return say('🎫 Тикет #'+key+'\n\n'+(topics[ticket.topic]||topics.other)+'\n'+status(ticket)+'\n⏱ До автозакрытия: '+Math.ceil((day-now+ticket.time)/3600000)+' ч.'+(staff?'\n👤 '+who(ticket)+'\n\nНайдите переписку в чате по номеру #'+key+'.':''),controls(key,staff))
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
  const username=/^[A-Za-z0-9_]{1,32}$/.test(m.from.username||'')?m.from.username:null
  if(!await notify('🎫 Тикет #'+key+'\n'+topics[topic]+'\n👤 '+who({username,id})+'\n\n'+t,controls(key,true)))
    return say('Нет доступных операторов. Попробуйте позже.')
  tickets[key]={id,username,time:now,topic,answered:false}
  await say('✅ '+(old?'Сообщение доставлено':'Тикет открыт')+' · #'+key+'\n\n'+topics[topic]+'\nОтвет придёт в этот чат.\n'+schedule,controls(key,false))
}

const dbButton=button('🗄 База данных','db')
const dbMenu=keyboard([button('📤 Экспорт','db:export'),button('📥 Импорт','db:import')],[menu])
const maxBytes=10*1024*1024
const snapshot=({tickets,blocked,week})=>JSON.stringify({tickets,blocked,week})
const count=data=>'Тикеты: '+Object.keys(data.tickets).length+' · Блокировки: '+Object.keys(data.blocked).length+'\nДней с расписанием: '+data.week.filter(Boolean).length
export function parseDatabase(raw,admins,now=Date.now()){
  const check=ok=>{if(!ok) throw Error('Некорректная база')}
  const record=v=>v && typeof v==='object' && !Array.isArray(v)
  const ref=v=>typeof v==='string' && /^[a-f0-9]{12}$/.test(v)
  check(Buffer.byteLength(raw)<=maxBytes)
  const data=JSON.parse(raw)
  check(record(data)&&record(data.tickets))
  const {blocked={},week=[]}=data
  check(record(blocked)&&Array.isArray(week)&&week.length<=7)
  for(const s of week) check(s===null||s==='off'||(typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d-(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(s)&&minutes(s.slice(0,5))<minutes(s.slice(6))))
  const ids=new Set(),refs=new Set()
  function user(v,key){
    check(record(v)&&Number.isSafeInteger(v.id)&&v.id>0&&!admins.includes(v.id)&&!ids.has(v.id)&&ref(key)&&!refs.has(key))
    check(v.username==null||(typeof v.username==='string'&&/^[a-zA-Z0-9_]{1,32}$/.test(v.username)))
    ids.add(v.id); refs.add(key)
    return {id:v.id,username:v.username??null}
  }
  const clean={tickets:{},blocked:{},week}
  for(const [id,v] of Object.entries(blocked)){
    check(record(v)&&String(v.id)===id)
    clean.blocked[id]={...user(v,v.ref),ref:v.ref}
  }
  for(const [key,v] of Object.entries(data.tickets)){
    check(record(v)&&Number.isSafeInteger(v.time)&&v.time>0&&v.time<=now+60000)
    const client=user(v,key)
    check(v.topic===undefined||(typeof v.topic==='string'&&Object.hasOwn(topics,v.topic)))
    check(v.answered===undefined||typeof v.answered==='boolean')
    if(now-v.time<day) clean.tickets[key]={...client,time:v.time,topic:v.topic??'other',answered:v.answered??false}
  }
  return clean
}

export function databasePanel({state,admins,send,upload,download,commit}){
  let pending
  const owner=admins[0]
  const say=(text,markup=dbMenu)=>send(owner,text,markup)
  return async function processDatabase(m,action='',now=Date.now()){
    if(m?.chat?.type!=='private'||m.chat.id!==owner||m.from?.id!==owner) return false
    const db=action==='db'||action.startsWith('db:')||m.text==='/db'
    if(!db&&!m.document){
      if(action||m.text?.startsWith('/')) pending=null
      return false
    }
    const current=snapshot(state)
    const old=pending
    pending=null
    if(action==='db:export'){
      if(Buffer.byteLength(current)>maxBytes) await say('База больше 10 МБ. Скопируйте state.json через SSH.')
      else await upload(current,'export')
    }else if(action==='db:import'){
      pending={until:now+300000}
      await say('📥 Импорт базы\n\nПришлите JSON-файл бота до 10 МБ в течение 5 минут. Загружайте только свои копии. Сначала покажу состав базы.',keyboard([button('Отмена','db')]))
    }else if(m.document){
      if(!old||old.raw||old.until<now){
        await say('Сначала нажмите «Импорт».')
        return true
      }
      try{
        const doc=m.document
        if(!/\.json$/i.test(doc.file_name||'')||doc.file_size>maxBytes) throw Error()
        const raw=await download(doc.file_id)
        const clean=parseDatabase(raw,admins,now)
        const nonce=randomBytes(8).toString('hex')
        pending={nonce,raw,until:now+300000,current}
        await say('⚠️ Заменить базу целиком?\n\nСейчас\n'+count(state)+'\n\nИз файла\n'+count(clean)+'\n\nПросроченные тикеты пропускаются. Перед заменой пришлю текущую копию.',keyboard([button('Подтвердить замену','db:apply:'+nonce)],[button('Отмена','db')]))
      }catch{
        pending=null
        await say('Не удалось проверить файл. Нужен JSON базы поддержки до 10 МБ без конфликтов ID с операторами. Данные не изменены.')
      }
    }else if(action.startsWith('db:apply:')){
      if(!old?.nonce||action!=='db:apply:'+old.nonce||now>old.until||old.current!==current){
        await say('Подтверждение устарело или база изменилась. Повторите импорт.')
        return true
      }
      const next=parseDatabase(old.raw,admins,now)
      try{
        await upload(current,'before-restore')
        await commit(next)
      }catch{
        await say('Не удалось сохранить копию или применить файл. Замена отменена.')
        return true
      }
      await say('✅ База восстановлена\n\n'+count(next))
    }else await say('🗄 База поддержки\n\n'+count(state)+'\n\nФайл содержит ID и имена пользователей. Храните его в закрытом месте. Тексты переписки, токен и операторы в копию не входят.')
    return true
  }
}

async function main() {
  const {TOKEN,ADMIN_ID}=process.env
  const admins=parseAdmins(ADMIN_ID)
  if (!TOKEN) throw Error('Проверьте настройки')
  const file='state.json'
  const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{offset:0,tickets:{}}
  state.week ??= []
  state.blocked ??= {}
  for(const id of admins) delete state.blocked[id]
  function save(data=state){
    fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
  }
  async function api(method,body){
    const res=await fetch('https://api.telegram.org/bot'+TOKEN+'/'+method,{
      method:'POST',...(body instanceof FormData?{body}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
      signal:AbortSignal.timeout(45000)
    })
    const data=await res.json()
    if(!data.ok) throw Object.assign(Error(),{status:res.status})
    return data.result
  }
  const send=(chat_id,text,reply_markup)=>api('sendMessage',{chat_id,text,reply_markup,entities:[{type:'bold',offset:0,length:text.split('\n')[0].length}],protect_content:true,link_preview_options:{is_disabled:true}})
  async function upload(raw,kind){
    const body=new FormData()
    body.set('chat_id',String(admins[0]))
    body.set('document',new Blob([raw],{type:'application/json'}),'support-'+kind+'-'+Date.now()+'.json')
    body.set('caption',(kind==='export'?'📤 Экспорт базы':'🛟 Копия до восстановления')+'\n'+count(state)+'\nСодержит личные данные. Не пересылайте файл.')
    body.set('reply_markup',JSON.stringify(dbMenu))
    await api('sendDocument',body)
  }
  async function download(file_id){
    const meta=await api('getFile',{file_id})
    if(!meta.file_path||meta.file_size>maxBytes) throw Error()
    const res=await fetch('https://api.telegram.org/file/bot'+TOKEN+'/'+meta.file_path,{signal:AbortSignal.timeout(45000)})
    if(!res.ok) throw Error()
    const chunks=[]
    let size=0
    for await(const part of res.body){
      size+=part.length
      if(size>maxBytes) throw Error()
      chunks.push(part)
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  const database=databasePanel({state,admins,send,upload,download,commit(next){
    const replacement={...state,...next}
    save(replacement)
    Object.assign(state,next)
  }})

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
          if(!await database(msg,q?.data)) await handle(msg,admins,state.tickets,send,Date.now(),q?.data,state.blocked,state.week)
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
