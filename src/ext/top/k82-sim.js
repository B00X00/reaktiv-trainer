// kubectl для модуля k82. Без флага t.flags.k82.kind команды get/describe/logs
// уходят в исходный обработчик — уроки k8 не меняются.
// Свои ветки: -o wide, endpoints, describe service, set env --list, delete pod,
// а при активном сценарии — Pending / не Ready / CrashLoop (OOM).
EXT.overrides.kubectl = (orig) => (t, args, io) => {
  const { out, err, ok, fail, opt, node } = EXT.api;

  const kind = () => (t.flags && t.flags.k82 && t.flags.k82.kind) || "";

  function normRes(s) {
    if (!s) return "";
    if (/^(po|pod|pods)$/.test(s)) return "pods";
    if (/^(deploy|deployment|deployments)$/.test(s)) return "deploy";
    if (/^(svc|service|services)$/.test(s)) return "svc";
    if (/^(ep|endpoint|endpoints)$/.test(s)) return "endpoints";
    return s;
  }

  function positionals(list) {
    const pos = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a === "-o" || a === "-n" || a === "-l" || a === "-c" || a === "-f" || a === "--replicas" || a === "--output") {
        i++;
        continue;
      }
      if (a.startsWith("-")) continue;
      pos.push(a);
    }
    return pos;
  }

  function resource() {
    return normRes(positionals(args)[1]);
  }

  function wide() {
    return opt(args, "-o", "--output") === "wide";
  }

  function baseStatus() {
    const good = t.k8.good.includes(t.k8.img);
    const badDb = t.k8.env.DB_HOST !== "postgres";
    if (!good) return "ImagePullBackOff";
    if (badDb) return "CrashLoopBackOff";
    return "Running";
  }

  function podNames() {
    const img = t.k8.img || "";
    const hash = img.endsWith("2.4") ? "6c8d7f" : img.endsWith("2.5") ? "7d9f8c" : "5b4a3e";
    const suf = ["2xkqp", "9tlmw", "r4hzn", "p8vbc", "k2jfd"];
    const n = t.k8.rep | 0;
    const names = [];
    for (let i = 0; i < n; i++) names.push("api-" + hash + "b5-" + suf[i % 5]);
    return names;
  }

  function podIPs() {
    return podNames().map((_, i) => "10.244.1." + (12 + i));
  }

  function view() {
    const base = baseStatus();
    const k = kind();
    if (base === "ImagePullBackOff") return { status: "ImagePullBackOff", ready: "0/1", restarts: 0, ok: false, why: "pull" };
    if (base === "CrashLoopBackOff") return { status: "CrashLoopBackOff", ready: "0/1", restarts: 7, ok: false, why: "env" };
    if (k === "pending") return { status: "Pending", ready: "0/1", restarts: 0, ok: false, why: "pending" };
    if (k === "crash") return { status: "CrashLoopBackOff", ready: "0/1", restarts: 5, ok: false, why: "crash" };
    if (k === "notready") return { status: "Running", ready: "0/1", restarts: 0, ok: false, why: "notready" };
    return { status: "Running", ready: "1/1", restarts: 0, ok: true, why: "ok" };
  }

  function readyIPs() {
    const v = view();
    if (!v.ok || !(t.k8.rep | 0)) return [];
    return podIPs();
  }

  function explainRow(name, v, ip) {
    if (v.why === "pending")
      return "Под " + name + " ещё не на узле: планировщик не нашёл место под его requests. IP нет, смотри describe, блок Events.";
    if (v.why === "notready")
      return "Процесс в " + name + " запущен (Running), но READY 0/1: readiness-проба не прошла, Service трафик сюда не шлёт. IP " + ip + ".";
    if (v.why === "crash")
      return "Под " + name + " падает и стартует снова (CrashLoopBackOff), перезапусков: " + v.restarts + ". Причина: kubectl describe и kubectl logs --previous.";
    if (v.why === "pull")
      return "Образ для " + name + " не скачался (ImagePullBackOff). В Events будет Failed to pull image.";
    if (v.why === "env")
      return "Под " + name + " падает сразу после старта. Лог: kubectl logs " + name + ".";
    return "Под " + name + " работает, готов принимать трафик. Его IP " + (ip || "в колонке IP") + " пропадёт, когда под пересоздадут.";
  }

  function renderPods(isWide) {
    const v = view();
    const names = podNames();
    const ips = podIPs();
    const head = isWide
      ? "NAME                     READY   STATUS             RESTARTS   AGE   IP            NODE"
      : "NAME                     READY   STATUS             RESTARTS   AGE";
    const headExplain = isWide
      ? "Имя пода, READY (готово/всего контейнеров), статус, перезапуски, возраст, IP пода и узел. IP пода — не адрес Service."
      : "Имя пода, READY, статус, число перезапусков и возраст. READY 0/1 при Running значит: процесс есть, трафика нет.";
    const lines = [out(head, headExplain)];
    names.forEach((name, i) => {
      const ip = v.why === "pending" ? "<none>" : ips[i];
      const nodeName = v.why === "pending" ? "<none>" : "k8s-2";
      let row =
        name.padEnd(24) +
        " " +
        v.ready +
        "     " +
        v.status.padEnd(18) +
        " " +
        String(v.restarts).padEnd(10) +
        " 12m";
      if (isWide) row += "   " + String(ip).padEnd(13) + " " + nodeName;
      const cls = v.ok ? undefined : v.why === "notready" ? "warn" : "err";
      lines.push(out(row, explainRow(name, v, ip), cls));
    });
    return ok(lines);
  }

  function renderDeploy() {
    const v = view();
    const readyN = v.ok ? t.k8.rep : 0;
    const cls = v.ok ? undefined : "err";
    let why =
      "Deployment api: готово " + readyN + " из " + t.k8.rep + " запрошенных копий. AVAILABLE — сколько реально принимает трафик.";
    if (v.why === "notready") why = "Копии запущены, но ни одна не Ready: Service не получит их в Endpoints.";
    if (v.why === "pending") why = "Поды созданы по счётчику, но не встали на узлы: AVAILABLE 0. Причина в describe, не в числе реплик.";
    if (v.why === "crash") why = "Поды есть, но падают. AVAILABLE 0, пока контейнер не станет Ready.";
    return ok([
      out("NAME   READY   UP-TO-DATE   AVAILABLE   AGE", "Имя, готово/нужно, сколько подов уже с новым шаблоном, сколько доступно, возраст."),
      out(
        "api    " + readyN + "/" + t.k8.rep + "     " + t.k8.rep + "            " + readyN + "           9d",
        why,
        cls,
      ),
    ]);
  }

  function renderEndpoints() {
    const ips = readyIPs();
    const text = ips.length ? ips.map((ip) => ip + ":3000").join(",") : "<none>";
    const explain = ips.length
      ? "Сюда Service api отправит запрос: IP готовых подов и порт контейнера 3000 (не порт сервиса 80)."
      : "Пусто: нет ни одного Ready-пода. ClusterIP при этом может существовать, трафик слать некуда.";
    return ok([
      out("NAME   ENDPOINTS                          AGE", "Имя Service и список готовых адресов подов."),
      out("api    " + text.padEnd(34) + " 9d", explain, ips.length ? "ok" : "warn"),
    ]);
  }

  function describeSvc() {
    const ips = readyIPs();
    const ep = ips.length ? ips.map((ip) => ip + ":3000").join(",") : "<none>";
    return ok([
      out("Name:              api", "Имя Service. В том же namespace к нему ходят по короткому имени api."),
      out("Namespace:         default", "Пространство имён. Полное DNS-имя: api.default.svc.cluster.local."),
      out("Type:              ClusterIP", "Адрес только внутри кластера. С интернета на него напрямую не зайти."),
      out("IP:                10.96.12.40", "ClusterIP. Его держит Service, пока объект не удалят. Это не IP пода."),
      out("Port:              http  80/TCP", "Порт сервиса. Клиент внутри кластера открывает api:80."),
      out("TargetPort:        3000/TCP", "Порт контейнера portal-api. kube-proxy сам переписывает 80 в 3000."),
      out("Selector:          app=api", "В сервис попадают поды с меткой app=api. Чужая метка — пустые Endpoints."),
      out(
        "Endpoints:         " + ep,
        ips.length
          ? "Готовые поды. Пока под не Ready, его IP сюда не попадает."
          : "Никого нет: поды не Ready, их ноль, или selector не совпал с метками.",
        ips.length ? "ok" : "warn",
      ),
    ]);
  }

  function describeScenario() {
    const v = view();
    const names = podNames();
    const name = names[0] || "api-7d9f8cb5-2xkqp";
    const lines = [
      out("Name:             " + name, "Имя пода. После пересоздания суффикс другой, зашивать его в конфиг нельзя."),
      out("Namespace:        default", "Тот же namespace, что у Service api."),
      out("Node:             " + (v.why === "pending" ? "<none>" : "k8s-2"), v.why === "pending" ? "Под ещё ни на одном узле не стоит." : "Узел, где под сейчас запущен."),
      out("IP:               " + (v.why === "pending" ? "<none>" : "10.244.1.12"), v.why === "pending" ? "IP появится только после назначения на узел." : "Текущий IP пода. После удаления пода адрес будет другим."),
      out("Image:            " + t.k8.img, "Образ контейнера api."),
    ];
    if (v.why === "pending") {
      lines.push(
        out("Status:           Pending", "Под записан в API, но контейнер не запущен: его некуда поставить.", "err"),
        out("Requests:", "Сколько ресурсов под просит у планировщика. Это не лимит и не фактическое потребление."),
        out("  cpu:            2", "Два целых ядра на одну копию. Свободных двух ядер на узлах нет.", "warn"),
        out("  memory:         128Mi", "Запрос памяти. В этом сбое упирается CPU, не память."),
        out("Events:", "События. У Pending причина почти всегда здесь, в логах контейнера её нет."),
        out(
          "  Warning  FailedScheduling  default-scheduler  0/2 nodes are available: 2 Insufficient cpu.",
          "Планировщик (не kubelet) отказал: на обоих узлах не хватает свободного CPU под request.",
          "err",
        ),
      );
      return ok(lines);
    }
    if (v.why === "notready") {
      lines.push(
        out("Status:           Running", "Контейнер запущен. Running само по себе не значит, что сервис шлёт сюда клиентов."),
        out("Ready:            False", "Условие Ready ложно: под не попадёт в Endpoints.", "warn"),
        out("Restart Count:    0", "Liveness его не убивает: процесс жив, падений нет."),
        out("Readiness:        http-get http://:3000/healthz delay=0s period=10s #failure=3", "Проба готовности бьёт в /healthz. Пока она не успешна, трафика нет."),
        out("Liveness:         http-get http://:3000/health delay=15s period=20s #failure=3", "Проба жизни бьёт в /health и проходит. Поэтому под не в CrashLoop."),
        out("Conditions:", "Сводка для Service: смотрит на Ready."),
        out("  Ready           False", "Service api исключает этот под из Endpoints.", "warn"),
        out("Events:", "Последние события kubelet."),
        out("  Warning  Unhealthy  kubelet  Readiness probe failed: HTTP probe failed with statuscode: 404", "Пути /healthz в портале нет, ответ 404. Проба готовности красная.", "err"),
      );
      return ok(lines);
    }
    if (v.why === "crash") {
      lines.push(
        out("Status:           Running", "В таблице get pods статус будет CrashLoopBackOff: контейнер успевает стартовать и умирает."),
        out("Restart Count:    5", "kubelet уже перезапускал контейнер пять раз. Пауза между попытками растёт."),
        out("Limits:", "Потолок ресурсов. Выше лимита памяти процесс убивает ядро узла."),
        out("  memory:         64Mi", "64 МиБ на Node-процесс портала мало: куча упирается в потолок.", "warn"),
        out("State:            Waiting", "Сейчас контейнер ждёт следующий старт."),
        out("  Reason:         CrashLoopBackOff", "Серия быстрых падений. Имя статуса, а не сама причина.", "err"),
        out("Last State:       Terminated", "Прошлый запуск уже закончился. Его причина — в строках ниже и в logs --previous."),
        out("  Reason:         OOMKilled", "Процесс убили, потому что он превысил memory limit. Это не ошибка образа.", "err"),
        out("  Exit Code:      137", "137 = 128+9: сигнал SIGKILL. Так выглядит OOM, код 1 был бы ошибкой самого приложения.", "err"),
        out("Events:", "Лента kubelet. Back-off — следствие, OOMKilled выше — причина."),
        out("  Normal   Started  kubelet  Started container api", "Контейнер успел запуститься."),
        out("  Warning  BackOff  kubelet  Back-off restarting failed container api", "Следующий рестарт будет позже. Удаление пода причину не убирает.", "err"),
      );
      return ok(lines);
    }
    return orig(t, args, io);
  }

  function logsScenario() {
    const v = view();
    const prev = args.includes("--previous") || args.includes("-p");
    const name = podNames()[0] || "api";
    if (v.why === "pending") {
      return fail([
        err(
          'Error from server (BadRequest): container "api" in pod "' + name + '" is waiting to start: ContainerCreating',
          "Контейнер не запущен, лога нет. Почему Pending — в kubectl describe pod, блок Events.",
        ),
      ]);
    }
    if (v.why === "crash") {
      if (prev) {
        return ok([
          out(
            "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory",
            "Прошлый контейнер (--previous): Node исчерпал кучу и был убит по лимиту памяти.",
            "err",
          ),
          out("AbortError: heap out of memory", "Та же причина короче. Лечится лимитом memory в манифесте, не откатом образа.", "err"),
        ]);
      }
      return ok([
        out(
          "Server listening on :3000",
          "Это новый короткий запуск, он ещё не напечатал падение. Ошибка прошлого контейнера: kubectl logs --previous.",
        ),
      ]);
    }
    if (v.why === "notready") {
      return ok([
        out("Server listening on :3000", "Процесс портала жив, поэтому STATUS Running."),
        out("GET /health 200", "Маршрут /health есть. Liveness смотрит сюда и под не перезапускает.", "ok"),
        out("GET /healthz 404", "Маршрута /healthz нет. Readiness получает 404, под остаётся не Ready.", "err"),
      ]);
    }
    return orig(t, args, io);
  }

  function clearIfFixed(text) {
    const k = t.flags && t.flags.k82;
    if (!k || !k.kind) return;
    if (k.kind === "notready" && !/\/healthz/.test(text) && /path:\s*\/health\b/.test(text)) k.kind = "";
    if (k.kind === "pending" && /cpu:\s*"100m"/.test(text) && !/cpu:\s*"2"/.test(text)) k.kind = "";
    if (k.kind === "crash" && /memory:\s*"256Mi"/.test(text) && !/memory:\s*"64Mi"/.test(text)) k.kind = "";
  }

  if (args[0] === "set" && args[1] === "env" && args.includes("--list")) {
    const keys = Object.keys(t.k8.env);
    if (!keys.length) return ok([out("# no env", "У deployment api нет переменных окружения.")]);
    return ok(
      keys.map((key) => {
        const val = t.k8.env[key];
        let explain = "Переменная " + key + " контейнера api. Значение: " + val + ".";
        if (key === "DB_HOST") explain = "Хост базы. postgres — имя Service, не IP пода. Так и надо.";
        if (key === "API_URL" && /10\.244\./.test(val))
          explain = "Адрес API зашит как IP пода. Под пересоздадут — адрес протухнет. Нужно имя Service.";
        if (key === "API_URL" && /^http:\/\/api:80$/.test(val))
          explain = "Имя Service api и его порт 80. Pod IP здесь больше не используется.";
        return out(key + "=" + val, explain, key === "API_URL" && /10\.244\./.test(val) ? "warn" : undefined);
      }),
    );
  }

  if (args[0] === "delete" && /^(po|pod|pods)$/.test(args[1] || "")) {
    const name = positionals(args)[2];
    if (!name)
      return fail([err("error: resource name may not be empty", "Укажи имя: kubectl delete pod имя-из-get-pods")]);
    const names = podNames();
    if (!names.includes(name))
      return fail([
        err(
          'Error from server (NotFound): pods "' + name + '" not found',
          "Такого пода нет. Список имён: kubectl get pods.",
        ),
      ]);
    t.flags.podDeleted = (t.flags.podDeleted || 0) + 1;
    return ok([
      out(
        'pod "' + name + '" deleted',
        "Под удалён. spec.replicas не изменился: Deployment создаст новый под с тем же шаблоном.",
        "ok",
      ),
    ]);
  }

  if (args[0] === "apply") {
    const res = orig(t, args, io);
    if (!res || res.code) return res;
    const file = opt(args, "-f");
    const nd = file ? node(t, file) : null;
    if (nd && !nd.d && typeof nd.c === "string") clearIfFixed(nd.c);
    return res;
  }

  if (args[0] === "describe" && resource() === "svc") return describeSvc();

  if (args[0] === "get" && resource() === "endpoints") return renderEndpoints();

  if (args[0] === "get" && resource() === "pods" && (wide() || kind())) return renderPods(wide());

  if (args[0] === "get" && resource() === "deploy" && kind()) return renderDeploy();

  if (args[0] === "describe" && kind() && (resource() === "pods" || String(args[1] || "").startsWith("api-")))
    return describeScenario();

  if (args[0] === "logs" && kind()) return logsScenario();

  return orig(t, args, io);
};
