import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const day = 86400000
export function parseAdmins(value='') {
  const ids=value.split(',').map(x=>x.trim())
  if(ids.some(x=>!/^[1-9][0-9]{0,15}$/.test(x) || !Number.isSafeInteger(Number(x)))) throw Error('Проверьте ID операторов')
  return [...new Set(ids.map(Number))]
}

export async function handle(m, admins, tickets, send, now = Date.now()) {
  if (m?.chat?.type !== 'private' || m.from?.id !== m.chat.id) return
  const id = m.chat.id
  const say = s => send(id,s)
  const t = m.text?.trim()
  if (t === '/id') return say('Ваш ID: '+id)
  async function notify(text) {
    const results=await Promise.allSettled(admins.filter(a=>a!==id).map(async a=>send(a,text)))
    return results.some(r=>r.status==='fulfilled')
  }
  if (admins.includes(id)) {
    if (t === '/start') return say('Вы оператор. Отвечайте через «Ответить» на сообщение с номером заявки. Для закрытия ответьте /close.')
    const r = m.reply_to_message
    const key = r?.from?.is_bot && /^Заявка #([a-f0-9]{12})\n/.exec(r.text)?.[1]
    const ticket = tickets[key]
    if (!ticket || now-ticket.time >= day) return say('Ответьте на активную заявку. Срок действия — 24 часа после последнего сообщения клиента.')
    if (!t) return say('Принимаю только текст.')
    if (t === '/close') {
      delete tickets[key]
      await send(ticket.id,'Поддержка закрыла заявку #'+key)
      await notify('Заявка #'+key+' закрыта оператором.')
      return say('Заявка закрыта.')
    }
    await send(ticket.id,'Поддержка #'+key+'\n'+t)
    await notify('Заявка #'+key+'\nОтвет коллеги: '+t)
    return say('Ответ доставлен.')
  }
  if (t === '/start') return say('Поддержка VPN. Напишите, что произошло, укажите устройство и текст ошибки. Операторы увидят номер заявки и текст. Telegram и сервер знают ваш ID. Не отправляйте пароли, ключи VPN, ссылки и личные данные. /close — закрыть заявку.')
  const old = Object.keys(tickets).find(k=>tickets[k].id===id)
  if (t === '/close') {
    if (old) {
      delete tickets[old]
      await notify('Заявка #'+old+' закрыта клиентом.')
    }
    return say(old ? 'Заявка закрыта.' : 'Нет открытой заявки.')
  }
  if (!t || m.forward_origin || m.via_bot) return say('Напишите обычное текстовое сообщение без пересылки.')
  if (old && now-tickets[old].time < 5000) return say('Подождите 5 секунд и повторите.')
  const key = old || randomBytes(6).toString('hex')
  if (!await notify('Заявка #'+key+'\n'+t)) return say('Нет доступных операторов. Попробуйте позже.')
  tickets[key]={id,time:now}
  await say('Доставлено в поддержку. Заявка #'+key)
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
  const send=(chat_id,text)=>api('sendMessage',{chat_id,text,protect_content:true,link_preview_options:{is_disabled:true}})
  for(;;){
    try{
      const updates=await api('getUpdates',{offset:state.offset,timeout:25,allowed_updates:['message']})
      for(const [k,v] of Object.entries(state.tickets)){
        if(Date.now()-v.time>=day){delete state.tickets[k];save()}
      }
      for(const u of updates){
        try{
          await handle(u.message,admins,state.tickets,send)
        }catch(e){
          console.error('Ошибка доставки',e.status||0)
          if(u.message?.chat.type==='private') await send(u.message.chat.id,'Не удалось подтвердить доставку. Повторите позже.').catch(()=>{})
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
