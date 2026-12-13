// Модуль ap: Apache рядом с nginx на том же web01.
{
  const { theory, q, c, x } = EXT.dsl;
  const z = () => EXT.api.z();

  EXT.modules.push({
    after: "ng2",
    mod: {
      id: "ap",
      t: "Apache рядом с Nginx",
      ico: "🪶",
      g: ["#8C3A3A", "#C47A6A"],
      sub: "чем отличается, a2ensite, собеседование",
      ls: [
        {
          id: "ap-1",
          t: "Чем Apache отличается",
          goal: "Читать виртуальный хост Apache и ловить опечатку директивы через apache2ctl -t.",
          steps: [
            theory(
              "Другой сервер, те же роли",
              [
                "На web01 снаружи портал Реактива принимает nginx. Apache здесь стоит рядом, чтобы было на чём учить его слова: в вакансии они встречаются так же часто, как nginx. Apache тоже умеет отдавать файлы и быть обратным прокси на 127.0.0.1:3000. Отличие в устройстве. Nginx держит мало рабочих процессов и крутит много соединений в каждом. Классический Apache в режиме mpm_prefork держит процесс на соединение, режим mpm_event ближе к nginx, но конфиг и команды другие. Для портала снаружи оставили nginx: он дёшево держит ожидающие соединения и один раз завершает TLS.",
                "Текст конфига тоже другой. Директива Apache заканчивается переводом строки, точки с запятой нет. Блок пишется тегами: `<VirtualHost *:8081>` и `</VirtualHost>`, это родственник `server { }` у nginx. Внутри `ServerName` — как server_name, `DocumentRoot` — как root, `ProxyPass` — как proxy_pass. Отдельная привычка Apache — файл .htaccess в папке сайта: правила на каталог, если AllowOverride это разрешил. nginx такие файлы не читает. Правило, которое в Apache положили бы в .htaccess, у nginx живёт в location, и после правки нужен reload.",
              ],
              {
                terms: [
                  ["VirtualHost", "блок одного сайта Apache, аналог server в nginx"],
                  ["ServerName", "имя сайта, аналог server_name"],
                  [".htaccess", "файл правил в папке сайта, nginx его не читает"],
                ],
                ex: [
                  {
                    c: ["cat /etc/apache2/sites-available/portal.conf"],
                    look: "Теги VirtualHost, ServerName portal.reaktiv.ru, ProxyPass на 127.0.0.1:3000. Точек с запятой нет.",
                  },
                ],
              },
            ),
            q(
              "Чем строка директивы Apache отличается от строки nginx?",
              "В Apache нет точки с запятой в конце",
              [
                "В Apache каждая строка обязана заканчиваться точкой с запятой, как в nginx",
                "В Apache директивы пишут только внутри .htaccess, в файле сайта их нет",
                "В Apache имя директивы всегда с маленькой буквы и без пробелов",
              ],
              "Вспомни, чем заканчивается listen 80; и чем заканчивается ServerName.",
              "У nginx директива кончается точкой с запятой, иначе конфиг склеится со следующей строкой. У Apache конец директивы — конец строки, точка с запятой будет ошибкой синтаксиса. Директивы живут в файле виртуального хоста, .htaccess — дополнение, не единственное место. ServerName как раз с большой буквы, пробелы между именем и значением нужны.",
            ),
            q(
              "В заявке просят «пропиши запрет в .htaccess». На портале Реактива снаружи nginx. Куда попадёт это правило?",
              "В location конфига nginx, затем reload",
              [
                "В файл /var/www/portal/.htaccess, nginx читает его сам",
                "В server_name, туда складывают любые ограничения пути",
                "Никуда: раз нет Apache, запрет для портала невозможен",
              ],
              "nginx не обходит папки в поисках .htaccess. Где у него описывают путь?",
              "Аналог .htaccess в nginx — блок location с нужным правилом. После правки sudo nginx -t и reload. Файл .htaccess в /var/www/portal nginx проигнорирует, даже если AllowOverride когда-то разрешал его Apache. server_name задаёт имя сайта, не запрет адреса. Запрет возможен, просто он пишется в конфиг nginx, а не в файл рядом со статикой.",
            ),
            theory(
              "Почему Apache на этом сервере слушает 8081",
              [
                "Порт 80 и 443 уже заняты nginx: туда ходят люди за portal.reaktiv.ru. Второй сервер на тот же порт не встанет, система ответит, что адрес занят. В /etc/apache2/apache2.conf поэтому написано `Listen 8081`. Виртуальные хосты тоже открыты на `*:8081`. Снаружи этот порт в прод не выставляют. Он нужен, чтобы потренировать команды, не погасив портал.",
                "`ProxyPass / http://127.0.0.1:3000/` в sites-available/portal.conf — тот же смысл, что proxy_pass на портал. Слэш в конце у Apache тоже меняет путь: префикс слева заменяется на путь справа. `ProxyPassReverse` переписывает редиректы приложения, чтобы браузер не уехал на 127.0.0.1:3000. Пока файл только в sites-available, Apache его не читает. Проверка синтаксиса включённых файлов — `apache2ctl -t`, при успехе одна строка Syntax OK. Она не звонит на порт 3000: портал может лежать, а синтаксис будет зелёным, как nginx -t при опечатке порта.",
              ],
              {
                terms: [
                  ["Listen", "порт, который открывает сам Apache"],
                  ["ProxyPass", "куда отдать запрос, аналог proxy_pass"],
                  ["apache2ctl -t", "проверка синтаксиса, строка Syntax OK"],
                ],
                ex: [
                  {
                    c: ["grep Listen /etc/apache2/apache2.conf", "apache2ctl -t"],
                    look: "Listen 8081 — не 80. Строка Syntax OK значит, что текст включённых сайтов разобран, не что портал жив.",
                  },
                ],
              },
            ),
            q(
              "Почему виртуальный хост портала в Apache слушает *:8081, а не *:80?",
              "Порт 80 уже занят nginx с порталом",
              [
                "Apache не умеет порт 80, только 8080 и выше",
                "Порт 80 в Apache зарезервирован под .htaccess",
                "3000 и 80 — одно и то же, разница только в названии",
              ],
              "Кто на web01 уже принимает людей на 80-м порту?",
              "nginx слушает 0.0.0.0:80. Второй процесс на тот же порт не поднять. 8081 выбран, чтобы Apache жил рядом и не гасил portal.reaktiv.ru. Порт 80 Apache умеет, просто здесь он занят. .htaccess к номеру порта не привязан. 3000 — это Node, его не путают с 80.",
            ),
            q(
              "apache2ctl -t напечатал Syntax OK. Портал при этом остановлен. Что из этого верно?",
              "Синтаксис верный, до портала эта проверка не звонит",
              [
                "Syntax OK значит, что страница портала открывается",
                "Проверка заодно сделала systemctl start portal",
                "Syntax OK бывает только если Listen стоит на 80",
              ],
              "Это родственник nginx -t. Что именно он читает?",
              "apache2ctl -t разбирает текст конфигов. Жив ли процесс на 127.0.0.1:3000, он не проверяет, службу portal не запускает. Сайт может отвечать 502 при зелёном Syntax OK, если ProxyPass целится в молчащий порт. Номер Listen на эту строку не влияет: 8081 тоже проходит проверку.",
            ),
            c(
              "Проверь синтаксис конфигов Apache.",
              ["apache2ctl -t", "apache2ctl configtest"],
              "Ждём одну строку Syntax OK. configtest — то же самое другим словом. Ошибку ищи по номеру строки из AH00526, не переустановкой пакета.",
            ),
            theory(
              "Опечатка в имени директивы",
              [
                "Если написать ServrName вместо ServerName, Apache не угадывает, что имелось в виду. `apache2ctl -t` отвечает AH00526: Syntax error on line … и Invalid command 'ServrName'. Рядом будет Action 'configtest' failed. Пока так, новый текст лучше не отдавать в запущенную службу: в жизни Apache с таким файлом не стартует.",
                "Чинится это правкой одной строки в том файле, который проверка назвала. На web01 сайт по умолчанию — /etc/apache2/sites-enabled/000-default.conf, внутри ServerName web01 и DocumentRoot /var/www/portal. После правки снова apache2ctl -t и только потом разговор о старте службы. Рестарт nginx здесь ничего не проверяет: это другой сервер и другой файл.",
              ],
              {
                ex: [
                  {
                    c: ["apache2ctl -S"],
                    look: "В списке только web01 и путь 000-default.conf. Это включённый хост, его и проверяет apache2ctl -t.",
                  },
                ],
              },
            ),
            q(
              "apache2ctl -t пишет Invalid command 'ServrName'. Что сделать?",
              "Исправить опечатку в названной строке на ServerName",
              [
                "Поставить точку с запятой в конце ServrName и повторить",
                "Удалить пакет apache2 и поставить nginx ещё раз",
                "Перенести файл в sites-available, ошибка исчезнет сама",
              ],
              "AH00526 называет файл и строку. Какое слово Apache не узнал?",
              "ServrName нет в списке директив, нужно ServerName. Точка с запятой сделает только хуже: в Apache она не нужна. Второй nginx опечатку в чужом файле не лечит. Перенос в sites-available выключит сайт, но битая строка останется.",
            ),
            c(
              "Покажи, какие виртуальные хосты Apache сейчас включены.",
              ["apache2ctl -S"],
              "Каждая строка — адрес, ServerName и файл в sites-enabled. Сайты, которые лежат только в sites-available, сюда не попадают.",
            ),
            x({
              goal: "Включённый сайт 000-default.conf не проходит проверку: директиву имени опечатали. Найди строку, верни ServerName и добейся Syntax OK.",
              setup: (t) => {
                const n = EXT.api.node(t, "/etc/apache2/sites-enabled/000-default.conf");
                n.c = n.c.replace("ServerName", "ServrName");
              },
              check: (t) => {
                const body = z().text(t, "/etc/apache2/sites-enabled/000-default.conf") || "";
                return /ServerName web01/.test(body) && !/ServrName/.test(body) && z().saw(t, /Syntax OK/);
              },
              hints: [
                "apache2ctl -t напишет файл, строку и слово, которое он не знает.",
                "В 000-default.conf замени ServrName на ServerName и снова запусти apache2ctl -t.",
                "apache2ctl -t → sudo sed -i 's/ServrName/ServerName/' /etc/apache2/sites-enabled/000-default.conf → apache2ctl -t",
              ],
              sol: [
                "apache2ctl -t",
                "sudo sed -i 's/ServrName/ServerName/' /etc/apache2/sites-enabled/000-default.conf",
                "apache2ctl -t",
              ],
              bad: ["sudo systemctl restart nginx"],
              why: [
                "apache2ctl -t показал Invalid command 'ServrName' в sites-enabled/000-default.conf.",
                "Это опечатка в ServerName, не ошибка nginx и не занятый порт.",
                "После замены повторный apache2ctl -t напечатал Syntax OK. Рестарт nginx этот файл даже не читает.",
              ],
            }),
          ],
        },
        {
          id: "ap-2",
          t: "a2ensite и sites-available",
          goal: "Включать сайт ссылкой a2ensite и запускать apache2, если служба ещё лежит.",
          steps: [
            theory(
              "Полка и то, что реально читают",
              [
                "У Apache на Ubuntu две папки, как у nginx на Debian. /etc/apache2/sites-available — полка: файлы сайтов, которые можно включить. /etc/apache2/sites-enabled — то, что Apache читает благодаря строке IncludeOptional sites-enabled/*.conf в apache2.conf. На web01 на полке лежат 000-default.conf и portal.conf. В enabled пока только 000-default.conf, поэтому apache2ctl -S показывает один хост, web01, и молчит про portal.reaktiv.ru.",
                "Включать сайт руками через cp можно, но штатная команда — `sudo a2ensite portal`. Она делает ссылку sites-enabled/portal.conf на файл в sites-available. Имя можно передать и как portal.conf. Если ссылка уже есть, будет already enabled, это не ошибка. a2ensite не перечитывает конфиг и не запускает процесс. В конце она сама пишет: чтобы активировать, нужен systemctl reload apache2.",
              ],
              {
                terms: [
                  ["sites-available", "полка файлов сайтов, сама по себе не работает"],
                  ["sites-enabled", "ссылки на сайты, которые Apache реально читает"],
                  ["a2ensite", "создать ссылку из полки в sites-enabled"],
                ],
                ex: [
                  {
                    c: ["ls /etc/apache2/sites-available", "ls /etc/apache2/sites-enabled"],
                    look: "В available два файла, portal.conf и 000-default.conf. В enabled пока только 000-default.conf.",
                  },
                ],
              },
            ),
            q(
              "Файл portal.conf лежит в sites-available. apache2ctl -S его не показывает. Почему?",
              "Apache читает только sites-enabled",
              [
                "Имя portal.conf запрещено, сайт надо назвать default",
                "-S показывает только nginx, Apache в этот список не входит",
                "Файл пустой, пока в нём нет точки с запятой",
              ],
              "Сравни два ls: полка и папка включённых.",
              "IncludeOptional подхватывает sites-enabled, не всю полку. Пока нет ссылки, хоста portal.reaktiv.ru в -S не будет, хотя файл на диске хороший. Имя portal.conf обычное. apache2ctl -S не про nginx. Точка с запятой Apache как раз не нужна.",
            ),
            q(
              "sudo a2ensite portal отработал и напечатал Enabling site portal. Сайт уже открывается на 8081?",
              "Нет: ссылка есть, процесс конфиг ещё не перечитал",
              [
                "Да: a2ensite сразу отвечает на HTTP вместо nginx",
                "Да, но только если в файле была точка с запятой",
                "Нет, потому что a2ensite удаляет файл из sites-available",
              ],
              "Прочитай хвост вывода команды: что она просит запустить потом?",
              "a2ensite только создаёт ссылку. В выводе прямо сказано сделать systemctl reload, а если служба не запущена — ей нужен start. На 80-й порт она nginx не подменяет. Точка с запятой к включению не относится. Файл на полке остаётся: ссылка на него и смотрит.",
            ),
            theory(
              "Служба лежит: start, не reload",
              [
                "На web01 служба apache2 установлена, но не запущена и не стоит в автозагрузке: 80-й порт занят nginx, лишний слушатель при загрузке машины не нужен. `apache2ctl status` в этом состоянии пишет Apache2 is not running. `systemctl reload apache2` для остановленной службы не сработает: reload умеет только живой процесс.",
                "Порядок, когда сайта ещё не было в enabled: `sudo a2ensite portal`, потом `apache2ctl -t`, потом `sudo systemctl start apache2`. Syntax OK до старта ловит опечатку, пока процессом она никого не задела. Если служба уже была active, вместо start берут reload, как у nginx. Выключают сайт командой a2dissite, она убирает ссылку. Её пара к a2ensite, на собеседовании их называют вместе.",
              ],
              {
                terms: [
                  ["systemctl start apache2", "поднять службу, если она ещё inactive"],
                  ["systemctl reload apache2", "перечитать конфиг у уже запущенного Apache"],
                ],
                ex: [
                  {
                    c: ["apache2ctl status"],
                    look: "Apache2 is not running — пакет есть, процесса нет. reload сейчас не к чему применять.",
                  },
                ],
              },
            ),
            q(
              "a2ensite уже сделал ссылку, apache2ctl status пишет Apache2 is not running. Чем применить сайт?",
              "sudo systemctl start apache2",
              [
                "sudo systemctl reload apache2, start для Apache запрещён",
                "sudo systemctl restart nginx, он подхватит sites-enabled",
                "Подождать: a2ensite стартует службу сам через минуту",
              ],
              "reload просит уже запущенный процесс. Что говорит status?",
              "Служба inactive, поэтому нужен start. reload ответит, что сервис не запущен. nginx чужую папку /etc/apache2 не читает. a2ensite процесс не откладывает «на потом», в выводе только подсказка про systemctl.",
            ),
            c(
              "Включи сайт portal командой Apache, не копируя файл руками.",
              ["sudo a2ensite portal", "sudo a2ensite portal.conf"],
              "В выводе Enabling site portal и подсказка про systemctl. В sites-enabled появляется portal.conf — ссылка на тот же файл, что на полке.",
            ),
            theory(
              "Ссылка: правишь оригинал",
              [
                "a2ensite не копирует текст в новый файл. В sites-enabled лежит ссылка на sites-available/portal.conf. Правка ServerName в одном месте видна в обоих путях, второй копии нет. Поэтому сайт правят на полке, в sites-available, даже когда он уже включён. Копия через cp как раз опасна: потом правят одну, а Apache читает другую.",
                "`apache2ctl -S` после включения показывает две строки. Старая — web01 из 000-default.conf. Новая — portal.reaktiv.ru, адрес *:8081 и путь sites-enabled/portal.conf. Если -S по-прежнему один хост, ссылки нет: либо a2ensite не запускали, либо смотришь не тот сервер. Порт в этой строке 8081, не 80: людей снаружи по-прежнему встречает nginx.",
              ],
              {
                ex: [
                  {
                    c: ["apache2ctl -S"],
                    look: "Один хост: web01 и 000-default.conf. Строки portal.reaktiv.ru нет, пока сайт не включён.",
                  },
                ],
              },
            ),
            q(
              "Сайт portal уже включён ссылкой. Где менять ServerName, чтобы не завести вторую копию?",
              "В sites-available/portal.conf, ссылка смотрит туда",
              [
                "Только в nginx.conf, Apache берёт имя сайта оттуда",
                "В обоих файлах по очереди, это всегда разные тексты",
                "В /var/www/portal/index.html, ServerName читается из HTML",
              ],
              "Включённый файл — ссылка. Куда она ведёт?",
              "Оригинал на полке, sites-enabled/portal.conf указывает на него. Правка полки видна включённому сайту. nginx.conf Apache не читает. Две независимые копии появляются, только если файл копировали через cp, a2ensite так не делает. index.html — страница, не имя виртуального хоста.",
            ),
            q(
              "После a2ensite portal команда apache2ctl -S должна показать что?",
              "Хост portal.reaktiv.ru из sites-enabled/portal.conf",
              [
                "Только web01: -S никогда не видит второй сайт",
                "Порт 80 и процесс nginx, раз портал один",
                "Ошибку AH00526, включение всегда ломает синтаксис",
              ],
              "Смотри ServerName внутри portal.conf и папку, которую печатает -S.",
              "-S перечисляет включённые виртуальные хосты. У portal.conf ServerName portal.reaktiv.ru и адрес *:8081, путь будет в sites-enabled. Старый хост web01 тоже останется. Порт 80 и nginx в этот список не подмешиваются. Само включение синтаксис не ломает, AH00526 бывает от опечатки в тексте.",
            ),
            c(
              "Покажи список виртуальных хостов до включения портала.",
              ["apache2ctl -S"],
              "Пока в списке web01 и 000-default.conf. Когда включишь portal, ниже появится portal.reaktiv.ru. Так проверяют, что a2ensite попал в ту папку, которую Apache читает.",
            ),
            x({
              goal: "Включи виртуальный хост portal, проверь синтаксис и запусти службу apache2. Она сейчас остановлена, reload не подойдёт.",
              check: (t) => {
                const body = z().text(t, "/etc/apache2/sites-enabled/portal.conf") || "";
                return /ServerName portal\.reaktiv\.ru/.test(body) && t.svc.apache2.act && z().saw(t, /Syntax OK/);
              },
              hints: [
                "Файл уже есть в sites-available. Смотри ls обеих папок и apache2ctl status.",
                "sudo a2ensite portal, затем apache2ctl -t и sudo systemctl start apache2.",
                "sudo a2ensite portal → apache2ctl -t → sudo systemctl start apache2",
              ],
              sol: ["sudo a2ensite portal", "apache2ctl -t", "sudo systemctl start apache2"],
              bad: ["sudo systemctl start apache2"],
              why: [
                "a2ensite сделал ссылку sites-enabled/portal.conf, в -S после этого виден portal.reaktiv.ru.",
                "apache2ctl -t напечатал Syntax OK до старта, опечатку поймали бы раньше процесса.",
                "Служба была остановлена, поэтому start, не reload. Один start без a2ensite поднял бы Apache без хоста портала.",
              ],
            }),
          ],
        },
        {
          id: "ap-3",
          t: "Когда спросят Apache, а стоит Nginx",
          goal: "Перевести слова Apache на nginx и поправить ProxyPass так же, как proxy_pass.",
          steps: [
            theory(
              "Одна схема, другие слова",
              [
                "На собеседовании в Реактиве легко сказать «у нас nginx» и замолчать, когда просят Apache. Схема та же, меняется словарь. VirtualHost — это server. ServerName — server_name. DocumentRoot — root. ProxyPass / http://127.0.0.1:3000/ — proxy_pass на портал. apache2ctl -t — nginx -t. apache2ctl -S показывает включённые хосты, близко к тому, что nginx печатает в nginx -T. systemctl reload apache2 — тот же жест, что reload nginx, только другая служба.",
                "a2ensite на Debian — это готовая ссылка из sites-available в sites-enabled. У nginx на web01 папки такие же, только ссылку или файл кладут сами, отдельной команды a2ensite у nginx нет. Если тебя спросят «как включить сайт», на nginx честно скажи: файл попадает в sites-enabled, затем nginx -t и reload. На Apache к этому добавляется a2ensite. Путать бинарники не нужно: рестарт nginx не читает /etc/apache2.",
              ],
              {
                terms: [
                  ["DocumentRoot", "папка файлов сайта, как root в nginx"],
                  ["apache2ctl -S", "список включённых хостов, грубый аналог nginx -T"],
                ],
                ex: [
                  {
                    c: ["grep ProxyPass /etc/apache2/sites-available/portal.conf"],
                    look: "ProxyPass и ProxyPassReverse смотрят на http://127.0.0.1:3000/ — тот же портал, что у proxy_pass, только синтаксис Apache.",
                  },
                ],
              },
            ),
            q(
              "Как сказать по-nginx директиву ProxyPass / http://127.0.0.1:3000/ ?",
              "proxy_pass http://127.0.0.1:3000; внутри location",
              [
                "listen 3000; в блоке server, путь не пишут",
                "root http://127.0.0.1:3000; без location",
                "server_name 127.0.0.1:3000;",
              ],
              "ProxyPass передаёт запрос приложению. Какая директива nginx делает то же?",
              "Это proxy_pass. У nginx строка живёт в location и заканчивается точкой с запятой. listen только открывает порт самого nginx. root ждёт папку на диске, не адрес http. server_name — имя сайта, не порт приложения.",
            ),
            theory(
              "Debian, Astra и РЕД ОС — не один набор команд",
              [
                "Ubuntu на web01 и Astra Linux — семейство Debian. Там служба apache2, команды apache2ctl и a2ensite, папка /etc/apache2/sites-available. Если на собеседовании говорят «Astra» и «Apache», можно рассказывать этот набор. РЕД ОС устроена как RHEL: пакет чаще называется httpd, проверка — `apachectl configtest`, куски сайтов кладут в /etc/httpd/conf.d/, команды a2ensite там нет. На Альт сначала смотри имя службы, apache2 или httpd, и не отвечай вслепую командой с Ubuntu.",
                "Вторая ловушка — .htaccess. На Apache при AllowOverride All человек кладёт правила в папку сайта, и они подхватываются без reload всего сервера, ценой лишнего чтения файла на каждый запрос. nginx так не умеет. Ответ на собеседовании: «в nginx я положу это в location и сделаю reload, .htaccess там нет». Это звучит сильнее, чем «я Apache не трогал». Слова mpm_prefork и mpm_event тоже стоит узнать: первое — процесс на соединение, второе — события, ближе к модели nginx.",
              ],
              {
                terms: [
                  ["apache2ctl", "проверка и список сайтов на Debian и Astra"],
                  ["apachectl", "то же семейство команд на РЕД ОС и RHEL, служба httpd"],
                  ["mpm_event", "режим Apache, похожий на событийную модель nginx"],
                ],
                ex: [
                  {
                    c: ["apache2ctl -v"],
                    look: "Server version: Apache/2.4.58 (Ubuntu) — это Debian-пакет. На РЕД ОС баннер и команда будут другими.",
                  },
                ],
              },
            ),
            q(
              "Вакансия в Перми, в стеке РЕД ОС и Apache. Какой командой там обычно проверяют конфиг?",
              "apachectl configtest у службы httpd",
              [
                "a2ensite portal, как на этом Ubuntu",
                "nginx -t, раз слова про веб-сервер одинаковые",
                "systemctl reload nginx в папке /etc/apache2",
              ],
              "РЕД ОС ближе к RHEL, не к Debian. Как там называется пакет Apache?",
              "На РЕД ОС это httpd и apachectl configtest, сайты часто лежат в /etc/httpd/conf.d/. a2ensite — команда Debian и Astra, на РЕД ОС её нет. nginx -t проверяет другой сервер. Папка /etc/apache2 на такой системе обычно даже не существует.",
            ),
            q(
              "Коллега на nginx-сервере просит «просто обнови .htaccess, reload не делай». Что ответишь?",
              "nginx не читает .htaccess, правило пишут в location и делают reload",
              [
                "Положить .htaccess в /var/www/portal, nginx подхватит его без reload",
                "Переименовать nginx.conf в .htaccess и не трогать службу",
                "Включить AllowOverride All в proxy_pass, тогда reload не нужен",
              ],
              "Кто на web01 встречает людей снаружи и читает ли он файлы .htaccess?",
              "Снаружи nginx. Он не смотрит .htaccess ни в корне сайта, ни рядом с загрузками. Правило переносят в location, проверяют nginx -t и делают reload. Переименование nginx.conf погасит все сайты. AllowOverride — директива Apache, в proxy_pass её нет.",
            ),
            theory(
              "Тот же промах с портом, другой синтаксис",
              [
                "Опечатка «портал на 3001» в Apache выглядит так: `ProxyPass / http://127.0.0.1:3001/` и такая же строка ProxyPassReverse. Точки с запятой нет. apache2ctl -t скажет Syntax OK: число 3001 грамматически законно. Человек при заходе на 8081 получит 502, если Apache запущен, а на 3001 никто не слушает. Лечится это так же, как в nginx: сверить порт с `ss -tlnp`, на web01 portal слушает 3000, поправить обе строки и снова apache2ctl -t.",
                "Править нужно тот файл, который включён. Если a2ensite уже сделал ссылку, правка sites-available/portal.conf и правка пути в sites-enabled — один и тот же текст. Если кто-то скопировал файл через cp, пути разъедутся, и Apache прочитает только enabled. После правки Syntax OK обязателен. systemctl restart nginx порт в Apache не меняет.",
              ],
              {
                ex: [
                  {
                    c: ["cat /etc/apache2/sites-available/portal.conf"],
                    look: "Обе строки ProxyPass смотрят на 127.0.0.1:3000, слэш на конце есть, точки с запятой нет. Так выглядит здоровый файл на полке.",
                  },
                ],
              },
            ),
            q(
              "В конфиге Apache кто-то дописал ProxyPass / http://127.0.0.1:3000/; — со знаком в конце. Что не так?",
              "Лишняя точка с запятой, у Apache так директиву не кончают",
              [
                "Не хватает точки с запятой, без неё Apache строку не читает",
                "Порт 3000 в ProxyPass писать нельзя, только 80",
                "Слэш перед точкой с запятой обязан смотреть в DocumentRoot",
              ],
              "Чем заканчивается директива Apache и чем — директива nginx?",
              "Точка с запятой приехала из nginx и для Apache это мусор в строке, configtest такой файл не примет. Порт 3000 как раз адрес портала. Слэш в ProxyPass относится к замене пути, не к DocumentRoot и не к точке с запятой.",
            ),
            c(
              "Проверь синтаксис Apache словом configtest.",
              ["apache2ctl configtest"],
              "configtest — второе имя для apache2ctl -t. Успех — строка Syntax OK. На РЕД ОС ту же роль играет apachectl configtest, пакет там обычно httpd.",
            ),
            q(
              "На собеседовании просят опыт Apache, а ты год держал только nginx перед portal.reaktiv.ru. Как ответить по делу?",
              "Схема та же: виртуальный хост, прокси на 3000, проверка и reload",
              [
                "Сказать, что серверы несовместимы и опыт nginx не считается",
                "Назвать только a2ensite и не говорить, куда смотрит ProxyPass",
                "Перевести разговор на Kubernetes, чтобы не отвечать про конфиг",
              ],
              "Переведи три вещи, которые ты уже делал в nginx: сайт, прокси, проверка.",
              "VirtualHost, ProxyPass на 127.0.0.1:3000, apache2ctl -t и reload — это те же шаги, что server, proxy_pass, nginx -t и reload. Так ответ про опыт, а не про отписку. Серверы совместимы по роли обратного прокси. Одной команды a2ensite мало: без порта приложения сайт включится в никуда. Уход в Kubernetes вопрос про конфиг не закрывает.",
            ),
            c(
              "Покажи версию Apache на этом Ubuntu.",
              ["apache2ctl -v"],
              "Строка Server version: Apache/2.4.58 (Ubuntu) подтверждает Debian-сборку. Рядом в рассказе про РЕД ОС ты назовёшь уже httpd и apachectl, не эту команду.",
            ),
            x({
              goal: "Включённый хост portal.conf целится ProxyPass на порт 3001, а портал слушает 3000. Верни порт 3000 в обеих строках прокси и добейся Syntax OK.",
              setup: (t) => {
                const src = EXT.api.node(t, "/etc/apache2/sites-available/portal.conf");
                src.c = src.c.replaceAll("127.0.0.1:3000", "127.0.0.1:3001");
                EXT.api.node(t, "/etc/apache2/sites-enabled").ch["portal.conf"] = src;
              },
              check: (t) => {
                const body = z().text(t, "/etc/apache2/sites-enabled/portal.conf") || "";
                return /127\.0\.0\.1:3000/.test(body) && !/3001/.test(body) && z().saw(t, /Syntax OK/);
              },
              hints: [
                "cat /etc/apache2/sites-enabled/portal.conf и ss -tlnp. Портал на 3000, в ProxyPass сейчас другой порт.",
                "Замени 3001 на 3000 в этом файле и запусти apache2ctl -t. Точку с запятой не добавляй.",
                "sudo sed -i 's/127.0.0.1:3001/127.0.0.1:3000/' /etc/apache2/sites-enabled/portal.conf → apache2ctl -t",
              ],
              sol: [
                "ss -tlnp",
                "grep ProxyPass /etc/apache2/sites-enabled/portal.conf",
                "sudo sed -i 's/127.0.0.1:3001/127.0.0.1:3000/' /etc/apache2/sites-enabled/portal.conf",
                "apache2ctl -t",
              ],
              bad: [
                "sudo sed -i 's/127.0.0.1:3001/127.0.0.1:3000/' /etc/nginx/sites-enabled/portal.conf",
                "sudo nginx -t",
              ],
              why: [
                "ss показал портал на 3000, а ProxyPass и ProxyPassReverse смотрели на 3001. Это был бы 502 при зелёном Syntax OK.",
                "Замена без точки с запятой вернула адрес http://127.0.0.1:3000/ в синтаксисе Apache.",
                "apache2ctl -t напечатал Syntax OK уже по исправленному файлу. Правка nginx этот виртуальный хост не меняет: ссылка ведёт в файл Apache.",
              ],
            }),
          ],
        },
      ],
    },
  });
}
