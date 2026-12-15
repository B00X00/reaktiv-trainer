// Партия 3 уроков по резюме: учебные команды.
// ansible-galaxy и роли (an3), git merge/rebase/stash (gt), деплой blue-green (dep), npm и .env (app),
// sshd -t / -T (hd), mysql и mysqldump (my), postgres_exporter (my), LVM (st).
// Имя y-… — файл грузится после os-cmds, gl-cmds и an2-lessons и дополняет их перехватчики через EXT.chainOverride.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const txt = (t, p) => { const n = A().node(t, A().abs(t, p)); return n && !n.d ? n.c : null; };
  const dirs = (t, path, own = "sasha") => { let p = ""; for (const part of path.split("/").filter(Boolean)) { p += "/" + part; if (!A().node(t, p)) A().putDir(t, p, own); } const n = A().node(t, path); if (n && n.d) n.own = own; };
  EXT.stateInit.push((t) => {
    t.an3 = null; t.g3 = null; t.dep = null; t.app = null; t.hd = null;
    t.my = { replica: { io: "Yes", sql: "Yes", behind: 0 }, dumps: [] };
    t.lvm = { size: 50, used: 47, fs: false };
  });
  const B = {};
  EXT.b3 = B;

  // ---------- Ansible: роли ----------
  const AN = "/home/sasha/ansible3";
  B.an3a = (t) => {
    dirs(t, AN);
    A().putFile(t, AN + "/hosts.ini", "[web]\nweb01\nweb02\n");
    A().putFile(t, AN + "/site.yml", "- hosts: web\n  become: true\n  roles:\n    - nginx\n");
    A().putFile(t, AN + "/tasks-nginx.yml", "- name: Установить nginx\n  apt:\n    name: nginx\n    state: present\n  tags: nginx\n\n- name: Включить nginx\n  service:\n    name: nginx\n    state: started\n    enabled: true\n  tags: nginx\n");
    t.an3 = { mode: "a" };
    t.cwd = AN;
    return t;
  };
  B.an3b = (t) => {
    dirs(t, AN);
    A().putFile(t, AN + "/hosts.ini", "[web]\nweb01\nweb02\n\n[db]\ndb01\n");
    A().putFile(t, AN + "/site.yml", "- hosts: web\n  become: true\n  roles:\n    - nginx\n");
    for (const d of ["tasks", "handlers", "templates", "defaults", "vars", "meta", "files"]) dirs(t, AN + "/roles/nginx/" + d);
    dirs(t, AN + "/group_vars");
    A().putFile(t, AN + "/roles/nginx/defaults/main.yml", "---\nnginx_port: 80\n");
    A().putFile(t, AN + "/roles/nginx/templates/portal.conf.j2", "server {\n    listen {{ nginx_port }};\n    server_name portal.reaktiv.ru;\n}\n");
    A().putFile(t, AN + "/roles/nginx/tasks/main.yml", "- name: Установить nginx\n  apt:\n    name: nginx\n    state: present\n  tags: nginx\n\n- name: Конфиг портала\n  template:\n    src: portal.conf.j2\n    dest: /etc/nginx/sites-enabled/portal.conf\n  notify: reload nginx\n  tags: nginx\n");
    A().putFile(t, AN + "/roles/nginx/handlers/main.yml", "- name: reload nginx\n  service:\n    name: nginx\n    state: reloaded\n");
    A().putFile(t, AN + "/roles/nginx/vars/main.yml", "---\n");
    A().putFile(t, AN + "/roles/nginx/meta/main.yml", "---\ngalaxy_info:\n  author: sasha\n");
    t.an3 = { mode: "b" };
    t.cwd = AN;
    return t;
  };
  B.portOf = (t, host) => {
    const v = (p) => { const s = txt(t, AN + "/" + p); const m = s && /nginx_port:\s*(\d+)/.exec(s); return m ? m[1] : null; };
    return v("roles/nginx/vars/main.yml") || v("host_vars/" + host + ".yml") || (["web01", "web02"].includes(host) ? v("group_vars/web.yml") : null) || v("group_vars/all.yml") || v("roles/nginx/defaults/main.yml") || "80";
  };
  EXT.cmds["ansible-galaxy"] = (t, args) => {
    const pos = args.filter((a) => !a.startsWith("-"));
    let i = pos.indexOf("init");
    if (i < 0) return A().fail([er("usage: ansible-galaxy [-h] TYPE ...", "В тренажёре: ansible-galaxy init roles/ИМЯ — создать заготовку роли.")]);
    const ip = args.indexOf("--init-path");
    let target = pos[i + 1];
    if (!target) return A().fail([er("ERROR! - you must specify a user/role name", "Укажи имя роли: ansible-galaxy init roles/nginx")]);
    if (ip >= 0) target = args[ip + 1] + "/" + target;
    const base = A().abs(t, target);
    const name = base.split("/").pop();
    if (A().node(t, base)) return A().fail([er("ERROR! The directory " + target + " already exists.", "Роль уже есть.")]);
    const parent = base.slice(0, base.lastIndexOf("/"));
    if (!A().node(t, parent)) dirs(t, parent);
    A().putDir(t, base);
    for (const d of ["defaults", "files", "handlers", "meta", "tasks", "templates", "tests", "vars"]) {
      A().putDir(t, base + "/" + d);
      if (["defaults", "handlers", "meta", "tasks", "vars"].includes(d)) A().putFile(t, base + "/" + d + "/main.yml", "---\n# " + d + " file for " + name + "\n");
    }
    A().putFile(t, base + "/README.md", "Role Name\n=========\n");
    return A().ok([o("- Role " + name + " was created successfully", "Создана заготовка роли: tasks, handlers, templates, files, vars, defaults, meta. В каждой папке, где нужно, main.yml.")]);
  };
  EXT.chainOverride("ansible-playbook", (prev) => (t, args, io) => {
    if (!t.an3 || !String(t.cwd).startsWith(AN)) return prev(t, args, io);
    const pb = args.find((a) => /\.ya?ml$/.test(a));
    const site = pb ? txt(t, pb) : null;
    if (!site || !/roles:/.test(site)) return prev(t, args, io);
    const val = (k) => { const j = args.indexOf(k); return j >= 0 ? args[j + 1] : (args.find((a) => a.startsWith(k + "=")) || "").split("=")[1] || null; };
    const limit = val("--limit") || val("-l");
    const tags = val("--tags") || val("-t");
    const check = args.includes("--check") || args.includes("-C");
    const roles = Array.from(site.matchAll(/^\s+-\s+([a-z0-9_]+)\s*$/gm)).map((m) => m[1]);
    const L = [];
    for (const r of roles) {
      const tk = txt(t, AN + "/roles/" + r + "/tasks/main.yml");
      if (tk === null) return A().fail([er("ERROR! the role '" + r + "' was not found in " + AN + "/roles:" + AN, "Ansible ищет роль в папке roles рядом с плейбуком. Создай её: ansible-galaxy init roles/" + r)]);
      if (!/-\s*name:/.test(tk)) return A().fail([o("PLAY [web] ****", ""), o("PLAY RECAP ****", "Роль есть, но tasks/main.yml пустой: задач нет, делать нечего.", "err")]);
    }
    let hosts = ["web01", "web02"];
    if (limit) hosts = hosts.filter((h) => limit.split(",").includes(h) || limit === "web");
    if (!hosts.length) return A().fail([er("[WARNING]: Could not match supplied host pattern, ignoring: " + limit, "Таких хостов в группе web нет.")]);
    L.push(o("PLAY [web] *********************************************************", "Плей для группы web" + (limit ? ", но только " + hosts.join(", ") + " (--limit)" : "") + (check ? ", пробный прогон --check: ничего не меняется" : "") + "."));
    for (const r of roles) {
      const tk = txt(t, AN + "/roles/" + r + "/tasks/main.yml");
      for (const m of tk.matchAll(/-\s*name:\s*(.+)/g)) {
        const nm = m[1].trim();
        if (tags && !tk.includes("tags: " + tags)) continue;
        L.push(o("TASK [" + r + " : " + nm + "] ****", "Задача из роли " + r + ". Имя роли видно в квадратных скобках."));
        for (const h of hosts) {
          if (/Конфиг/.test(nm)) {
            const port = B.portOf(t, h);
            L.push(o("changed: [" + h + "]", "Шаблон отрисован с nginx_port = " + port + "."));
            L.push(o("    listen " + port + ";", "Так выглядит строка в готовом конфиге на " + h + "."));
            t.an3["port_" + h] = port;
          } else L.push(o("ok: [" + h + "]", "Уже в нужном состоянии."));
        }
      }
    }
    L.push(o("PLAY RECAP *********************************************************", "Итог по хостам."));
    for (const h of hosts) L.push(o(h.padEnd(10) + ": ok=2    changed=" + (t.an3["port_" + h] ? 1 : 0) + "    unreachable=0    failed=0", "failed=0: на " + h + " всё прошло."));
    t.an3.ran = (t.an3.ran || 0) + 1;
    return A().ok(L);
  });

  // ---------- Git: merge, rebase, stash ----------
  const GR = "/home/sasha/shop";
  B.g3 = (t, dirty) => {
    dirs(t, GR);
    A().putFile(t, GR + "/app.env", "PORT=8080\n");
    A().putFile(t, GR + "/README.md", "# shop\n");
    if (dirty) A().putFile(t, GR + "/notes.md", "черновик заметок\n");
    t.g3 = { br: "main", heads: { main: ["c41a2e1 Первый релиз", "d93b7f0 Порт 8080 для старого балансировщика"], feature: ["c41a2e1 Первый релиз", "5e2c8aa Порт 9090 для нового балансировщика"] }, merging: false, staged: false, stash: [], dirty: !!dirty };
    t.cwd = GR;
    return t;
  };
  EXT.chainOverride("git", (prev) => (t, args, io) => {
    const g = t.g3;
    if (!g || !String(t.cwd).startsWith(GR)) return prev(t, args, io);
    const sub = args[0];
    const env = () => txt(t, GR + "/app.env") || "";
    const marks = () => /^(<<<<<<<|=======|>>>>>>>)/m.test(env());
    if (sub === "status") {
      const L = [o("On branch " + g.br, "Текущая ветка.")];
      if (g.merging) {
        if (g.staged && !marks()) L.push(o("All conflicts fixed but you are still merging.", "Конфликт решён и добавлен. Осталось git commit, чтобы закончить слияние."), o('  (use "git commit" to conclude merge)', ""));
        else L.push(o("You have unmerged paths.", "Слияние остановилось на конфликте.", "err"), o('  (fix conflicts and run "git commit")', "Поправь файл, потом git add и git commit."), o("        both modified:   app.env", "Обе ветки поменяли одну строку в app.env.", "err"));
        return A().ok(L);
      }
      if (g.dirty) return A().ok([...L, o("Changes not staged for commit:", "Есть несохранённые изменения."), o("        modified:   notes.md", "Файл изменён, но не закоммичен.")]);
      return A().ok([...L, o("nothing to commit, working tree clean", "Изменений нет.")]);
    }
    if (sub === "log") {
      const graph = args.includes("--graph");
      const all = args.includes("--all");
      const L = [];
      const show = (br) => g.heads[br].slice().reverse().forEach((c, i) => L.push(o((graph ? (c.startsWith("m") && br === "main" ? "*   " : "* ") : "") + c.replace(/^m/, "") + (i === 0 ? " (" + (br === g.br ? "HEAD -> " : "") + br + ")" : ""), c.startsWith("m") ? "Коммит слияния: у него два родителя, две истории сошлись." : "Коммит ветки " + br + ".")));
      show(g.br);
      if (all) show(g.br === "main" ? "feature" : "main");
      return A().ok(L);
    }
    if (sub === "branch") return A().ok(Object.keys(g.heads).map((b) => o((b === g.br ? "* " : "  ") + b, b === g.br ? "Текущая ветка." : "Ветка.")));
    if (sub === "switch" || sub === "checkout") {
      const b = args.filter((a) => !a.startsWith("-"))[1];
      if (!g.heads[b]) return A().fail([er("fatal: invalid reference: " + (b || ""), "Такой ветки нет: git branch")]);
      if (g.merging) return A().fail([er("error: you need to resolve your current index first", "Сначала закончи или отмени слияние: git merge --abort")]);
      if (g.dirty) return A().fail([er("error: Your local changes to the following files would be overwritten by checkout:", "Есть незакоммиченные изменения. Спрячь их: git stash, потом переключайся."), o("        notes.md", "")]);
      g.br = b;
      A().putFile(t, GR + "/app.env", b === "main" ? "PORT=8080\n" : "PORT=9090\n");
      return A().ok([o("Switched to branch '" + b + "'", "Теперь ты на ветке " + b + ".")]);
    }
    if (sub === "stash") {
      const v = args[1] || "push";
      if (v === "list") return A().ok(g.stash.length ? g.stash.map((s, i) => o("stash@{" + i + "}: WIP on " + s, "Спрятанные изменения.")) : []);
      if (v === "pop" || v === "apply") {
        if (!g.stash.length) return A().fail([er("No stash entries found.", "В stash ничего нет.")]);
        if (v === "pop") g.stash.shift();
        g.dirty = true;
        A().putFile(t, GR + "/notes.md", "черновик заметок\n");
        return A().ok([o("On branch " + g.br, ""), o("        modified:   notes.md", "Изменения вернулись в рабочую папку."), ...(v === "pop" ? [o("Dropped refs/stash@{0}", "pop достал изменения и удалил их из stash.")] : [])]);
      }
      if (!g.dirty) return A().ok([o("No local changes to save", "Прятать нечего.")]);
      g.dirty = false;
      g.stash.unshift(g.br + ": " + g.heads[g.br][g.heads[g.br].length - 1]);
      A().putFile(t, GR + "/notes.md", "");
      return A().ok([o("Saved working directory and index state WIP on " + g.br, "Изменения спрятаны, рабочая папка чистая. Вернуть: git stash pop.")]);
    }
    if (sub === "merge") {
      if (args.includes("--abort")) {
        if (!g.merging) return A().fail([er("fatal: There is no merge to abort (MERGE_HEAD missing).", "Слияния сейчас нет.")]);
        g.merging = false; g.staged = false;
        A().putFile(t, GR + "/app.env", "PORT=8080\n");
        return A().ok([]);
      }
      const b = args[1];
      if (!g.heads[b] || b === g.br) return A().fail([er("merge: " + (b || "") + " - not something we can merge", "Укажи другую ветку: git merge feature")]);
      if (g.heads[g.br].some((c) => c.startsWith("m"))) return A().ok([o("Already up to date.", "Ветка уже слита.")]);
      g.merging = true;
      A().putFile(t, GR + "/app.env", "<<<<<<< HEAD\nPORT=8080\n=======\nPORT=9090\n>>>>>>> " + b + "\n");
      return { out: [o("Auto-merging app.env", "Git пробует сам совместить изменения."), o("CONFLICT (content): Merge conflict in app.env", "Обе ветки поменяли одну и ту же строку. Git не знает, какой вариант верный, и спрашивает человека.", "err"), o("Automatic merge failed; fix conflicts and then commit the result.", "Открой app.env: между <<<<<<< и ======= твой вариант (HEAD), между ======= и >>>>>>> вариант из ветки.", "err")], code: 1 };
    }
    if (sub === "add") {
      if (g.merging && args.includes("app.env")) g.staged = true;
      return A().ok([]);
    }
    if (sub === "commit") {
      if (g.merging) {
        if (!g.staged) return A().fail([er("error: Committing is not possible because you have unmerged files.", "Сначала git add app.env, когда поправишь конфликт.")]);
        g.merging = false; g.staged = false;
        g.heads.main.push("m7b1c9d2 Merge branch 'feature'");
        return A().ok([o("[main 7b1c9d2] Merge branch 'feature'", "Слияние закончено коммитом слияния." + (marks() ? " Но в app.env остались маркеры <<<<<<<, и приложение не запустится!" : ""), marks() ? "err" : "")]);
      }
      return A().ok([o("nothing to commit, working tree clean", "Коммитить нечего.")]);
    }
    if (sub === "rebase") {
      const b = args[1];
      if (g.br !== "feature" || b !== "main") return A().fail([er("fatal: invalid upstream '" + (b || "") + "'", "В тренажёре: на ветке feature выполни git rebase main.")]);
      if (g.dirty) return A().fail([er("error: cannot rebase: You have unstaged changes.", "Спрячь изменения: git stash.")]);
      g.heads.feature = g.heads.main.concat(["8a1f0c3 Порт 9090 для нового балансировщика"]);
      return A().ok([o("Successfully rebased and updated refs/heads/feature.", "Коммиты feature переписаны поверх свежего main: история стала прямой линией, но хеши коммитов новые.")]);
    }
    if (sub === "diff") return A().ok(env().split("\n").filter(Boolean).map((l) => o(l, /^<<<|^===|^>>>/.test(l) ? "Маркер конфликта." : "Строка файла.")));
    return prev(t, args, io);
  });

  // ---------- деплой blue-green, приложение, npm ----------
  const NG = "/etc/nginx/sites-enabled/portal.conf";
  B.NG = NG;
  B.dep = (t) => {
    dirs(t, "/opt/portal-green");
    A().putFile(t, "/opt/portal-green/package.json", '{\n  "name": "portal",\n  "version": "1.5.0",\n  "scripts": {\n    "start": "node server.js",\n    "migrate": "knex migrate:latest",\n    "test": "jest"\n  }\n}\n');
    A().putFile(t, NG, "upstream portal {\n    server 127.0.0.1:8081;\n}\n\nserver {\n    listen 80;\n    server_name portal.reaktiv.ru;\n    location / {\n        proxy_pass http://portal;\n    }\n}\n", "root", 420);
    t.dep = { mig: false, tests: false };
    t.cwd = "/opt/portal-green";
    return t;
  };
  B.app = (t) => {
    dirs(t, "/opt/portal");
    dirs(t, "/var/log/portal", "root");
    A().putFile(t, "/opt/portal/package.json", '{\n  "name": "portal",\n  "version": "1.4.2",\n  "engines": { "node": ">=18" },\n  "scripts": {\n    "start": "node server.js",\n    "migrate": "knex migrate:latest",\n    "test": "jest"\n  },\n  "dependencies": {\n    "express": "^4.19.2",\n    "pg": "^8.11.3"\n  }\n}\n');
    A().putFile(t, "/opt/portal/.env.example", "DB_HOST=localhost\nDB_PORT=5432\nDB_NAME=app\nDB_USER=app\nDB_PASS=\n");
    A().putFile(t, "/opt/portal/.env", "DB_HOST=localhost\nDB_PORT=5433\nDB_NAME=app\nDB_USER=app\nDB_PASS=S3cr3t\n");
    A().putFile(t, "/var/log/portal/app.log", "2026-12-15T02:00:01Z info  Starting portal 1.4.2\n2026-12-15T02:00:01Z error Error: connect ECONNREFUSED 127.0.0.1:5433\n2026-12-15T02:00:01Z error     at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1607:16)\n2026-12-15T02:00:01Z fatal Database is not reachable, exiting\n", "root", 420);
    t.app = { up: false };
    t.cwd = "/opt/portal";
    return t;
  };
  EXT.cmds.npm = (t, args) => {
    const cwd = String(t.cwd);
    const pk = txt(t, cwd + "/package.json");
    if (args[0] === "-v" || args[0] === "--version") return A().ok([o("10.8.2", "Версия npm. Node.js стоит вместе с ним.")]);
    if (pk === null) return A().fail([er("npm error code ENOENT", "Здесь нет package.json. npm запускают в папке приложения."), er("npm error path " + cwd + "/package.json", "")]);
    const scripts = {};
    for (const m of pk.matchAll(/"(start|migrate|test|build)":\s*"([^"]+)"/g)) scripts[m[1]] = m[2];
    const sc = args[0] === "run" ? args[1] : args[0] === "start" || args[0] === "test" ? args[0] : null;
    if (args[0] === "run" && !args[1]) return A().ok([o("Lifecycle scripts included in portal:", "Скрипты из раздела scripts в package.json."), ...Object.entries(scripts).map(([k, v]) => o("  " + k + ": " + v, k === "start" ? "Запуск приложения." : k === "migrate" ? "Миграции базы." : k === "test" ? "Тесты." : "Скрипт."))]);
    if (!sc || !scripts[sc]) return A().fail([er('npm error Missing script: "' + (args[1] || args[0] || "") + '"', "Такого скрипта нет. Список: npm run")]);
    const head = o("> portal@" + (/"version":\s*"([^"]+)"/.exec(pk) || [, "?"])[1] + " " + sc, "npm запускает скрипт " + sc + ": " + scripts[sc]);
    if (cwd.startsWith("/opt/portal-green") && t.dep) {
      if (sc === "migrate") { t.dep.mig = true; return A().ok([head, o("Batch 7 run: 1 migrations", "Миграция применена к базе. Старая версия (blue) с новой колонкой работает тоже: миграция совместима назад.")]); }
      if (sc === "test") { if (!t.dep.mig) return A().fail([head, er("FAIL tests/orders.test.js: column \"paid_at\" does not exist", "Тесты новой версии ждут новую колонку: сначала npm run migrate.")]); t.dep.tests = true; return A().ok([head, o("Tests:       48 passed, 48 total", "Все тесты зелёные. Можно переключать трафик.")]); }
      if (sc === "start") return A().ok([head, o("Server listening on :8082", "Зелёная копия уже запущена службой portal-green на 8082.")]);
    }
    if (t.app && cwd.startsWith("/opt/portal")) {
      const env = txt(t, cwd + "/.env") || "";
      const port = (/DB_PORT=(\d+)/.exec(env) || [, "5432"])[1];
      if (sc === "start") {
        if (port !== "5432") return A().fail([head, er("Error: connect ECONNREFUSED 127.0.0.1:" + port, "Приложение стучится в базу на порт " + port + ", а PostgreSQL слушает 5432. Порт берётся из файла .env.")]);
        t.app.up = true;
        return A().ok([head, o("Connected to PostgreSQL app@localhost:5432", "База найдена."), o("Server listening on :3000", "Приложение запустилось.")]);
      }
      if (sc === "test") return A().ok([head, o("Tests:       31 passed, 31 total", "Тесты прошли.")]);
      if (sc === "migrate") return A().ok([head, o("Already up to date", "Новых миграций нет.")]);
    }
    return A().ok([head, o("done", "Скрипт выполнен.")]);
  };
  const METRICS = ["# HELP pg_up Whether the last scrape of metrics from PostgreSQL was able to connect to the server (1 for yes, 0 for no).", "# TYPE pg_up gauge", "pg_up 1", "pg_stat_database_numbackends{datname=\"app\"} 14", "pg_settings_max_connections 100", "pg_stat_database_deadlocks{datname=\"app\"} 0", "pg_replication_lag_seconds 0.4", "pg_database_size_bytes{datname=\"app\"} 9.1342e+09"];
  EXT.chainOverride("curl", (prev) => (t, args, io) => {
    const url = args.find((a) => /(localhost|127\.0\.0\.1):(8081|8082|9187)/.test(a));
    if (!url) return prev(t, args, io);
    const port = /:(\d+)/.exec(url)[1];
    if (port === "9187") {
      if (!/\/metrics/.test(url)) return A().ok([o("<h1>Postgres exporter</h1>", "Метрики по адресу /metrics.")]);
      return A().ok(METRICS.map((l) => o(l, /^pg_up/.test(l) ? "pg_up 1: экспортер подключился к PostgreSQL. 0 значил бы, что база недоступна, на это ставят алерт." : /numbackends/.test(l) ? "Текущих подключений к базе app." : /max_conn/.test(l) ? "Предел подключений. Алерт ставят, когда занято больше 80%." : /lag/.test(l) ? "Отставание реплики в секундах." : /size/.test(l) ? "Размер базы в байтах." : "Описание метрики.")));
    }
    if (!t.dep) return prev(t, args, io);
    return A().ok([o(port === "8082" ? '{"status":"ok","version":"1.5.0","color":"green"}' : '{"status":"ok","version":"1.4.2","color":"blue"}', port === "8082" ? "Зелёная копия (новая версия 1.5.0) отвечает: можно переключать." : "Синяя копия (текущая версия 1.4.2) отвечает.")]);
  });

  // ---------- hardening: sshd ----------
  const SC = "/etc/ssh/sshd_config";
  B.SC = SC;
  B.hd = (t) => {
    dirs(t, "/etc/ssh", "root");
    A().putFile(t, SC, "# /etc/ssh/sshd_config\nPort 22\nPermitRootLogin yes\nPasswordAuthentication yes\nPubkeyAuthentication yes\n#MaxAuthTries 6\nX11Forwarding yes\n", "root", 420);
    t.hd = { applied: null, tested: false };
    return t;
  };
  const sshdVal = (c, k, d) => { const m = new RegExp("^\\s*" + k + "\\s+(\\S+)", "mi").exec(c || ""); return m ? m[1] : d; };
  EXT.cmds.sshd = (t, args) => {
    const c = txt(t, SC);
    if (c === null) return A().fail([er("sshd: no hostkeys available -- exiting.", "На этом сервере sshd не настроен для тренажёра. Задание про sshd — в уроке про hardening.")]);
    const bad = /^\s*(PermitRootLogin|PasswordAuthentication)\s+(\S+)/gim;
    let m;
    while ((m = bad.exec(c))) {
      const ok = m[1].toLowerCase() === "permitrootlogin" ? ["yes", "no", "prohibit-password", "without-password", "forced-commands-only"] : ["yes", "no"];
      if (!ok.includes(m[2])) return A().fail([er(SC + " line " + c.slice(0, m.index).split("\n").length + ": unsupported option \"" + m[2] + "\".", "Опечатка в значении. Если сейчас перезапустить ssh с таким конфигом, служба не стартует и ты потеряешь доступ к серверу. Вот зачем sshd -t.")]);
    }
    if (args.includes("-t")) { if (t.hd) t.hd.tested = true; return A().ok([]); }
    if (args.includes("-T")) return A().ok([["port", sshdVal(c, "Port", "22")], ["permitrootlogin", sshdVal(c, "PermitRootLogin", "prohibit-password")], ["passwordauthentication", sshdVal(c, "PasswordAuthentication", "yes")], ["pubkeyauthentication", sshdVal(c, "PubkeyAuthentication", "yes")], ["maxauthtries", sshdVal(c, "MaxAuthTries", "6")], ["x11forwarding", sshdVal(c, "X11Forwarding", "no")]].map(([k, v]) => o(k + " " + v.toLowerCase(), "Итоговое значение параметра " + k + " с учётом значений по умолчанию.")));
    return A().fail([er("sshd: use -t to test the config, -T to print it", "В тренажёре: sudo sshd -t и sudo sshd -T.")]);
  };
  EXT.chainOverride("systemctl", (prev) => (t, args, io) => {
    const pos = args.filter((a) => !a.startsWith("-"));
    const verb = pos[0];
    const unit = (pos[1] || "").replace(/\.service$/, "");
    if (t.hd && (unit === "ssh" || unit === "sshd") && (verb === "reload" || verb === "restart")) {
      if (t.user !== "root") return prev(t, args, io);
      const r = EXT.cmds.sshd(t, ["-t"]);
      if (r.code) return A().fail([er("Job for ssh.service failed because the control process exited with error code.", "Конфиг с ошибкой: служба не перезапустилась. Хорошо, что старые сессии живы. Проверяй sshd -t до перезапуска.")]);
      t.hd.applied = txt(t, SC);
      return A().ok([]);
    }
    if (t.dep && unit === "nginx" && verb === "reload" && t.user === "root") t.dep.reloaded = txt(t, NG);
    return prev(t, args, io);
  });

  // ---------- MySQL ----------
  const DUMP = "-- MySQL dump 10.13  Distrib 8.0.40, for Linux (x86_64)\n--\n-- Host: localhost    Database: shop\n-- ------------------------------------------------------\nCREATE TABLE `orders` (\n  `id` bigint NOT NULL AUTO_INCREMENT,\n  `total` decimal(10,2) DEFAULT NULL,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\nINSERT INTO `orders` VALUES (1,1500.00),(2,890.50);\n-- Dump completed on 2026-12-15  3:00:01";
  B.myRepl = (t) => { t.my.replica = { io: "No", sql: "No", behind: null }; return t; };
  B.myBk = (t) => { dirs(t, "/home/sasha/backup"); return t; };
  EXT.cmds.mysqldump = (t, args) => {
    const dbs = args.filter((a) => !a.startsWith("-"));
    if (!dbs.length) return A().fail([er("Usage: mysqldump [OPTIONS] database [tables]", "Укажи базу: mysqldump --single-transaction shop > shop.sql")]);
    if (dbs[0] !== "shop") return A().fail([er("mysqldump: Got error: 1049: Unknown database '" + dbs[0] + "' when selecting the database", "Такой базы нет. Список: mysql -e \"SHOW DATABASES\"")]);
    t.my.dumps.push({ single: args.includes("--single-transaction"), routines: args.includes("--routines") || args.includes("-R") });
    return A().ok(DUMP.split("\n").map((l) => o(l, /ENGINE=InnoDB/.test(l) ? "InnoDB поддерживает транзакции, поэтому --single-transaction даёт целостный снимок без блокировки таблиц." : /^-- Dump completed/.test(l) ? "Эта строка в конце значит, что дамп дописан до конца, а не оборван." : "Строка дампа: SQL, которым базу можно восстановить.")));
  };
  EXT.cmds.mysql = (t, args) => {
    const i = args.indexOf("-e");
    const raw = i >= 0 ? args[i + 1] || "" : "";
    const s = raw.trim().replace(/;$/, "").replace(/\s+/g, " ").toUpperCase();
    const T = (h, rows, ex) => A().ok([o("| " + h.map((x) => x.padEnd(18)).join(" | ") + " |", "Заголовки."), ...rows.map((r) => o("| " + r.map((x) => String(x).padEnd(18)).join(" | ") + " |", ex(r))), o(rows.length + " rows in set (0.00 sec)", "")]);
    if (!raw) return A().fail([er("ERROR: no query given", "Запрос передают через -e: mysql -e \"SHOW DATABASES\"")]);
    if (s === "SHOW DATABASES") return T(["Database"], [["information_schema"], ["mysql"], ["shop"]], (r) => (r[0] === "shop" ? "База магазина." : "Служебная база MySQL."));
    if (/ENGINE FROM INFORMATION_SCHEMA.TABLES/.test(s) || s === "SHOW TABLE STATUS") return T(["table_name", "engine"], [["orders", "InnoDB"], ["sessions_old", "MyISAM"]], (r) => (r[1] === "InnoDB" ? "InnoDB: транзакции, блокировки строк, восстановление после сбоя. Движок по умолчанию." : "MyISAM: без транзакций и с блокировкой всей таблицы, после сбоя может побиться. Старые таблицы переводят на InnoDB."));
    if (/^SHOW (REPLICA|SLAVE) STATUS/.test(s)) {
      const r = t.my.replica;
      return A().ok([o("*************************** 1. row ***************************", ""), o("             Source_Host: 10.20.0.31", "Откуда реплика берёт изменения (основной сервер)."), o("      Replica_IO_Running: " + r.io, r.io === "Yes" ? "Поток IO качает binlog с основного сервера." : "IO-поток стоит: изменения с основного не скачиваются.", r.io === "Yes" ? "" : "err"), o("     Replica_SQL_Running: " + r.sql, r.sql === "Yes" ? "SQL-поток применяет скачанные изменения." : "SQL-поток стоит: реплика не применяет изменения.", r.sql === "Yes" ? "" : "err"), o("   Seconds_Behind_Source: " + (r.behind === null ? "NULL" : r.behind), r.behind === null ? "NULL: репликация остановлена, отставание не считается." : "Отставание в секундах. 0 — реплика догнала основной сервер."), o("          Last_SQL_Error: ", "Ошибок нет. Иначе тут был бы текст, например Duplicate entry.")]);
    }
    if (/^START (REPLICA|SLAVE)$/.test(s)) { t.my.replica = { io: "Yes", sql: "Yes", behind: 0 }; return A().ok([o("Query OK, 0 rows affected (0.01 sec)", "Репликация запущена. Проверь SHOW REPLICA STATUS\\G.")]); }
    if (/^STOP (REPLICA|SLAVE)$/.test(s)) { t.my.replica = { io: "No", sql: "No", behind: null }; return A().ok([o("Query OK, 0 rows affected (0.00 sec)", "Репликация остановлена.")]); }
    if (s === "SELECT 1") return T(["1"], [["1"]], () => "MySQL отвечает.");
    return A().fail([er("ERROR 1064 (42000): You have an error in your SQL syntax", "В тренажёре: SHOW DATABASES, SHOW REPLICA STATUS\\G, START REPLICA, STOP REPLICA, SELECT table_name, engine FROM information_schema.tables.")]);
  };

  // ---------- LVM ----------
  B.lvm = (t) => { t.lvm = { size: 50, used: 47, fs: false, shown: true }; return t; };
  EXT.cmds.pvs = () => A().ok([o("  PV         VG  Fmt  Attr PSize   PFree", "Физические тома LVM: диски или разделы."), o("  /dev/sdc   vg0 lvm2 a--  <100.00g 0", "Первый диск, занят полностью."), o("  /dev/sdd   vg0 lvm2 a--  <100.00g <50.00g", "Второй диск в той же группе, половина свободна.")]);
  EXT.cmds.vgs = (t) => A().ok([o("  VG  #PV #LV #SN Attr   VSize   VFree", "Группы томов: общий пул места из дисков."), o("  vg0   2   2   0 wz--n- 199.99g " + (100 - t.lvm.size + 49.99).toFixed(2) + "g", "В группе vg0 есть свободное место (VFree), его можно отдать логическому тому.")]);
  EXT.cmds.lvs = (t) => A().ok([o("  LV     VG  Attr       LSize", "Логические тома: «разделы», которые можно растягивать."), o("  pgdata vg0 -wi-ao---- " + t.lvm.size + ".00g", "Том pgdata под базу, " + t.lvm.size + " ГБ, смонтирован в /var/lib/postgresql."), o("  logs   vg0 -wi-ao---- 100.00g", "Том под логи.")]);
  EXT.cmds.lvextend = (t, args) => {
    if (t.user !== "root") return A().fail([er("  /run/lock/lvm/V_vg0:aux: open failed: Permission denied", "Менять тома может только root: нужен sudo.")]);
    const L = args[args.indexOf("-L") + 1] || "";
    const lv = args.find((a) => a.startsWith("/dev/"));
    if (!/\/dev\/(vg0\/pgdata|mapper\/vg0-pgdata)/.test(lv || "")) return A().fail([er("  Volume group \"" + (lv || "") + "\" not found", "Путь к тому: /dev/vg0/pgdata")]);
    const m = /^\+(\d+)G$/i.exec(L);
    if (!m) return A().fail([er("  Please specify either size or extents but not both.", "Размер так: -L +20G (плюс 20 гигабайт).")]);
    t.lvm.size += +m[1];
    const r = args.includes("-r") || args.includes("--resizefs");
    if (r) t.lvm.fs = true;
    const out = [o("  Size of logical volume vg0/pgdata changed from " + (t.lvm.size - m[1]) + ".00 GiB to " + t.lvm.size + ".00 GiB.", "Том стал больше."), o("  Logical volume vg0/pgdata successfully resized.", "")];
    if (r) out.push(o("resize2fs 1.47.0 (5-Feb-2023)", "-r сразу растянул и файловую систему, без размонтирования."), o("The filesystem on /dev/mapper/vg0-pgdata is now " + t.lvm.size * 262144 + " (4k) blocks long.", "Файловая система заняла весь том. Место видно в df -h."));
    else out.push(o("  (файловая система не изменена)", "Без -r файловая система осталась прежней: нужно ещё resize2fs (ext4) или xfs_growfs (xfs)."));
    return A().ok(out);
  };
  EXT.chainOverride("df", (prev) => (t, args, io) => {
    const r = prev(t, args, io);
    if (!t.lvm.shown) return r;
    const fs = t.lvm.fs ? t.lvm.size : 50;
    const used = t.lvm.used;
    const pct = Math.round((used / fs) * 100);
    const line = o("/dev/mapper/vg0-pgdata " + String(fs).padStart(4) + "G  " + used + "G  " + String(fs - used).padStart(3) + "G  " + pct + "% /var/lib/postgresql", pct > 90 ? "Раздел базы почти полон." : "Места под базу хватает.", pct > 90 ? "err" : "");
    if (Array.isArray(r)) return r.concat([line]);
    if (r && r.out) return { ...r, out: r.out.concat([line]) };
    return r;
  });
}
