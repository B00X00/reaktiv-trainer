// Модуль «ga»: GitHub Actions. Для собеседования по резюме.
{
  const { theory, q, c, x } = EXT.dsl;
  const saw = (t, re) => EXT.api.z().saw(t, re);
  const WF = "/home/sasha/portal/.github/workflows/ci.yml";
  const txt = (t) => { const n = EXT.api.node(t, WF); return n && !n.d ? n.c : ""; };
  const last = (t) => EXT.ga.last(t);
  const F1 = "name: CI\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  test:\n    run-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - run: npm ci\n      - run: npm test\n";
  const F2 = "name: CI\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    env:\n      DB_PASS: qwerty\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - name: Миграции и тесты\n        run: npm test\n";
  const F3 = "name: CI\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        node: [16, 20]\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: ${{ matrix.node }}\n      - run: npm ci\n      - run: npm test\n  deploy:\n    runs-on: ubuntu-latest\n    needs: []\n    steps:\n      - uses: actions/checkout@v4\n      - run: ./deploy.sh\n";
  const S = (f) => (t) => EXT.ga.setup(t, f);

  EXT.modules.push({
    after: "jk",
    mod: {
      id: "ga",
      open: true,
      t: "По резюме: GitHub Actions",
      ico: "🐙",
      g: ["#24292F", "#57606A"],
      sub: "workflow, jobs и steps, секреты, matrix и needs",
      ls: [
        {
          id: "ga-1",
          t: "Workflow: on, jobs, steps",
          goal: "Читать файл workflow GitHub Actions, находить в нём ошибку и запускать его из консоли.",
          steps: [
            theory(
              "Что такое GitHub Actions",
              [
                "GitHub Actions — встроенный в GitHub CI/CD. То же, что GitLab CI или Jenkins: на каждый push робот берёт код, собирает, гоняет тесты и, если всё хорошо, выкладывает.",
                "Настройка лежит в репозитории, в папке .github/workflows, в файлах .yml. Один файл — один workflow. Главные ключи: on — когда запускать (push, pull_request, по расписанию schedule, вручную workflow_dispatch); jobs — задания; у задания runs-on — на какой машине (ubuntu-latest) и steps — шаги.",
                "Шаг — это либо `run:` (команда в shell), либо `uses:` (готовое действие, action, например actions/checkout@v4 скачивает код). Задания без связей идут параллельно, каждое на своей чистой машине. Из консоли GitHub управляют командой gh: `gh workflow run ci.yml` запускает workflow, `gh run list` показывает запуски.",
              ],
              {
                terms: [
                  ["workflow", "файл .github/workflows/*.yml, описывает весь процесс"],
                  ["on", "события запуска: push, pull_request, schedule, workflow_dispatch"],
                  ["job", "задание, работает на отдельной машине runner"],
                  ["step", "шаг задания: run (команда) или uses (готовый action)"],
                  ["runner", "машина, на которой выполняется задание"],
                ],
                ex: [{ c: ["cat .github/workflows/ci.yml", "actionlint"], setup: S(F1), look: "Ключ run-on написан с ошибкой (нужно runs-on). actionlint это и показывает: unexpected key \"run-on\"." }],
              },
            ),
            q(
              "Где лежат файлы workflow GitHub Actions?",
              ".github/workflows в корне репозитория",
              [".gitlab-ci.yml в корне репозитория", "/etc/github/actions на сервере", "Jenkinsfile в папке проекта"],
              "Это папка внутри самого репозитория.",
              "GitHub ищет workflow только в .github/workflows. .gitlab-ci.yml — это GitLab, Jenkinsfile — Jenkins, а на сервере GitHub ничего не читает.",
            ),
            q(
              "Что делает шаг uses: actions/checkout@v4?",
              "Скачивает код репозитория на машину runner",
              ["Проверяет код на ошибки перед запуском", "Переключает ветку в main у разработчика", "Создаёт новый тег версии в репозитории"],
              "Машина runner сначала пустая.",
              "Каждое задание стартует на чистой машине, кода там нет. actions/checkout скачивает его, поэтому почти любой workflow начинается с этого шага.",
            ),
            q(
              "Ты хочешь запускать workflow вручную кнопкой или командой gh workflow run. Что нужно в on?",
              "workflow_dispatch",
              ["schedule", "pull_request", "push"],
              "Это событие «запуск руками».",
              "workflow_dispatch разрешает ручной запуск. schedule запускает по расписанию, pull_request — на запрос слияния, push — на каждый push.",
            ),
            c("Проверь файл workflow линтером.", ["actionlint"], "actionlint проверяет .github/workflows: опечатки в ключах, пропущенные runs-on и steps, неверные needs. Пустой вывод значит, что ошибок нет."),
            x({
              goal: "Workflow CI портала не стартует. Найди ошибку линтером, исправь её в .github/workflows/ci.yml, запусти workflow и убедись, что запуск зелёный.",
              setup: S(F1),
              check: (t) => !EXT.ga.parse(txt(t)).errs.length && !!last(t) && last(t).res === "success",
              hints: ["Запусти actionlint: он покажет строку и ключ с ошибкой.", "Ключ называется runs-on. Исправь через sed -i 's/run-on/runs-on/' .github/workflows/ci.yml", "sed -i 's/run-on/runs-on/' .github/workflows/ci.yml; actionlint; gh workflow run ci.yml; gh run list"],
              sol: ["actionlint", "sed -i 's/run-on/runs-on/' .github/workflows/ci.yml", "actionlint", "gh workflow run ci.yml", "gh run list"],
              bad: ["gh workflow run ci.yml"],
              why: ["actionlint ловит ошибку до запуска и показывает номер строки.", "С опечаткой GitHub даже не стартует запуск: в списке будет startup_failure.", "После исправления gh run list показывает ✓."],
            }),
            theory("Как ответить на собесе", [
              "«Workflow лежит в .github/workflows, в on задаю события: push в main, pull_request и workflow_dispatch для ручного запуска. Дальше jobs, у каждой runs-on и steps: checkout, установка зависимостей, тесты. Файл проверяю actionlint, запуски смотрю в Actions или через gh run list.»",
            ]),
          ],
        },
        {
          id: "ga-2",
          t: "Секреты и переменные",
          goal: "Убирать пароли из workflow в secrets репозитория и подключать их через env.",
          steps: [
            theory(
              "Секреты",
              [
                "Пароль в ci.yml видит каждый, у кого есть доступ к репозиторию, и он навсегда остаётся в истории git. Поэтому пароли и токены кладут в Secrets: Settings → Secrets and variables → Actions, или командой `gh secret set DB_PASS`.",
                "В workflow секрет подставляют выражением ${{ secrets.DB_PASS }}, обычно через env задания или шага. В логах GitHub заменяет значение на ***. Прочитать значение секрета обратно нельзя, только перезаписать.",
                "Для несекретных настроек есть vars (${{ vars.APP_URL }}). Секреты можно привязать к окружению environment (например production) и включить там ручное подтверждение деплоя.",
              ],
              {
                terms: [
                  ["secrets", "скрытые значения репозитория, в логах ***"],
                  ["${{ }}", "выражение GitHub Actions: подставить секрет, переменную, значение matrix"],
                  ["env", "переменные окружения задания или шага"],
                  ["environment", "окружение (staging, production) со своими секретами и правилами"],
                ],
                ex: [{ c: ["cat .github/workflows/ci.yml", "gh secret list"], setup: S(F2), look: "DB_PASS: qwerty прямо в файле. Секретов в репозитории нет." }],
              },
            ),
            q(
              "Как правильно передать пароль базы в шаг workflow?",
              "Положить в secrets и подставить ${{ secrets.DB_PASS }} в env",
              ["Записать в ci.yml, репозиторий ведь приватный", "Положить в README, чтобы все знали", "Передать через имя ветки"],
              "Пароль не должен лежать в файлах репозитория.",
              "Секреты хранятся отдельно от кода и маскируются в логах. Приватный репозиторий тоже читают многие, а история git хранит пароль вечно.",
            ),
            q(
              "Можно ли посмотреть значение секрета через gh secret list?",
              "Нет, видно только имя и дату, значение можно лишь перезаписать",
              ["Да, с ключом --show", "Да, если ты владелец репозитория", "Только в первые 24 часа"],
              "GitHub секреты не отдаёт никому.",
              "Секрет можно задать или перезаписать, но не прочитать. gh secret list выводит имена. Поэтому значения держат ещё в менеджере паролей.",
            ),
            q(
              "Тесты в логе упали с password authentication failed, хотя в env стоит DB_PASS: ${{ secrets.DB_PASS }}. Что проверить первым?",
              "Задан ли секрет DB_PASS в репозитории или окружении",
              ["Переустановить runner ubuntu-latest", "Поменять ветку main на master", "Убрать actions/checkout из шагов"],
              "Что подставится, если секрета нет?",
              "Если секрет не задан, выражение даёт пустую строку, и база получает пустой пароль. Проверяют gh secret list или Settings → Secrets. Ветка, runner и checkout на пароль не влияют.",
            ),
            c("Покажи, какие секреты заданы в репозитории.", ["gh secret list"], "gh secret list выводит имена секретов, значения скрыты."),
            x({
              goal: "В ci.yml пароль базы лежит открытым текстом (DB_PASS: qwerty). Замени его на секрет DB_PASS, задай секрет в репозитории (значение любое), запусти workflow и проверь, что он зелёный.",
              setup: S(F2),
              check: (t) => !/qwerty/.test(txt(t)) && /secrets\.DB_PASS/.test(txt(t)) && !!t.ga.secrets.DB_PASS && !!last(t) && last(t).res === "success",
              hints: ["Два действия: в файле заменить qwerty на выражение с secrets, и задать сам секрет через gh secret set.", "sed -i 's/qwerty/${{ secrets.DB_PASS }}/' .github/workflows/ci.yml, затем gh secret set DB_PASS --body 'пароль'", "sed -i 's/qwerty/${{ secrets.DB_PASS }}/' .github/workflows/ci.yml; gh secret set DB_PASS --body 'S3cr3t'; gh workflow run ci.yml; gh run view"],
              sol: ["sed -i 's/qwerty/${{ secrets.DB_PASS }}/' .github/workflows/ci.yml", "gh secret set DB_PASS --body 'S3cr3t'", "gh workflow run ci.yml", "gh run view"],
              bad: ["sed -i 's/qwerty/${{ secrets.DB_PASS }}/' .github/workflows/ci.yml", "gh workflow run ci.yml"],
              why: ["Пароль ушёл из кода, в файле только ссылка на секрет.", "Если секрет не задан, на его месте пустая строка: тесты упадут на входе в базу.", "Старый пароль остался в истории git, поэтому в жизни его ещё и меняют."],
            }),
            theory("Как ответить на собесе", [
              "«Пароли и токены в workflow не пишу, кладу в Secrets репозитория или окружения и подставляю через ${{ secrets.NAME }} в env. В логах они маскируются. Для продакшена делаю environment с отдельными секретами и ручным подтверждением.»",
            ]),
          ],
        },
        {
          id: "ga-3",
          t: "matrix, needs и деплой после тестов",
          goal: "Гонять тесты на нескольких версиях через matrix и выкатывать только после успешных тестов через needs.",
          steps: [
            theory(
              "Порядок заданий",
              [
                "Задания в workflow по умолчанию идут параллельно. Если deploy не ждёт test, он может выкатить сломанный код, пока тесты ещё идут или уже упали. Связь задают ключом needs: `needs: test` значит «запускать после успешного test». Если test упал, deploy будет пропущен.",
                "matrix запускает одно задание несколько раз с разными значениями: strategy → matrix → node: [18, 20] даст два задания test (18) и test (20). Значение подставляется как ${{ matrix.node }}.",
                "Файлы между заданиями передают артефактами: actions/upload-artifact в одном задании и actions/download-artifact в другом. Кэш зависимостей — actions/cache или cache: npm в setup-node.",
              ],
              {
                terms: [
                  ["needs", "ждать успешного окончания другого задания"],
                  ["matrix", "одно задание на нескольких версиях или ОС"],
                  ["artifact", "файл, который задание сохраняет для других заданий или для скачивания"],
                  ["cache", "сохранённые зависимости, чтобы не качать их каждый раз"],
                ],
                ex: [{ c: ["cat .github/workflows/ci.yml"], setup: S(F3), look: "У deploy стоит needs: [] — он ни от чего не зависит и стартует сразу, вместе с тестами. В matrix есть старый Node 16." }],
              },
            ),
            q(
              "Что значит needs: test у задания deploy?",
              "deploy стартует только после успешного test",
              ["deploy и test идут одновременно", "deploy запускает test внутри себя", "test запустится после deploy"],
              "needs задаёт зависимость.",
              "needs говорит «сначала дождись test». Если test упал, deploy пропускается, и сломанный код не уезжает.",
            ),
            q(
              "В matrix указано node: [18, 20, 22]. Сколько раз выполнится задание test?",
              "Три раза, по разу на каждую версию",
              ["Один раз на самой новой версии", "Два раза: минимальная и максимальная", "Шесть раз: каждая пара версий"],
              "matrix перебирает все значения.",
              "Для каждого значения matrix создаётся своё задание: test (18), test (20), test (22). Так проверяют совместимость с несколькими версиями.",
            ),
            q(
              "Тест упал в одном из заданий matrix. Что будет с deploy, у которого needs: test?",
              "deploy пропустится: test считается упавшим",
              ["deploy запустится, ведь другие версии прошли", "deploy подождёт сутки и запустится сам", "GitHub перезапустит test, пока не пройдёт"],
              "needs ждёт успеха всего задания со всеми его вариантами.",
              "Задание с matrix успешно, только если прошли все его варианты. Одна упавшая версия делает test красным, и deploy пропускается. Перезапуск руками возможен, но сам GitHub его не делает.",
            ),
            c("Запусти workflow CI вручную.", ["gh workflow run ci.yml", "gh workflow run CI"], "gh workflow run создаёт событие workflow_dispatch. Результат смотрят в gh run list и gh run view."),
            x({
              goal: "Тест на Node 16 падает, а deploy всё равно выкатывает код, потому что ни от чего не зависит. Убери 16 из matrix (оставь 18 и 20), сделай deploy зависимым от test, запусти workflow и проверь, что deploy идёт после test и всё зелёное.",
              setup: S(F3),
              check: (t) => { const w = EXT.ga.parse(txt(t)); const r = last(t); return !w.errs.length && w.jobs.deploy && w.jobs.deploy.needs.includes("test") && w.jobs.test.matrix && !w.jobs.test.matrix.includes("16") && !!r && r.res === "success"; },
              hints: ["Посмотри файл и запуск: gh workflow run ci.yml, затем gh run view. Нужно две правки через sed.", "sed -i 's/16, 20/18, 20/' и sed -i 's/needs: .*/needs: test/' для файла .github/workflows/ci.yml", "sed -i 's/16, 20/18, 20/' .github/workflows/ci.yml; sed -i 's/needs: .*/needs: test/' .github/workflows/ci.yml; gh workflow run ci.yml; gh run view"],
              sol: ["sed -i 's/16, 20/18, 20/' .github/workflows/ci.yml", "sed -i 's/needs: .*/needs: test/' .github/workflows/ci.yml", "actionlint", "gh workflow run ci.yml", "gh run view"],
              bad: ["sed -i 's/needs: .*/needs: test/' .github/workflows/ci.yml", "gh workflow run ci.yml"],
              why: ["needs: test не пускает деплой, пока тесты не прошли на всех версиях из matrix.", "Без needs деплой и тесты идут параллельно, и упавший тест ничего не останавливает.", "Старую версию Node убирают из matrix, когда проект её больше не поддерживает."],
            }),
            theory("Как ответить на собесе", [
              "«Тесты гоняю через matrix на нужных версиях, деплой делаю отдельным заданием с needs: test, чтобы он шёл только после зелёных тестов. Сборку передаю артефактом, зависимости кэширую, для прода environment с подтверждением.»",
            ]),
          ],
        },
      ],
    },
  });
}
