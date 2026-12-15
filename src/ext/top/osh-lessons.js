// Модуль «osh»: OpenShift (OKD). Для собеседования по резюме.
{
  const { theory, q, c, x } = EXT.dsl;
  const saw = (t, re) => EXT.api.z().saw(t, re);
  const IMG = "registry.reaktiv.ru/portal:1.4";

  EXT.modules.push({
    after: "k82",
    mod: {
      id: "osh",
      open: true,
      t: "По резюме: OpenShift",
      ico: "🎯",
      g: ["#A30000", "#D04A4A"],
      sub: "oc, проекты, Route и чем OpenShift отличается от Kubernetes",
      ls: [
        {
          id: "osh-1",
          t: "OpenShift и oc: проекты и приложения",
          goal: "Знать, чем OpenShift отличается от Kubernetes, и разворачивать приложение командой oc.",
          steps: [
            theory(
              "Что такое OpenShift",
              [
                "OpenShift — это Kubernetes от Red Hat с добавками. Бесплатная версия называется OKD. Внутри те же поды, Deployment, Service, ConfigMap, и почти все команды kubectl работают и в oc. Если знаешь Kubernetes, OpenShift освоишь быстро.",
                "Что добавлено: проекты (Project) — это namespace плюс права и квоты; Route — встроенный способ открыть приложение снаружи по имени (как Ingress); веб-консоль; встроенный реестр образов и сборка из исходников (BuildConfig, ImageStream); строгая безопасность SCC — контейнеры по умолчанию запускаются не от root.",
                "Команда oc: `oc login` — вход по токену, `oc projects` и `oc project ИМЯ` — список и переключение, `oc new-project` — создать, `oc new-app --name=portal --image=...` — развернуть приложение (создаст Deployment и Service), `oc get pods`, `oc logs` — как в kubectl.",
              ],
              {
                terms: [
                  ["OpenShift / OKD", "Kubernetes от Red Hat / его бесплатная версия"],
                  ["oc", "консольный клиент OpenShift, умеет всё, что kubectl, и больше"],
                  ["Project", "namespace с правами и квотами"],
                  ["new-app", "развернуть приложение из образа: Deployment и Service"],
                  ["SCC", "правила безопасности подов, по умолчанию без root"],
                ],
                ex: [{ c: ["oc whoami", "oc projects", "oc get pods"], setup: (t) => EXT.osh.world(t), look: "Ты sasha, текущий проект portal-prod, в нём работает под портала." }],
              },
            ),
            q(
              "Чем проект (Project) OpenShift отличается от namespace Kubernetes?",
              "Это namespace, к которому добавлены права и квоты",
              ["Это отдельный кластер со своими серверами", "Это папка с YAML-файлами в git", "Это то же самое, что под"],
              "Под капотом проект — обычный namespace.",
              "Project — namespace плюс настройки доступа и квоты, создаётся командой oc new-project. Отдельным кластером он не является, а под — это работающий контейнер.",
            ),
            q(
              "Работают ли команды kubectl в OpenShift?",
              "Да, OpenShift — это Kubernetes, oc понимает те же команды",
              ["Нет, там совсем другой API", "Только kubectl версии 1.10", "Только через веб-консоль"],
              "Внутри OpenShift обычный Kubernetes.",
              "oc get pods, oc describe, oc logs, oc apply -f работают как в kubectl, и сам kubectl тоже подключается к кластеру. oc добавляет команды OpenShift: new-project, new-app, expose, login.",
            ),
            q(
              "Что создаёт oc new-app --name=portal --image=registry.reaktiv.ru/portal:1.4?",
              "Deployment с этим образом и Service для него",
              ["Только образ в реестре", "Новый проект portal", "Route с внешним адресом"],
              "new-app разворачивает приложение, но наружу его не открывает.",
              "new-app создаёт Deployment (запускает поды) и Service (внутренний адрес). Проект создают new-project, а внешний адрес — oc expose service/portal.",
            ),
            c("Покажи, под каким пользователем ты вошёл в OpenShift.", ["oc whoami"], "oc whoami выводит имя пользователя, под которым работает oc. С ключом --show-server — адрес кластера."),
            x({
              goal: "Нужен тестовый стенд портала. Создай в OpenShift проект portal-dev, разверни в нём приложение portal из образа registry.reaktiv.ru/portal:1.4 и проверь, что под работает.",
              setup: (t) => EXT.osh.world(t),
              check: (t) => !!t.oc && !!t.oc.projects["portal-dev"] && !!t.oc.projects["portal-dev"].apps.portal && /portal:1\.4/.test(t.oc.projects["portal-dev"].apps.portal.image) && saw(t, /Running/),
              hints: ["Сначала проект: oc new-project portal-dev. Он сразу станет текущим.", "Потом приложение: oc new-app --name=portal --image=" + IMG, "oc new-project portal-dev; oc new-app --name=portal --image=" + IMG + "; oc get pods"],
              sol: ["oc new-project portal-dev", "oc new-app --name=portal --image=" + IMG, "oc get pods"],
              bad: ["oc new-app --name=portal --image=" + IMG, "oc get pods"],
              why: ["new-project создаёт проект и переключает на него, поэтому new-app попадает куда нужно.", "Без нового проекта приложение легло бы в portal-prod, рядом с боевым.", "oc get pods показывает Running: под стартовал."],
            }),
            theory("Как ответить на собесе", [
              "«OpenShift — это Kubernetes от Red Hat: те же поды, Deployment и Service, плюс проекты с правами, Route для внешнего доступа, встроенные сборки и строгие SCC без root. Работаю через oc: login, project, new-app, get, logs, а YAML применяю так же, как в kubectl.»",
            ]),
          ],
        },
        {
          id: "osh-2",
          t: "Route и SCC: открыть приложение наружу",
          goal: "Понимать, почему обычный образ падает в OpenShift, и открывать приложение снаружи через Route.",
          steps: [
            theory(
              "SCC: контейнеры без root",
              [
                "В OpenShift по умолчанию действует SCC restricted: контейнер запускается от случайного пользователя, не от root. Многие образы из Docker Hub рассчитаны на root, например обычный nginx слушает порт 80. Порты ниже 1024 может открыть только root, поэтому такой под падает в CrashLoopBackOff с ошибкой Permission denied.",
                "Правильное решение — образ, который работает без root на порту выше 1024: nginxinc/nginx-unprivileged (порт 8080), образы Red Hat UBI. Обходной путь `oc adm policy add-scc-to-user anyuid` разрешает root, но ослабляет защиту, и на проде так обычно нельзя.",
                "Route открывает Service наружу: `oc expose service/web`. Роутер OpenShift (HAProxy) принимает запросы на имя вида web-portal-dev.apps.кластер и ведёт в сервис. Можно задать своё имя --hostname и включить TLS (edge, passthrough, reencrypt). В Kubernetes для этого Ingress.",
              ],
              {
                terms: [
                  ["restricted", "SCC по умолчанию: без root, случайный UID"],
                  ["anyuid", "SCC, разрешающая root. Обходной путь, небезопасно"],
                  ["Route", "внешний адрес приложения в OpenShift, аналог Ingress"],
                  ["oc expose", "создать Route для сервиса"],
                ],
                ex: [{ c: ["oc get pods", "oc logs deployment/web"], setup: (t) => EXT.osh.crash(t), look: "Под web в CrashLoopBackOff. В логе bind() to 0.0.0.0:80 failed (13: Permission denied): nginx хочет порт 80, а root ему не дали." }],
              },
            ),
            q(
              "Под с образом nginx в OpenShift падает: bind() to 0.0.0.0:80 failed (13: Permission denied). Почему?",
              "OpenShift запускает контейнер не от root, а порт 80 требует root",
              ["Порт 80 занят другим подом", "В образе nginx нет конфига", "У проекта кончилась квота"],
              "Порты ниже 1024 — привилегированные.",
              "SCC restricted запускает контейнер от случайного UID. Открыть порт ниже 1024 может только root, поэтому nginx падает. Занятый порт дал бы Address already in use, а квота — ошибку при создании пода.",
            ),
            q(
              "Как правильно починить такой под?",
              "Взять образ, который работает без root на порту 8080",
              ["Выдать проекту anyuid, чтобы всё работало от root", "Перезапускать под, пока не поднимется", "Удалить проект и создать заново"],
              "Нужно решение, которое не ослабляет безопасность.",
              "Образ без root (nginx-unprivileged, UBI) работает в restricted как есть. anyuid починит, но разрешит root всем подам по этой учётке. Перезапуски и пересоздание проекта причину не убирают.",
            ),
            q(
              "Что в OpenShift делает oc expose service/web?",
              "Создаёт Route: внешний адрес, который ведёт в сервис web",
              ["Открывает порт на всех узлах кластера", "Публикует образ web в Docker Hub", "Показывает логи сервиса"],
              "expose значит «выставить наружу».",
              "oc expose service/web создаёт Route. Роутер OpenShift принимает запросы на его имя и ведёт в сервис. Порт на узлах открывает NodePort, а логи — oc logs.",
            ),
            c("Покажи поды текущего проекта.", ["oc get pods", "oc get po"], "oc get pods — как kubectl get pods: имя, готовность, статус и число перезапусков."),
            x({
              goal: "В проекте portal-dev под web падает в CrashLoopBackOff. Найди причину в логах, почини без выдачи root (образ nginxinc/nginx-unprivileged:1.27) и открой web снаружи по адресу web.apps.okd.reaktiv.ru.",
              setup: (t) => EXT.osh.crash(t),
              check: (t) => { const p = t.oc && t.oc.projects["portal-dev"]; return !!p && /nginx-unprivileged/.test(p.apps.web.image) && !t.oc.anyuid && p.routes.web === "web.apps.okd.reaktiv.ru"; },
              hints: ["Посмотри oc get pods и oc logs deployment/web: там Permission denied на порт 80.", "Смени образ: oc set image deployment/web web=nginxinc/nginx-unprivileged:1.27, потом oc expose service/web --hostname=web.apps.okd.reaktiv.ru", "oc set image deployment/web web=nginxinc/nginx-unprivileged:1.27; oc expose service/web --hostname=web.apps.okd.reaktiv.ru; oc get route"],
              sol: ["oc logs deployment/web", "oc set image deployment/web web=nginxinc/nginx-unprivileged:1.27", "oc get pods", "oc expose service/web --hostname=web.apps.okd.reaktiv.ru", "oc get route"],
              bad: ["oc adm policy add-scc-to-user anyuid -z default", "oc expose service/web --hostname=web.apps.okd.reaktiv.ru"],
              why: ["Лог прямо говорит: порт 80 без root не открыть.", "Образ без root слушает 8080 и работает в обычной SCC restricted.", "anyuid тоже поднял бы под, но ценой безопасности. Route даёт внешний адрес."],
            }),
            theory("Как ответить на собесе", [
              "«В OpenShift контейнеры по умолчанию идут не от root, поэтому образ на порту 80 падает с Permission denied. Чиню образом без root, например nginx-unprivileged или UBI, anyuid стараюсь не выдавать. Наружу открываю через Route: oc expose service, при необходимости с TLS edge.»",
            ]),
          ],
        },
      ],
    },
  });
}
