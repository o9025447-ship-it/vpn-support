#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
envfile=/etc/vpn-support.env
app=/opt/vpn-support/bot.mjs
[[ $EUID == 0 && -f $envfile && -f $app ]] || { echo 'Запустите через sudo после установки бота'; exit 1; }
umask 077
/usr/bin/node test.mjs
current=$(sed -n 's/^ADMIN_ID=//p' "$envfile")
echo "Сейчас операторы: $current"
read -rp 'Все ID через запятую, включая свой (Enter — оставить текущие): ' ids
ids=${ids:-$current}
/usr/bin/node --input-type=module -e 'import {parseAdmins} from "./bot.mjs"; parseAdmins(process.argv[1])' -- "$ids"
backup=$(mktemp -d)
trap 'rm -f "$backup/env" "$backup/app"; rmdir "$backup"' EXIT
cp "$envfile" "$backup/env"
cp "$app" "$backup/app"
deploy() {
  install -m 644 bot.mjs "$app.new" &&
  sed -i "s/^ADMIN_ID=.*/ADMIN_ID=$ids/" "$envfile" &&
  mv -f "$app.new" "$app" &&
  systemctl restart vpn-support &&
  sleep 3 &&
  systemctl is-active --quiet vpn-support
}
if ! deploy; then
  install -m 600 "$backup/env" "$envfile"
  install -m 644 "$backup/app" "$app"
  systemctl restart vpn-support
  echo 'Ошибка обновления. Восстановлена предыдущая версия.'
  exit 1
fi
echo 'Бот обновлён. Каждый оператор должен отправить /start.'
