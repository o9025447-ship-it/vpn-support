#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if (( EUID != 0 )); then echo 'Запустите sudo bash install.sh'; exit 1; fi
if ! /usr/bin/node -e 'process.exit(+process.versions.node.split(".")[0]<18?1:0)' 2>/dev/null; then
  apt-get update
  apt-get install -y nodejs ca-certificates
fi
/usr/bin/node -e 'if(parseInt(process.versions.node)<18)throw Error("Нужен Node.js 18+")'
/usr/bin/node --check bot.mjs
umask 077
read -rsp 'Токен нового бота от @BotFather: ' token
echo
[[ $token =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo 'Ошибка формата токена'; exit 1; }
TOKEN="$token" /usr/bin/node --input-type=module <<'JS'
try {
 const data=await (await fetch('https://api.telegram.org/bot'+process.env.TOKEN+'/getMe',{signal:AbortSignal.timeout(15000)})).json()
 if(!data.ok) throw Error()
 console.log('Откройте https://t.me/'+data.result.username+' и отправьте /start. Затем нажмите Enter здесь.')
} catch {console.error('Проверьте токен и доступ к Telegram');process.exit(1)}
JS
read -r
TOKEN="$token" /usr/bin/node --input-type=module <<'JS'
try {
 const data=await (await fetch('https://api.telegram.org/bot'+process.env.TOKEN+'/getUpdates',{signal:AbortSignal.timeout(15000)})).json()
 if(!data.ok) throw Error()
 for(const {message:m} of data.result) if(m?.chat.type==='private' && m.text==='/start') console.log('ID:',m.chat.id,'@'+(m.from.username||'—'))
} catch {console.error('Проверьте, не запущен ли другой экземпляр бота или webhook');process.exit(1)}
JS
read -rp 'Введите Telegram ID операторов через запятую без пробелов: ' admin
/usr/bin/node --input-type=module -e 'import {parseAdmins} from "./bot.mjs"; parseAdmins(process.argv[1])' -- "$admin"
install -d -m 755 /opt/vpn-support
install -m 644 bot.mjs /opt/vpn-support/bot.mjs
printf 'TOKEN=%s\nADMIN_ID=%s\n' "$token" "$admin" > /etc/vpn-support.env
chmod 600 /etc/vpn-support.env
cat >/etc/systemd/system/vpn-support.service <<'UNIT'
[Unit]
Description=VPN Telegram support
After=network-online.target
[Service]
DynamicUser=yes
StateDirectory=vpn-support
StateDirectoryMode=0700
WorkingDirectory=/var/lib/vpn-support
EnvironmentFile=/etc/vpn-support.env
ExecStart=/usr/bin/node /opt/vpn-support/bot.mjs
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
UMask=0077
[Install]
WantedBy=multi-user.target
UNIT
chmod 644 /etc/systemd/system/vpn-support.service
systemctl daemon-reload
systemctl enable vpn-support
systemctl restart vpn-support
systemctl is-active vpn-support
echo 'Отправьте /start ещё раз для проверки роли оператора.'
