// Модуль «jk» (Jenkins): учебный jenkins-cli.jar через команду java.
// java -jar jenkins-cli.jar [-s URL] [-auth ...] <команда>: who-am-i, list-jobs, declarative-linter, build, console.
// Сборка читает Jenkinsfile из папки задания и Shared Library из /home/sasha/jenkins-lib/vars.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);

  EXT.stateInit.push((t) => {
    t.jk = {
      labels: ["linux", "docker"],
      jobs: { portal: { dir: "/home/sasha/portal" } },
      n: 41,
      last: {},
    };
  });

  // поиск парной закрывающей скобки
  function block(text, openIdx) {
    let d = 0;
    for (let i = openIdx; i < text.length; i++) {
      if (text[i] === "{") d++;
      else if (text[i] === "}") {
        d--;
        if (!d) return text.slice(openIdx + 1, i);
      }
    }
    return null;
  }
  function lineOf(text, idx) {
    return text.slice(0, idx).split("\n").length;
  }
  const SECTIONS = ["agent", "stages", "environment", "options", "parameters", "triggers", "tools", "post", "when", "libraries", "input"];

  // Возвращает массив ошибок в формате настоящего линтера Jenkins (пусто — всё хорошо)
  function lint(text) {
    const errs = [];
    const pm = /^\s*pipeline\s*\{/m.exec(text);
    if (!pm) return ["Jenkinsfile content does not contain the 'pipeline' step"];
    const body = block(text, text.indexOf("{", pm.index)) || "";
    const top = [];
    let d = 0;
    // секции верхнего уровня внутри pipeline { }
    const re = /([A-Za-z]+)\s*(\([^)]*\))?\s*\{|[{}]/g;
    let m;
    while ((m = re.exec(body))) {
      if (m[0] === "}") d--;
      else if (m[0] === "{") d++;
      else {
        if (d === 0) top.push({ name: m[1], idx: m.index });
        d++;
      }
    }
    const pl = lineOf(text, pm.index);
    const off = text.indexOf("{", pm.index) + 1;
    for (const s of top) if (!SECTIONS.includes(s.name)) errs.push('WorkflowScript: ' + lineOf(text, off + s.idx) + ': Undefined section "' + s.name + '" @ line ' + lineOf(text, off + s.idx) + ", column 3.");
    if (!/^\s*agent\b/m.test(body)) errs.push('WorkflowScript: ' + pl + ': Missing required section "agent" @ line ' + pl + ", column 1.");
    if (!top.some((s) => s.name === "stages")) errs.push('WorkflowScript: ' + pl + ': Missing required section "stages" @ line ' + pl + ", column 1.");
    const st = /stage\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\{/g;
    while ((m = st.exec(text))) {
      const b = block(text, m.index + m[0].length - 1) || "";
      if (!/\b(steps|parallel|stages|matrix)\s*\{/.test(b)) {
        const ln = lineOf(text, m.index);
        errs.push('WorkflowScript: ' + ln + ': Nothing to execute within stage "' + m[1] + '" @ line ' + ln + ", column 9.");
      }
    }
    return errs;
  }
  EXT.jkLint = lint;

  function libSteps(t) {
    const dir = A().node(t, "/home/sasha/jenkins-lib/vars");
    if (!dir || !dir.d) return [];
    return Object.keys(dir.ch)
      .filter((f) => f.endsWith(".groovy") && /def\s+call\s*\(/.test(dir.ch[f].c || ""))
      .map((f) => f.replace(/\.groovy$/, ""));
  }
  const BUILTIN = ["sh", "echo", "checkout", "git", "withCredentials", "credentials", "junit", "archiveArtifacts", "timeout", "retry", "script", "dir", "input", "error", "sleep", "stash", "unstash", "cleanWs", "usernamePassword", "string", "sshagent", "parallel", "node", "stage", "library", "readFile", "writeFile", "fileExists", "deleteDir", "catchError", "env", "steps", "post", "always", "success", "failure", "agent", "label", "docker", "image", "when", "branch", "environment", "options", "stages", "pipeline", "any", "none", "file", "sshUserPrivateKey", "params", "currentBuild"];

  function runBuild(t, job) {
    const j = t.jk.jobs[job];
    const n = ++t.jk.n;
    const lines = [];
    const L = (s, e, c) => lines.push(o(s, e, c));
    const f = A().node(t, j.dir + "/Jenkinsfile");
    L("Started by user sasha", "Сборку запустил пользователь sasha (через jenkins-cli).");
    if (!f || f.d) {
      L("ERROR: /var/lib/jenkins/workspace/" + job + "@script/Jenkinsfile not found", "В репозитории задания нет Jenkinsfile. Jenkins не знает, что делать.", "err");
      L("Finished: FAILURE", "Итог сборки: провал.", "err");
      return { res: "FAILURE", n, lines };
    }
    const text = f.c || "";
    L("Obtained Jenkinsfile from git ssh://git@gitlab.reaktiv.local/web/" + job + ".git", "Jenkins взял Jenkinsfile из репозитория проекта: конвейер хранится вместе с кодом.");
    const errs = lint(text);
    if (errs.length) {
      L("org.codehaus.groovy.control.MultipleCompilationErrorsException: startup failed:", "Jenkins не смог даже разобрать Jenkinsfile: ошибка синтаксиса, ни один этап не запущен.", "err");
      for (const e of errs) L(e, "Строка и причина ошибки. Исправь Jenkinsfile и запусти снова.", "err");
      L("Finished: FAILURE", "Итог сборки: провал на этапе разбора файла.", "err");
      return { res: "FAILURE", n, lines };
    }
    const lib = /@Library\(\s*['"]([^'"@]+)/.exec(text);
    const steps = lib && lib[1] === "reaktiv-lib" ? libSteps(t) : [];
    if (lib) {
      if (lib[1] !== "reaktiv-lib") {
        L("ERROR: Could not find any definition of libraries [" + lib[1] + "]", "Библиотеки с таким именем нет в настройках Jenkins (Manage Jenkins → System → Global Pipeline Libraries).", "err");
        L("Finished: FAILURE", "Итог: провал.", "err");
        return { res: "FAILURE", n, lines };
      }
      L("Loading library reaktiv-lib@main", "Jenkins подгрузил Shared Library reaktiv-lib, ветку main.");
    }
    const lm = /agent\s*\{\s*label\s+['"]([^'"]+)['"]/.exec(text);
    const label = lm ? lm[1] : null;
    L("[Pipeline] Start of Pipeline", "Начало конвейера.");
    if (label && !t.jk.labels.includes(label)) {
      L("[Pipeline] node", "Конвейер просит агент (машину для сборки).");
      L("Still waiting to schedule task", "Сборка стоит в очереди: подходящего агента нет.", "warn");
      L("There are no nodes with the label ‘" + label + "’", "Ни у одного агента нет метки «" + label + "». Обычно это опечатка в label или агент выключен.", "err");
      L("Aborted by sasha", "В тренажёре мы не ждём вечно: сборку сняли из очереди вручную.");
      L("Finished: ABORTED", "Итог: прервана, ни один этап не выполнился.", "warn");
      return { res: "ABORTED", n, lines };
    }
    L("[Pipeline] node", "Конвейер занял агент.");
    L("Running on " + (label === "docker" ? "agent-docker-1" : label === "linux" ? "agent-linux-1" : "Jenkins") + " in /var/lib/jenkins/workspace/" + job, "На какой машине и в какой папке идёт сборка.");
    if (/credentials\(\s*['"]([^'"]+)/.test(text) || /withCredentials/.test(text)) L("Masking supported pattern matches of $DB_PASS", "Jenkins будет заменять значение секрета на **** во всём логе.");
    // вызовы шагов: имя( ... ) в начале строки внутри steps
    const used = [...text.matchAll(/^\s*([a-z][A-Za-z0-9_]*)\s*[\(']/gm)].map((m) => m[1]);
    const unknown = used.find((u) => !BUILTIN.includes(u) && !steps.includes(u));
    const stages = [...text.matchAll(/stage\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const s of stages) {
      L("[Pipeline] { (" + s + ")", "Начался этап «" + s + "».");
      const sb = (() => {
        const i = text.search(new RegExp("stage\\s*\\(\\s*['\"]" + s.replace(/[.*+?^$()|[\]\\]/g, "\\$&") + "['\"]"));
        return block(text, text.indexOf("{", i)) || "";
      })();
      if (unknown && new RegExp("^\\s*" + unknown + "\\s*[\\(']", "m").test(sb)) {
        L("java.lang.NoSuchMethodError: No such DSL method '" + unknown + "' found among steps [archiveArtifacts, checkout, echo, junit, sh, withCredentials, ...]", "Jenkins не знает шага «" + unknown + "»: опечатка в имени или нет файла vars/" + unknown + ".groovy в библиотеке.", "err");
        L("[Pipeline] }", "Этап закончился ошибкой.");
        L("Finished: FAILURE", "Итог сборки: провал.", "err");
        return { res: "FAILURE", n, lines };
      }
      for (const sh of [...sb.matchAll(/^\s*sh\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]).slice(0, 2)) L("+ " + sh.replace(/\$DB_PASS/g, "****"), "Команда оболочки, которую выполнил агент. Секреты в логе закрыты звёздочками.");
      for (const u of steps) if (new RegExp("^\\s*" + u + "\\s*[\\(']", "m").test(sb)) L("[Pipeline] echo", "Шаг из библиотеки reaktiv-lib (vars/" + u + ".groovy) выполнился.");
      L("[Pipeline] }", "Этап «" + s + "» закончился.");
    }
    L("[Pipeline] End of Pipeline", "Конец конвейера.");
    L("Finished: SUCCESS", "Итог сборки: успех.", "ok");
    return { res: "SUCCESS", n, lines };
  }

  EXT.cmds.java = (t, args, io) => {
    if (args[0] === "-version" || args[0] === "--version")
      return A().ok([o('openjdk version "17.0.13" 2024-10-15', "Установлена Java 17. Она нужна, чтобы запускать jenkins-cli.jar.")]);
    if (args[0] !== "-jar" || !/jenkins-cli\.jar$/.test(args[1] || ""))
      return A().fail([er("Error: Unable to access jarfile " + (args[1] || ""), "В тренажёре через java запускается только jenkins-cli.jar: java -jar jenkins-cli.jar команда")]);
    const rest = [];
    for (let i = 2; i < args.length; i++) {
      if (!rest.length && (args[i] === "-s" || args[i] === "-auth")) i++;
      else if (!rest.length && (args[i] === "-webSocket" || args[i] === "-http")) continue;
      else rest.push(args[i]);
    }
    const cmd = rest[0];
    if (!cmd) return A().fail([er("Neither -s nor the JENKINS_URL env var is specified.", "Нужна команда: who-am-i, list-jobs, build, console, declarative-linter. Адрес сервера уже лежит в JENKINS_URL.")]);
    if (cmd === "who-am-i") return A().ok([o("Authenticated as: sasha", "Под каким пользователем jenkins-cli вошёл (по токену API)."), o("Authorities:", "Какие права у пользователя."), o("  authenticated", "Пользователь вошёл в систему.")]);
    if (cmd === "list-jobs") return A().ok(Object.keys(t.jk.jobs).map((j) => o(j, "Задание (job) на сервере Jenkins.")));
    if (cmd === "declarative-linter") {
      if (!io.stdin) return A().fail([er("ERROR: Jenkinsfile is expected on standard input", "Передай файл на вход: cat Jenkinsfile | java -jar jenkins-cli.jar declarative-linter")]);
      const errs = lint(io.stdin.join("\n"));
      if (!errs.length) return A().ok([o("Jenkinsfile successfully validated.", "Синтаксис Declarative Pipeline правильный. Логику шагов линтер не проверяет.", "ok")]);
      return A().fail([o("Errors encountered validating Jenkinsfile:", "Линтер нашёл ошибки синтаксиса. Ниже номер строки и причина.", "err"), ...errs.map((e) => o(e, "Номер строки и что не так. Исправь и проверь ещё раз.", "err"))]);
    }
    if (cmd === "build" || cmd === "console") {
      const job = rest[1];
      if (!job || !t.jk.jobs[job]) return A().fail([er("ERROR: No such job '" + (job || "") + "'", "Такого задания нет. Список: java -jar jenkins-cli.jar list-jobs")]);
      if (cmd === "console") {
        const last = t.jk.last[job];
        if (!last) return A().fail([er("ERROR: No builds yet", "У задания ещё не было сборок. Запусти build.")]);
        return A().ok(last.lines.slice());
      }
      const r = runBuild(t, job);
      t.jk.last[job] = r;
      const sync = rest.includes("-s") || rest.includes("-f"),
        verbose = rest.includes("-v");
      if (!sync && !verbose) return A().ok([]);
      const outl = [o("Started " + job + " #" + r.n, "Сборка №" + r.n + " поставлена и запущена.")];
      if (verbose) outl.push(...r.lines);
      outl.push(o("Completed " + job + " #" + r.n + " : " + r.res, r.res === "SUCCESS" ? "Сборка прошла успешно." : "Сборка не прошла. Подробности в выводе с ключом -v или в console.", r.res === "SUCCESS" ? "ok" : "err"));
      return { out: outl, code: r.res === "SUCCESS" ? 0 : r.res === "ABORTED" ? 3 : 4 };
    }
    return A().fail([er('ERROR: No such command ' + cmd, "Команды: who-am-i, list-jobs, build, console, declarative-linter.")]);
  };
}
