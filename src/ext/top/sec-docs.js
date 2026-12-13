// Карточки учебника для новых команд модуля sec.
{
  EXT.docTitles.sec = "Безопасность Linux";

  EXT.docs.push({
    c: "ssh-keygen",
    m: "sec",
    s: "создаёт пару ключей SSH: приватный остаётся у тебя, публичный кладут на сервер",
    syn: "ssh-keygen -t ed25519 -f файл -N пароль -C комментарий",
    fl: [
      ["-t ed25519", "тип ключа; для новых сотрудников Реактива бери ed25519"],
      ["-f путь", "куда записать ключ; без -f будет ~/.ssh/id_ed25519 или id_rsa"],
      ["-N пароль", "парольная фраза ключа; пустая строка \"\" значит без фразы"],
      ["-C текст", "комментарий в конце публичного ключа, обычно имя@хост"],
      ["-q", "короче вывод, без картинки randomart"],
    ],
    valueFlags: ["-t", "-f", "-N", "-C"],
    ex: ['ssh-keygen -t ed25519 -f /home/sasha/.ssh/id_ed25519 -N "" -C sasha@web01'],
    look: "Your public key saved — путь к .pub. Эту строку можно класть в authorized_keys. Файл без .pub никому не отправляют.",
  });

  EXT.docs.push({
    c: "last",
    m: "sec",
    s: "показывает успешные входы и перезагрузки из журнала wtmp",
    syn: "last [-n число] [пользователь]",
    fl: [
      ["-n число", "только несколько последних строк, самые свежие сверху"],
      ["имя", "фильтр: last sasha или last reboot, reboot — это перезагрузка, не человек"],
    ],
    valueFlags: ["-n"],
    ex: ["last", "last -n 2", "last sasha"],
    look: "Адрес справа от pts — откуда зашли. 10.20.0.50 и 10.20.0.10 — офис. still logged in значит сессия ещё жива. Неудачных паролей здесь нет.",
  });

  EXT.docs.push({
    c: "ufw",
    m: "sec",
    s: "включает файрвол и решает, с каких адресов пускать порты",
    syn: "ufw status | ufw allow | ufw deny | ufw default deny incoming | ufw enable | ufw delete",
    fl: [
      ["status", "включён ли фильтр; пока inactive, таблица правил не показывается"],
      ["status verbose", "плюс политика по умолчанию: deny incoming закрывает всё лишнее"],
      ["status numbered", "номера правил для ufw delete НОМЕР"],
      ["--force", "включить без вопроса y/n, так делают в команде, а не руками на живом SSH"],
      ["allow from СЕТЬ to any port ПОРТ", "пустить порт только с этой сети, например офис 10.20.0.0/24"],
    ],
    sub: {
      status: "показать, включён ли файрвол и какие правила уже работают",
      allow: "разрешить порт всем или только с указанного адреса",
      deny: "явно запретить порт, чтобы это было видно в таблице",
      default: "политика, если отдельного правила нет: для входа ставят deny",
      enable: "начать фильтровать; без allow для SSH легко отрезать себе вход",
      delete: "снять правило по номеру или по тексту, не выключая весь файрвол",
    },
    ex: [
      "sudo ufw default deny incoming",
      "sudo ufw allow from 10.20.0.0/24 to any port 22 proto tcp",
      "sudo ufw allow 80/tcp",
      "sudo ufw allow 443/tcp",
      "sudo ufw --force enable",
      "sudo ufw status verbose",
    ],
    look: "Default: deny (incoming). 22/tcp только с 10.20.0.0/24. 80 и 443 — Anywhere, это сайт. Порта 5432 в таблице быть не должно.",
  });

  EXT.docs.push({
    c: "fail2ban-client",
    m: "sec",
    s: "показывает баны fail2ban и банит адрес, с которого много неудачных входов",
    syn: "fail2ban-client status [sshd] | fail2ban-client get sshd bantime | fail2ban-client set sshd banip IP",
    fl: [
      ["status", "список jail; для SSH на Ubuntu jail называется sshd"],
      ["status sshd", "счётчик неудач, журнал /var/log/auth.log и список забаненных IP"],
      ["get sshd bantime", "длина бана в секундах; 600 — это 10 минут"],
      ["get sshd maxretry", "сколько неудач за окно findtime нужно для бана"],
      ["set sshd banip IP", "забанить один адрес сразу, не дожидаясь порога"],
      ["set sshd unbanip IP", "снять бан, если забанили своего"],
    ],
    sub: {
      status: "сводка jail или подробности одного jail",
      get: "прочитать bantime, findtime или maxretry",
      set: "banip или unbanip для конкретного адреса",
    },
    ex: ["sudo fail2ban-client status", "sudo fail2ban-client status sshd", "sudo fail2ban-client get sshd bantime"],
    look: "Jail list: sshd. File list — /var/log/auth.log. bantime 600 значит бан на десять минут. В Banned IP list смотри, не попал ли туда офис.",
  });
}
