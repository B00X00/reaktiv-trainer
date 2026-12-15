// Модуль «jk»: Jenkins для собеседования по резюме. Четыре урока: Declarative/Scripted, агенты, credentials, Shared Library.
{
  const { theory, q, c, x } = EXT.dsl;
  const A = EXT.api;
  const saw = (t, re) => A.z().saw(t, re);
  const txt = (t, p) => (A.node(t, p) || {}).c || "";
  const JF = "/home/sasha/portal/Jenkinsfile";

  const declarative = [
    "pipeline {",
    "    agent { label 'linux' }",
    "    options { timeout(time: 20, unit: 'MINUTES') }",
    "    stages {",
    "        stage('Build') {",
    "            steps {",
    "                sh 'npm ci'",
    "                sh 'npm run build'",
    "            }",
    "        }",
    "        stage('Test') {",
    "            steps {",
    "                sh 'npm test'",
    "            }",
    "        }",
    "    }",
    "    post {",
    "        always { echo 'Сборка закончена' }",
    "        failure { echo 'Сборка упала' }",
    "    }",
    "}",
  ].join("\n");
  const scripted = [
    "node('linux') {",
    "    stage('Build') {",
    "        checkout scm",
    "        sh 'npm ci && npm run build'",
    "    }",
    "    stage('Test') {",
    "        sh 'npm test'",
    "    }",
    "}",
  ].join("\n");
  const put = (t, text) => {
    A.putDir(t, "/home/sasha/portal");
    A.putFile(t, JF, text);
    A.putFile(t, "/home/sasha/portal/package.json", '{ "name": "portal", "scripts": { "build": "next build", "test": "jest" } }');
    return t;
  };
  const LIB_DEPLOY = [
    "// vars/deployPortal.groovy: общий шаг деплоя для всех проектов",
    "def call(Map cfg = [:]) {",
    "    def env = cfg.env ?: 'stage'",
    "    echo \"Деплой portal в ${env}\"",
    "    sshagent(['deploy-key']) {",
    "        sh \"ssh deploy@web01 'cd /opt/portal && ./deploy.sh ${env}'\"",
    "    }",
    "}",
  ].join("\n");
  const lib = (t, withNotify) => {
    A.putDir(t, "/home/sasha/jenkins-lib");
    A.putDir(t, "/home/sasha/jenkins-lib/vars");
    A.putDir(t, "/home/sasha/jenkins-lib/src");
    A.putDir(t, "/home/sasha/jenkins-lib/resources");
    A.putFile(t, "/home/sasha/jenkins-lib/vars/deployPortal.groovy", LIB_DEPLOY);
    if (withNotify) A.putFile(t, "/home/sasha/jenkins-lib/vars/notifyTelegram.groovy", "def call(String msg) { echo 'TG: ' + msg }");
    return t;
  };
  const withLib = [
    "@Library('reaktiv-lib') _",
    "",
    "pipeline {",
    "    agent { label 'linux' }",
    "    stages {",
    "        stage('Build') {",
    "            steps {",
    "                sh 'npm ci && npm run build'",
    "            }",
    "        }",
    "        stage('Deploy') {",
    "            steps {",
    "                deployPortal(env: 'prod')",
    "            }",
    "        }",
    "        stage('Notify') {",
    "            steps {",
    "                notifyTelegram('Портал выкачен')",
    "            }",
    "        }",
    "    }",
    "}",
  ].join("\n");
  const withPass = declarative
    .replace("    options {", "    environment {\n        DB_PASS = 'qwerty'\n    }\n    options {")
    .replace("sh 'npm test'", "sh 'npm test'\n                sh './migrate.sh --password $DB_PASS'");

  EXT.modules.push({
    after: "exam",
    mod: {
      id: "jk",
      open: true,
      t: "По резюме: Jenkins",
      ico: "🤵",
      g: ["#7A4E2D", "#A8724A"],
      sub: "Jenkinsfile, агенты, секреты, Shared Library",
      ls: [
        {
          id: "jk-1",
          t: "Jenkinsfile: Declarative и Scripted",
          goal: "Читать Jenkinsfile, отличать два синтаксиса и проверять файл линтером до запуска.",
          steps: [
            theory(
              "Jenkins и Jenkinsfile",
              [
                "Jenkins — сервер CI/CD на Java (порт 8080). Он по событию (push в git, кнопка, расписание) берёт код и выполняет конвейер: собрать, проверить, выкатить. Конвейер описан в файле Jenkinsfile в корне репозитория. Это называют «pipeline as code»: конвейер лежит в git рядом с кодом, его видно в истории и в merge request.",
                "Синтаксиса два. Declarative — строгая структура: pipeline { agent … stages { stage('Build') { steps { … } } } post { … } }. Jenkins проверяет её до запуска, читать её легко. Scripted — обычный код на Groovy внутри node { … }: можно всё, но и ошибиться проще. Сейчас по умолчанию пишут Declarative, а сложный кусок Groovy кладут в блок script { } внутри steps.",
                "Ещё раз по словам: stage — этап (Build, Test, Deploy), step — одно действие внутри этапа (sh 'npm ci'), post — что сделать после этапов: always выполняется всегда, failure только при падении.",
              ],
              {
                terms: [
                  ["Jenkinsfile", "файл с описанием конвейера в корне репозитория"],
                  ["Declarative", "строгий синтаксис pipeline { }, проверяется до запуска"],
                  ["Scripted", "свободный Groovy-код в node { }"],
                  ["stage / steps", "этап конвейера и действия внутри него"],
                ],
                ex: [
                  { c: ["cat ~/portal/Jenkinsfile"], setup: (t) => put(t, declarative), look: "Сверху pipeline и agent, дальше stages с двумя stage, в конце post с always и failure." },
                  { c: ["cat ~/portal/Jenkinsfile"], setup: (t) => put(t, scripted), look: "Тот же конвейер в Scripted: node('linux') и stage без обязательных секций agent и steps." },
                ],
              },
            ),
            q(
              "Чем Declarative pipeline отличается от Scripted?",
              "Declarative — строгая структура pipeline { }, Scripted — свободный Groovy в node { }",
              ["Declarative работает только на Windows-агентах, Scripted только на Linux-агентах", "Scripted хранится в интерфейсе Jenkins, а Declarative только в git", "Это одно и то же: Scripted — просто старое название Declarative"],
              "Посмотри, с какого слова начинается каждый файл в примерах.",
              "Declarative начинается с pipeline и имеет обязательные секции, Jenkins проверяет их до запуска. Scripted начинается с node и это обычный Groovy. Оба могут лежать в git и работать на любых агентах.",
            ),
            q(
              "Где правильно хранить Jenkinsfile проекта portal?",
              "В корне репозитория portal, рядом с кодом",
              ["В /var/lib/jenkins на сервере, отдельно от кода", "В базе Jenkins, менять только через веб-форму задания", "У каждого разработчика своя копия в домашней папке"],
              "Вспомни, что значит «pipeline as code».",
              "Jenkinsfile в репозитории версионируется вместе с кодом: видно, кто и когда поменял конвейер, его ревьюят в merge request. Файл на сервере или в веб-форме теряется при переезде и не проходит ревью.",
            ),
            theory(
              "Секции Declarative и линтер",
              [
                "Обязательные секции: agent (где выполнять) и stages (этапы, в каждом stage есть steps). Частые необязательные: environment (переменные), options { timeout(…) } (ограничение по времени), when { branch 'main' } (выполнять этап только для ветки main), post (после этапов).",
                "Ошибку в имени секции Jenkins найдёт только при запуске, и сборка упадёт сразу. Чтобы не гонять сборки зря, есть линтер: `cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter`. Он отправляет файл на сервер Jenkins и отвечает «Jenkinsfile successfully validated.» или пишет строку и причину ошибки. На web01 адрес сервера (JENKINS_URL) и токен уже настроены.",
                "Линтер проверяет только синтаксис. Упадут ли тесты, он не знает: это покажет сама сборка.",
              ],
              {
                ex: [
                  { c: ["cd ~/portal", "cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter"], setup: (t) => put(t, declarative), look: "Ответ «successfully validated»: синтаксис верный." },
                  { c: ["cd ~/portal", "cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter"], setup: (t) => put(t, declarative.replace("    agent { label 'linux' }\n", "")), look: "Без agent линтер пишет Missing required section \"agent\" и номер строки." },
                ],
              },
            ),
            c(
              "Ты в папке ~/portal. Проверь Jenkinsfile линтером Jenkins.",
              ["cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter", "cat ./Jenkinsfile | java -jar jenkins-cli.jar declarative-linter"],
              "cat выводит файл, | передаёт его на вход jenkins-cli, команда declarative-linter проверяет синтаксис на сервере Jenkins.",
            ),
            q(
              "Нужно отправлять сообщение в чат после каждой сборки, даже упавшей. Куда это поставить?",
              "В post { always { … } }",
              ["В последний stage, сразу после деплоя", "В environment { } в самом начале pipeline", "В options { retry(3) }, чтобы точно дошло"],
              "Какой блок выполняется после этапов независимо от результата?",
              "post → always выполняется при любом исходе. Последний stage при падении раньше не запустится вовсе. environment задаёт переменные, а retry повторяет шаги, это не уведомления.",
            ),
            x({
              goal: "В ~/portal лежит Jenkinsfile, который не проходит проверку. Найди ошибку линтером, исправь её и добейся ответа «successfully validated».",
              setup: (t) => put(t, declarative.replace("    stages {", "    stagez {")),
              check: (t) => !EXT.jkLint(txt(t, JF)).length && saw(t, /successfully validated/),
              hints: [
                "Сначала запусти линтер: он напишет номер строки и непонятное слово.",
                "Линтер ругается на секцию stagez. Правильно stages. Заменить можно через sed -i.",
                "cd ~/portal, затем sed -i 's/stagez/stages/' Jenkinsfile и снова cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter",
              ],
              sol: ["cd ~/portal", "cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter", "sed -i 's/stagez/stages/' Jenkinsfile", "cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter"],
              bad: ["cd ~/portal", "cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter"],
              why: [
                "Линтер находит опечатки в секциях за секунду, без запуска сборки и без ожидания агента.",
                "Undefined section значит «Jenkins не знает такую секцию». Чаще всего это опечатка или секция не на своём уровне.",
                "После правки всегда проверяй ещё раз: исправление тоже может быть с ошибкой.",
              ],
            }),
            q(
              "Линтер ответил «successfully validated». Что это гарантирует?",
              "Только правильный синтаксис: команды и тесты могут упасть",
              ["Что сборка пройдёт целиком, тесты тоже", "Что Jenkins сам починит ошибки в шагах", "Что деплой на прод уже согласован"],
              "Что именно смотрит линтер: смысл команд или структуру файла?",
              "Линтер разбирает структуру Declarative: секции, скобки, обязательные блоки. Он не выполняет sh-команды, поэтому упавший npm test он не увидит.",
            ),
            theory("Как ответить на собесе", [
              "«Конвейер у нас описан в Jenkinsfile в репозитории, синтаксис Declarative: agent, stages, steps и post для уведомлений. Scripted видел, это свободный Groovy в node, его беру только для сложной логики через script { }. Перед пушем проверяю файл через declarative-linter, чтобы не ронять сборки опечатками.»",
            ]),
          ],
        },
        {
          id: "jk-2",
          t: "Агенты и этапы",
          goal: "Понимать controller и agents, метки (label), параллельные этапы и читать лог сборки.",
          steps: [
            theory(
              "Controller и агенты",
              [
                "В Jenkins есть controller (раньше говорили master): веб-интерфейс, очередь, настройки. Собирать на нём не принято: сборка грузит процессор и получает доступ ко всем секретам сервера. Сборки идут на агентах (agent, node) — отдельных машинах или контейнерах. У агента есть метки (label), например linux или docker, и число executors — сколько сборок он тянет одновременно.",
                "В Jenkinsfile агент выбирают так: agent any — любой свободный; agent { label 'docker' } — только с меткой docker; agent { docker { image 'node:20' } } — сборка внутри контейнера; agent none наверху и свой agent в каждом stage — разные этапы на разных машинах.",
                "Если ни у одного агента нет нужной метки, сборка не падает, а висит в очереди с текстом «There are no nodes with the label …». Это почти всегда опечатка в label или выключенный агент.",
              ],
              {
                terms: [
                  ["controller", "главный сервер Jenkins: интерфейс, очередь, настройки"],
                  ["agent / node", "машина, на которой идёт сборка"],
                  ["label", "метка агента, по ней Jenkinsfile выбирает машину"],
                  ["executor", "слот на агенте: одна сборка за раз"],
                ],
                ex: [{ c: ["grep -n agent ~/portal/Jenkinsfile"], setup: (t) => put(t, declarative.replace("label 'linux'", "label 'dockr'")), look: "label 'dockr': такой метки у агентов нет, есть linux и docker." }],
              },
            ),
            q(
              "Сборка висит с текстом «There are no nodes with the label ‘dockr’». Что сделать первым?",
              "Сверить label в Jenkinsfile с метками агентов",
              ["Перезапустить весь сервер Jenkins: залипла очередь", "Добавить executors на controller и собирать там", "Удалить задание и создать его заново"],
              "Сообщение прямо говорит, чего не хватает.",
              "Jenkins не нашёл агента с такой меткой. Сначала проверяют написание label и что агент онлайн. Рестарт сервера и пересоздание задания ничего не исправят, а сборка на controller небезопасна.",
            ),
            q(
              "Зачем писать agent none наверху, а свой agent в каждом stage?",
              "Чтобы этапы шли на разных машинах, например тесты в Docker",
              ["Чтобы сборка шла без агентов прямо в браузере", "Чтобы Jenkins не тратил executors на этапы вообще", "Чтобы отключить post и ускорить сборку"],
              "none значит «наверху не занимать машину».",
              "agent none не занимает агент на всю сборку, и каждый stage выбирает свой: сборка на linux, тесты в контейнере docker, деплой на агенте с доступом к проду. Без агента шаги sh выполнить нельзя.",
            ),
            theory(
              "Запуск сборки и чтение лога",
              [
                "Сборку можно запустить кнопкой или из консоли: `java -jar jenkins-cli.jar build portal -s -v`. Ключ -s ждёт конца сборки, -v печатает лог (console output). Лог последней сборки: `java -jar jenkins-cli.jar console portal`.",
                "Как читать лог: строка Running on … — на каком агенте идёт сборка; [Pipeline] { (Build) — начался этап; строки с + — выполненные команды; в конце Finished: SUCCESS, FAILURE (упала), ABORTED (прервали) или UNSTABLE (собралась, но часть тестов красная). Причину падения ищут снизу вверх: последняя ошибка перед Finished.",
                "Независимые этапы ускоряют через parallel { stage('Unit') {…} stage('E2E') {…} }: они идут одновременно на разных executors. Файлы между агентами передают через stash и unstash.",
              ],
              { ex: [{ c: ["java -jar jenkins-cli.jar build portal -s -v"], setup: (t) => put(t, declarative), look: "Running on agent-linux-1, два этапа Build и Test, в конце Finished: SUCCESS." }] },
            ),
            c("Запусти сборку задания portal так, чтобы дождаться конца и увидеть лог.", ["java -jar jenkins-cli.jar build portal -s -v", "java -jar jenkins-cli.jar build portal -v -s"], "-s ждёт окончания, -v выводит console output. Без них команда просто ставит сборку в очередь."),
            q(
              "Unit-тесты идут 8 минут, e2e 12 минут, друг от друга не зависят. Как ускорить сборку?",
              "Запустить их одновременно в parallel { } двумя stage",
              ["Склеить в один sh, чтобы шли в одном процессе", "Перенести тесты в post { always { } }", "Поставить options { retry(2) } на весь конвейер"],
              "Сейчас они идут друг за другом: 8 + 12 минут.",
              "parallel запускает этапы одновременно, общее время около 12 минут вместо 20. Один sh не ускорит, post выполняется после этапов, а retry только повторяет упавшее.",
            ),
            x({
              goal: "Сборка portal не начинается. Запусти её, по логу найди причину, исправь Jenkinsfile в ~/portal и добейся Finished: SUCCESS.",
              setup: (t) => put(t, declarative.replace("label 'linux'", "label 'dockr'")),
              check: (t) => /label 'docker'|label 'linux'/.test(txt(t, JF)) && !!(t.jk.last.portal && t.jk.last.portal.res === "SUCCESS"),
              hints: [
                "Запусти сборку с -s -v и прочитай строки перед Finished.",
                "Агента с меткой dockr нет. Метки у агентов: linux и docker. Поправь label через sed -i.",
                "cd ~/portal; sed -i 's/dockr/docker/' Jenkinsfile; java -jar jenkins-cli.jar build portal -s -v",
              ],
              sol: ["cd ~/portal", "java -jar jenkins-cli.jar build portal -s -v", "sed -i 's/dockr/docker/' Jenkinsfile", "java -jar jenkins-cli.jar build portal -s -v"],
              bad: ["cd ~/portal", "java -jar jenkins-cli.jar build portal -s -v", "java -jar jenkins-cli.jar build portal -s -v"],
              why: [
                "Сборка без подходящего агента не падает, а висит в очереди: в интерфейсе это выглядит как «ничего не происходит».",
                "Метки агентов смотрят в Manage Jenkins → Nodes. Сверка label — первое действие.",
                "Повторный запуск без правки ничего не меняет: причина в файле, а не в Jenkins.",
              ],
            }),
            q(
              "Сборка закончилась жёлтым статусом UNSTABLE. Что это обычно значит?",
              "Сборка прошла, но часть тестов упала по отчёту junit",
              ["Агент отключился посреди сборки", "Jenkinsfile не прошёл проверку синтаксиса", "Сборку вручную остановил пользователь"],
              "Чем UNSTABLE отличается от FAILURE и ABORTED?",
              "UNSTABLE ставит шаг junit, когда в отчёте есть упавшие тесты, хотя команды отработали. Ошибка синтаксиса и обрыв агента дают FAILURE, ручная остановка — ABORTED.",
            ),
            theory("Как ответить на собесе", [
              "«Сборки идут на агентах, controller только раздаёт задания. Агента выбираем по label, тесты гоняем в Docker-агенте, независимые этапы ставим в parallel. Если сборка висит в очереди, первым делом сверяю label с метками агентов и смотрю, что агент онлайн.»",
            ]),
          ],
        },
        {
          id: "jk-3",
          t: "Секреты: credentials",
          goal: "Хранить пароли и ключи в Jenkins Credentials, подключать их в Jenkinsfile и не светить в логах.",
          steps: [
            theory(
              "Где Jenkins хранит секреты",
              [
                "Пароль в Jenkinsfile — это пароль в git навсегда: его видят все, у кого есть доступ к репозиторию, и он остаётся в истории даже после удаления строки. Поэтому секреты кладут в Jenkins Credentials (Manage Jenkins → Credentials). Там они хранятся зашифрованными, а в Jenkinsfile указывают только ID, например portal-db.",
                "Типы: Secret text (токен, один пароль), Username with password (логин и пароль), SSH Username with private key (ключ для деплоя по SSH), Secret file (kubeconfig, .env), Certificate. Доступ можно ограничить папкой: credentials папки web видят только её задания.",
                "Подключают так: в environment { DB_PASS = credentials('portal-db') } или шагом withCredentials([usernamePassword(credentialsId: 'portal-db', usernameVariable: 'DB_USER', passwordVariable: 'DB_PASS')]) { sh '…' }. Для Username with password переменная через credentials() даёт ещё DB_PASS_USR и DB_PASS_PSW. Ключ SSH — шагом sshagent(['deploy-key']) { sh 'ssh deploy@web01 …' }.",
              ],
              {
                terms: [
                  ["Credentials", "хранилище секретов Jenkins, в Jenkinsfile только ID"],
                  ["credentials('id')", "подставить секрет в переменную окружения"],
                  ["withCredentials", "шаг: секрет доступен только внутри блока"],
                  ["маскирование", "Jenkins заменяет значение секрета на **** в логе"],
                ],
                ex: [{ c: ["cat ~/portal/Jenkinsfile"], setup: (t) => put(t, withPass), look: "В environment стоит DB_PASS = 'qwerty': пароль открытым текстом лежит в git." }],
              },
            ),
            q(
              "Пароль от БД закоммитили в Jenkinsfile неделю назад. Что сделать первым?",
              "Сменить пароль в БД, затем перенести его в Credentials",
              ["Удалить строку новым коммитом, этого хватит", "Сделать репозиторий приватным и забыть", "Переименовать переменную, чтобы её не нашли"],
              "Где этот пароль остаётся после удаления строки?",
              "Строка останется в истории git и в клонах у всех. Утёкший пароль считают скомпрометированным: его меняют, а новый кладут только в Credentials. Переименование и приватность доступ не отзывают.",
            ),
            q(
              "Почему sh \"deploy --pass ${DB_PASS}\" (двойные кавычки) хуже, чем sh 'deploy --pass $DB_PASS'?",
              "Groovy подставит секрет в текст команды ещё до запуска",
              ["Двойные кавычки Jenkins вообще не поддерживает", "Одинарные кавычки шифруют пароль при передаче", "Разницы нет, это вопрос стиля оформления"],
              "Кто подставляет значение: Groovy или оболочка sh на агенте?",
              "В двойных кавычках Groovy сам вставляет значение в строку, секрет попадает в текст команды и может утечь в лог и список процессов. Jenkins даже пишет предупреждение об insecure interpolation. В одинарных кавычках $DB_PASS раскрывает sh из переменной окружения.",
            ),
            theory(
              "Маскирование и проверка репозитория",
              [
                "Если секрет подключён через credentials() или withCredentials, Jenkins пишет в логе «Masking supported pattern matches of $DB_PASS» и заменяет значение на ****. Это страховка, а не защита: если скрипт выведет пароль по буквам или закодирует в base64, маска не сработает. Поэтому секреты не выводят через echo вообще.",
                "Перед ревью полезно проверить репозиторий на пароли открытым текстом: `grep -rn qwerty .` ищет строку во всех файлах с номерами строк. В реальной работе для этого ставят сканеры секретов (gitleaks) в сам конвейер.",
                "Права: менять Credentials должны только админы Jenkins, а разработчики видят только ID. Секреты периодически меняют (ротация), и благодаря ID в Jenkinsfile ничего править не нужно.",
              ],
              { ex: [{ c: ["grep -rn qwerty ~/portal"], setup: (t) => put(t, withPass), look: "Строка с номером: пароль найден в Jenkinsfile." }] },
            ),
            c("Ты в ~/portal. Найди во всех файлах репозитория строку qwerty с номерами строк.", ["grep -rn qwerty .", "grep -rn 'qwerty' .", "grep -rn qwerty ~/portal", "grep -nr qwerty ."], "-r ищет во всех файлах папки, -n добавляет номер строки, точка — текущая папка."),
            q(
              "Для деплоя по SSH на web01 какой тип credentials подходит?",
              "SSH Username with private key и шаг sshagent",
              ["Secret text с паролем root от web01", "Username with password от веб-интерфейса Jenkins", "Secret file с файлом /etc/shadow сервера"],
              "Как ты сам ходишь на серверы без пароля?",
              "Деплой по SSH делают ключом отдельного пользователя deploy: ключ хранится в Credentials, шаг sshagent подключает его только на время блока. Пароль root в CI — плохая идея, а /etc/shadow не имеет отношения к входу по ключу.",
            ),
            x({
              goal: "В ~/portal пароль БД записан прямо в Jenkinsfile. Замени его на секрет из Credentials с ID portal-db и запусти сборку, чтобы убедиться, что Jenkins маскирует пароль.",
              setup: (t) => put(t, withPass),
              check: (t) => !/qwerty/.test(txt(t, JF)) && /DB_PASS\s*=\s*credentials\('portal-db'\)/.test(txt(t, JF)) && saw(t, /Masking supported pattern/),
              hints: [
                "Найди строку с паролем: grep -n qwerty Jenkinsfile.",
                "Вместо 'qwerty' должно стоять credentials('portal-db'). Удобно заменить через sed -i, всю команду sed возьми в двойные кавычки.",
                "cd ~/portal; sed -i \"s/'qwerty'/credentials('portal-db')/\" Jenkinsfile; java -jar jenkins-cli.jar build portal -s -v",
              ],
              sol: ["cd ~/portal", "grep -n qwerty Jenkinsfile", "sed -i \"s/'qwerty'/credentials('portal-db')/\" Jenkinsfile", "java -jar jenkins-cli.jar build portal -s -v"],
              bad: ["cd ~/portal", "java -jar jenkins-cli.jar build portal -s -v"],
              why: [
                "В git остаётся только ID секрета, сам пароль живёт в зашифрованном хранилище Jenkins.",
                "Строка Masking supported pattern показывает, что Jenkins знает секрет и спрячет его в логе.",
                "Старый пароль после такой утечки всё равно меняют: он остался в истории git.",
              ],
            }),
            q(
              "В логе сборки пароль показан как ****. Можно спокойно выводить секреты через echo?",
              "Нет: маска не ловит изменённый вид, например base64",
              ["Да, Jenkins прячет секреты в любом виде", "Да, если сборка идёт на отдельном агенте", "Нет, потому что echo запрещён в Declarative"],
              "Маска ищет точное совпадение строки.",
              "Маскирование заменяет только точное значение. Пароль по буквам, в base64 или в URL-кодировке пройдёт в лог открытым. echo в Declarative разрешён, просто секреты им не выводят.",
            ),
            theory("Как ответить на собесе", [
              "«Секреты держим в Jenkins Credentials, в Jenkinsfile только ID: credentials() в environment или withCredentials на один блок, ключ деплоя через sshagent. Команды с секретами пишу в одинарных кавычках, чтобы Groovy не подставил значение. Если пароль попал в git, сначала меняю его, потом убираю из файла.»",
            ]),
          ],
        },
        {
          id: "jk-4",
          t: "Shared Library на Groovy",
          goal: "Понимать, зачем нужна Shared Library, как устроены vars/*.groovy и как подключить библиотеку по версии.",
          steps: [
            theory(
              "Зачем общая библиотека",
              [
                "Когда проектов двадцать, у всех одинаковые куски: деплой, уведомления, сборка Docker-образа. Копировать их в каждый Jenkinsfile плохо: поправил в одном месте, а в девятнадцати остался старый вариант. Shared Library — отдельный git-репозиторий с общими шагами, который Jenkins подключает ко всем конвейерам.",
                "Структура: vars/ — глобальные шаги. Файл vars/deployPortal.groovy с функцией def call(Map cfg) { … } вызывается в Jenkinsfile как шаг deployPortal(env: 'prod'). src/ — классы Groovy по пакетам (src/org/reaktiv/Docker.groovy) для сложной логики. resources/ — файлы-шаблоны, их читают через libraryResource.",
                "Подключение: администратор регистрирует библиотеку в Manage Jenkins → System → Global Pipeline Libraries (имя reaktiv-lib, git-репозиторий, версия по умолчанию main). В Jenkinsfile первой строкой пишут @Library('reaktiv-lib') _ или с версией @Library('reaktiv-lib@v1.4') _. Подчёркивание нужно потому, что аннотация должна к чему-то прикрепиться, а import мы не пишем.",
              ],
              {
                terms: [
                  ["Shared Library", "общий репозиторий шагов для всех Jenkinsfile"],
                  ["vars/имя.groovy", "глобальный шаг: имя файла = имя шага"],
                  ["def call(...)", "функция, которая выполняется при вызове шага"],
                  ["@Library('lib@v1.4') _", "подключить библиотеку нужной версии"],
                ],
                ex: [{ c: ["tree ~/jenkins-lib", "cat ~/jenkins-lib/vars/deployPortal.groovy"], setup: (t) => lib(t, false), look: "Три папки vars, src, resources. В deployPortal.groovy функция call с картой параметров cfg и значением по умолчанию stage." }],
              },
            ),
            q(
              "Что значит _ в строке @Library('reaktiv-lib') _?",
              "Пустая цель для аннотации, когда нет import",
              ["Имя переменной, где лежит текст библиотеки", "Флаг «загружать библиотеку без версии и кэша»", "Опечатка: Jenkins её просто пропускает"],
              "Аннотация @Library в Groovy должна стоять перед чем-то.",
              "В Groovy аннотацию ставят перед объявлением. Если import из библиотеки не нужен, пишут _ как пустую цель. Версию задают через @, а не подчёркиванием.",
            ),
            q(
              "В библиотеке есть файл vars/notifyTelegram.groovy с def call(String msg). Как вызвать его в Jenkinsfile?",
              "notifyTelegram('Портал выкачен')",
              ["vars.notifyTelegram.call('Портал выкачен')", "sh 'notifyTelegram Портал выкачен'", "load 'vars/notifyTelegram.groovy'"],
              "Имя файла в vars становится именем шага.",
              "Файл vars/notifyTelegram.groovy превращается в шаг notifyTelegram, а аргументы уходят в call. sh запустит команду оболочки, которой нет, load читает файл из рабочей папки проекта, а не из библиотеки.",
            ),
            theory(
              "Как устроен шаг и почему важна версия",
              [
                "Внутри call можно писать всё, что пишут в steps: sh, echo, sshagent, withCredentials. Параметры удобно принимать картой: def call(Map cfg = [:]) и брать значения как cfg.env ?: 'stage' (если env не передали, будет stage). Строки с подстановкой — в двойных кавычках: \"Деплой в ${env}\".",
                "Изменение в библиотеке сразу попадает во все проекты, которые берут ветку main. Одна ошибка — и упадут двадцать конвейеров. Поэтому библиотеку выпускают тегами (v1.4, v1.5), проекты подключают @Library('reaktiv-lib@v1.4') _ и переходят на новую версию осознанно.",
                "Если Jenkins пишет «No such DSL method 'notifyTelegram' found among steps», значит такого шага нет: опечатка в имени, библиотека не подключена или в vars нет нужного файла.",
              ],
              { ex: [{ c: ["java -jar jenkins-cli.jar build portal -s -v"], setup: (t) => { put(t, withLib); return lib(t, false); }, look: "Этап Notify падает: No such DSL method 'notifyTelegram'. Файла vars/notifyTelegram.groovy нет." }] },
            ),
            c("Покажи деревом, что лежит в папке библиотеки ~/jenkins-lib.", ["tree ~/jenkins-lib", "tree /home/sasha/jenkins-lib"], "tree рисует вложенность папок и файлов: сразу видно vars, src, resources."),
            q(
              "Поправили vars/deployPortal.groovy в main, и упали сборки двадцати проектов. Как избежать этого дальше?",
              "Выпускать библиотеку тегами и подключать @Library('reaktiv-lib@v1.4') _",
              ["Скопировать deployPortal в каждый Jenkinsfile проекта", "Запретить менять библиотеку совсем, раз она общая", "Перезапускать Jenkins после каждой правки библиотеки"],
              "Как проект может зафиксировать проверенную версию библиотеки?",
              "Тег фиксирует проверенную версию: проекты переходят на новую по одному, сломанный релиз не валит всех. Копирование возвращает проблему двадцати разных копий, а перезапуск Jenkins тут ни при чём.",
            ),
            x({
              goal: "Сборка portal падает на этапе Notify: в библиотеке ~/jenkins-lib нет шага notifyTelegram. Создай файл vars/notifyTelegram.groovy с функцией call(String msg), которая выводит сообщение через echo, и добейся Finished: SUCCESS.",
              setup: (t) => {
                put(t, withLib);
                return lib(t, false);
              },
              check: (t) => /def\s+call\s*\(/.test(txt(t, "/home/sasha/jenkins-lib/vars/notifyTelegram.groovy")) && !!(t.jk.last.portal && t.jk.last.portal.res === "SUCCESS"),
              hints: [
                "Запусти сборку и прочитай ошибку: какого шага не хватает.",
                "Шаг = файл vars/notifyTelegram.groovy, внутри одна строка: def call(String msg) { echo 'TG: ' + msg }. Создай его через echo '…' > файл.",
                "echo \"def call(String msg) { echo 'TG: ' + msg }\" > ~/jenkins-lib/vars/notifyTelegram.groovy; java -jar jenkins-cli.jar build portal -s -v",
              ],
              sol: ["java -jar jenkins-cli.jar build portal -s -v", "echo \"def call(String msg) { echo 'TG: ' + msg }\" > ~/jenkins-lib/vars/notifyTelegram.groovy", "java -jar jenkins-cli.jar build portal -s -v"],
              bad: ["java -jar jenkins-cli.jar build portal -s -v", "touch ~/jenkins-lib/vars/notifyTelegram.groovy", "java -jar jenkins-cli.jar build portal -s -v"],
              why: [
                "Имя файла в vars — это имя шага. Без функции call пустой файл шагом не станет.",
                "Шаг в библиотеке появляется сразу у всех проектов, которые её подключают.",
                "В жизни файл коммитят в репозиторий библиотеки и выпускают новый тег, а не правят на сервере.",
              ],
            }),
            q(
              "Где в библиотеке держать большой класс Groovy для сборки Docker-образов с несколькими методами?",
              "В src/org/reaktiv/Docker.groovy, а вызывать из шага в vars",
              ["В resources/, рядом с шаблонами файлов", "Прямо в Jenkinsfile каждого проекта", "В vars/, одним огромным файлом без call"],
              "Где в библиотеке лежат классы по пакетам?",
              "src/ — для классов Groovy по пакетам, vars/ — тонкие шаги-обёртки, которые их вызывают. resources/ хранит файлы-шаблоны, а не код, а код в каждом Jenkinsfile — та самая копипаста.",
            ),
            theory("Как ответить на собесе", [
              "«Общие шаги вынесли в Shared Library: в vars лежат deployPortal и notifyTelegram с def call(Map cfg), сложное в src. Проекты подключают её через @Library с тегом версии, чтобы правка библиотеки не валила все сборки сразу. Groovy пишу на уровне таких шагов: карты параметров, значения по умолчанию, строки с подстановкой.»",
            ]),
          ],
        },
      ],
    },
  });
}
