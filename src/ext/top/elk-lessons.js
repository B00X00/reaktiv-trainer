// Модуль «elk»: Elasticsearch, Logstash, Kibana и Filebeat. Для собеседования по резюме.
{
  const { theory, q, c, x } = EXT.dsl;
  const saw = (t, re) => EXT.api.z().saw(t, re);
  const W = (t) => EXT.elk.world(t);
  const fb = (t) => { const n = EXT.api.node(t, EXT.elk.FB); return n && !n.d ? n.c : ""; };
  const has = (t, n) => !!t.elk && t.elk.idx.some((i) => i.name === n);

  EXT.modules.push({
    after: "mn",
    mod: {
      id: "elk",
      open: true,
      t: "По резюме: логи в ELK",
      ico: "🦌",
      g: ["#005571", "#00A3A1"],
      sub: "Elasticsearch, индексы и шарды, Filebeat, поиск и хранение логов",
      ls: [
        {
          id: "elk-1",
          t: "Стек ELK, индексы и шарды",
          goal: "Знать, из чего состоит ELK, читать здоровье кластера и понимать, почему он жёлтый.",
          steps: [
            theory(
              "Из чего состоит ELK",
              [
                "ELK — это три программы для логов. Elasticsearch хранит логи и ищет по ним. Logstash принимает и разбирает логи (например, вытаскивает из строки nginx код ответа и адрес). Kibana — веб-интерфейс: поиск, графики, дашборды. Логи с серверов обычно везёт лёгкий агент Filebeat, поэтому часто говорят Elastic Stack или EFK.",
                "Логи лежат в индексах. Индекс — как таблица. Для логов делают индекс на каждый день: logs-portal-2026.12.15. Тогда старые дни удаляют целиком одной командой, это быстро.",
                "Индекс делится на шарды (куски). Основной шард (primary) хранит данные, реплика (replica) — его копию на другом узле. Здоровье кластера: green — всё на месте, yellow — реплики не размещены (данные целы, но копий нет), red — потерян основной шард, части данных нет.",
              ],
              {
                terms: [
                  ["Elasticsearch", "хранит логи и ищет по ним, порт 9200"],
                  ["Logstash", "принимает и разбирает логи"],
                  ["Kibana", "веб-интерфейс для поиска и дашбордов, порт 5601"],
                  ["индекс", "набор документов, для логов обычно один на день"],
                  ["шард / реплика", "кусок индекса и его копия на другом узле"],
                ],
                ex: [{ c: ["curl localhost:9200/_cluster/health?pretty", "curl localhost:9200/_cat/shards?v"], setup: W, look: "status yellow, а у каждого индекса реплика r в состоянии UNASSIGNED. Узел один, копию положить некуда." }],
              },
            ),
            q(
              "Кластер Elasticsearch в статусе yellow. Что это значит?",
              "Основные шарды работают, но часть реплик не размещена",
              ["Часть данных потеряна и поиск их не найдёт", "Сервер перегружен и скоро упадёт", "Кончилась лицензия на Elasticsearch"],
              "Цвет говорит о шардах.",
              "yellow — все данные доступны, но нет копий части шардов. red — потерян основной шард. Нагрузка и лицензия цветом здоровья не показываются.",
            ),
            q(
              "Зачем для логов делают отдельный индекс на каждый день?",
              "Старые дни удаляют целиком, это быстро и просто",
              ["Иначе Elasticsearch не примет больше 1000 записей", "Так Kibana быстрее рисует графики", "Это требование Filebeat"],
              "Подумай, как удалять логи старше 30 дней.",
              "Удалить индекс целиком мгновенно, а удалять записи по одной из большого индекса долго и тяжело. Поэтому логи разбивают по дням и удаляют старые индексы.",
            ),
            q(
              "Какая программа в стеке показывает логи в браузере?",
              "Kibana",
              ["Logstash", "Filebeat", "Elasticsearch"],
              "У неё веб-интерфейс на порту 5601.",
              "Kibana — веб-интерфейс: поиск, фильтры, дашборды. Logstash разбирает логи, Filebeat их везёт, Elasticsearch хранит.",
            ),
            c("Покажи список индексов с заголовками колонок.", ["curl localhost:9200/_cat/indices?v", "curl -s localhost:9200/_cat/indices?v", "curl http://localhost:9200/_cat/indices?v"], "_cat/indices выводит индексы, их здоровье, число документов и размер. Ключ ?v добавляет заголовки."),
            x({
              goal: "Elasticsearch для логов работает на одном сервере, кластер постоянно yellow, и мониторинг шлёт алерт. Отключи реплики для всех индексов и убедись, что здоровье стало green.",
              setup: W,
              check: (t) => !!t.elk && t.elk.replicas === 0 && saw(t, /"status" : "green"/),
              hints: ["Посмотри _cluster/health и _cat/shards: реплики UNASSIGNED. Нужна настройка number_of_replicas.", "curl -X PUT localhost:9200/_all/_settings -H 'Content-Type: application/json' -d '{\"index\":{\"number_of_replicas\":0}}'", "curl -X PUT localhost:9200/_all/_settings -H 'Content-Type: application/json' -d '{\"index\":{\"number_of_replicas\":0}}'; curl localhost:9200/_cluster/health?pretty"],
              sol: ["curl localhost:9200/_cluster/health?pretty", "curl -X PUT localhost:9200/_all/_settings -H 'Content-Type: application/json' -d '{\"index\":{\"number_of_replicas\":0}}'", "curl localhost:9200/_cluster/health?pretty"],
              bad: ["curl localhost:9200/_cluster/health?pretty"],
              why: ["На одном узле реплику некуда положить: она не может лежать рядом со своим основным шардом.", "number_of_replicas = 0 честно говорит кластеру: копий не будет, и он становится green.", "Когда добавят второй узел, реплики включают обратно, тогда переживём потерю сервера."],
            }),
            theory("Как ответить на собесе", [
              "«ELK: Filebeat собирает логи с серверов, Logstash при необходимости разбирает их, Elasticsearch хранит в индексах по дням, Kibana для поиска и дашбордов. Здоровье смотрю через _cluster/health и _cat/indices: yellow значит неразмещённые реплики, red — потерян основной шард.»",
            ]),
          ],
        },
        {
          id: "elk-2",
          t: "Filebeat: доставка логов",
          goal: "Настраивать Filebeat: что читать и куда отправлять, и проверять связь с Elasticsearch.",
          steps: [
            theory(
              "Filebeat",
              [
                "Filebeat — лёгкий агент, его ставят на каждый сервер. Он читает файлы логов, запоминает, до какого места дочитал, и отправляет новые строки в Elasticsearch или Logstash. Если Elasticsearch недоступен, Filebeat подождёт и дошлёт.",
                "Конфиг /etc/filebeat/filebeat.yml. В filebeat.inputs пишут, какие файлы читать (paths: /var/log/portal/*.log). В output.elasticsearch — hosts (куда слать) и index (имя индекса, часто с датой). Готовые разборы для nginx, postgresql и системных логов включают модулями: `filebeat modules enable nginx`.",
                "Проверка без перезапуска: `filebeat test config` — синтаксис конфига; `filebeat test output` — есть ли связь с Elasticsearch. После правки делают sudo systemctl restart filebeat.",
              ],
              {
                terms: [
                  ["Filebeat", "агент на сервере, читает логи и отправляет их"],
                  ["filebeat.inputs", "какие файлы читать"],
                  ["output.elasticsearch", "куда отправлять: hosts и index"],
                  ["модуль Filebeat", "готовая настройка для nginx, postgresql и других"],
                ],
                ex: [{ c: ["cat /etc/filebeat/filebeat.yml", "filebeat test config"], setup: W, look: "Конфиг читается без ошибок, но hosts указывает на localhost:9201, а Elasticsearch слушает 9200." }],
              },
            ),
            q(
              "Логи портала перестали появляться в Kibana. filebeat test config говорит Config OK. Что проверить следующим?",
              "filebeat test output: есть ли связь с Elasticsearch",
              ["Переустановить Kibana", "Удалить все индексы и начать заново", "Перезагрузить сервер портала"],
              "Синтаксис верный, значит проблема может быть в доставке.",
              "test config проверяет только синтаксис. test output пытается подключиться к адресу из hosts и сразу покажет connection refused или неверный пароль. Переустановки и удаления данных тут не нужны.",
            ),
            q(
              "Где в filebeat.yml сказано, какие файлы читать?",
              "В filebeat.inputs, ключ paths",
              ["В output.elasticsearch, ключ hosts", "В setup.template.name", "В /etc/rsyslog.conf"],
              "inputs — это то, что входит в Filebeat.",
              "filebeat.inputs → paths перечисляет файлы, можно с масками. hosts — куда отправлять, setup.template — шаблон индекса, rsyslog — другая программа.",
            ),
            q(
              "Filebeat ненадолго потерял связь с Elasticsearch. Что будет с логами за это время?",
              "Filebeat запомнил место в файле и дошлёт их после восстановления",
              ["Они пропадут навсегда", "Filebeat удалит файлы логов", "Логи уйдут в Kibana напрямую"],
              "Filebeat хранит, до какого места дочитал каждый файл.",
              "Filebeat ведёт реестр прочитанных позиций и шлёт заново то, что не подтвердилось. Логи теряются, только если файл успели удалить или перезаписать ротацией.",
            ),
            c("Проверь синтаксис конфига Filebeat.", ["filebeat test config", "sudo filebeat test config"], "filebeat test config проверяет filebeat.yml без перезапуска службы."),
            x({
              goal: "Логи портала не доходят до Elasticsearch. Найди ошибку в /etc/filebeat/filebeat.yml, исправь её и убедись командой filebeat test output, что связь есть.",
              setup: W,
              check: (t) => /localhost:9200/.test(fb(t)) && !/9201/.test(fb(t)) && saw(t, /talk to server\.\.\. OK/),
              hints: ["Запусти filebeat test output: он покажет, на какой порт стучится.", "Elasticsearch слушает 9200. Исправь порт: sudo sed -i 's/9201/9200/' /etc/filebeat/filebeat.yml", "sudo sed -i 's/9201/9200/' /etc/filebeat/filebeat.yml; filebeat test output"],
              sol: ["filebeat test output", "sudo sed -i 's/9201/9200/' /etc/filebeat/filebeat.yml", "filebeat test output"],
              bad: ["filebeat test config"],
              why: ["test output сразу показал connection refused на 9201.", "После правки порта Filebeat достучался: talk to server... OK.", "В жизни после правки ещё sudo systemctl restart filebeat, чтобы служба перечитала конфиг."],
            }),
            theory("Как ответить на собесе", [
              "«На серверы ставлю Filebeat: в inputs пути к логам, в output адрес Elasticsearch и индекс с датой, для nginx включаю модуль. Если логи не доходят, проверяю filebeat test config и test output, потом журнал службы.»",
            ]),
          ],
        },
        {
          id: "elk-3",
          t: "Поиск и хранение логов",
          goal: "Искать нужные записи в логах и удалять старые индексы, чтобы диск не кончился.",
          steps: [
            theory(
              "Поиск",
              [
                "В Kibana поиск пишут на KQL: `status:500`, `level:error and service:portal`, `message:\"timed out\"`. Сверху выбирают время: последние 15 минут, сутки. В консоли то же самое можно спросить у Elasticsearch: `curl 'localhost:9200/logs-portal-*/_count?q=status:500'` — сколько записей, _search — сами записи.",
                "logs-portal-* — маска, поиск идёт сразу по всем дневным индексам. В Kibana для этого создают Data View с такой маской.",
                "Логи быстро съедают диск. Старые индексы удаляют: вручную `curl -X DELETE localhost:9200/ИМЯ` или автоматически политикой ILM (Index Lifecycle Management), например «удалять через 30 дней». В Elasticsearch 8 удалять по маске * запрещено — защита от случайного удаления всего.",
              ],
              {
                terms: [
                  ["KQL", "язык поиска в Kibana: поле:значение, and, or"],
                  ["_count / _search", "сколько записей / сами записи по запросу"],
                  ["Data View", "маска индексов в Kibana, например logs-portal-*"],
                  ["ILM", "политика хранения: когда индекс удалить автоматически"],
                ],
                ex: [{ c: ["curl 'localhost:9200/logs-portal-*/_count?q=status:500'", "curl localhost:9200/_cat/indices?v"], setup: W, look: "Ошибок 500 по всем дням — сотни. В списке есть индексы за ноябрь, им больше 30 дней." }],
              },
            ),
            q(
              "Как в Kibana найти все ответы с кодом 500 от сервиса portal?",
              "status:500 and service:portal",
              ["SELECT * FROM logs WHERE status=500", "grep 500 portal", "status=500 && portal"],
              "KQL: поле, двоеточие, значение.",
              "KQL пишется как поле:значение и соединяется and/or. SQL и grep — другие инструменты, а && в KQL не работает.",
            ),
            q(
              "Почему curl -X DELETE 'localhost:9200/logs-*' выдаёт ошибку?",
              "Elasticsearch 8 по умолчанию запрещает удаление по маске",
              ["Нужно сначала остановить Kibana", "Индексы с логами удалить нельзя вообще", "Нужен ключ --force у curl"],
              "Это защита от случайного удаления всех данных.",
              "Настройка action.destructive_requires_name=true требует точное имя индекса. Удаляют по одному или настраивают ILM. Kibana и ключи curl тут ни при чём.",
            ),
            q(
              "Как сделать, чтобы логи старше 30 дней удалялись сами?",
              "Политика ILM с фазой delete через 30 дней",
              ["Каждый месяц переустанавливать Elasticsearch", "Отключить Filebeat на выходные", "Поставить реплики в 0"],
              "Index Lifecycle Management.",
              "ILM переводит индекс по фазам (hot, warm, delete) и сам удаляет его по возрасту. Реплики и Filebeat объём хранения не меняют.",
            ),
            c("Посчитай, сколько ответов 500 во всех индексах logs-portal-*.", ["curl 'localhost:9200/logs-portal-*/_count?q=status:500'", "curl localhost:9200/logs-portal-*/_count?q=status:500", "curl -s 'localhost:9200/logs-portal-*/_count?q=status:500'"], "_count с параметром q возвращает число записей по запросу сразу во всех индексах, которые подходят под маску."),
            x({
              goal: "Сегодня 15 декабря 2026, а на сервере логов кончается диск. Политика компании: хранить логи 30 дней. Удали индексы logs-portal старше 30 дней, свежие не трогай, и проверь список.",
              setup: W,
              check: (t) => !has(t, "logs-portal-2026.11.01") && !has(t, "logs-portal-2026.11.10") && has(t, "logs-portal-2026.12.13") && has(t, "logs-portal-2026.12.14") && has(t, "logs-portal-2026.12.15"),
              hints: ["Посмотри индексы: curl localhost:9200/_cat/indices?v. Старше 30 дней — те, что за начало ноября.", "Удаляй по точному имени: curl -X DELETE localhost:9200/logs-portal-2026.11.01 и так же 2026.11.10.", "curl -X DELETE localhost:9200/logs-portal-2026.11.01; curl -X DELETE localhost:9200/logs-portal-2026.11.10; curl localhost:9200/_cat/indices?v"],
              sol: ["curl localhost:9200/_cat/indices?v", "curl -X DELETE localhost:9200/logs-portal-2026.11.01", "curl -X DELETE localhost:9200/logs-portal-2026.11.10", "curl localhost:9200/_cat/indices?v"],
              bad: ["curl -X DELETE localhost:9200/logs-portal-2026.11.01"],
              why: ["Индекс за день удаляется целиком и сразу освобождает место.", "Маску * Elasticsearch 8 удалить не даст, поэтому по точным именам.", "Чтобы не делать это руками, настраивают ILM с удалением через 30 дней."],
            }),
            theory("Как ответить на собесе", [
              "«Ищу в Kibana через KQL, например status:500 and service:portal за нужный период. Логи храню в дневных индексах, а старые удаляет ILM по возрасту, например через 30 дней. Вручную удаляю только по точному имени индекса.»",
            ]),
          ],
        },
      ],
    },
  });
}
