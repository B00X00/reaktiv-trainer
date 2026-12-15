// Модуль «ga» (GitHub Actions): учебные gh (workflow run, run list/view, secret set/list) и actionlint.
// Workflow читается из /home/sasha/portal/.github/workflows/ci.yml простым построчным разбором YAML.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const DIR = "/home/sasha/portal/.github/workflows";
  const WF = DIR + "/ci.yml";
  EXT.stateInit.push((t) => {
    t.ga = { secrets: {}, runs: [], n: 7311 };
  });
  const JOBKEYS = ["runs-on", "needs", "steps", "strategy", "env", "if", "name", "services", "container", "timeout-minutes", "environment", "outputs", "permissions", "concurrency", "defaults", "continue-on-error"];
  function parse(text) {
    const L = text.split("\n");
    const wf = { on: false, jobs: {}, order: [], errs: [], dispatch: false };
    let top = null, job = null, sub = null;
    L.forEach((raw, i) => {
      const line = raw.replace(/\s+#.*$/, "");
      if (!line.trim() || /^\s*#/.test(line)) return;
      const ind = line.match(/^ */)[0].length;
      const m = /^\s*(-\s+)?([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
      if (ind === 0) {
        top = m ? m[2] : null;
        if (top === "on" || top === "true") { wf.on = true; if (/workflow_dispatch/.test(m[3])) wf.dispatch = true; }
        job = null;
        return;
      }
      if (top === "on" && /workflow_dispatch/.test(line)) wf.dispatch = true;
      if (top !== "jobs") return;
      if (ind === 2 && m && !m[1]) {
        job = { name: m[2], line: i + 1, keys: {}, steps: [], needs: [], matrix: null, env: {} };
        wf.jobs[job.name] = job;
        wf.order.push(job.name);
        sub = null;
        return;
      }
      if (!job) return;
      if (ind === 4 && m && !m[1]) {
        sub = m[2];
        job.keys[sub] = m[3];
        if (!JOBKEYS.includes(sub)) wf.errs.push(["ci.yml:" + (i + 1) + ":5: unexpected key \"" + sub + "\" for \"job\" section. expected one of \"runs-on\", \"needs\", \"steps\", \"strategy\", \"env\", \"if\" ... [syntax-check]", "В задании " + job.name + " ключ «" + sub + "» неизвестен. Проверь опечатку: правильно runs-on, needs, steps."]);
        if (sub === "needs") job.needs = m[3].replace(/[\[\]\s]/g, "").split(",").filter(Boolean);
        return;
      }
      if (sub === "steps" && /^\s*-\s+/.test(line)) {
        const sm = /^\s*-\s+(name|run|uses)\s*:\s*(.*)$/.exec(line);
        job.steps.push({ name: sm && sm[1] === "name" ? sm[2] : "", run: sm && sm[1] === "run" ? sm[2] : "", uses: sm && sm[1] === "uses" ? sm[2] : "" });
        return;
      }
      if (sub === "steps" && m && job.steps.length) {
        const st = job.steps[job.steps.length - 1];
        if (m[2] === "run") st.run = m[3];
        if (m[2] === "uses") st.uses = m[3];
        if (m[2] === "name") st.name = m[3];
        if (ind >= 10 || (st.env && ind > st.envInd)) {
          if (st.env) st.env[m[2]] = m[3];
        }
        if (m[2] === "env") { st.env = {}; st.envInd = ind; }
        return;
      }
      if (sub === "strategy" && m && m[2] === "node") job.matrix = m[3].replace(/[\[\]\s]/g, "").split(",").filter(Boolean);
      if (sub === "env" && m) job.env[m[2]] = m[3];
    });
    if (!wf.on) wf.errs.push(["ci.yml:1:1: \"on\" section is missing in workflow [syntax-check]", "Без on: GitHub не знает, когда запускать workflow."]);
    for (const j of wf.order) {
      const jb = wf.jobs[j];
      if (!("runs-on" in jb.keys)) wf.errs.push(["ci.yml:" + jb.line + ":3: \"runs-on\" section is missing in job \"" + j + "\" [syntax-check]", "Заданию " + j + " не сказано, на какой машине работать. Нужен runs-on: ubuntu-latest."]);
      if (!("steps" in jb.keys)) wf.errs.push(["ci.yml:" + jb.line + ":3: \"steps\" section is missing in job \"" + j + "\" [syntax-check]", "У задания нет шагов."]);
      for (const n of jb.needs) if (!wf.jobs[n]) wf.errs.push(["ci.yml:" + jb.line + ":3: job \"" + j + "\" needs job \"" + n + "\" which does not exist in this workflow [job-needs]", "В needs указано задание, которого нет. Проверь имя."]);
    }
    return wf;
  }
  const read = (t) => {
    const n = A().node(t, WF);
    return n && !n.d ? n.c : null;
  };
  EXT.ga = {
    WF,
    parse,
    setup(t, text) {
      let p = "";
      for (const part of DIR.split("/").filter(Boolean)) {
        p += "/" + part;
        if (!A().node(t, p)) A().putDir(t, p, "sasha");
      }
      A().putFile(t, WF, text);
      t.cwd = "/home/sasha/portal";
      return t;
    },
    last: (t) => t.ga.runs[t.ga.runs.length - 1] || null,
  };
  EXT.cmds.actionlint = (t, args) => {
    const text = read(t);
    if (text === null) return A().fail([er("no project was found in any parent directories of \".\". check workflows directory is put correctly in your Git repository", "Файлов workflow нет. Они лежат в .github/workflows в корне репозитория.")]);
    const wf = parse(text);
    if (!wf.errs.length) return A().ok([]);
    return A().fail(wf.errs.map(([a, b]) => o(".github/workflows/" + a, b, "err")));
  };
  const usesSecret = (txt) => Array.from(txt.matchAll(/secrets\.([A-Z0-9_]+)/g)).map((m) => m[1]);
  function runJob(t, wf, j, label) {
    const jb = wf.jobs[j];
    const lines = [];
    let ok = true;
    const env = Object.assign({}, jb.env);
    jb.steps.forEach((st) => Object.assign(env, st.env || {}));
    const pass = env.DB_PASS;
    for (const st of jb.steps) {
      const nm = st.name || (st.uses ? "Run " + st.uses : "Run " + st.run);
      if (!ok) { lines.push(o("  - " + nm, "Шаг пропущен: предыдущий упал.")); continue; }
      if (pass !== undefined && /npm test|psql|migrate/.test(st.run)) {
        const sec = /secrets\.([A-Z0-9_]+)/.exec(pass);
        if (sec && !t.ga.secrets[sec[1]]) {
          ok = false;
          lines.push(o("  X " + nm, "Секрет " + sec[1] + " не задан в репозитории: вместо пароля пустая строка. Задай: gh secret set " + sec[1], "err"));
          lines.push(o("    FATAL:  password authentication failed for user \"portal\"", "База не пустила: пароль пустой.", "err"));
          continue;
        }
        if (!sec) { lines.push(o("  ✓ " + nm, "Шаг прошёл, но пароль лежит в ci.yml открытым текстом. Его видит любой, у кого есть доступ к репозиторию, и он остаётся в истории git.")); continue; }
        lines.push(o("  ✓ " + nm, "Пароль пришёл из секрета. В логе он был бы заменён на ***."));
        continue;
      }
      lines.push(o("  ✓ " + nm, "Шаг выполнен."));
    }
    return { name: label, ok, lines };
  }
  function doRun(t) {
    const text = read(t) || "";
    const wf = parse(text);
    const run = { id: ++t.ga.n, jobs: [], res: "success", event: "workflow_dispatch" };
    if (wf.errs.length) {
      run.res = "startup_failure";
      run.jobs.push({ name: "Invalid workflow file", ok: false, lines: wf.errs.map(([a, b]) => o("  " + a, b, "err")) });
      t.ga.runs.push(run);
      return run;
    }
    const done = {};
    const pending = wf.order.slice();
    let guard = 0;
    while (pending.length && guard++ < 20) {
      for (const j of pending.slice()) {
        const jb = wf.jobs[j];
        if (!jb.needs.every((n) => n in done)) continue;
        pending.splice(pending.indexOf(j), 1);
        if (jb.needs.some((n) => !done[n])) {
          done[j] = false;
          run.jobs.push({ name: j, ok: null, skipped: true, after: jb.needs.slice(), lines: [o("  - " + j + " пропущен", "needs: задание, от которого оно зависит, упало, поэтому " + j + " не запускался. Так и задумано: деплой без тестов не едет.")] });
          continue;
        }
        const labels = jb.matrix ? jb.matrix.map((v) => j + " (" + v + ")") : [j];
        let all = true;
        for (const lb of labels) {
          const r = runJob(t, wf, j, lb);
          r.after = jb.needs.slice();
          if (jb.matrix && /16/.test(lb)) { r.ok = false; r.lines = [o("  X npm ci", "Node 16 устарел: пакет требует node >= 18. Эту версию стоит убрать из matrix.", "err")]; }
          all = all && r.ok;
          run.jobs.push(r);
        }
        done[j] = all;
      }
    }
    run.res = run.jobs.every((j) => j.ok !== false) ? "success" : "failure";
    t.ga.runs.push(run);
    return run;
  }
  EXT.ga.run = doRun;
  const ST = { success: "✓", failure: "X", startup_failure: "X" };
  function view(t, run, log) {
    const L = [o((ST[run.res] || "*") + " main CI · " + run.id, run.res === "success" ? "Запуск прошёл: все задания зелёные." : "Запуск упал. Ниже видно, какое задание и шаг.", run.res === "success" ? "" : "err")];
    L.push(o("JOBS", "Задания запуска. Порядок задаёт needs."));
    for (const j of run.jobs) {
      L.push(o((j.skipped ? "- " : j.ok ? "✓ " : "X ") + j.name + (j.after && j.after.length ? "  (после " + j.after.join(", ") + ")" : ""), j.skipped ? "Пропущено." : j.after && j.after.length ? "Задание ждало " + j.after.join(", ") + " и стартовало только после его успеха." : "Задание без needs стартует сразу, параллельно с другими.", j.ok === false ? "err" : ""));
      if (log || j.ok === false) L.push(...j.lines);
    }
    return L;
  }
  EXT.cmds.gh = (t, args, io) => {
    const [a, b, ...rest] = args;
    if (a === "auth" && b === "status") return A().ok([o("github.com", "Сервер GitHub."), o("  ✓ Logged in to github.com account b00x00 (keyring)", "gh вошёл в аккаунт. Токен хранится в системном хранилище, не в файле проекта.")]);
    if (a === "workflow" && b === "list") return A().ok([o("NAME  STATE   ID", "Список workflow из .github/workflows."), o("CI    active  91822", "Workflow CI включён.")]);
    if (a === "workflow" && b === "run") {
      const text = read(t);
      if (text === null) return A().fail([er("could not find any workflows named " + (rest[0] || ""), "Файла workflow нет в .github/workflows.")]);
      if (!parse(text).dispatch) return A().fail([er("HTTP 422: Workflow does not have 'workflow_dispatch' trigger", "Ручной запуск возможен, только если в on: есть workflow_dispatch.")]);
      const run = doRun(t);
      return A().ok([o("✓ Created workflow_dispatch event for ci.yml at main", "Запуск №" + run.id + " создан. Результат: gh run list и gh run view.")]);
    }
    if (a === "run" && b === "list") {
      if (!t.ga.runs.length) return A().ok([o("no runs found", "Запусков ещё не было. Запусти: gh workflow run ci.yml")]);
      return A().ok([o("STATUS  TITLE  WORKFLOW  BRANCH  EVENT              ID", "Последние запуски, новые сверху."), ...t.ga.runs.slice().reverse().map((r) => o((ST[r.res] || "*") + "       CI     CI        main    " + r.event + "  " + r.id, r.res === "success" ? "Запуск прошёл." : r.res === "startup_failure" ? "Запуск не стартовал: ошибка в самом файле workflow." : "Запуск упал. Подробности: gh run view " + r.id, r.res === "success" ? "" : "err"))]);
    }
    if (a === "run" && b === "view") {
      const id = rest.find((x) => /^\d+$/.test(x));
      const run = id ? t.ga.runs.find((r) => String(r.id) === id) : t.ga.runs[t.ga.runs.length - 1];
      if (!run) return A().fail([er("no runs found", "Запусков ещё нет.")]);
      return A().ok(view(t, run, rest.includes("--log") || rest.includes("--log-failed")));
    }
    if (a === "secret" && b === "set") {
      const name = rest.find((x) => !x.startsWith("-"));
      const bi = rest.findIndex((x) => x === "--body" || x === "-b");
      const val = bi >= 0 ? rest[bi + 1] : io.stdin ? io.stdin.join("\n") : "";
      if (!name) return A().fail([er("must pass name argument", "Укажи имя секрета: gh secret set DB_PASS --body '...'")]);
      if (!val) return A().fail([er("no body given: use --body or stdin", "Значение передают через --body или на вход команды.")]);
      t.ga.secrets[name] = val;
      return A().ok([o("✓ Set Actions secret " + name + " for b00x00/portal", "Секрет сохранён в настройках репозитория. В workflow он доступен как ${{ secrets." + name + " }}, а в логах заменяется на ***.")]);
    }
    if (a === "secret" && b === "list") {
      const k = Object.keys(t.ga.secrets);
      if (!k.length) return A().ok([o("no secrets found", "Секретов в репозитории нет.")]);
      return A().ok([o("NAME     UPDATED", "Значения секретов gh не показывает никогда, только имена."), ...k.map((s) => o(s + "  less than a minute ago", "Секрет есть, значение скрыто."))]);
    }
    return A().fail([er("unknown command \"" + args.join(" ") + "\" for \"gh\"", "В тренажёре: gh workflow list|run, gh run list|view [--log], gh secret set|list, gh auth status.")]);
  };
}
