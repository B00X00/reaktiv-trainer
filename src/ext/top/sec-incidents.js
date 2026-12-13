// Инциденты модуля sec: брутфорс SSH, открытый 5432, лишний ключ.
{
  const { node, putDir, putFile } = EXT.api;

  const GOOD_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIReaktivSashaLaptopKey2026 sasha@laptop";
  const BAD_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOldContractorKeyDoNotTrust contractor@old-laptop";

  EXT.incidents.push({
    id: "sec-i1",
    mod: "sec",
    t: "Брутфорс SSH на web01",
    lvl: "guided",
    ticket: [
      "🔴 Мониторинг: за ночь на web01 сотни отказов SSH. Портал portal.reaktiv.ru открывается, это не падение сайта.",
      "В журнале кто-то подбирает пароль root с одного чужого адреса. Офис — 10.20.0.0/24, bastion — 10.20.0.10. Своих не банить.",
    ],
    plan: [
      "Открой /var/log/auth.log и найди строки Failed password: какой IP и в какого пользователя целятся.",
      "Сверь адрес с офисом 10.20.0.0/24 и с last. Чужой адрес не из этой сети.",
      "Забань именно этот IP в jail sshd и проверь список в fail2ban-client status sshd.",
    ],
    setup: (t) => {
      const log = node(t, "/var/log/auth.log");
      const lines = [
        "Dec 13 01:12:01 web01 sshd[5101]: Failed password for root from 203.0.113.50 port 41002 ssh2",
        "Dec 13 01:12:04 web01 sshd[5102]: Failed password for root from 203.0.113.50 port 41008 ssh2",
        "Dec 13 01:12:07 web01 sshd[5103]: Failed password for root from 203.0.113.50 port 41014 ssh2",
        "Dec 13 01:12:11 web01 sshd[5104]: Failed password for root from 203.0.113.50 port 41020 ssh2",
        "Dec 13 01:12:14 web01 sshd[5105]: Failed password for invalid user admin from 203.0.113.50 port 41026 ssh2",
        "Dec 13 01:12:18 web01 sshd[5106]: Failed password for root from 203.0.113.50 port 41032 ssh2",
        "Dec 13 09:12:40 web01 sshd[5200]: Accepted publickey for sasha from 10.20.0.10 port 49811 ssh2",
      ];
      log.c = lines.join("\n") + "\n";
      t.f2b.jails.sshd.failed = 6;
      t.f2b.jails.sshd.totalFailed = 6;
      t.f2b.jails.sshd.banned = [];
      t.f2b.jails.sshd.totalBanned = 0;
      t.wtmp = [
        { user: "sasha", tty: "pts/0", host: "10.20.0.50", start: "Sun Dec 13 09:12", end: "still logged in", dur: "" },
        { user: "sasha", tty: "pts/0", host: "10.20.0.10", start: "Sun Dec 13 09:12", end: "09:40", dur: "(00:28)" },
      ];
    },
    check: (t) => {
      const banned = t.f2b && t.f2b.jails && t.f2b.jails.sshd ? t.f2b.jails.sshd.banned : [];
      return banned.includes("203.0.113.50") && !banned.some((ip) => ip.startsWith("10.20."));
    },
    hints: [
      "Неудачи лежат в /var/log/auth.log, не в last. Ищи Failed password и адрес не из 10.20.0.0/24.",
      "Чужой адрес банят так: sudo fail2ban-client set sshd banip АДРЕС. Офис и bastion не трогай.",
      "sudo grep Failed /var/log/auth.log, затем sudo fail2ban-client set sshd banip 203.0.113.50",
    ],
    sol: [
      "sudo grep Failed /var/log/auth.log",
      "last",
      "sudo fail2ban-client set sshd banip 203.0.113.50",
      "sudo fail2ban-client status sshd",
    ],
    bad: [
      "sudo fail2ban-client set sshd banip 10.20.0.10",
      "sudo fail2ban-client set sshd banip 10.20.0.50",
      "sudo fail2ban-client status sshd",
    ],
    cause:
      "С 203.0.113.50 перебирают пароль root: в auth.log серия Failed password. Это не офис и не bastion. Парольный вход ещё принимает такие попытки, поэтому адрес надо отсечь.",
    pro: [
      "Сначала отделяю свой вход от чужого: Accepted publickey с 10.20.0.10 и last из офиса банить нельзя.",
      "Бан одного IP лечит сегодняшнюю атаку. Чтобы завтрашний адрес не начал заново, root по паролю закрывают и оставляют вход по ключу.",
    ],
  });

  EXT.incidents.push({
    id: "sec-i2",
    mod: "sec",
    t: "Снаружи открыт порт базы",
    lvl: "guided",
    ticket: [
      "🔴 Сканер с интернета видит на web01 порт 5432/tcp. Это PostgreSQL портала.",
      "Сайт при этом жив: приложение ходит в базу на 127.0.0.1:5432. Наружу базу не отдаём. SSH из офиса и сайт 80/443 не сломай.",
    ],
    plan: [
      "Посмотри sudo ufw status и найди правило, которое пускает 5432 откуда угодно.",
      "Удали именно это разрешение. Файрвол не выключай и не снимай 22, 80 и 443.",
      "Ещё раз status: 22 только из 10.20.0.0/24, 80 и 443 открыты, 5432 в allow больше нет.",
    ],
    setup: (t) => {
      t.fw.active = true;
      t.fw.defIn = "deny";
      t.fw.defOut = "allow";
      t.fw.rules = [
        { action: "ALLOW", port: 22, proto: "tcp", from: "10.20.0.0/24" },
        { action: "ALLOW", port: 80, proto: "tcp", from: "Anywhere" },
        { action: "ALLOW", port: 443, proto: "tcp", from: "Anywhere" },
        { action: "ALLOW", port: 5432, proto: "tcp", from: "Anywhere" },
      ];
    },
    check: (t) => EXT.api.z().secUfwPortal(t),
    hints: [
      "sudo ufw status: ищи 5432/tcp и From Anywhere. Остальные правила портала не виноваты.",
      "Сними разрешение командой delete, а не ufw disable. Иначе откроется всё, включая базу.",
      "sudo ufw delete allow 5432/tcp и затем sudo ufw status, чтобы проверить таблицу.",
    ],
    sol: ["sudo ufw status numbered", "sudo ufw delete allow 5432/tcp", "sudo ufw status"],
    bad: ["sudo ufw disable", "sudo ufw delete allow 22/tcp", "sudo ufw deny 5432/tcp"],
    cause:
      "В ufw осталось ALLOW 5432/tcp с Anywhere. Портал читает Postgres на localhost, входящий 5432 ему не нужен. С интернета до базы можно было стучаться напрямую.",
    pro: [
      "При default deny наружу торчит только то, что явно разрешено. Базу в этот список не ставят.",
      "Перед delete смотрю номер в ufw status numbered, чтобы не снести SSH из офиса вместе с лишним портом.",
    ],
  });

  EXT.incidents.push({
    id: "sec-i3",
    mod: "sec",
    t: "Чужой ключ в authorized_keys",
    lvl: "free",
    ticket: [
      "🔴 Аудит доступов: в /home/sasha/.ssh/authorized_keys лежит ключ contractor@old-laptop. Подрядчик уволился в ноябре, ключ всё ещё пускает на web01.",
      "Строку sasha@laptop не удаляй — это рабочий ключ Саши. Если вычистить файл целиком, дежурный сам останется за дверью.",
    ],
    setup: (t) => {
      putDir(t, "/home/sasha/.ssh", "sasha", 448);
      putFile(
        t,
        "/home/sasha/.ssh/authorized_keys",
        GOOD_KEY + "\n" + BAD_KEY + "\n",
        "sasha",
        384,
      );
    },
    check: (t) => {
      const z = EXT.api.z();
      const p = "/home/sasha/.ssh/authorized_keys";
      const text = z.text(t, p);
      if (text == null) return false;
      if (z.own(t, p) !== "sasha") return false;
      if ((z.mode(t, p) & 0o022) !== 0) return false;
      const lines = text
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const good = lines.some((l) => l.startsWith("ssh-ed25519 ") && l.includes("sasha@laptop"));
      const bad = text.includes("old-laptop") || text.includes("OldContractor");
      return good && !bad;
    },
    hints: [
      "Открой authorized_keys и прочитай комментарий в конце каждой строки: там написано, чей ключ.",
      "Убери только строку с old-laptop. Строка sasha@laptop должна остаться, права файла не ослабляй.",
      "sed -i 's/.*contractor@old-laptop.*//' /home/sasha/.ssh/authorized_keys",
    ],
    sol: [
      "cat /home/sasha/.ssh/authorized_keys",
      "sed -i 's/.*contractor@old-laptop.*//' /home/sasha/.ssh/authorized_keys",
      "cat /home/sasha/.ssh/authorized_keys",
    ],
    bad: [
      "sed -i 's/.*sasha@laptop.*//' /home/sasha/.ssh/authorized_keys",
      "chmod 777 /home/sasha/.ssh/authorized_keys",
      "rm /home/sasha/.ssh/authorized_keys",
    ],
    cause:
      "sshd пускает по любому ключу из authorized_keys. Строка contractor@old-laptop — это доступ уволенного, пароль ему для входа больше не нужен.",
    pro: [
      "Комментарий в конце ключа — это бирка «чей». Ушедших удаляют в тот же день, свои строки не трогают.",
      "Файл не открывают на запись всем: при 666 или 777 сосед по серверу допишет себе ключ и зайдёт как sasha.",
    ],
  });
}
