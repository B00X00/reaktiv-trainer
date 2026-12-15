// Экзамены модулей: после каждого модуля практическая задача без плана, только ситуация.
// Начинается с входа на сервер по ssh, задачи берутся из практики модуля, подсказки снижают оценку
// и отправляют эти задачи в «Повторить». Следующий модуль открывается после экзамена (так работают инциденты модуля).
// Пары задач подобраны скриптом /workspace/reaktiv-audit/analyze/pick-exams.mjs: вместе решаются эталонами, по отдельности нет.
{
  const PICKS = {"lx1":["lx1-2:8","lx1-3:6"],"lx2":["lx2-2:9","lx2-3:8"],"lx3":["lx3-2:6","lx3-3:7"],"lx4":["lx4-2:10","lx4-3:7"],"lx5":["lx5-2:10","lx5-5:10"],"lx6":["lx6-4:11","lx6-5:11"],"sh":["sh-4:9","sh-5:10"],"os":["os-3:9","os-4:11"],"st":["st-1:5"],"nt":["nt-2:7","nt-3:7"],"net2":["net2-3:7","net2-5:11"],"sec":["sec-4:10","sec-5:10"],"hd":["hd-1:5"],"rh":["rh-2:6","rh-3:6"],"net3":["net3-3:6","net3-4:6"],"win":["win-4:6","win-5:6"],"dk":["dk-1:9","dk-3:8"],"dk2":["dk2-4:9","dk2-5:9"],"ng":["ng-2:10","ng-3:10"],"ng2":["ng2-3:10","ng2-4:10"],"ap":["ap-2:10","ap-3:10"],"pg":["pg-2:10","pg-3:10"],"pg2":["pg2-3:10","pg2-4:10"],"pg3":["pg3-2:6","pg3-3:5"],"my":["my-1:5","my-2:5"],"ci":["ci-2:10","ci-3:10"],"gl":["gl-5:9"],"jk":["jk-1:6","jk-4:6"],"ga":["ga-3:5"],"dep":["dep-1:5"],"app":["app-1:5"],"gt":["gt-1:5"],"an":["an-1:11","an-3:11"],"an2":["an2-2:11","an2-5:11"],"an3":["an3-2:5"],"mn":["mn-2:11","mn-3:11"],"elk":["elk-2:5","elk-3:5"],"kf":["kf-2:9","kf-4:11"],"k8":["k8-2:11","k8-3:11"],"k82":["k82-2:10","k82-5:9"],"osh":["osh-1:5","osh-2:5"],"biz":["biz-1:8","biz-4:8"],"iv":["iv-4:8","iv-5:8"]};
  const SIT = {"lx1":"Первый день дежурства. Коллега просит проверить, какие сайты включены в Nginx на web01, и записать задачу на вечер, не потеряв прежние записи.","lx2":"Коллега жалуется, что не может прочитать и поправить файлы проекта. Разберись с файлами и правами.","lx3":"Пользователи жалуются, что сайт тормозит и иногда не открывается. Проверь процессы и службы.","lx4":"Мониторинг пишет, что на сервере кончается место и что-то не так с пакетами. Разберись.","lx5":"На сервере копятся старые выгрузки и занимают место, а релиз новой статики портала нужно выложить поверх старой.","lx6":"После ночных работ на сервере что-то не стартует и подозрительно расходуются ресурсы.","sh":"Рутина отнимает время: автоматизируй её скриптом.","os":"Сервер на российской ОС ведёт себя не так, как Ubuntu. Наведи порядок с пакетами и защитой.","st":"База упирается в место на диске, а останавливать её нельзя.","nt":"Пользователи пишут: «сайт не открывается». Найди, где рвётся сеть.","net2":"Пользователи пишут: «сайт по имени не открывается». Проверь DNS и код ответа сайта, определи, где поломка.","sec":"Служба безопасности прислала замечания по серверу. Закрой их.","hd":"Аудит безопасности: сервер слишком открыт для входа снаружи.","rh":"Новый сервер на РЕД ОС: сервисы не видны снаружи, а приложение просит настроек ядра.","net3":"В офисе проблемы с сетью: VPN и выход в интернет у части сети не работают.","win":"Бухгалтерия пишет: не пускает в домен и нет доступа к общей папке.","dk":"Нужно поднять веб-сервер в Docker, а контейнер api после изменения настроек постоянно перезапускается.","dk2":"Контейнеры теряют данные и образы собираются неправильно. Исправь.","ng":"Надо поднять сайт за Nginx, а он отвечает ошибкой.","ng2":"Пользователи видят 502 и 504 у сайта за Nginx-прокси.","ap":"На сервере рядом с Nginx живёт Apache, и что-то перестало открываться.","pg":"Нужно срочно проверить базу и сделать бэкап перед работами.","pg2":"Ночной бэкап базы с db01 получился пустым, а портал перестал писать заявки.","pg3":"Деплой завис на базе, сайт не отвечает.","my":"Магазин на MySQL: перед обновлением нужен бэкап, а реплика встала.","ci":"Пайплайн упал, релиз стоит. Почини.","gl":"В GitLab CI падает сборка ветки, команда ждёт.","gt":"Нужно влить ветку коллеги, а Git сообщает о конфликте.","jk":"Сборка в Jenkins не проходит, а релиз сегодня.","ga":"Workflow в GitHub Actions выкатывает непроверенный код.","dep":"Сегодня релиз новой версии портала, сайт не должен упасть ни на минуту.","app":"Приложение не запускается после переезда, разработчиков нет на связи.","an":"Нужно раскатить настройку на серверы через Ansible.","an2":"Плейбук работает нестабильно и при повторном запуске что-то ломает.","an3":"Роль Ansible нужно настроить под группу серверов без правки самой роли.","mn":"Мониторинг молчит, хотя сервер явно в беде. Почини наблюдение и алерты.","elk":"Логи перестали появляться в Kibana, а диск сервера логов заполняется.","kf":"Заказы застряли в очереди Kafka, клиенты ждут.","k8":"Приложение в Kubernetes не поднимается.","k82":"Сервис в Kubernetes недоступен пользователям.","osh":"Нужно развернуть стенд в OpenShift и открыть его наружу.","biz":"Алерт: портал заявок не отвечает, сервис в failed. Нужна причина из журнала, потом разбор, почему запись не прошла.","iv":"Тестовое задание на собеседовании: реши его в терминале."};
  const LOGIN = ["ssh sasha@web01", "ssh web01", "ssh sasha@10.20.1.15", "ssh 10.20.1.15"];
  const loggedIn = (t) => !!(t.flags && t.flags.mxIn);
  EXT.mx = EXT.mx || {};
  EXT.mx.loggedIn = loggedIn;
  EXT.mx.localBlock = (t, s) => EXT.api.fail([
    EXT.api.err("Ты сейчас на своём ноутбуке, сначала зайди на сервер: ssh sasha@web01", "Команда «" + s[0] + "» выполняется на сервере. Сначала вход по ssh, потом работа."),
  ]);
  const HOSTS = /^(web01|10\.20\.1\.15|redos01|gw01|db01)(\.[a-z0-9.-]+)?$/i;
  EXT.chainOverride("ssh", (prev) => (t, args, io) => {
    if (!t.flags || !t.flags.mx) return prev(t, args, io);
    if (t.flags.mxIn) return EXT.api.ok([EXT.api.out("Ты уже на сервере " + t.host + ".", "Вход уже выполнен, работай дальше.")]);
    let user = "", tgt = "", skip = false;
    const pos = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (skip) { skip = false; continue; }
      if (a === "-l") { user = args[i + 1] || ""; skip = true; continue; }
      if (/^-[piJoFbDcELmQRwW]$/.test(a)) { skip = true; continue; }
      if (a.startsWith("-")) continue;
      pos.push(a);
    }
    tgt = pos[0] || "";
    if (tgt.includes("@")) { const [u, h] = tgt.split("@"); user = user || u; tgt = h; }
    tgt = tgt.replace(/:\d+$/, "");
    if (!HOSTS.test(tgt)) return EXT.api.fail([EXT.api.err("ssh: Could not resolve hostname " + (tgt || "(пусто)") + ": Name or service not known", "Сервер называется web01 (10.20.1.15), учётка sasha.")]);
    if (user && !/^(sasha|root|admin|ubuntu)$/.test(user)) return EXT.api.fail([EXT.api.err(user + "@" + tgt + ": Permission denied (publickey,password).", "Твоя учётка на сервере: sasha.")]);
    t.flags.mxIn = true;
    t.host = t.flags.mxHost || "web01";
    return EXT.api.ok([
      EXT.api.out("Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)", "Ты зашёл на сервер. Дальше команды выполняются уже на нём."),
      EXT.api.out("Last login: Tue Dec 15 08:58:12 2026 from 10.20.0.50", "Последний вход: время и адрес, с которого заходили."),
    ]);
  });
  const exams = {};
  for (const mid of Object.keys(PICKS)) {
    if (!PICKS[mid]) continue;
    const inc = { id: "mx-" + mid, mod: mid, t: "Экзамен модуля", lvl: "free", exam1: true, src: PICKS[mid].slice(), ticket: [], plan: [], hints: [], sol: [], bad: [], cause: "", pro: [], setup: (t) => t, check: () => false };
    exams[mid] = inc;
    EXT.incidents.push(inc);
  }
  EXT.mx = Object.assign(EXT.mx || {}, { exams });

  // варианты очистки места: truncate -s0 / --size=0 / -s 0K, journalctl --vacuum-size/--vacuum-time
  const splitSize = (args) => { const out = []; for (const a of args) { const m = /^(-s|--size=)(.+)$/.exec(a); if (m) out.push("-s", m[2]); else out.push(a === "--size" ? "-s" : a); } return out; };
  const zero = (t, path) => { const nd = EXT.api.node(t, path); if (nd && !nd.d) { nd.c = ""; nd.sz = void 0; return true; } return false; };
  if (EXT.overrides.truncate) EXT.chainOverride("truncate", (prev) => (t, args, io) => prev(t, splitSize(args), io));
  else EXT.overrides.truncate = (orig) => (t, args, io) => orig(t, splitSize(args), io);
  const vac = (prev) => (t, args, io) => {
    if (!args.some((a) => /^--vacuum-(size|time|files)/.test(a))) return prev(t, args, io);
    if (t.user !== "root") return EXT.api.fail([EXT.api.err("Failed to vacuum: Access denied", "Чистить журнал можно только с sudo.")]);
    const freed = zero(t, "/var/log/portal/debug.log");
    return EXT.api.ok([EXT.api.out("Deleted archived journal /var/log/journal/... (freed " + (freed ? "26.0G" : "0B") + ").", "Старые записи журнала удалены, место освободилось."), EXT.api.out("Vacuuming done.", "Очистка журнала завершена. Проверь df -h.")]);
  };
  if (EXT.overrides.journalctl) EXT.chainOverride("journalctl", vac);
  else EXT.overrides.journalctl = vac;

  // проверки уроков иногда смотрят на записанные команды; для экзамена считаем равнозначными
  // bash ~/x.sh, bash $HOME/x.sh, bash ./x.sh, bash x.sh, ./x.sh и sudo перед командой
  const normRan = (c) => String(c).trim().replace(/^sudo\s+(?!-)/, "").replace(/^(bash|sh)\s+\.\//, "$1 ").replace(/\$HOME\//g, "/home/sasha/").replace(/(^|\s)~\/?/g, "$1/home/sasha/").replace(/^(?:\.\/)?([a-z0-9_-]+\.sh)$/, "bash $1").replace(/\/home\/sasha\/\/+/g, "/home/sasha/");
  const relaxed = (t, fn) => {
    const ran = t.ran, seen = t.seen;
    const alt = (ran || []).map(normRan);
    const extra = alt.filter((c, i) => c !== ran[i]);
    if (!extra.length) return fn(t);
    t.ran = [...ran, ...extra];
    try { return fn(t); } finally { t.ran = ran; t.seen = seen; }
  };
  EXT.patches.push(() => {
    const L = (id) => EXT.api.lesson(id);
    const modOf = (mid) => za.find((m) => m.id === mid) || (EXT.modules.find((e) => e.mod.id === mid) || {}).mod;
    for (const mid of Object.keys(exams)) {
      const inc = exams[mid];
      const m = modOf(mid);
      if (!m) continue;
      const steps = inc.src.map((k) => { const [lid, i] = k.split(":"); return L(lid).steps[+i]; });
      inc.t = "Экзамен: " + String(m.t).replace(/^По резюме: /, "");
      inc.ticket = [
        "🧑‍💻 Утро. Ты включил рабочий ноутбук, вошёл в систему и открыл терминал. Сервер: web01 (10.20.1.15), твоя учётка sasha.",
        "📌 " + (SIT[mid] || "Задача по теме модуля."),
        ...steps.map((s, i) => (steps.length > 1 ? i + 1 + ". " : "") + s.goal),
        "Плана нет, решай сам с самого начала. Подсказки есть, но каждая снижает оценку, а задачи с подсказкой уйдут в «Повторить».",
      ];
      inc.plan = ["Зайди на сервер web01 по ssh.", ...steps.map((s) => s.goal)];
      inc.setup = (t) => { steps.forEach((s) => s.setup && s.setup(t)); t.flags = t.flags || {}; t.flags.mx = true; t.flags.mxIn = false; t.flags.mxHost = t.host || "web01"; t.host = "laptop"; return t; };
      inc.check = (t) => loggedIn(t) && steps.every((s) => relaxed(t, (u) => { try { return !!s.check(u); } catch (e) { return false; } }));
      inc.hints = [0, 1, 2].map((h) => (h === 0 ? "Сначала вход: ssh sasha@web01. " : "") + steps.map((s) => s.hints[h]).join(" Потом: "));
      inc.sol = ["ssh sasha@web01", ...steps.flatMap((s) => s.sol)];
      inc.bad = steps.length > 1 ? ["ssh sasha@web01", ...steps[0].sol] : steps[0].sol.slice();
      inc.goals = [{ label: "Зашёл на сервер", ok: (t) => loggedIn(t) }, ...steps.map((s) => ({ label: String(s.goal).replace(/\s+/g, " ").trim(), ok: (t) => relaxed(t, (u) => { try { return !!s.check(u); } catch (e) { return false; } }) }))];
      inc.cause = "Экзамен проверяет навыки модуля «" + m.t + "»: " + steps.map((s) => s.goal.replace(/\.$/, "")).join("; ") + ".";
      inc.pro = steps.flatMap((s) => (s.why || []).slice(0, 2));
      m.inc = (m.inc || []).concat([inc.id]);
    }
  });
  EXT.mx.LOGIN = LOGIN;
}
