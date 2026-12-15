// Модуль «rh»: RHEL-семейство, firewalld и sysctl. Для собеседования по резюме.
{
  const { theory, q, c, x } = EXT.dsl;
  const A = EXT.api;
  const saw = (t, re) => A.z().saw(t, re);
  const W = (t) => EXT.rh.world(t);

  EXT.modules.push({
    after: "sec",
    mod: {
      id: "rh",
      open: true,
      t: "По резюме: RHEL, firewalld, sysctl",
      ico: "🎩",
      g: ["#8B2E2E", "#B85050"],
      sub: "семейство RHEL, зоны firewalld, параметры ядра",
      ls: [
        {
          id: "rh-1",
          t: "RHEL и firewalld: зоны",
          goal: "Знать отличия RHEL-систем от Ubuntu и открывать сервисы в firewalld так, чтобы правило пережило перезагрузку.",
          steps: [
            theory(
              "Семейство RHEL",
              [
                "RHEL (Red Hat Enterprise Linux) и его родня: Rocky Linux, AlmaLinux, Oracle Linux, CentOS Stream, Fedora. В России к этому семейству близка РЕД ОС. Если на собесе говорят «у нас RHEL-подобные», имеют в виду именно их.",
                "Что отличается от Ubuntu: пакеты .rpm и менеджер dnf вместо apt; настройки служб часто в /etc/sysconfig; SELinux включён по умолчанию в режиме enforcing; вместо ufw стоит firewalld (команда firewall-cmd); права sudo даёт группа wheel, а не sudo; логи в /var/log/messages и /var/log/secure (входы по SSH) вместо syslog и auth.log; веб-сервер Apache называется httpd.",
                "firewalld работает с зонами. Зона — уровень доверия с набором разрешений. Каждый интерфейс (или адрес-источник) относится к одной зоне. По умолчанию eth0 в зоне public, где разрешены только ssh, dhcpv6-client и cockpit.",
              ],
              {
                terms: [
                  ["dnf / rpm", "менеджер пакетов RHEL и формат пакетов"],
                  ["wheel", "группа с правом sudo на RHEL"],
                  ["firewalld", "служба файрвола с зонами, команда firewall-cmd"],
                  ["зона", "набор разрешений для интерфейсов или источников"],
                ],
                ex: [
                  { c: ["cat /etc/os-release", "firewall-cmd --state"], setup: W, look: "ID_LIKE=\"fedora\" — RHEL-семейство. firewalld в состоянии running." },
                  { c: ["firewall-cmd --list-all"], setup: W, look: "Зона public (active), интерфейс eth0, разрешены cockpit, dhcpv6-client и ssh. http не открыт." },
                ],
              },
            ),
            q(
              "Ты на сервере РЕД ОС. Где искать неудачные входы по SSH?",
              "/var/log/secure",
              ["/var/log/auth.log", "/var/log/nginx/error.log", "/etc/ssh/sshd_config"],
              "На RHEL-системах журнал безопасности называется иначе, чем в Ubuntu.",
              "В RHEL-семействе события входа пишутся в /var/log/secure (и в journalctl). auth.log — это Ubuntu и Debian, error.log — nginx, а sshd_config — настройки, а не журнал.",
            ),
            q(
              "Какая группа на RHEL по умолчанию даёт право sudo?",
              "wheel",
              ["sudo", "admin", "adm"],
              "В Ubuntu это группа sudo, а в RHEL у неё историческое имя.",
              "В /etc/sudoers на RHEL есть строка %wheel ALL=(ALL) ALL, поэтому администраторов добавляют в wheel. Группа sudo — это Ubuntu, adm даёт чтение логов.",
            ),
            theory(
              "Runtime и permanent",
              [
                "В firewalld две конфигурации. Runtime — правила, которые действуют прямо сейчас. Permanent — сохранённые в файлах, они загружаются при старте и по команде --reload. Команда без --permanent меняет только runtime: работает сразу, но пропадает после перезагрузки или reload. С --permanent пишет в файлы, но в работу правило попадёт только после `sudo firewall-cmd --reload`.",
                "Обычный порядок: `sudo firewall-cmd --permanent --add-service=http`, затем `sudo firewall-cmd --reload`, затем проверка `firewall-cmd --list-all`. Другой вариант: добавить без --permanent, проверить, что всё работает, и сохранить командой --runtime-to-permanent.",
                "Сервис в firewalld — имя набора портов: http = 80/tcp, https = 443/tcp, postgresql = 5432/tcp. Список: firewall-cmd --get-services.",
              ],
            ),
            c("Покажи все правила текущей зоны firewalld.", ["firewall-cmd --list-all", "sudo firewall-cmd --list-all"], "--list-all выводит зону, её интерфейсы, источники, сервисы, порты и rich rules."),
            q(
              "Открыл порт командой sudo firewall-cmd --add-service=http без --permanent. Что будет после перезагрузки?",
              "Правило пропадёт: оно было только в runtime",
              ["Правило останется, firewalld сохраняет всё сам", "Сервер не загрузится из-за несохранённых правил", "Порт откроется для всех зон сразу"],
              "Какая конфигурация загружается при старте?",
              "Без --permanent меняется только runtime. При перезагрузке firewalld загружает permanent, где http нет. Сохранить можно через --runtime-to-permanent или повторить команду с --permanent.",
            ),
            x({
              goal: "На сервере РЕД ОС поднят nginx, но снаружи сайт не открывается. Открой в firewalld сервисы http и https так, чтобы они работали сейчас и после перезагрузки, и проверь зону.",
              setup: W,
              check: (t) => ["http", "https"].every((s) => t.fwd.perm.public.services.includes(s) && t.fwd.rt.public.services.includes(s)),
              hints: ["Посмотри зону: firewall-cmd --list-all. Нужен --permanent и потом --reload.", "sudo firewall-cmd --permanent --add-service=http --add-service=https, затем sudo firewall-cmd --reload.", "sudo firewall-cmd --permanent --add-service=http --add-service=https; sudo firewall-cmd --reload; firewall-cmd --list-all"],
              sol: ["firewall-cmd --list-all", "sudo firewall-cmd --permanent --add-service=http --add-service=https", "sudo firewall-cmd --reload", "firewall-cmd --list-all"],
              bad: ["sudo firewall-cmd --add-service=http --add-service=https", "sudo firewall-cmd --reload"],
              why: ["--permanent пишет правило в файлы, --reload загружает их в работу.", "Без --permanent правило живёт до первой перезагрузки, и сайт пропадёт ночью после обновления ядра.", "--reload без --permanent, наоборот, стирает всё, что добавили в runtime."],
            }),
            q(
              "Выполнил sudo firewall-cmd --permanent --add-service=https, но порт 443 не открылся. Почему?",
              "Правило записано в файлы, но не загружено: нужен --reload",
              ["https нельзя открыть без отдельного сертификата в firewalld", "--permanent работает только после перезагрузки сервера", "Нужно сначала выключить SELinux"],
              "Где сейчас есть правило: в runtime или в permanent?",
              "С --permanent правило попадает только в сохранённую конфигурацию. В работу его загрузит firewall-cmd --reload (или перезагрузка, но ждать её не нужно). Сертификаты и SELinux к открытию порта отношения не имеют.",
            ),
            theory("Как ответить на собесе", [
              "«С RHEL-семейством работал: dnf, SELinux в enforcing, логи в /var/log/secure, sudo через wheel. Файрвол там firewalld с зонами, правила добавляю с --permanent и применяю --reload, иначе после перезагрузки они пропадут. Проверяю результат через firewall-cmd --list-all.»",
            ]),
          ],
        },
        {
          id: "rh-2",
          t: "firewalld: источники и rich rules",
          goal: "Открыть доступ к сервису только с нужных адресов через зону-источник или rich rule.",
          steps: [
            theory(
              "Доступ только для своих",
              [
                "Часто сервис нужен не всему миру, а только части сети: PostgreSQL — серверам приложений, порт node_exporter 9100 — серверу мониторинга. Открыть postgresql в зоне public значит открыть его всем, кто дотянется до сервера.",
                "Способ 1 — зона по источнику: `sudo firewall-cmd --permanent --zone=internal --add-source=10.20.1.0/24` и разрешить сервис в этой зоне `--zone=internal --add-service=postgresql`. Пакеты с адресов 10.20.1.0/24 обрабатываются по правилам internal, все остальные — по зоне интерфейса public.",
                "Способ 2 — rich rule, одно правило с условиями: rule family=\"ipv4\" source address=\"10.20.0.40\" port port=\"9100\" protocol=\"tcp\" accept. Добавляют через --add-rich-rule='…'. Действия: accept (пустить), reject (отказать с ответом), drop (молча выбросить).",
              ],
              {
                terms: [
                  ["--add-source", "привязать адреса к зоне"],
                  ["rich rule", "правило с условиями по адресу, порту и действию"],
                  ["reject / drop", "отказать с ответом / молча выбросить пакет"],
                ],
                ex: [{ c: ["firewall-cmd --get-active-zones", "firewall-cmd --zone=internal --list-all"], setup: W, look: "Активна только public с eth0. Зона internal пока не активна: в ней нет ни интерфейсов, ни источников." }],
              },
            ),
            q(
              "PostgreSQL нужно пустить только с серверов приложений 10.20.1.0/24. Какой способ правильный?",
              "Источник 10.20.1.0/24 в internal и там разрешить postgresql",
              ["Добавить postgresql в public: пароль база всё равно спросит", "Перевести eth0 в зону trusted, чтобы не мешал", "Остановить firewalld на время работы базы"],
              "Нужно открыть сервис не всем, а части сети.",
              "Источник в отдельной зоне даёт доступ только этим адресам. Сервис в public открыт всем, trusted пропускает вообще всё, а остановленный файрвол не защищает ничего. Пароль — второй рубеж, а не замена файрволу.",
            ),
            q(
              "Порт 9100 (node_exporter) нужен только серверу мониторинга 10.20.0.40. Что подойдёт?",
              "rich rule с source address 10.20.0.40, port 9100 и accept",
              ["--add-port=9100/tcp в зоне public", "--add-service=ssh для 10.20.0.40", "--add-source=0.0.0.0/0 в зоне internal"],
              "Нужно одно правило сразу с адресом и портом.",
              "Rich rule объединяет условие по источнику и порту. --add-port в public откроет 9100 всем, ssh тут ни при чём, а источник 0.0.0.0/0 означает «любой адрес».",
            ),
            theory(
              "Проверка и отладка",
              [
                "Что сейчас работает: `firewall-cmd --get-active-zones` — активные зоны с интерфейсами и источниками; `firewall-cmd --zone=internal --list-all` — правила зоны; firewall-cmd --zone=internal --query-service=postgresql — ответ yes или no.",
                "Сервис или порт: --add-service=postgresql и --add-port=5432/tcp дают одинаковый результат, сервис — просто понятное имя. Если сервис слушает нестандартный порт, открывают порт числом.",
                "Чтобы увидеть отклонённые пакеты, включают журнал: firewall-cmd --set-log-denied=all, затем смотрят journalctl -k. Проброс и NAT в firewalld: --add-masquerade и --add-forward-port=port=8080:proto=tcp:toaddr=10.30.0.20:toport=80.",
              ],
            ),
            c("Покажи активные зоны firewalld с их интерфейсами и источниками.", ["firewall-cmd --get-active-zones", "sudo firewall-cmd --get-active-zones"], "--get-active-zones выводит только зоны, к которым что-то привязано: интерфейсы или источники."),
            q(
              "Чем --add-port=5432/tcp отличается от --add-service=postgresql?",
              "Ничем по сути: сервис — имя для того же порта 5432/tcp",
              ["Порт открывается только до перезагрузки, а сервис навсегда", "Сервис ещё проверяет пароль к базе данных", "Порт открывает и TCP, и UDP одновременно"],
              "Что хранится в файле сервиса postgresql.xml?",
              "Файл сервиса — это список портов: для postgresql это 5432/tcp. Постоянство задаёт --permanent, а не способ записи. Пароли файрвол не проверяет, а протокол указан явно: /tcp.",
            ),
            x({
              goal: "На сервере БД (РЕД ОС) открой PostgreSQL только для серверов приложений 10.20.1.0/24 через зону internal. Остальным база должна остаться закрытой. Правила должны пережить перезагрузку.",
              setup: W,
              check: (t) => t.fwd.rt.internal.sources.includes("10.20.1.0/24") && t.fwd.rt.internal.services.includes("postgresql") && t.fwd.perm.internal.services.includes("postgresql") && !t.fwd.rt.public.services.includes("postgresql"),
              hints: ["Два правила в зоне internal: источник и сервис. Оба с --permanent, потом --reload.", "sudo firewall-cmd --permanent --zone=internal --add-source=10.20.1.0/24 и --add-service=postgresql в той же зоне.", "sudo firewall-cmd --permanent --zone=internal --add-source=10.20.1.0/24; sudo firewall-cmd --permanent --zone=internal --add-service=postgresql; sudo firewall-cmd --reload"],
              sol: ["sudo firewall-cmd --permanent --zone=internal --add-source=10.20.1.0/24", "sudo firewall-cmd --permanent --zone=internal --add-service=postgresql", "sudo firewall-cmd --reload", "firewall-cmd --get-active-zones", "firewall-cmd --zone=internal --list-all"],
              bad: ["sudo firewall-cmd --permanent --add-service=postgresql", "sudo firewall-cmd --reload"],
              why: ["Зона по источнику — это «правила для этой сети», а public остаётся строгой для всех остальных.", "После --reload internal становится активной: в --get-active-zones видно sources: 10.20.1.0/24.", "База наружу не открыта, даже если пароль слабый."],
            }),
            q(
              "Чем действие reject в rich rule отличается от drop?",
              "reject сразу отвечает отказом, drop молча выбрасывает пакет",
              ["reject пишет в журнал, а drop нет", "reject для TCP, а drop только для UDP", "drop блокирует навсегда, reject на 10 минут"],
              "Что увидит клиент в каждом случае?",
              "При reject клиент сразу получает отказ (connection refused или ICMP). При drop ответа нет, и клиент ждёт до таймаута. Журнал включается отдельно, протокол и время блокировки тут ни при чём.",
            ),
            theory("Как ответить на собесе", [
              "«Базу и экспортеры наружу не открываю: для PostgreSQL делаю зону internal с источником сети приложений, для точечных доступов использую rich rule с адресом и портом. Всё с --permanent и --reload, потом проверяю --get-active-zones и --list-all.»",
            ]),
          ],
        },
        {
          id: "rh-3",
          t: "sysctl: параметры ядра",
          goal: "Читать и менять параметры ядра через sysctl и закреплять их в /etc/sysctl.d.",
          steps: [
            theory(
              "Что такое sysctl",
              [
                "sysctl — настройки ядра Linux, которые меняются без перезагрузки. Они лежат в /proc/sys как файлы, а имя пишут через точки: net.ipv4.ip_forward = /proc/sys/net/ipv4/ip_forward. Прочитать: `sysctl vm.swappiness`, все: sysctl -a, изменить сейчас: `sudo sysctl -w vm.swappiness=10`.",
                "sysctl -w действует до перезагрузки. Навсегда настройку кладут в файл /etc/sysctl.d/99-имя.conf строкой «параметр = значение» и применяют `sudo sysctl --system` (читает все файлы) или sudo sysctl -p файл.",
                "Частые параметры (про Docker, Kubernetes и Elasticsearch будут свои модули дальше, здесь важно только имя параметра): net.ipv4.ip_forward = 1 — шлюз, VPN, Docker и Kubernetes; vm.swappiness = 10 — серверы БД реже уходят в swap; vm.max_map_count = 262144 — требование Elasticsearch; net.core.somaxconn — очередь входящих соединений под нагрузкой; vm.overcommit_memory = 1 — рекомендация для Redis.",
              ],
              {
                terms: [
                  ["sysctl", "параметры ядра, меняются на лету"],
                  ["-w", "изменить сейчас, до перезагрузки"],
                  ["/etc/sysctl.d/", "файлы постоянных настроек"],
                  ["--system", "применить все файлы настроек"],
                ],
                ex: [{ c: ["sysctl vm.swappiness net.ipv4.ip_forward vm.max_map_count"], look: "swappiness 60 — значение по умолчанию; ip_forward 0 — пересылка выключена; max_map_count 65530 — мало для Elasticsearch." }],
              },
            ),
            q(
              "Elasticsearch не стартует: «max virtual memory areas vm.max_map_count [65530] is too low». Что сделать?",
              "Поднять vm.max_map_count до 262144 и закрепить в sysctl.d",
              ["Добавить серверу оперативной памяти", "Увеличить swap до размера диска", "Переустановить Elasticsearch другой версии"],
              "Ошибка прямо называет параметр ядра.",
              "Elasticsearch проверяет vm.max_map_count при старте и требует не меньше 262144. Это параметр ядра, а не объём памяти: RAM, swap и переустановка не помогут.",
            ),
            q(
              "Выполнил sudo sysctl -w vm.swappiness=10. Что будет после перезагрузки?",
              "Вернётся 60: -w меняет только текущее значение",
              ["Останется 10, sysctl сам сохранит его в файл", "Сервер не загрузится с новым значением", "Станет 0, ядро сбросит его при старте"],
              "Где хранится значение после sysctl -w?",
              "sysctl -w пишет только в /proc/sys, то есть в память ядра. При загрузке применяются файлы из /etc/sysctl.d и /etc/sysctl.conf, а там 10 нет. Чтобы сохранить, создают файл.",
            ),
            theory(
              "Постоянные настройки",
              [
                "Файлы читаются по алфавиту: сначала /usr/lib/sysctl.d (настройки пакетов), потом /etc/sysctl.d, в конце /etc/sysctl.conf. Если параметр встречается дважды, побеждает последний. Поэтому свои файлы называют с 99-: 99-elastic.conf применится позже стандартных.",
                "Создать файл и применить: `echo 'vm.max_map_count = 262144' | sudo tee /etc/sysctl.d/99-elastic.conf`, затем `sudo sysctl --system`. В выводе видно «* Applying …» для каждого файла и итоговые значения. Проверка: sysctl vm.max_map_count.",
                "Не путай sysctl и ulimit: fs.file-max — предел открытых файлов на всю систему, а ulimit -n (LimitNOFILE в systemd) — предел для одного процесса. Ошибку «Too many open files» у nginx чаще лечат именно лимитом процесса.",
              ],
            ),
            c("Узнай текущее значение параметра ядра vm.max_map_count.", ["sysctl vm.max_map_count", "sysctl -n vm.max_map_count", "sudo sysctl vm.max_map_count"], "sysctl с именем параметра выводит его текущее значение; -n — только число."),
            q(
              "Файл 10-tune.conf ставит vm.swappiness = 30, а 99-db.conf — 10. Что будет после sudo sysctl --system?",
              "10: файлы читаются по алфавиту, побеждает последний",
              ["30: меньший номер файла важнее", "Ошибка: параметр задан дважды", "60: при конфликте берётся значение ядра"],
              "В каком порядке sysctl --system читает файлы?",
              "Файлы применяются по алфавиту, и каждый следующий перезаписывает значение. 99-db.conf идёт последним, итог 10. Ошибки при повторе нет, значение ядра по умолчанию тоже не возвращается.",
            ),
            x({
              goal: "На сервере будет Elasticsearch. Сделай vm.max_map_count = 262144 так, чтобы значение действовало сейчас и после перезагрузки. Свой файл назови /etc/sysctl.d/99-elastic.conf.",
              setup: (t) => EXT.rh.sysctlFiles(t),
              check: (t) => t.sc["vm.max_map_count"] === "262144" && /^\s*vm\.max_map_count\s*=\s*262144\s*$/m.test((A.node(t, "/etc/sysctl.d/99-elastic.conf") || {}).c || ""),
              hints: ["Нужны две вещи: файл в /etc/sysctl.d и применение настроек.", "Запиши строку через echo '…' | sudo tee /etc/sysctl.d/99-elastic.conf, потом sudo sysctl --system.", "echo 'vm.max_map_count = 262144' | sudo tee /etc/sysctl.d/99-elastic.conf; sudo sysctl --system; sysctl vm.max_map_count"],
              sol: ["sysctl vm.max_map_count", "echo 'vm.max_map_count = 262144' | sudo tee /etc/sysctl.d/99-elastic.conf", "sudo sysctl --system", "sysctl vm.max_map_count"],
              bad: ["sudo sysctl -w vm.max_map_count=262144"],
              why: ["sysctl -w меняет значение только до перезагрузки, а файл в sysctl.d делает его постоянным.", "--system применяет все файлы так же, как при загрузке, поэтому заодно проверяет, что файл правильный.", "Префикс 99- гарантирует, что значение не перебьют более ранние файлы."],
            }),
            q(
              "На ноде Kubernetes net.ipv4.ip_forward = 0. Чем это грозит?",
              "Трафик подов через ноду не пойдёт: ядро не пересылает пакеты",
              ["Ничем: поды работают в своей отдельной сети", "Нода перестанет отвечать по SSH", "Kubernetes сам включит пересылку при старте пода"],
              "Поды — это отдельные сети внутри ноды.",
              "Сеть подов и сервисов строится на пересылке и NAT в ядре. При ip_forward = 0 пакеты между интерфейсами не передаются, и kubeadm даже отказывается ставить такую ноду. SSH к самой ноде при этом работает.",
            ),
            theory("Как ответить на собесе", [
              "«Параметры ядра меняю через sysctl: сначала -w для проверки, потом файл в /etc/sysctl.d с префиксом 99- и sysctl --system. Из частых: ip_forward для шлюзов и Kubernetes, vm.max_map_count для Elasticsearch, swappiness для баз. Помню, что sysctl — про систему, а лимиты процесса задают ulimit и LimitNOFILE.»",
            ]),
          ],
        },
      ],
    },
  });
}
