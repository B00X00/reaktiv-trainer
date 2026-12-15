// Модуль «osh»: учебный oc (OpenShift / OKD): проекты, new-app, pods, logs, set image, expose, routes, SCC.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const APPS = "apps.okd.reaktiv.ru";
  EXT.stateInit.push((t) => {
    t.oc = null;
  });
  const sfx = (name) => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 99991; return (h.toString(36) + "7c8b5").slice(0, 9) + "-" + ("x2lqp" + h.toString(36)).slice(-5); };
  const unpriv = (img) => /unprivileged|ubi|registry\.reaktiv\.ru/.test(img);
  function app(name, image, port) {
    return { name, image, port: port || 8080, restarts: 0 };
  }
  EXT.osh = {
    APPS,
    world(t) {
      t.oc = { cur: "portal-prod", anyuid: false, projects: { "portal-prod": { apps: { portal: app("portal", "registry.reaktiv.ru/portal:1.3") }, routes: { portal: "portal." + APPS } } } };
      return t;
    },
    crash(t) {
      EXT.osh.world(t);
      t.oc.projects["portal-dev"] = { apps: { web: Object.assign(app("web", "nginx:1.27", 80), { restarts: 7 }) }, routes: {} };
      t.oc.cur = "portal-dev";
      return t;
    },
    proj: (t) => (t.oc && t.oc.projects[t.oc.cur]) || null,
  };
  const running = (t, a) => unpriv(a.image) || t.oc.anyuid;
  const podName = (a) => a.name + "-" + sfx(a.name + a.image);
  EXT.cmds.oc = (t, args) => {
    if (!t.oc) return A().fail([er("error: You must be logged in to the server (Unauthorized)", "На этом сервере oc не настроен. Задания про OpenShift идут в своих уроках.")]);
    const [a, b, ...rest] = args;
    const P = EXT.osh.proj(t);
    const val = (k) => { const x = args.find((v) => v.startsWith(k + "=")); if (x) return x.slice(k.length + 1); const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
    if (a === "whoami") return A().ok(args.includes("--show-server") ? [o("https://api.okd.reaktiv.ru:6443", "Адрес API кластера.")] : [o("sasha", "Ты вошёл в OpenShift как sasha. Вход был через oc login --token=... --server=https://api.okd.reaktiv.ru:6443.")]);
    if (a === "login") return A().ok([o("Logged into \"https://api.okd.reaktiv.ru:6443\" as \"sasha\" using the token provided.", "Вход выполнен. Токен берут в веб-консоли: Copy login command.")]);
    if (a === "projects") return A().ok([o("You have access to the following projects and can switch between them with 'oc project <projectname>':", "Проекты, к которым у тебя есть доступ."), ...Object.keys(t.oc.projects).map((p) => o((p === t.oc.cur ? "  * " : "    ") + p, p === t.oc.cur ? "Текущий проект, звёздочка." : "Проект = namespace Kubernetes плюс права и квоты."))]);
    if (a === "project") {
      if (!b) return A().ok([o('Using project "' + t.oc.cur + '" on server "https://api.okd.reaktiv.ru:6443".', "Текущий проект.")]);
      if (!t.oc.projects[b]) return A().fail([er('error: A project named "' + b + '" does not exist on "https://api.okd.reaktiv.ru:6443".', "Такого проекта нет. Создать: oc new-project " + b)]);
      t.oc.cur = b;
      return A().ok([o('Now using project "' + b + '" on server "https://api.okd.reaktiv.ru:6443".', "Дальше все команды oc работают в проекте " + b + ".")]);
    }
    if (a === "new-project") {
      if (!b || !/^[a-z0-9-]+$/.test(b)) return A().fail([er("error: must have exactly one argument", "oc new-project ИМЯ, имя маленькими буквами через дефис.")]);
      if (t.oc.projects[b]) return A().fail([er('Error from server (AlreadyExists): project.project.openshift.io "' + b + '" already exists', "Такой проект уже есть.")]);
      t.oc.projects[b] = { apps: {}, routes: {} };
      t.oc.cur = b;
      return A().ok([o('Now using project "' + b + '" on server "https://api.okd.reaktiv.ru:6443".', "Проект создан и сразу стал текущим. В Kubernetes это был бы namespace."), o("You can add applications to this project with the 'new-app' command.", "Подсказка самого oc: приложение добавляют через new-app.")]);
    }
    if (!P) return A().fail([er("error: no project selected", "Выбери проект: oc project ИМЯ")]);
    if (a === "status") {
      const L = [o("In project " + t.oc.cur + " on server https://api.okd.reaktiv.ru:6443", "Сводка по проекту.")];
      for (const ap of Object.values(P.apps)) L.push(o((P.routes[ap.name] ? "http://" + P.routes[ap.name] + " to pod port " + ap.port : "svc/" + ap.name + " - port " + ap.port) + "  deployment/" + ap.name + " deploys " + ap.image, running(t, ap) ? "Приложение работает." : "Под приложения падает, смотри oc logs.", running(t, ap) ? "" : "err"));
      return A().ok(L);
    }
    if (a === "get") {
      const k = b || "";
      if (/^(pods?|po)$/.test(k)) {
        const L = [o("NAME                     READY   STATUS             RESTARTS   AGE", "Поды проекта " + t.oc.cur + ".")];
        for (const ap of Object.values(P.apps)) {
          const ok = running(t, ap);
          L.push(o(podName(ap).padEnd(24) + " " + (ok ? "1/1     Running           " : "0/1     CrashLoopBackOff  ") + String(ok ? 0 : ap.restarts).padStart(4) + "       3m", ok ? "Под работает." : "Контейнер запускается и сразу падает, OpenShift перезапускает его снова. Причина в oc logs.", ok ? "" : "err"));
        }
        if (L.length === 1) return A().ok([o("No resources found in " + t.oc.cur + " namespace.", "Подов нет. Приложение создают через oc new-app.")]);
        return A().ok(L);
      }
      if (/^(svc|services?)$/.test(k)) {
        const L = [o("NAME     TYPE        CLUSTER-IP      PORT(S)    AGE", "Сервисы: внутренний адрес и порт приложения.")];
        for (const ap of Object.values(P.apps)) L.push(o(ap.name.padEnd(8) + " ClusterIP   172.30.41.17    " + (ap.port + "/TCP").padEnd(10) + " 3m", "Сервис " + ap.name + " ведёт на порт " + ap.port + " подов. Снаружи его не видно, для этого Route."));
        return A().ok(L.length > 1 ? L : [o("No resources found in " + t.oc.cur + " namespace.", "Сервисов нет.")]);
      }
      if (/^routes?$/.test(k)) {
        const names = Object.keys(P.routes).filter((n) => !rest[0] || rest[0] === n);
        if (!names.length) return A().ok([o("No resources found in " + t.oc.cur + " namespace.", "Маршрутов нет: снаружи приложение недоступно. Создать: oc expose service/ИМЯ")]);
        return A().ok([o("NAME     HOST/PORT                       PATH   SERVICES   PORT   TERMINATION", "Route — адрес, по которому приложение открывается снаружи через роутер OpenShift."), ...names.map((n) => o(n.padEnd(8) + " " + P.routes[n].padEnd(31) + "        " + n.padEnd(10) + " " + (P.apps[n] ? P.apps[n].port : 8080) + "-tcp", "По адресу http://" + P.routes[n] + " откроется сервис " + n + "."))]);
      }
      if (/^(deploy|deployments?)$/.test(k)) {
        const L = [o("NAME     READY   UP-TO-DATE   AVAILABLE   AGE", "Deployment — описание приложения: образ, число копий.")];
        for (const ap of Object.values(P.apps)) L.push(o(ap.name.padEnd(8) + " " + (running(t, ap) ? "1/1" : "0/1") + "     1            " + (running(t, ap) ? "1" : "0") + "           3m", running(t, ap) ? "Готово." : "Под не готов.", running(t, ap) ? "" : "err"));
        return A().ok(L);
      }
      return A().fail([er('error: the server doesn\'t have a resource type "' + k + '"', "В тренажёре: oc get pods, svc, routes, deployment.")]);
    }
    if (a === "new-app") {
      const image = val("--image") || (b && !b.startsWith("-") ? b : null);
      const name = val("--name") || (image ? image.split("/").pop().split(":")[0] : null);
      if (!image) return A().fail([er("error: you must specify one or more images, image streams, templates, or source code locations", "Укажи образ: oc new-app --name=portal --image=registry.reaktiv.ru/portal:1.4")]);
      if (P.apps[name]) return A().fail([er('error: deployments.apps "' + name + '" already exists', "Приложение с таким именем уже есть.")]);
      P.apps[name] = app(name, image, unpriv(image) ? 8080 : 80);
      return A().ok([o('--> Found container image for "' + image + '"', "oc нашёл образ в реестре."), o('    deployment.apps "' + name + '" created', "Создан Deployment: он запускает под с образом."), o('    service "' + name + '" created', "Создан Service: внутренний адрес приложения."), o("--> Success", "Готово. Снаружи приложение пока недоступно: нужен oc expose service/" + name + ".")]);
    }
    if (a === "logs") {
      const n = String(b || "").replace(/^(deploy(ment)?|pod|dc)\//, "").replace(/-[a-z0-9]{9}-[a-z0-9]{5}$/, "");
      const ap = P.apps[n];
      if (!ap) return A().fail([er('Error from server (NotFound): pods "' + (b || "") + '" not found', "Имя пода смотри в oc get pods, или пиши deployment/ИМЯ.")]);
      if (running(t, ap)) return A().ok([o("2026/12/15 10:12:01 [notice] 1#1: start worker processes", "Приложение стартовало без ошибок.")]);
      return A().fail([o('nginx: [warn] the "user" directive makes sense only if the master process runs with super-user privileges', "OpenShift запускает контейнер не от root, а от случайного UID. Это правило SCC restricted."), er("nginx: [emerg] bind() to 0.0.0.0:80 failed (13: Permission denied)", "Порт 80 — привилегированный, слушать его может только root. Обычный nginx в OpenShift падает. Нужен образ, который работает без root на порту 8080, например nginxinc/nginx-unprivileged.")]);
    }
    if (a === "set" && b === "image") {
      const tgt = String(rest[0] || "").replace(/^(deploy(ment)?)\//, "");
      const ap = P.apps[tgt];
      const kv = rest[1] || "";
      if (!ap || !/=/.test(kv)) return A().fail([er("error: you must specify a resource and container=image", "oc set image deployment/web web=ОБРАЗ")]);
      ap.image = kv.split("=")[1];
      ap.port = unpriv(ap.image) ? 8080 : 80;
      ap.restarts = 0;
      return A().ok([o("deployment.apps/" + tgt + " image updated", "Deployment перезапустит поды с новым образом. Проверь oc get pods.")]);
    }
    if (a === "expose") {
      const tgt = String(b || "").replace(/^(svc|service)\//, "");
      const ap = P.apps[tgt];
      if (!/^(svc|service)\//.test(b || "") || !ap) return A().fail([er('Error from server (NotFound): services "' + tgt + '" not found', "Наружу открывают сервис: oc expose service/ИМЯ. Список: oc get svc")]);
      if (P.routes[tgt]) return A().fail([er('Error from server (AlreadyExists): routes.route.openshift.io "' + tgt + '" already exists', "Маршрут уже есть: oc get route")]);
      P.routes[tgt] = val("--hostname") || tgt + "-" + t.oc.cur + "." + APPS;
      return A().ok([o("route.route.openshift.io/" + tgt + " exposed", "Создан Route: роутер OpenShift (HAProxy) принимает запросы на " + P.routes[tgt] + " и ведёт их в сервис " + tgt + ".")]);
    }
    if (a === "adm" && b === "policy" && rest[0] === "add-scc-to-user" && rest[1] === "anyuid") {
      t.oc.anyuid = true;
      return A().ok([o('clusterrole.rbac.authorization.k8s.io/system:openshift:scc:anyuid added: "default"', "Работает, но так подам проекта разрешили запуск от root. Это ослабляет защиту, и на проде так обычно нельзя. Правильнее образ без root.", "err")]);
    }
    return A().fail([er('error: unknown command "' + args.join(" ") + '" for "oc"', "В тренажёре: whoami, projects, project, new-project, new-app, get, logs, set image, expose, status.")]);
  };
}
