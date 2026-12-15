// Партия 3 уроков по резюме: хранилища, hardening, Git merge/rebase, деплой, код приложения, MySQL, роли Ansible.
{
  const { theory, q, c, x } = EXT.dsl;
  const saw = (t, re) => EXT.api.z().saw(t, re);
  const B = () => EXT.b3;
  const f = (t, p) => { const n = EXT.api.node(t, p); return n && !n.d ? n.c : ""; };
  const ran = (t, re) => (t.ran || []).some((c) => re.test(c));
  const mod = (after, id, t, ico, g, sub, ls) => EXT.modules.push({ after, mod: { id, t, ico, g, sub, ls } });

  mod("lx6", "st", "По резюме: хранилища и почта", "💽", ["#5B6B3A", "#87985E"], "LVM, RAID, NFS и SMB, почтовая очередь", [
    {
      id: "st-1",
      t: "LVM, RAID, NFS и почта",
      goal: "Понимать, как устроены LVM, RAID и сетевые папки, и расширять раздел базы без остановки.",
      steps: [
        theory("Как сервер хранит данные", [
          "LVM — слой между дисками и разделами. Диски (PV, physical volume) объединяют в группу (VG, volume group), а из неё нарезают логические тома (LV), которые можно растягивать на лету. Посмотреть: `sudo pvs`, `sudo vgs`, `sudo lvs`. Расширить том и файловую систему разом: `sudo lvextend -r -L +20G /dev/vg0/pgdata`.",
          "RAID объединяет диски ради надёжности: RAID1 — зеркало (два одинаковых диска), RAID5/6 — данные с контролем чётности, переживает потерю одного или двух дисков, RAID10 — зеркала с чередованием. Программный RAID в Linux — mdadm, состояние в /proc/mdstat. RAID не бэкап: удалённый файл пропадёт на всех дисках сразу.",
          "Сетевые папки: NFS — для Linux (/etc/exports на сервере, mount -t nfs на клиенте), SMB (Samba) — общие папки для Windows. Почта на серверах — обычно Postfix: очередь писем смотрят `mailq`, журнал в /var/log/mail.log. Если письма копятся в очереди, причина обычно в DNS (MX) или в блокировке 25 порта.",
        ], {
          terms: [["PV / VG / LV", "диск / группа дисков / логический том LVM"], ["lvextend -r", "увеличить том и сразу файловую систему"], ["RAID1 / RAID5 / RAID10", "зеркало / чётность / зеркала с чередованием"], ["NFS / SMB", "сетевые папки для Linux / для Windows"], ["mailq", "очередь неотправленных писем Postfix"]],
          ex: [{ c: ["df -h", "sudo lvs"], setup: (t) => B().lvm(t), look: "Раздел /var/lib/postgresql занят на 94%, это том pgdata размером 50 ГБ в группе vg0." }],
        }),
        q("Что даёт LVM по сравнению с обычными разделами диска?", "Тома можно увеличивать на лету за счёт свободного места в группе", ["Данные автоматически копируются на второй сервер", "Диск начинает работать в два раза быстрее", "Файлы шифруются без пароля"], "Вспомни PV, VG и LV.", "LVM собирает диски в группу и нарезает из неё тома, которые растягивают без переразметки. Копии на другой сервер, скорость и шифрование — это другие технологии."),
        q("Сервер с RAID1. Пользователь удалил важный файл. RAID поможет?", "Нет, удаление сразу отразится на обоих дисках", ["Да, на втором диске копия останется", "Да, если вынуть один диск", "Да, RAID хранит удалённые файлы 30 дней"], "RAID зеркалит любые изменения, в том числе удаление.", "RAID защищает от поломки диска, а не от ошибок людей. Удаление зеркалится мгновенно, поэтому нужен отдельный бэкап."),
        q("Письма с сервера не уходят и копятся. Что посмотреть первым?", "mailq и /var/log/mail.log", ["df -h на клиенте", "Настройки Nginx", "Список пользователей в /etc/passwd"], "У почтового сервера есть очередь и журнал.", "mailq покажет застрявшие письма и причину, а mail.log — ответ принимающего сервера. Nginx и пользователи к доставке почты не относятся."),
        c("Покажи логические тома LVM.", ["sudo lvs", "lvs"], "lvs выводит логические тома, их группу и размер."),
        x({
          goal: "Раздел базы /var/lib/postgresql заполнен на 94%. В группе томов vg0 есть свободное место. Увеличь том pgdata на 20 ГБ вместе с файловой системой, без остановки базы, и проверь df -h.",
          setup: (t) => B().lvm(t),
          check: (t) => t.lvm.size >= 70 && t.lvm.fs,
          hints: ["Посмотри df -h и sudo vgs: в vg0 есть свободное место.", "Нужен lvextend с -r, чтобы растянулась и файловая система: sudo lvextend -r -L +20G /dev/vg0/pgdata", "sudo lvextend -r -L +20G /dev/vg0/pgdata; df -h"],
          sol: ["df -h", "sudo vgs", "sudo lvextend -r -L +20G /dev/vg0/pgdata", "df -h"],
          bad: ["sudo lvextend -L +20G /dev/vg0/pgdata", "df -h"],
          why: ["vgs показал свободное место в группе.", "-r растягивает файловую систему сразу, иначе df покажет прежний размер.", "ext4 и xfs можно увеличивать без размонтирования, поэтому база не останавливалась."],
        }),
        theory("Как ответить на собесе", ["«Диски под данные ставлю через LVM: когда кончается место, добавляю диск в группу и делаю lvextend -r. Для надёжности RAID1 или RAID10 на mdadm, но бэкап отдельно, RAID его не заменяет. Сетевые папки: NFS для Linux, Samba для Windows. Почту проверяю через mailq и mail.log.»"]),
      ],
    },
  ]);

  mod("sec", "hd", "По резюме: hardening сервера", "🛡️", ["#3D4F5C", "#6B8396"], "SSH без root и паролей, обновления, аудит", [
    {
      id: "hd-1",
      t: "Hardening: SSH, обновления, аудит",
      goal: "Закрыть вход root и по паролю, не потеряв доступ, и знать базовые меры защиты сервера.",
      steps: [
        theory("Что такое hardening", [
          "Hardening — убрать с сервера всё лишнее и закрыть очевидные дыры. Базовый список: вход по SSH только по ключам и не под root; файрвол пускает только нужные порты; обновления безопасности ставятся сами (unattended-upgrades в Ubuntu, dnf-automatic в RHEL); fail2ban против перебора; лишние службы выключены; у людей и приложений минимальные права (своя учётка, sudo только кому нужно).",
          "SSH настраивают в /etc/ssh/sshd_config: PermitRootLogin no, PasswordAuthentication no. Главное правило: перед перезапуском проверить конфиг `sudo sshd -t` (тишина — ошибок нет) и не закрывать текущую сессию, пока из второго окна не проверишь вход. Итоговые значения: `sudo sshd -T`. Применить: `sudo systemctl reload ssh`.",
          "Аудит: auditd пишет, кто что менял (ausearch -k имя, правила в /etc/audit/rules.d), журнал входов — last и /var/log/auth.log, sudo пишет все команды в журнал. Проверку системы по чек-листу делает Lynis.",
        ], {
          terms: [["hardening", "закрыть лишнее и очевидные дыры"], ["PermitRootLogin no", "запрет входа под root по SSH"], ["sshd -t", "проверить конфиг SSH до перезапуска"], ["unattended-upgrades", "автоустановка обновлений безопасности"], ["auditd", "журнал действий: кто и что менял"]],
          ex: [{ c: ["sudo sshd -T"], setup: (t) => B().hd(t), look: "permitrootlogin yes и passwordauthentication yes: под root можно войти, и пароль можно подбирать." }],
        }),
        q("Зачем выполнять sshd -t перед перезапуском ssh?", "Если в конфиге ошибка, ssh не поднимется и ты потеряешь доступ", ["Чтобы ускорить перезапуск службы", "Он создаёт новые ключи сервера", "Так требуют для обновления пакетов"], "Что будет с удалённым сервером, если ssh не стартует?", "sshd -t проверяет конфиг без перезапуска. С ошибкой служба не стартует, и на удалённый сервер больше не зайти. Ключи и обновления тут ни при чём."),
        q("Что из этого лучше всего защищает от перебора паролей по SSH?", "PasswordAuthentication no: вход только по ключам", ["Сменить порт 22 на 2222", "Сделать пароль root длиннее", "Отключить журнал входов"], "Перебирать можно только то, что принимается.", "Без паролей перебирать нечего, остаются ключи. Смена порта только уменьшает шум в логах, длинный пароль всё равно можно подбирать, а без журнала ты просто не увидишь атаку."),
        q("Где смотреть, кто и что изменил в /etc/passwd, если включён auditd?", "ausearch по ключу правила аудита", ["В /var/log/nginx/access.log", "В выводе df -h", "В crontab -l"], "У auditd своя утилита поиска.", "auditd пишет события по правилам, искать их через ausearch -k ключ. Логи nginx, диски и cron к этому не относятся."),
        c("Проверь конфиг SSH на ошибки.", ["sudo sshd -t"], "sshd -t проверяет /etc/ssh/sshd_config без перезапуска. Пустой вывод значит, что ошибок нет."),
        x({
          goal: "Аудит безопасности: на web01 можно войти под root и по паролю. Запрети вход root и вход по паролю в /etc/ssh/sshd_config, проверь конфиг и примени без обрыва текущих сессий.",
          setup: (t) => B().hd(t),
          check: (t) => !!t.hd.applied && /^PermitRootLogin no/m.test(t.hd.applied) && /^PasswordAuthentication no/m.test(t.hd.applied) && t.hd.tested,
          hints: ["Две строки в /etc/ssh/sshd_config поменять с yes на no, потом sshd -t и reload.", "sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config и так же для PasswordAuthentication.", "sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config; sudo sed -i 's/PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config; sudo sshd -t; sudo systemctl reload ssh"],
          sol: ["sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config", "sudo sed -i 's/PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config", "sudo sshd -t", "sudo systemctl reload ssh", "sudo sshd -T"],
          bad: ["sudo sed -i 's/PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config", "sudo systemctl reload ssh"],
          why: ["Без паролей перебор бесполезен, без root атакующему нужен ещё и sudo.", "sshd -t ловит опечатку до того, как она отрежет тебя от сервера.", "reload применяет конфиг, а уже открытые сессии продолжают работать."],
        }),
        theory("Как ответить на собесе", ["«Базовый hardening: SSH только по ключам и без root, sshd -t перед reload и проверка входа из второго окна. Файрвол только на нужные порты, fail2ban, автоматические обновления безопасности, лишние службы выключены, минимальные права. Для аудита auditd и журнал sudo.»"]),
      ],
    },
  ]);

  mod("gl", "gt", "По резюме: Git ветки и конфликты", "🌿", ["#B4492E", "#D9774F"], "merge, rebase, stash, конфликты, reset и revert", [
    {
      id: "gt-1",
      t: "merge, rebase, stash и конфликты",
      goal: "Сливать ветки, решать конфликты, прятать незаконченную работу и понимать разницу merge и rebase.",
      steps: [
        theory("Слияние веток", [
          "`git merge feature` вливает ветку feature в текущую. Если обе ветки поменяли одну строку, будет конфликт: Git помечает файл маркерами. Между <<<<<<< HEAD и ======= твой вариант, между ======= и >>>>>>> feature вариант из ветки. Ты оставляешь правильное, удаляешь маркеры, делаешь `git add файл` и `git commit`. Передумал: `git merge --abort`.",
          "rebase переносит твои коммиты поверх свежей ветки: `git rebase main` на ветке feature. История становится прямой, но коммиты получают новые хеши. Правило: rebase только для своей ветки, которую ещё никто не забрал; общую историю (main) не переписывают.",
          "`git stash` прячет незакоммиченные изменения, чтобы переключиться на срочную задачу, `git stash pop` возвращает их. Откат: git revert КОММИТ создаёт новый коммит-отмену (безопасно для общей ветки), git reset --hard двигает ветку назад и стирает изменения (только локально, до push).",
        ], {
          terms: [["merge", "влить ветку, сохранив историю"], ["конфликт", "обе ветки поменяли одно место, решает человек"], ["rebase", "переписать свои коммиты поверх другой ветки"], ["stash", "временно спрятать незакоммиченное"], ["revert / reset", "отменить новым коммитом / сдвинуть ветку назад"]],
          ex: [{ c: ["git branch", "git log --oneline --all"], setup: (t) => B().g3(t, false), look: "Две ветки: в main порт 8080, в feature порт 9090. Обе поменяли app.env." }],
        }),
        q("Что делать, когда git merge сообщил CONFLICT в app.env?", "Поправить файл, убрать маркеры, git add и git commit", ["Удалить репозиторий и склонировать заново", "Сделать git push --force", "Ждать, Git сам решит через минуту"], "Git остановился и ждёт решения человека.", "Конфликт решают руками: оставить нужный вариант, удалить маркеры <<<<<<< ======= >>>>>>>, добавить файл и закончить коммитом. Force push и переклонирование уничтожают чужую работу или ничего не решают."),
        q("Чем rebase отличается от merge?", "rebase переписывает коммиты поверх ветки, merge добавляет коммит слияния", ["rebase удаляет ветку, а merge нет", "merge работает только с GitLab", "Ничем, это одно и то же"], "Подумай, что происходит с историей и хешами.", "merge сохраняет историю как была и добавляет коммит слияния. rebase создаёт новые коммиты поверх другой ветки, история прямая, но хеши меняются, поэтому общие ветки не ребейзят."),
        q("Ты на середине задачи, а нужно срочно переключиться на main. Коммитить рано. Что сделать?", "git stash, потом после срочной задачи git stash pop", ["git reset --hard и начать задачу заново", "Скопировать файлы на рабочий стол", "git push в main как есть"], "Нужно временно спрятать изменения.", "stash сохраняет незакоммиченное в отдельное место и чистит рабочую папку, pop возвращает. reset --hard сотрёт работу, а push незаконченного в main сломает другим."),
        c("Покажи спрятанные изменения в stash.", ["git stash list"], "git stash list выводит всё, что спрятано через git stash."),
        x({
          goal: "В репозитории ~/shop нужно влить ветку feature в main. Будет конфликт в app.env: правильный порт новый, 9090. Реши конфликт и закончи слияние.",
          setup: (t) => B().g3(t, false),
          check: (t) => t.g3.heads.main.some((c) => c.startsWith("m")) && /PORT=9090/.test(f(t, "/home/sasha/shop/app.env")) && !/<<<<<<<|=======|>>>>>>>/.test(f(t, "/home/sasha/shop/app.env")),
          hints: ["git merge feature, потом cat app.env: увидишь маркеры конфликта.", "Перезапиши файл правильным вариантом: echo PORT=9090 > app.env, затем git add app.env.", "git merge feature; echo PORT=9090 > app.env; git add app.env; git commit -m \"Слить feature: порт 9090\""],
          sol: ["git merge feature", "cat app.env", "echo PORT=9090 > app.env", "git add app.env", "git commit -m \"Слить feature: порт 9090\"", "git log --oneline --graph"],
          bad: ["git merge feature", "git add app.env", "git commit -m \"merge\""],
          why: ["Маркеры показали оба варианта строки.", "Оставили только PORT=9090 и убрали маркеры, иначе конфиг сломан.", "git add помечает конфликт решённым, commit создаёт коммит слияния."],
        }),
        theory("Как ответить на собесе", ["«Ветки сливаю через merge request, конфликты решаю руками: оставляю нужный вариант, убираю маркеры, git add и commit. Свою ветку перед MR могу подтянуть rebase на свежий main, общие ветки не переписываю. Для срочного переключения git stash, откат в общей ветке через revert, reset --hard только локально.»"]),
      ],
    },
  ]);

  mod("ga", "dep", "По резюме: деплой без простоя", "🚀", ["#2E5E4E", "#4F8F79"], "миграции и тесты перед перезапуском, blue-green, rolling", [
    {
      id: "dep-1",
      t: "Деплой в два процесса и blue-green",
      goal: "Выкатывать новую версию так, чтобы сайт не падал: миграции и тесты до переключения, потом быстрый перевод трафика.",
      steps: [
        theory("Как выкатывать без простоя", [
          "Деплой в два процесса: сначала готовим (бэкап, миграции базы, тесты новой версии), и только если всё зелёное, переключаем трафик или перезапускаем приложение. Миграции делают совместимыми назад: старая версия должна работать с новой схемой, иначе в момент переключения что-то упадёт.",
          "Стратегии. Rolling — обновлять серверы или поды по одному (так делает Kubernetes Deployment). Blue-green — две копии: blue работает, green с новой версией поднята рядом; проверили green и переключили балансировщик, откат — переключить обратно. Canary — пустить на новую версию 5% пользователей, смотреть ошибки, потом всех.",
          "Blue-green на Nginx: в upstream указан адрес копии. Проверяем green: `curl localhost:8082/health`. Меняем адрес в конфиге, проверяем `sudo nginx -t` и применяем `sudo systemctl reload nginx`: reload не рвёт текущие соединения.",
        ], {
          terms: [["rolling", "обновление по одному серверу или поду"], ["blue-green", "две копии, переключение трафика между ними"], ["canary", "новая версия сначала для малой доли пользователей"], ["health check", "адрес, по которому приложение отвечает, что живо"], ["reload", "перечитать конфиг без разрыва соединений"]],
          ex: [{ c: ["cat /etc/nginx/sites-enabled/portal.conf", "curl localhost:8081/health"], setup: (t) => B().dep(t), look: "Трафик идёт в blue на 8081, версия 1.4.2. Новая версия 1.5.0 лежит в /opt/portal-green." }],
        }),
        q("В каком порядке выкатывать версию с миграцией базы?", "Миграция, тесты, потом переключение трафика", ["Переключение трафика, потом миграция", "Тесты после переключения на проде", "Миграция после перезапуска ночью"], "Новая версия ждёт уже обновлённую базу.", "Сначала база готова и тесты зелёные, потом пользователи видят новую версию. Если переключить раньше, новая версия упадёт на отсутствующей колонке."),
        q("Как откатиться при blue-green, если новая версия сломалась?", "Переключить балансировщик обратно на blue", ["Восстановить сервер из бэкапа", "Пересобрать старую версию с нуля", "Ждать, пока пользователи перестанут жаловаться"], "Старая копия всё ещё запущена.", "Blue никуда не делась, откат — одна правка в балансировщике и reload. Бэкапы и пересборка нужны, когда старой копии нет."),
        q("Чем rolling отличается от blue-green?", "Rolling обновляет копии по очереди, blue-green держит две полные копии", ["Rolling работает только на Windows", "Blue-green не требует балансировщика", "Это два названия одного и того же"], "Сколько копий новой версии одновременно в каждой схеме?", "Rolling меняет серверы по одному, какое-то время работают обе версии вперемешку. Blue-green поднимает всю новую копию рядом и переключает разом. Балансировщик нужен в обоих случаях."),
        c("Проверь, что зелёная копия на порту 8082 живая.", ["curl localhost:8082/health", "curl -s localhost:8082/health", "curl http://localhost:8082/health"], "health check отвечает, что приложение запущено и готово принимать запросы."),
        x({
          goal: "Выкати версию 1.5.0 портала по схеме blue-green. Зелёная копия запущена на 8082 в /opt/portal-green. Сначала примени миграции и прогони тесты, проверь здоровье green, потом переключи Nginx с 8081 на 8082 без разрыва соединений.",
          setup: (t) => B().dep(t),
          check: (t) => t.dep.tests && !!t.dep.reloaded && /127\.0\.0\.1:8082/.test(t.dep.reloaded) && !/8081/.test(t.dep.reloaded) && saw(t, /"color":"green"/),
          hints: ["Порядок: npm run migrate, npm test, curl localhost:8082/health, потом конфиг Nginx.", "Смени порт: sudo sed -i 's/8081/8082/' /etc/nginx/sites-enabled/portal.conf, затем sudo nginx -t и sudo systemctl reload nginx.", "npm run migrate; npm test; curl localhost:8082/health; sudo sed -i 's/8081/8082/' /etc/nginx/sites-enabled/portal.conf; sudo nginx -t; sudo systemctl reload nginx"],
          sol: ["npm run migrate", "npm test", "curl localhost:8082/health", "sudo sed -i 's/8081/8082/' /etc/nginx/sites-enabled/portal.conf", "sudo nginx -t", "sudo systemctl reload nginx"],
          bad: ["sudo sed -i 's/8081/8082/' /etc/nginx/sites-enabled/portal.conf", "sudo systemctl reload nginx"],
          why: ["Миграции совместимы назад, поэтому blue продолжает работать с новой схемой.", "Тесты и health check — ворота: без них переключать нельзя.", "nginx -t и reload переводят трафик без обрыва, откат — обратная правка."],
        }),
        theory("Как ответить на собесе", ["«Деплой в два шага: бэкап, миграции совместимые назад и тесты, и только потом переключение. В Kubernetes это rolling update с readiness-пробами, на виртуалках blue-green через Nginx: поднимаю green, проверяю health, меняю upstream, nginx -t и reload. Откат — переключить обратно.»"]),
      ],
    },
  ]);

  mod("dep", "app", "По резюме: как DevOps читает код приложения", "📦", ["#4A3F6B", "#7768A3"], "package.json, requirements.txt, .env, логи", [
    {
      id: "app-1",
      t: "package.json, requirements, .env и логи",
      goal: "Без знания языка понять, как приложение запускается, что ему нужно и почему оно не стартует.",
      steps: [
        theory("Что смотреть в проекте", [
          "Node.js: package.json. В scripts написано, как запускать (start), мигрировать (migrate), тестировать (test): `npm run` покажет список, `npm start` запустит. В dependencies — библиотеки, в engines — нужная версия Node. Зависимости ставят `npm ci` (строго по package-lock.json).",
          "Python: requirements.txt (или pyproject.toml) — список библиотек, ставят pip install -r requirements.txt в виртуальное окружение (python -m venv .venv). Запуск обычно gunicorn или uvicorn, это видно в Dockerfile или в unit-файле systemd.",
          "Настройки приложение берёт из переменных окружения, часто из файла .env: адрес базы, порт, ключи. .env.example показывает, какие переменные нужны. Если приложение не стартует, первым делом лог: строка с error или fatal почти всегда называет причину (ECONNREFUSED — не достучалось до адреса, EADDRINUSE — порт занят, permission denied — права).",
        ], {
          terms: [["package.json", "описание Node.js-приложения: скрипты и зависимости"], ["requirements.txt", "список библиотек Python-приложения"], [".env", "файл с переменными окружения: адрес базы, порты, ключи"], ["ECONNREFUSED", "по этому адресу и порту никто не слушает"]],
          ex: [{ c: ["cat package.json", "npm run"], setup: (t) => B().app(t), look: "Скрипты start, migrate, test; нужен Node 18 или новее; библиотеки express и pg (драйвер PostgreSQL)." }],
        }),
        q("Где у Node.js-приложения написано, какой командой его запускать?", "В package.json, раздел scripts", ["В requirements.txt", "В /etc/hosts", "В README.md всегда"], "npm start берёт команду оттуда.", "scripts в package.json: start, test, migrate. requirements.txt — это Python, /etc/hosts — имена узлов, README может помочь, но не обязателен."),
        q("В логе приложения: Error: connect ECONNREFUSED 127.0.0.1:5433. Что это значит?", "Приложение стучится на порт 5433, а там никто не слушает", ["Неверный пароль к базе", "Кончилось место на диске", "Приложению не хватает памяти"], "Refused — отказ в соединении.", "ECONNREFUSED значит, что по адресу и порту нет службы. PostgreSQL обычно на 5432, значит, неверный порт в настройках. Неверный пароль дал бы password authentication failed."),
        q("Зачем в проекте файл .env.example?", "Показать, какие переменные нужны, без настоящих паролей", ["Это резервная копия .env с паролями", "Его читает приложение вместо .env", "Он нужен только Windows"], "example — образец.", ".env.example кладут в git как образец: какие переменные заполнить. Настоящий .env с паролями в git не кладут."),
        c("Покажи скрипты приложения из package.json.", ["npm run"], "npm run без имени выводит список скриптов из package.json."),
        x({
          goal: "Портал в /opt/portal не запускается после переезда базы. Найди причину в логе /var/log/portal/app.log и настройках приложения, исправь и запусти его командой npm start.",
          setup: (t) => B().app(t),
          check: (t) => /DB_PORT=5432/.test(f(t, "/opt/portal/.env")) && t.app.up,
          hints: ["Посмотри лог: sudo tail /var/log/portal/app.log. Ошибка называет адрес и порт.", "Порт берётся из .env: DB_PORT=5433, а PostgreSQL слушает 5432. Сравни с .env.example.", "sed -i 's/DB_PORT=5433/DB_PORT=5432/' .env; npm start"],
          sol: ["sudo tail /var/log/portal/app.log", "cat .env", "sed -i 's/DB_PORT=5433/DB_PORT=5432/' .env", "npm start"],
          bad: ["npm start"],
          why: ["Лог сразу назвал причину: ECONNREFUSED на 5433.", "Порт пришёл из .env, а в .env.example стоит правильный 5432.", "Код приложения трогать не пришлось: DevOps чинит настройки и окружение."],
        }),
        theory("Как ответить на собесе", ["«Код на уровне разработчика не пишу, но читаю: в package.json или requirements.txt смотрю, как запускать и какие зависимости, в .env.example — какие переменные нужны. Если не стартует, начинаю с лога: ECONNREFUSED, EADDRINUSE и permission denied почти всегда сразу показывают, что не так с окружением.»"]),
      ],
    },
  ]);

  mod("pg3", "my", "По резюме: MySQL и мониторинг баз", "🐬", ["#00618A", "#E48E00"], "mysqldump, InnoDB, репликация, postgres_exporter", [
    {
      id: "my-1",
      t: "MySQL: дамп и движки",
      goal: "Делать правильный бэкап MySQL и понимать разницу InnoDB и MyISAM.",
      steps: [
        theory("MySQL для админа", [
          "MySQL и его родня MariaDB — вторая по популярности база после PostgreSQL. Подключение: mysql -u root -p, один запрос из консоли: `mysql -e \"SHOW DATABASES\"`. Права выдают GRANT SELECT, INSERT ON shop.* TO 'app'@'10.20.1.%'.",
          "Бэкап: `mysqldump --single-transaction --routines shop > shop.sql`. --single-transaction делает целостный снимок без блокировки таблиц (работает для InnoDB), --routines добавляет хранимые процедуры. Восстановить: mysql shop < shop.sql. Последняя строка дампа — Dump completed: значит, файл не оборван.",
          "Движки таблиц: InnoDB (по умолчанию) — транзакции, блокировки строк, восстановление после сбоя. MyISAM — старый, без транзакций, блокирует всю таблицу и может побиться при сбое питания. Старые MyISAM-таблицы переводят на InnoDB.",
        ], {
          terms: [["mysqldump", "выгрузка базы MySQL в SQL-файл"], ["--single-transaction", "целостный дамп без блокировки таблиц"], ["InnoDB", "движок с транзакциями, по умолчанию"], ["MyISAM", "старый движок без транзакций"]],
          ex: [{ c: ["mysql -e \"SHOW DATABASES\"", "mysql -e \"SELECT table_name, engine FROM information_schema.tables WHERE table_schema = 'shop'\""], look: "База shop: orders на InnoDB, а старая sessions_old на MyISAM." }],
        }),
        q("Зачем mysqldump ключ --single-transaction?", "Снять целостный снимок, не блокируя таблицы", ["Выгрузить только одну таблицу", "Сжать дамп в один файл", "Сделать дамп в одну строку"], "Сайт должен работать, пока идёт дамп.", "Для InnoDB --single-transaction открывает транзакцию и выгружает данные на один момент времени, а запись в базу продолжается. Без него дамп либо блокирует таблицы, либо может быть несогласованным."),
        q("Чем InnoDB лучше MyISAM для таблицы заказов?", "Транзакции и восстановление после сбоя", ["Занимает меньше места на диске всегда", "Не требует индексов", "Работает без пароля"], "Что важно для денег в заказах?", "InnoDB поддерживает транзакции, блокирует строки, а не таблицу, и восстанавливается после сбоя. MyISAM может потерять или побить данные при падении сервера."),
        q("Как проверить, что дамп не оборвался посередине?", "Посмотреть последнюю строку: Dump completed", ["По размеру: больше 1 МБ значит целый", "По дате создания файла", "Никак, только восстановлением"], "mysqldump пишет отметку в конце.", "Последняя строка -- Dump completed появляется только при успешном завершении. Размер и дата ничего не гарантируют, а полноценная проверка — пробное восстановление на тестовом сервере."),
        c("Покажи список баз MySQL.", ["mysql -e \"SHOW DATABASES\"", "sudo mysql -e \"SHOW DATABASES\""], "SHOW DATABASES выводит базы на сервере MySQL."),
        x({
          goal: "Перед обновлением магазина сделай бэкап базы shop в файл ~/backup/shop.sql так, чтобы сайт не блокировался и процедуры тоже попали в дамп. Проверь, что дамп дописан до конца.",
          setup: (t) => B().myBk(t),
          check: (t) => /Dump completed/.test(f(t, "/home/sasha/backup/shop.sql")) && t.my.dumps.some((d) => d.single && d.routines),
          hints: ["Нужен mysqldump с двумя ключами и перенаправление > в файл.", "mysqldump --single-transaction --routines shop > ~/backup/shop.sql", "mysqldump --single-transaction --routines shop > ~/backup/shop.sql; tail -1 ~/backup/shop.sql"],
          sol: ["mysql -e \"SHOW DATABASES\"", "mysqldump --single-transaction --routines shop > ~/backup/shop.sql", "tail -1 ~/backup/shop.sql"],
          bad: ["mysqldump shop > ~/backup/shop.sql"],
          why: ["--single-transaction не блокирует сайт на время дампа.", "--routines сохраняет процедуры, без них восстановленная база будет неполной.", "Строка Dump completed в конце значит, что файл целый."],
        }),
        theory("Как ответить на собесе", ["«MySQL бэкаплю mysqldump --single-transaction --routines, проверяю строку Dump completed и периодически восстанавливаю на тесте. Таблицы держу на InnoDB, MyISAM перевожу. Права даю по GRANT на конкретную базу и подсеть.»"]),
      ],
    },
    {
      id: "my-2",
      t: "Репликация MySQL и postgres_exporter",
      goal: "Проверять репликацию MySQL и отдавать метрики PostgreSQL в Prometheus.",
      steps: [
        theory("Репликация и метрики баз", [
          "Репликация MySQL: основной сервер пишет изменения в binlog, реплика их скачивает (поток IO) и применяет (поток SQL). Проверка: `mysql -e \"SHOW REPLICA STATUS\\G\"`. Нужно Replica_IO_Running: Yes, Replica_SQL_Running: Yes и Seconds_Behind_Source около 0. Запустить: START REPLICA, остановить: STOP REPLICA (в старых версиях SLAVE).",
          "Если SQL-поток встал с ошибкой (Last_SQL_Error, например Duplicate entry), реплика разошлась с основным: разбираются по тексту ошибки, в тяжёлых случаях реплику пересоздают из свежего дампа.",
          "PostgreSQL в Prometheus отдаёт postgres_exporter на порту 9187: `curl localhost:9187/metrics`. Важные метрики: pg_up (1 — база доступна), число подключений против max_connections, отставание реплики, размер базы, deadlocks. Для MySQL то же делает mysqld_exporter на 9104. Алерты ставят на pg_up == 0 и на подключения больше 80% от предела.",
        ], {
          terms: [["binlog", "журнал изменений MySQL, его читает реплика"], ["IO / SQL поток", "скачивание и применение изменений на реплике"], ["Seconds_Behind_Source", "насколько реплика отстаёт"], ["postgres_exporter", "отдаёт метрики PostgreSQL в Prometheus, порт 9187"], ["pg_up", "метрика: 1 — база доступна"]],
          ex: [{ c: ["curl -s localhost:9187/metrics | grep pg_up"], look: "pg_up 1: экспортер подключён к базе." }],
        }),
        q("SHOW REPLICA STATUS: Replica_IO_Running: Yes, Replica_SQL_Running: No. Что это значит?", "Изменения скачиваются, но не применяются: реплика отстаёт", ["Реплика полностью синхронна", "Основной сервер выключен", "Реплика работает быстрее основного"], "Два потока: скачать и применить.", "IO-поток качает binlog, а SQL-поток стоит, значит, изменения копятся и не применяются. Причина в Last_SQL_Error."),
        q("Какая метрика postgres_exporter говорит, что база вообще доступна?", "pg_up", ["pg_database_size_bytes", "node_load1", "up{job=\"nginx\"}"], "Метрика из двух слов про «поднята ли».", "pg_up = 1, если экспортер подключился к PostgreSQL. На pg_up == 0 ставят критичный алерт. Размер базы, нагрузка узла и nginx — другое."),
        q("Для чего алерт «подключений больше 80% от max_connections»?", "Предупредить до того, как новые подключения начнут отклоняться", ["Чтобы сразу перезапускать базу", "Чтобы удалить лишних пользователей", "Это требование лицензии PostgreSQL"], "Что будет, когда лимит кончится?", "При достижении max_connections база отвечает too many clients, и сайт падает. Алерт на 80% даёт время найти утечку соединений или поставить пулер (PgBouncer)."),
        c("Покажи метрики postgres_exporter.", ["curl localhost:9187/metrics", "curl -s localhost:9187/metrics", "curl http://localhost:9187/metrics"], "postgres_exporter отдаёт метрики в текстовом формате Prometheus по адресу /metrics."),
        x({
          goal: "После ночных работ реплика MySQL стоит, а дежурный просит заодно убедиться, что метрики PostgreSQL доходят. Проверь статус репликации, запусти её и убедись, что оба потока работают, а postgres_exporter показывает pg_up 1.",
          setup: (t) => B().myRepl(t),
          check: (t) => t.my.replica.io === "Yes" && t.my.replica.sql === "Yes" && saw(t, /^pg_up 1$/m) ,
          hints: ["Статус: mysql -e \"SHOW REPLICA STATUS\\G\". Оба потока No.", "Запусти: mysql -e \"START REPLICA\", потом снова статус. Метрики: curl -s localhost:9187/metrics | grep pg_up", "mysql -e \"START REPLICA\"; mysql -e \"SHOW REPLICA STATUS\\G\"; curl -s localhost:9187/metrics | grep pg_up"],
          sol: ["mysql -e \"SHOW REPLICA STATUS\\G\"", "mysql -e \"START REPLICA\"", "mysql -e \"SHOW REPLICA STATUS\\G\"", "curl -s localhost:9187/metrics | grep pg_up"],
          bad: ["mysql -e \"START REPLICA\""],
          why: ["Оба потока стояли, отставание NULL: репликацию остановили на время работ и забыли запустить.", "После START REPLICA оба потока Yes, отставание 0.", "pg_up 1 значит, что Prometheus получает метрики базы."],
        }),
        theory("Как ответить на собесе", ["«Репликацию MySQL проверяю SHOW REPLICA STATUS: оба потока Yes и малое отставание, при ошибке смотрю Last_SQL_Error. Базы мониторю через postgres_exporter и mysqld_exporter в Prometheus, алерты на pg_up, подключения выше 80% и отставание реплики.»"]),
      ],
    },
  ]);

  mod("an2", "an3", "По резюме: Ansible роли", "🧩", ["#1A1918", "#5A5A5A"], "структура роли, roles:, переменные, tags и limit", [
    {
      id: "an3-1",
      t: "Роли Ansible: структура",
      goal: "Разложить задачи по роли и подключить её в плейбуке.",
      steps: [
        theory("Что такое роль", [
          "Роль — папка с готовым набором задач под одну цель (nginx, postgresql, node_exporter), которую подключают в разные плейбуки. Заготовку создаёт `ansible-galaxy init roles/nginx`.",
          "Структура: tasks/main.yml — задачи; handlers/main.yml — обработчики (reload nginx); templates — шаблоны .j2; files — файлы как есть; defaults/main.yml — переменные по умолчанию (самые слабые, их легко переопределить); vars/main.yml — переменные роли (сильные); meta — зависимости.",
          "В плейбуке роль подключают ключом roles: - hosts: web, roles: - nginx. Ansible ищет её в папке roles рядом с плейбуком. Готовые роли сообщества ставят ansible-galaxy install.",
        ], {
          terms: [["роль", "папка с задачами, шаблонами и переменными под одну цель"], ["ansible-galaxy init", "создать заготовку роли"], ["tasks/main.yml", "главный файл задач роли"], ["defaults", "переменные по умолчанию, легко переопределяются"], ["roles:", "подключение ролей в плейбуке"]],
          ex: [{ c: ["cat site.yml", "ls"], setup: (t) => B().an3a(t), look: "Плейбук уже подключает роль nginx, но папки roles нет, а задачи лежат отдельным файлом tasks-nginx.yml." }],
        }),
        q("Где в роли лежат задачи, которые выполнятся первыми?", "tasks/main.yml", ["defaults/main.yml", "meta/main.yml", "templates/main.j2"], "Задачи — tasks.", "Ansible выполняет роль с tasks/main.yml. defaults — переменные, meta — зависимости, templates — шаблоны."),
        q("Чем defaults отличаются от vars в роли?", "defaults легко переопределить, vars сильнее почти всего", ["defaults работают только в Windows", "vars читаются только при --check", "Разницы нет"], "Подумай о приоритете переменных.", "defaults — самый слабый уровень: group_vars и host_vars их перекрывают. vars роли сильнее inventory, поэтому настраиваемые значения кладут в defaults."),
        q("Ansible пишет: the role 'nginx' was not found. Что проверить?", "Есть ли папка roles/nginx рядом с плейбуком", ["Установлен ли nginx на сервере", "Открыт ли порт 80", "Правильный ли пароль sudo"], "Ошибка ещё до подключения к серверам.", "Ansible ищет роль в roles рядом с плейбуком (или в roles_path). Это ошибка структуры проекта, до серверов дело не дошло."),
        c("Создай заготовку роли nginx в папке roles.", ["ansible-galaxy init roles/nginx"], "ansible-galaxy init создаёт папки tasks, handlers, templates, defaults, vars, meta с файлами main.yml."),
        x({
          goal: "В ~/ansible3 плейбук site.yml подключает роль nginx, но роли нет, а задачи лежат в tasks-nginx.yml. Создай роль, перенеси задачи в её tasks/main.yml и прогони плейбук на группе web.",
          setup: (t) => B().an3a(t),
          check: (t) => /-\s*name:/.test(f(t, "/home/sasha/ansible3/roles/nginx/tasks/main.yml")) && (t.an3.ran || 0) > 0 && saw(t, /web02\s*: ok=2/),
          hints: ["Сначала заготовка: ansible-galaxy init roles/nginx.", "Перенеси задачи: mv tasks-nginx.yml roles/nginx/tasks/main.yml", "ansible-galaxy init roles/nginx; mv tasks-nginx.yml roles/nginx/tasks/main.yml; ansible-playbook -i hosts.ini site.yml"],
          sol: ["ansible-galaxy init roles/nginx", "mv tasks-nginx.yml roles/nginx/tasks/main.yml", "ansible-playbook -i hosts.ini site.yml"],
          bad: ["ansible-playbook -i hosts.ini site.yml"],
          why: ["ansible-galaxy init дал стандартную структуру роли.", "Задачи роли живут в tasks/main.yml, Ansible ищет их именно там.", "В выводе TASK [nginx : ...]: задачи пришли из роли."],
        }),
        theory("Как ответить на собесе", ["«Повторяющиеся вещи выношу в роли: tasks, handlers, templates, defaults. Роль создаю ansible-galaxy init, подключаю через roles: в плейбуке, настраиваемые значения кладу в defaults, чтобы их переопределять в group_vars.»"]),
      ],
    },
    {
      id: "an3-2",
      t: "Переменные, tags и limit",
      goal: "Переопределять переменные роли для группы серверов и безопасно прогонять плейбук на части хостов.",
      steps: [
        theory("Переменные и выборочный запуск", [
          "Переменные роли по умолчанию лежат в defaults/main.yml. Для группы серверов их переопределяют в group_vars/ИМЯ_ГРУППЫ.yml, для одного сервера — в host_vars/ИМЯ.yml. Порядок силы (упрощённо): defaults < group_vars < host_vars < vars роли < -e в командной строке.",
          "Шаблон templates/portal.conf.j2 подставляет переменные: listen {{ nginx_port }};. Модуль template отрисует его на каждом сервере со своими значениями.",
          "Выборочный запуск: `ansible-playbook -i hosts.ini site.yml --limit web01` — только на одном сервере (сначала проверить на одном, потом на всех); --tags nginx — только задачи с этим тегом; --check — пробный прогон без изменений, --diff — показать, что поменяется.",
        ], {
          terms: [["group_vars", "переменные для группы серверов"], ["host_vars", "переменные для одного сервера"], ["--limit", "запустить только на части хостов"], ["--tags", "выполнить только задачи с тегом"], ["--check", "пробный прогон без изменений"]],
          ex: [{ c: ["cat roles/nginx/defaults/main.yml", "cat roles/nginx/templates/portal.conf.j2"], setup: (t) => B().an3b(t), look: "По умолчанию nginx_port 80, и шаблон подставляет его в listen." }],
        }),
        q("Где задать nginx_port: 8080 только для серверов группы web?", "В group_vars/web.yml", ["В roles/nginx/defaults/main.yml", "В /etc/hosts", "В tasks/main.yml"], "Переменные для группы.", "group_vars/web.yml применяется ко всем хостам группы web и перекрывает defaults роли. Правка defaults изменит значение для всех, кто использует роль."),
        q("Зачем запускать плейбук сначала с --limit web01?", "Проверить изменения на одном сервере, прежде чем катить на все", ["Чтобы плейбук шёл быстрее на всех серверах", "Без --limit Ansible не подключится", "Чтобы не писать inventory"], "Если ошибся, пострадает один сервер.", "--limit сужает запуск до выбранных хостов. Это страховка: ошибка сломает один сервер, а не весь пул."),
        q("Что делает ключ --check?", "Показывает, что изменилось бы, ничего не меняя", ["Проверяет синтаксис YAML и выходит", "Перезапускает изменённые службы", "Проверяет пароль sudo"], "Пробный прогон.", "--check выполняет плейбук в режиме «что было бы» и ничего не меняет. Только синтаксис проверяет --syntax-check."),
        c("Покажи переменные по умолчанию роли nginx.", ["cat roles/nginx/defaults/main.yml"], "defaults/main.yml — переменные роли по умолчанию."),
        x({
          goal: "На серверах группы web nginx портала должен слушать 8080, а роль по умолчанию ставит 80. Переопредели переменную для группы web, не трогая роль, и прогони только задачи nginx сначала на web01.",
          setup: (t) => B().an3b(t),
          check: (t) => /nginx_port:\s*8080/.test(f(t, "/home/sasha/ansible3/group_vars/web.yml")) && /80\b/.test(f(t, "/home/sasha/ansible3/roles/nginx/defaults/main.yml")) && t.an3.port_web01 === "8080" && ran(t, /--limit web01/),
          hints: ["Переменные группы — в group_vars/web.yml.", "echo \"nginx_port: 8080\" > group_vars/web.yml, потом запуск с --limit web01 --tags nginx.", "echo \"nginx_port: 8080\" > group_vars/web.yml; ansible-playbook -i hosts.ini site.yml --limit web01 --tags nginx"],
          sol: ["cat roles/nginx/defaults/main.yml", "echo \"nginx_port: 8080\" > group_vars/web.yml", "ansible-playbook -i hosts.ini site.yml --limit web01 --tags nginx"],
          bad: ["ansible-playbook -i hosts.ini site.yml --limit web01 --tags nginx"],
          why: ["group_vars перекрывает defaults роли, сама роль осталась общей.", "--limit web01 — проверка на одном сервере, --tags nginx — только нужные задачи.", "В выводе listen 8080: шаблон взял значение группы."],
        }),
        theory("Как ответить на собесе", ["«Значения по умолчанию держу в defaults роли, а различия между окружениями в group_vars и host_vars. Новые изменения сначала гоняю с --check --diff и --limit на одном сервере, потом на всех, а --tags помогает выполнить только нужную часть.»"]),
      ],
    },
  ]);
}
