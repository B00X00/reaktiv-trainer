// Модуль an2: инвентарь, плейбуки, идемпотентность, handlers, vault.
// ansible и ansible-playbook расширяются обёрткой и на простых случаях зовут orig.
const { out, err, ok, fail, opt, node, putFile } = EXT.api;
const { theory, q, c, x } = EXT.dsl;

const KNOWN = new Set(["web01", "web02", "db01"]);
const MODS = new Set(["apt", "package", "copy", "service", "template", "shell", "command", "debug"]);
const VALUE_OPTS = new Set([
  "-i",
  "--inventory",
  "-m",
  "--module-name",
  "-a",
  "--args",
  "-u",
  "--user",
  "-l",
  "--limit",
  "-e",
  "--extra-vars",
  "--become-user",
]);

const INV = `[web]
web01 ansible_host=10.20.1.15
web02 ansible_host=10.20.1.16

[db]
db01 ansible_host=10.20.3.7

[web:vars]
ansible_user=deploy

[db:vars]
ansible_user=postgres

[reaktiv:children]
web
db
`;

function stripQuotes(v) {
  v = String(v == null ? "" : v).trim();
  if (
    (v.startsWith('"') && v.endsWith('"') && v.length >= 2) ||
    (v.startsWith("'") && v.endsWith("'") && v.length >= 2)
  )
    return v.slice(1, -1);
  return v;
}

function positional(args) {
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (VALUE_OPTS.has(a)) {
      i++;
      continue;
    }
    if (a.startsWith("-")) continue;
    pos.push(a);
  }
  return pos;
}

function extraVars(args) {
  const v = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== "-e" && args[i] !== "--extra-vars") continue;
    const s = args[++i] || "";
    const eq = s.indexOf("=");
    if (eq > 0) v[s.slice(0, eq)] = s.slice(eq + 1);
  }
  return v;
}

function parseInv(text) {
  const groups = {};
  const hostVars = {};
  let section = "ungrouped";
  let kind = "hosts";
  const ensure = (name) => (groups[name] = groups[name] || { hosts: [], children: [], vars: {} });
  ensure("ungrouped");
  for (const raw of String(text || "").split(/\r?\n/)) {
    const b = raw.trim();
    if (!b || b.startsWith("#") || b.startsWith(";")) continue;
    const h = /^\[([^\]:]+)(?::(children|vars))?\]$/.exec(b);
    if (h) {
      section = h[1];
      kind = h[2] || "hosts";
      ensure(section);
      continue;
    }
    ensure(section);
    if (kind === "children") groups[section].children.push(b.split(/\s+/)[0]);
    else if (kind === "vars") {
      const eq = b.indexOf("=");
      if (eq > 0) groups[section].vars[b.slice(0, eq).trim()] = b.slice(eq + 1).trim();
    } else {
      const parts = b.split(/\s+/);
      const name = parts[0];
      groups[section].hosts.push(name);
      for (const p of parts.slice(1)) {
        const eq = p.indexOf("=");
        if (eq > 0) {
          hostVars[name] = hostVars[name] || {};
          hostVars[name][p.slice(0, eq)] = p.slice(eq + 1);
        }
      }
    }
  }
  return { groups, hostVars };
}

function allHosts(inv) {
  const acc = [];
  const seen = new Set();
  for (const g of Object.values(inv.groups)) {
    for (const h of g.hosts) {
      if (seen.has(h)) continue;
      seen.add(h);
      acc.push(h);
    }
  }
  return acc;
}

function hostsIn(inv, name, stack, acc, seen) {
  if (!name || stack.includes(name)) return;
  const g = inv.groups[name];
  if (!g) return;
  for (const h of g.hosts) {
    if (seen.has(h)) continue;
    seen.add(h);
    acc.push(h);
  }
  for (const child of g.children) hostsIn(inv, child, stack.concat(name), acc, seen);
}

function resolve(inv, pattern) {
  const acc = [];
  const seen = new Set();
  for (const part of String(pattern || "").split(",")) {
    const p = part.trim();
    if (!p) continue;
    if (p === "all" || p === "*") {
      for (const h of allHosts(inv)) {
        if (seen.has(h)) continue;
        seen.add(h);
        acc.push(h);
      }
    } else if (inv.groups[p]) hostsIn(inv, p, [], acc, seen);
    else if (allHosts(inv).includes(p) && !seen.has(p)) {
      seen.add(p);
      acc.push(p);
    }
  }
  return acc;
}

function hostInGroup(inv, host, name, stack) {
  const g = inv.groups[name];
  if (!g || (stack || []).includes(name)) return false;
  if (g.hosts.includes(host)) return true;
  return g.children.some((c) => hostInGroup(inv, host, c, (stack || []).concat(name)));
}

function varsFor(inv, host, playVars, extra) {
  const v = {};
  const names = Object.keys(inv.groups);
  for (const name of names) {
    const g = inv.groups[name];
    if (g.children.length && hostInGroup(inv, host, name)) Object.assign(v, g.vars);
  }
  for (const name of names) {
    if (inv.groups[name].hosts.includes(host)) Object.assign(v, inv.groups[name].vars);
  }
  Object.assign(v, inv.hostVars[host] || {}, playVars || {}, extra || {});
  return v;
}

function render(str, vars) {
  let missing = "";
  const text = String(str || "").replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (_, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) {
      missing = name;
      return "";
    }
    return String(vars[name]);
  });
  if (missing) return { error: "variable '" + missing + "' is not set" };
  return { text };
}

function parsePlaybook(text) {
  const plays = [];
  let play = null;
  let block = null;
  let cur = null;
  const skipKey = new Set(["when", "tags", "register", "listen", "become", "vars", "loop", "ignore_errors", "with_items"]);
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#") || raw.trim() === "---") continue;
    const indent = raw.match(/^ */)[0].length;
    const line = raw.trim();
    if (indent === 0 && line.startsWith("- hosts:")) {
      play = {
        hosts: stripQuotes(line.slice(line.indexOf(":") + 1)),
        become: false,
        tasks: [],
        handlers: [],
        vars: {},
      };
      plays.push(play);
      block = null;
      cur = null;
      continue;
    }
    if (!play) continue;
    if (indent === 2 && line.startsWith("become:")) {
      play.become = /^(true|yes)$/i.test(stripQuotes(line.slice(line.indexOf(":") + 1)));
      continue;
    }
    if (indent === 2 && (line === "tasks:" || line === "handlers:" || line === "vars:")) {
      block = line.slice(0, -1);
      cur = null;
      continue;
    }
    if (block === "vars" && indent >= 4 && line.includes(":")) {
      const i = line.indexOf(":");
      play.vars[line.slice(0, i).trim()] = stripQuotes(line.slice(i + 1));
      continue;
    }
    if ((block === "tasks" || block === "handlers") && line.startsWith("- name:")) {
      cur = { name: stripQuotes(line.slice(7)), module: "", args: {}, notify: "", changed_when: "" };
      play[block].push(cur);
      continue;
    }
    if (!cur) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim();
    if (key === "notify") {
      cur.notify = stripQuotes(val);
      continue;
    }
    if (key === "changed_when") {
      cur.changed_when = stripQuotes(val);
      continue;
    }
    if (skipKey.has(key)) continue;
    if (!val) {
      if (indent >= 6) cur.module = key;
      continue;
    }
    if (indent >= 8 && cur.module) {
      cur.args[key] = stripQuotes(val);
      continue;
    }
    if (indent >= 6) {
      cur.module = key;
      const free = stripQuotes(val);
      cur.args._free = free;
      for (const part of free.split(/\s+/)) {
        const eq = part.indexOf("=");
        if (eq > 0) cur.args[part.slice(0, eq)] = part.slice(eq + 1);
      }
    }
  }
  return plays;
}

function ensureState(t) {
  if (t.flags.an2state) return t.flags.an2state;
  const p = t.flags.an2preload || {};
  const pk = p.pk || {};
  t.flags.an2state = {
    pk: {
      web01: Object.assign({ nginx: true, postgresql: false }, pk.web01),
      web02: Object.assign({ nginx: true, postgresql: false }, pk.web02),
      db01: Object.assign({ nginx: false, postgresql: true }, pk.db01),
    },
    svc: {
      web01: {
        nginx: { state: "started", enabled: true },
        postgresql: { state: "stopped", enabled: false },
      },
      web02: { nginx: { state: "started", enabled: true } },
      db01: {
        nginx: { state: "stopped", enabled: false },
        postgresql: { state: "started", enabled: true },
      },
    },
    files: Object.assign({}, p.files || {}),
  };
  return t.flags.an2state;
}

function needsRoot(dest) {
  return /^\/(etc|usr|var|opt|root|boot)(\/|$)/.test(dest || "");
}

function failed(host, msg, why) {
  return {
    status: "failed",
    lines: [
      err(
        host + ' | FAILED! => {"changed": false, "msg": "' + msg + '"}',
        why || "Задача остановилась с ошибкой: " + msg,
      ),
    ],
  };
}

function markStatus(host, status, explain) {
  if (status === "changed")
    return [out("changed: [" + host + "]", explain, "ok")];
  if (status === "ok") return [out("ok: [" + host + "]", explain, "ok")];
  return [out("ok: [" + host + "]", explain, "ok")];
}

function applyModule(t, stt, host, task, become, vars, check, diffOn) {
  const mod = task.module === "package" ? "apt" : task.module;
  if (mod === "debug") {
    const rendered = render(task.args.msg || task.args._free || "", vars);
    if (rendered.error) return failed(host, rendered.error, "В шаблоне или msg нет такой переменной.");
    return {
      status: "ok",
      lines: [
        out(
          "ok: [" + host + '] => {"msg": "' + rendered.text + '"}',
          "Модуль debug только печатает значение, файлы на " + host + " не трогает.",
          "ok",
        ),
      ],
    };
  }
  if (mod === "shell" || mod === "command") {
    const changed = String(task.changed_when).toLowerCase() !== "false";
    const what = task.args._free || task.args.cmd || "команда";
    return {
      status: changed ? "changed" : "ok",
      lines: markStatus(
        host,
        changed ? "changed" : "ok",
        changed
          ? "Модуль " + mod + " не сверяет итог с фактом: «" + what + "» каждый раз считается изменением."
          : "changed_when: false заставляет " + mod + " писать ok, даже если команда отработала.",
      ),
    };
  }
  if (mod === "apt") {
    const name = task.args.name;
    const state = task.args.state || "present";
    if (!name) return failed(host, "missing required arguments: name", "У модуля apt обязателен аргумент name.");
    if (!become)
      return failed(
        host,
        "Failed to lock apt for exclusive operation: E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)",
        "apt без become не может взять lock dpkg: нужен root, в плее пишут become: true.",
      );
    if (state !== "present" && state !== "absent" && state !== "installed")
      return failed(
        host,
        "value of state must be one of: absent, present, got: " + state,
        "У apt состояние пакета — present или absent. started относится к модулю service.",
      );
    stt.pk[host] = stt.pk[host] || {};
    const have = !!stt.pk[host][name];
    const want = state !== "absent";
    if (have === want)
      return {
        status: "ok",
        lines: markStatus(
          host,
          "ok",
          want
            ? "Пакет " + name + " на " + host + " уже установлен, apt ничего не делает."
            : "Пакета " + name + " на " + host + " и так нет.",
        ),
      };
    if (!check) stt.pk[host][name] = want;
    return {
      status: "changed",
      lines: markStatus(
        host,
        "changed",
        want ? "Пакет " + name + " установлен на " + host + "." : "Пакет " + name + " снят с " + host + ".",
      ),
    };
  }
  if (mod === "service") {
    const name = task.args.name;
    const state = task.args.state || "started";
    if (!name) return failed(host, "missing required arguments: name", "У модуля service обязателен аргумент name.");
    if (!become)
      return failed(
        host,
        "Unable to start service " + name + ": Interactive authentication required.",
        "Сервисом systemd управляет root. Без become polkit просит пароль и задача падает.",
      );
    if (!["started", "stopped", "restarted", "reloaded"].includes(state))
      return failed(
        host,
        "value of state must be one of: reloaded, restarted, started, stopped, got: " + state,
        "state: present — это про пакет (apt), не про сервис. Для service нужно started или stopped.",
      );
    stt.svc[host] = stt.svc[host] || {};
    const svc = stt.svc[host][name];
    if (!svc)
      return failed(
        host,
        "Could not find the requested service " + name + ": host",
        "Юнита " + name + " на " + host + " нет. Сначала пакет, потом service.",
      );
    let changed = false;
    let why = "Сервис " + name + " на " + host + " уже в нужном состоянии.";
    if (state === "restarted" || state === "reloaded") {
      changed = true;
      why = "state: " + state + " всегда меняет сервис: " + name + " на " + host + " перезапускают.";
      if (!check) svc.state = "started";
    } else if (svc.state !== state) {
      changed = true;
      why = "Сервис " + name + " на " + host + " переведён в состояние " + state + ".";
      if (!check) svc.state = state;
    }
    if (task.args.enabled != null && task.args.enabled !== "") {
      const want = /^(true|yes)$/i.test(task.args.enabled);
      if (!!svc.enabled !== want) {
        changed = true;
        why = "Автозапуск " + name + " на " + host + (want ? " включён." : " выключен.");
        if (!check) svc.enabled = want;
      }
    }
    return { status: changed ? "changed" : "ok", lines: markStatus(host, changed ? "changed" : "ok", why) };
  }
  if (mod === "copy" || mod === "template") {
    const dest = task.args.dest;
    if (!dest) return failed(host, "missing required arguments: dest", "Нужен путь dest, куда положить файл.");
    if (needsRoot(dest) && !become)
      return failed(
        host,
        "Failed to get information on remote file (" + dest + "): Permission denied",
        "Каталог " + dest + " принадлежит root. Без become: true запись в /etc не получится.",
      );
    let raw = task.args.content;
    if ((raw == null || raw === "") && task.args.src) {
      const srcNode = node(t, task.args.src);
      if (!srcNode || srcNode.d)
        return failed(
          host,
          "Could not find or access '" + task.args.src + "' on the Ansible Controller",
          "Файл src лежит на управляющей машине, рядом с плейбуком, и этого пути нет.",
        );
      raw = srcNode.c;
    }
    if (raw == null || raw === "")
      return failed(host, "missing required arguments: src or content", "Укажи src или content, иначе модулю нечего записывать.");
    let text = raw;
    if (mod === "template") {
      const rendered = render(raw, vars);
      if (rendered.error) return failed(host, rendered.error, "В шаблоне переменная не задана ни в vars, ни в -e.");
      text = rendered.text;
    }
    const key = host + ":" + dest;
    const prev = Object.prototype.hasOwnProperty.call(stt.files, key) ? stt.files[key] : null;
    const lines = [];
    if (prev === text)
      return {
        status: "ok",
        lines: markStatus(host, "ok", "Файл " + dest + " на " + host + " уже содержит нужный текст."),
      };
    if (diffOn) {
      lines.push(out("--- before: " + dest, "Так файл выглядел до задачи."));
      lines.push(out("+++ after: " + dest, "Так он будет выглядеть после задачи."));
      lines.push(out("-" + (prev == null ? "" : prev), prev == null ? "Файла ещё не было." : "Старое содержимое."));
      lines.push(out("+" + text, "Новое содержимое."));
    }
    if (!check) stt.files[key] = text;
    lines.push(
      ...markStatus(
        host,
        "changed",
        (mod === "template" ? "Шаблон отрисован и записан в " : "Файл скопирован в ") + dest + " на " + host + ".",
      ),
    );
    return { status: "changed", lines };
  }
  return failed(host, "unsupported module " + mod, "Этот модуль в тренажёре не разбирается.");
}

function isStockSite(text) {
  return (
    text.includes("Установить nginx") &&
    text.includes("Запустить nginx") &&
    !/\b(copy|template|shell|command|handlers|notify|debug|yum|dnf):/.test(text)
  );
}

function runPlaybook(t, args, text) {
  const lines = [];
  const check = args.includes("--check") || args.includes("-C");
  const diffOn = args.includes("--diff") || args.includes("-D");
  const invPath = opt(args, "-i", "--inventory");
  const invNode = invPath ? node(t, invPath) : null;
  if (!invPath || !invNode || invNode.d)
    return fail([
      err(
        "[WARNING]: Unable to parse " + (invPath || "/etc/ansible/hosts") + " as an inventory source",
        "Не найден файл инвентаря. Укажи его ключом -i.",
      ),
    ]);
  const inv = parseInv(invNode.c || "");
  const extra = extraVars(args);
  const limit = opt(args, "-l", "--limit");
  const plays = parsePlaybook(text);
  if (!plays.length)
    return fail([
      err("ERROR! Syntax Error while loading YAML.", "В плейбуке нужны ключи hosts и tasks, отступы — пробелами."),
    ]);
  const stt = ensureState(t);
  let changedSum = 0;
  let failedSum = 0;
  let matched = 0;
  let handlerRan = false;
  let error = false;
  let sawNotify = false;
  let anyNoted = false;
  for (const play of plays) {
    let hosts = resolve(inv, play.hosts);
    if (limit) {
      const allow = new Set(resolve(inv, limit));
      hosts = hosts.filter((h) => allow.has(h));
    }
    lines.push(out("PLAY [" + play.hosts + "] *****************************", "Начало плейя для шаблона " + play.hosts + "."));
    if (!hosts.length) {
      lines.push(
        out(
          "[WARNING]: Could not match supplied host pattern, ignoring: " + play.hosts,
          "В инвентаре нет хоста или группы " + play.hosts + ".",
          "warn",
        ),
      );
      lines.push(out("skipping: no hosts matched", "Ни один сервер не попал в плей, задачи не запускались."));
      continue;
    }
    matched += hosts.length;
    const rec = {};
    const alive = [];
    lines.push(out("TASK [Gathering Facts] ****", "Сбор фактов: есть ли SSH на каждый хост плейя."));
    for (const h of hosts) {
      rec[h] = { ok: 0, changed: 0, failed: 0, unr: 0 };
      if (!KNOWN.has(h)) {
        lines.push(
          err(
            h + ' | UNREACHABLE! => {"msg": "Could not resolve hostname ' + h + '"}',
            "До " + h + " нет SSH: такое имя в лаборатории не отвечает.",
          ),
        );
        rec[h].unr++;
      } else {
        lines.push(out("ok: [" + h + "]", "Хост " + h + " доступен, факты собраны.", "ok"));
        rec[h].ok++;
        alive.push(h);
      }
    }
    const noted = {};
    let playError = false;
    for (const task of play.tasks) {
      if (playError) break;
      lines.push(
        out(
          "TASK [" + (task.name || task.module) + "] ****",
          "Задача «" + (task.name || task.module) + "», модуль " + (task.module || "без имени") + ".",
        ),
      );
      if (!task.module || !MODS.has(task.module)) {
        lines.push(
          err(
            "ERROR! couldn't resolve module/action '" +
              (task.module || "") +
              "'. This often indicates a misspelling, missing collection, or incorrect module path.",
            "Имя модуля написано с ошибкой. На Ubuntu пакет ставят модулем apt, не выдуманным именем.",
          ),
        );
        error = true;
        failedSum++;
        playError = true;
        break;
      }
      if (task.notify) sawNotify = true;
      for (const h of alive) {
        if (rec[h].failed) continue;
        const res = applyModule(t, stt, h, task, play.become, varsFor(inv, h, play.vars, extra), check, diffOn);
        lines.push(...res.lines);
        if (res.status === "ok" || res.status === "changed") rec[h].ok++;
        if (res.status === "changed") rec[h].changed++;
        if (res.status === "failed") {
          rec[h].failed++;
          continue;
        }
        if (res.status === "changed" && task.notify) {
          noted[task.notify] = noted[task.notify] || [];
          if (!noted[task.notify].includes(h)) noted[task.notify].push(h);
          anyNoted = true;
        }
      }
    }
    if (!playError) {
      const missing = Object.keys(noted).filter((n) => !play.handlers.some((h) => h.name === n));
      if (missing.length) {
        for (const n of missing)
          lines.push(
            err(
              "ERROR! The requested handler '" +
                n +
                "' was not found in either the main handlers list nor in the listening handlers list",
              "notify ищет handler по имени буква в букву, включая заглавные буквы.",
            ),
          );
        error = true;
        failedSum++;
      } else {
        for (const handler of play.handlers) {
          const hs = noted[handler.name];
          if (!hs || !hs.length) continue;
          lines.push(
            out(
              "RUNNING HANDLER [" + handler.name + "] ****",
              check
                ? "Режим --check: обработчик «" + handler.name + "» был бы вызван, сервер не меняли."
                : "Обработчик «" + handler.name + "» запущен один раз в конце плейя, потому что задача была changed.",
            ),
          );
          if (!check) handlerRan = true;
          for (const h of hs) {
            const res = applyModule(
              t,
              stt,
              h,
              handler,
              play.become,
              varsFor(inv, h, play.vars, extra),
              check,
              diffOn,
            );
            lines.push(...res.lines);
            if (res.status === "ok" || res.status === "changed") rec[h].ok++;
            if (res.status === "changed") rec[h].changed++;
            if (res.status === "failed") rec[h].failed++;
          }
        }
      }
    }
    lines.push(out("PLAY RECAP ****", "Сводка: ok включает и changed, failed — ошибки, unreachable — нет SSH."));
    for (const h of hosts) {
      const r = rec[h];
      changedSum += r.changed;
      failedSum += r.failed;
      lines.push(
        out(
          h.padEnd(16) +
            ": ok=" +
            r.ok +
            "  changed=" +
            r.changed +
            "  unreachable=" +
            r.unr +
            "  failed=" +
            r.failed,
          r.failed
            ? "На " + h + " задача упала, смотри FAILED выше."
            : r.unr
              ? "До " + h + " не достучались."
              : r.changed
                ? "На " + h + " что-то изменили."
                : "На " + h + " всё уже совпало с описанием, изменений не было.",
          r.failed || r.unr ? "err" : "ok",
        ),
      );
    }
  }
  t.flags.an2last = { check: check, failed: failedSum, changedSum, handler: handlerRan, matched, error };
  if (!check) {
    t.flags.an2real = (Number(t.flags.an2real) || 0) + 1;
    if (changedSum > 0) t.flags.an2sawChanged = true;
    if (sawNotify && !anyNoted && failedSum === 0 && !error && matched > 0) t.flags.an2quiet = true;
  }
  return error || failedSum > 0 ? { out: lines, code: 2 } : ok(lines);
}

function runAdhoc(t, args, src) {
  const mod = src.mod || "ping";
  let inv;
  let inlineHosts = null;
  if (src.inline) {
    inlineHosts = src.inline
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    inv = parseInv(inlineHosts.map((h) => h).join("\n"));
    inv.groups.adhoc = { hosts: inlineHosts.slice(), children: [], vars: {} };
  } else inv = parseInv(src.text || "");
  const pattern = positional(args)[0] || "all";
  const hosts =
    inlineHosts && (pattern === "all" || pattern === "*")
      ? inlineHosts.slice()
      : resolve(inv, pattern);
  if (!hosts.length)
    return fail([
      err("[WARNING]: No hosts matched, nothing to do", "Ни один сервер не подошёл. Проверь имя группы в инвентаре."),
    ]);
  if (mod !== "ping") {
    const become = args.includes("-b") || args.includes("--become");
    const free = opt(args, "-a", "--args") || "";
    const task = { name: mod, module: mod, args: { _free: free }, notify: "", changed_when: "" };
    for (const part of free.split(/\s+/)) {
      const eq = part.indexOf("=");
      if (eq > 0) task.args[part.slice(0, eq)] = part.slice(eq + 1);
    }
    const stt = ensureState(t);
    const lines = [
      out("PLAY [" + pattern + "] *****************************", "Разовый запуск модуля " + mod + " на " + pattern + "."),
    ];
    let failedN = 0;
    for (const h of hosts) {
      if (!KNOWN.has(h)) {
        lines.push(
          err(
            h + ' | UNREACHABLE! => {"msg": "Could not resolve hostname ' + h + '"}',
            "До " + h + " нет SSH.",
          ),
        );
        failedN++;
        continue;
      }
      const res = applyModule(t, stt, h, task, become, varsFor(inv, h, {}, extraVars(args)), false, false);
      lines.push(...res.lines);
      if (res.status === "failed") failedN++;
    }
    return failedN ? { out: lines, code: 2 } : ok(lines);
  }
  const lines = hosts.map((h) =>
    KNOWN.has(h)
      ? out(h + ' | SUCCESS => {"ping": "pong"}', "SSH до " + h + " есть: модуль ping получил pong.", "ok")
      : err(
          h + ' | UNREACHABLE! => {"msg": "Could not resolve hostname ' + h + '"}',
          "До " + h + " нет SSH: имя не из лаборатории или опечатка.",
        ),
  );
  return lines.some((l) => String(l.t).includes("UNREACHABLE")) ? { out: lines, code: 4 } : ok(lines);
}

EXT.overrides.ansible = (orig) => (t, args, io) => {
  const inv = opt(args, "-i", "--inventory");
  const mod = opt(args, "-m", "--module-name") || "ping";
  if (inv && inv.includes(",")) return runAdhoc(t, args, { inline: inv, mod });
  const file = inv ? node(t, inv) : null;
  if (file && !file.d && (/:(children|vars)\]/.test(file.c || "") || mod !== "ping"))
    return runAdhoc(t, args, { text: file.c, mod });
  return orig(t, args, io);
};

EXT.overrides["ansible-playbook"] = (orig) => (t, args, io) => {
  const pb = args.find((a) => /\.ya?ml$/.test(a));
  const file = pb ? node(t, pb) : null;
  if (!file || file.d) return orig(t, args, io);
  const text = file.c || "";
  if (isStockSite(text) || /\t/.test(text) || !/hosts:/.test(text) || !/tasks:/.test(text)) return orig(t, args, io);
  return runPlaybook(t, args, text);
};

function seed(t, files, preload) {
  putFile(t, "/home/sasha/ansible/hosts.ini", INV);
  for (const [p, body] of Object.entries(files || {})) putFile(t, p, body);
  if (preload) t.flags.an2preload = preload;
}

const SHELL_YML = `- hosts: web01
  become: true
  tasks:
    - name: Поставить nginx скриптом
      shell: apt-get install -y nginx
`;

const APT_YML = `- hosts: web01
  become: true
  tasks:
    - name: Держать nginx установленным
      apt:
        name: nginx
        state: present
`;

const COPY_YML = `- hosts: web01
  become: true
  tasks:
    - name: Баннер портала
      copy:
        dest: /etc/portal/banner.txt
        content: portal.reaktiv.ru
`;

const HANDLER_OK = `- hosts: web01
  become: true
  tasks:
    - name: Конфиг портала
      copy:
        dest: /etc/portal/portal.conf
        content: v1
      notify: Перезапустить nginx
  handlers:
    - name: Перезапустить nginx
      service:
        name: nginx
        state: restarted
`;

const HANDLER_BAD = `- hosts: web01
  become: true
  tasks:
    - name: Конфиг портала
      copy:
        dest: /etc/portal/portal.conf
        content: listen 80
      notify: restart nginx
  handlers:
    - name: Перезапустить nginx
      service:
        name: nginx
        state: restarted
`;

const MOD_BAD = `- hosts: web01
  become: true
  tasks:
    - name: Поставить nginx
      nginx:
        name: nginx
        state: present
`;

const NOBECOME = `- hosts: db01
  become: false
  tasks:
    - name: Конфиг базы для портала
      copy:
        dest: /etc/portal/db.txt
        content: db01
`;

const BADHOST = `- hosts: webs
  become: true
  tasks:
    - name: Держать nginx на вебе
      apt:
        name: nginx
        state: present
`;

const VARS_YML = `- hosts: db01
  vars:
    db_host: 127.0.0.1
  tasks:
    - name: Показать адрес базы
      debug:
        msg: "{{ db_host }}"
`;

const BANNER_BROKEN = `- hosts: db01
  tasks:
    - name: Баннер портала
      copy:
        dest: /etc/portal/banner.txt
        content: reaktiv
`;

function lastOk(t) {
  const last = t.flags.an2last;
  return last && !last.check && !last.error && last.failed === 0 && last.matched > 0;
}

EXT.modules.push({
  after: "an",
  mod: {
    id: "an2",
    t: "Ansible: плейбуки и идемпотентность",
    ico: "📘",
    g: ["#1E4D6B", "#3E7CA6"],
    sub: "группы, модули, handlers, vault",
    ls: [
      {
        id: "an2-1",
        t: "Инвентарь: группы и дети",
        goal: "Собрать группы web и db, родительскую группу reaktiv и проверить SSH сразу ко всем хостам.",
        steps: [
          theory(
            "Группы, а не россыпь имён",
            [
              "Инвентарь (inventory) — файл, из которого Ansible узнаёт имена серверов. В «Реактиве» это web01 с адресом 10.20.1.15, web02 с адресом 10.20.1.16 и база db01 с адресом 10.20.3.7. Формат INI простой: имя группы в квадратных скобках, ниже хосты, по одному на строку. Группа [web] — оба фронта портала, группа [db] — только база. Команда берёт имя группы: `ansible db -i hosts.ini -m ping` открывает SSH только к db01 и ждёт pong.",
              "Один и тот же хост можно вписать в несколько групп. web01 логично лежит и в [web], и в [portal], если отдельно захочешь выкатить только машины с порталом. Группа — это метка, а не «полка, на которой сервер лежит один». Строка может нести параметры подключения: `db01 ansible_host=10.20.3.7` значит, что в плейбуке хост зовут db01, а TCP-соединение идёт на этот IP. Так делают, когда короткое имя само по себе никуда не резолвится.",
            ],
            {
              terms: [
                ["Инвентарь", "файл со списком хостов, групп и параметров SSH"],
                ["Группа", "имя, под которым собирают несколько хостов"],
                ["ansible_host", "адрес, на который реально открывают SSH"],
              ],
              ex: [
                {
                  c: ["cat ~/ansible/hosts.ini"],
                  setup: (t) => seed(t),
                  look: "Секции [web] и [db] — группы. Справа от имени хоста ansible_host: IP, куда стучаться.",
                },
              ],
            },
          ),
          q(
            "В инвентаре группа [db] состоит из одной строки db01. Куда пойдёт ansible db -i hosts.ini -m ping?",
            "SSH только к db01, web-серверы не трогает",
            [
              "SSH сразу к web01, web02 и db01",
              "Запуск плейбука site.yml на всей сети",
              "Проверка, что на db01 слушает порт 5432",
            ],
            "Смотри, какое имя стоит сразу после ansible: это группа или all.",
            "Шаблон db — это группа [db], в ней только db01. web01 попадёт в прогон, только если он сам вписан в эту группу или ты выбрал all. ping не смотрит порт PostgreSQL и не открывает плейбук.",
          ),
          theory(
            "Дети группы и шаблон all",
            [
              "Секция [reaktiv:children] перечисляет не хосты, а другие группы: web и db. Когда просишь шаблон reaktiv, Ansible сначала раскрывает детей и уже потом собирает хосты: web01, web02 и db01. Если по ошибке вписать в children сами имена серверов, родительская группа окажется пустой или упрётся в несуществующие группы. Это частая путаница: скобки с :children — про группы, обычные скобки [db] — про хосты.",
              "Шаблон all — это все хосты инвентаря, даже если секции [all] ты не создавал. Отдельная группа ungrouped появляется у хоста, которого не положили ни в одну именованную группу; на практике так лучше не оставлять, легко забыть машину при выкладке. Проверка связи с родителем выглядит так: `ansible reaktiv -i hosts.ini -m ping`. В ответе три строки SUCCESS. `ansible web -i hosts.ini -m ping` вернёт только два фронта, db01 в этом выводе не будет.",
            ],
            {
              terms: [
                ["children", "группа, внутрь которой вложены другие группы"],
                ["all", "все хосты, перечисленные в инвентаре"],
              ],
              ex: [
                {
                  c: [
                    "ansible reaktiv -i ~/ansible/hosts.ini -m ping",
                    "ansible web -i ~/ansible/hosts.ini -m ping",
                  ],
                  setup: (t) => seed(t),
                  look: "Первый запуск: SUCCESS у web01, web02 и db01. Второй: только web01 и web02, базы нет.",
                },
              ],
            },
          ),
          q(
            "В секции [reaktiv:children] две строки: web и db. Кого Ansible включит в группу reaktiv?",
            "Хосты, которые лежат в группах web и db",
            [
              "Два хоста с буквальными именами web и db",
              "Только web01, потому что он первый в файле",
              "Любой сервер, у которого заполнен ansible_host",
            ],
            "Посмотри на суффикс :children у имени секции: что в таких секциях принято писать.",
            "В :children перечисляют имена групп. Ansible раскрывает web и db и получает web01, web02, db01. Строки web и db здесь не имена машин. ansible_host сам по себе в группу не добавляет.",
          ),
          c(
            "Проверь SSH сразу к web01 и db01, не создавая файл инвентаря. Запятая в конце списка говорит Ansible, что это перечень хостов, а не путь к файлу.",
            ["ansible all -i web01,db01, -m ping"],
            "Инвентарь из запятой (host list) удобен для разовой проверки. Одна машина пишется с хвостовой запятой: web01, — иначе Ansible ищет файл с таким именем. SUCCESS и pong значат, что SSH до хоста есть.",
          ),
          theory(
            "Параметры SSH и что не пишут в инвентарь",
            [
              "Рядом с группами часто лежит секция [db:vars]. Туда ставят общие параметры, например ansible_user=postgres: под кем открывать SSH на всех хостах группы. На web в «Реактиве» логинятся как deploy, на базу — как postgres. Это не пароль и не текст конфига nginx. Пароль SSH (ansible_password) и пароль sudo (ansible_become_password) в файл, который попадёт в git, не кладут: репозиторий читают все, у кого есть доступ к проекту портала.",
              "Ключ SSH на управляющей машине — нормальный способ входа, его в инвентаре не дублируют секретом. Если пароль всё же нужен, его прячут через ansible-vault, а в git остаётся шифртекст. Сам ping пароль не печатает: он лишь показывает, дошёл ли SSH. Смотреть, под кем заходили, нужно в инвентаре, в строке ansible_user, а не в строке pong.",
            ],
            {
              terms: [
                ["ansible_user", "логин, с которым Ansible открывает SSH"],
                ["group vars", "переменные на всю группу, секция [имя:vars]"],
              ],
              ex: [
                {
                  c: ["cat ~/ansible/hosts.ini", "ansible db -i ~/ansible/hosts.ini -m ping"],
                  setup: (t) => seed(t),
                  look: "В [db:vars] логин postgres. ping печатает только SUCCESS для db01, пароля в выводе нет.",
                },
              ],
            },
          ),
          q(
            "Зачем в строке хоста писать db01 ansible_host=10.20.3.7?",
            "Указать IP, если короткое имя само никуда не ведёт",
            [
              "Выбрать плейбук, который запускают на базе",
              "Записать пароль пользователя postgres в инвентарь",
              "Включить become для всех задач группы db",
            ],
            "ansible_host относится к подключению, не к задачам плейбука.",
            "ansible_host — адрес SSH. Имя db01 остаётся именем в плейбуке, а пакеты идут на 10.20.3.7. Пароль туда не пишут. become включается в плее, отдельной строкой become: true.",
          ),
          q(
            "web01 записан и в группе [web], и в группе [portal]. Что с этим не так?",
            "Так можно: группы — метки, хост входит в несколько",
            [
              "Так нельзя: хост обязан быть ровно в одной группе",
              "Вторая группа стирает хост из первой без предупреждения",
              "Так можно только если в плее включён become: true",
            ],
            "Подумай, мешают ли друг другу две метки на одном сервере.",
            "Хост спокойно состоит в нескольких группах, и плей по [web] его увидит, и плей по [portal]. Строки не затирают друг друга. become к членству в группе не относится.",
          ),
          x({
            goal: "Собери ~/ansible/hosts.ini: группы [web] (web01, web02), [db] (db01) и [reaktiv:children] из web и db. Проверь SSH шаблоном reaktiv.",
            check: (t) => {
              const text = EXT.api.z().text(t, "/home/sasha/ansible/hosts.ini") || "";
              const inv = parseInv(text);
              const kids = (inv.groups.reaktiv && inv.groups.reaktiv.children) || [];
              const hosts = resolve(inv, "reaktiv");
              const z = EXT.api.z();
              return (
                kids.includes("web") &&
                kids.includes("db") &&
                hosts.includes("web01") &&
                hosts.includes("web02") &&
                hosts.includes("db01") &&
                z.saw(t, /^web01 \| SUCCESS/) &&
                z.saw(t, /^web02 \| SUCCESS/) &&
                z.saw(t, /^db01 \| SUCCESS/)
              );
            },
            hints: [
              "Три секции: [web], [db] и [reaktiv:children]. В children имена групп, не хостов.",
              "Собери файл через echo, затем ansible reaktiv -i файл -m ping.",
              "echo '[web]' > ~/ansible/hosts.ini → echo web01 >> файл → echo web02 >> файл → echo '[db]' >> файл → echo db01 >> файл → echo '[reaktiv:children]' >> файл → echo web >> файл → echo db >> файл → ansible reaktiv -i ~/ansible/hosts.ini -m ping",
            ],
            sol: [
              "echo '[web]' > ~/ansible/hosts.ini",
              "echo web01 >> ~/ansible/hosts.ini",
              "echo web02 >> ~/ansible/hosts.ini",
              "echo '[db]' >> ~/ansible/hosts.ini",
              "echo db01 >> ~/ansible/hosts.ini",
              "echo '[reaktiv:children]' >> ~/ansible/hosts.ini",
              "echo web >> ~/ansible/hosts.ini",
              "echo db >> ~/ansible/hosts.ini",
              "ansible reaktiv -i ~/ansible/hosts.ini -m ping",
            ],
            bad: ["echo '[web]' > ~/ansible/hosts.ini", "echo web01 >> ~/ansible/hosts.ini", "ansible web -i ~/ansible/hosts.ini -m ping"],
            why: [
              "В инвентаре появились группы фронтов и базы и родитель reaktiv из этих групп.",
              "ansible reaktiv раскрыл children и открыл SSH к web01, web02 и db01.",
              "Три строки SUCCESS значат, что в выкладку попадут все машины портала, а не один фронт.",
            ],
          }),
          q(
            "Что выберет шаблон хостов all, если своей секции [all] в файле нет?",
            "Все хосты, которые есть в этом инвентаре",
            [
              "Только web01, потому что ты сидишь на нём",
              "Пустой список, раз секции [all] не завели",
              "Все серверы сети 10.20.0.0, даже без инвентаря",
            ],
            "all — служебный шаблон Ansible, его не обязательно описывать руками.",
            "all собирает каждый хост из файла: и web, и db. Отсутствие секции [all] ничего не ломает. В выборку не попадают машины, которых в инвентаре нет.",
          ),
          c(
            "Проверь одну машину списком без файла. Хвостовая запятая обязательна: без неё db01 был бы именем файла.",
            ["ansible db01 -i db01, -m ping"],
            "Запись db01, — инвентарь из одного хоста. SUCCESS и pong подтверждают SSH. Так проверяют машину, которую только что добавили, ещё до правки общего файла.",
          ),
          x({
            goal: "В группе [db] хост записан как db1, и ping не доходит. Исправь имя на db01 и добейся SUCCESS.",
            setup: (t) => putFile(t, "/home/sasha/ansible/hosts.ini", "[db]\ndb1\n"),
            check: (t) => {
              const text = EXT.api.z().text(t, "/home/sasha/ansible/hosts.ini") || "";
              return /^db01$/m.test(text) && !/^db1$/m.test(text) && EXT.api.z().saw(t, /^db01 \| SUCCESS/);
            },
            hints: [
              "В выводе ping смотри имя слева от UNREACHABLE: оно должно совпасть с db01.",
              "Поправь строку в файле через sed и снова запусти ansible db -i файл -m ping.",
              "sed -i 's/^db1$/db01/' ~/ansible/hosts.ini → ansible db -i ~/ansible/hosts.ini -m ping",
            ],
            sol: ["sed -i 's/^db1$/db01/' ~/ansible/hosts.ini", "ansible db -i ~/ansible/hosts.ini -m ping"],
            bad: ["ansible db -i ~/ansible/hosts.ini -m ping"],
            why: [
              "В группе db было чужое имя db1, до него нет SSH.",
              "После замены строки хост называется db01, как машина базы в лаборатории.",
              "Повторный ping дал SUCCESS: группа указывает на живой сервер.",
            ],
          }),
        ],
      },
      {
        id: "an2-2",
        t: "Плей, задача и модуль",
        goal: "Читать плей: хосты, become и модули apt, copy, service, template — и заменить неверный модуль.",
        steps: [
          theory(
            "Плейбук — список плеев",
            [
              "Плейбук — YAML-файл со списком плеев (play). Один плей отвечает на два вопроса: на каких хостах работать (hosts) и что сделать (tasks). В ~/ansible/site.yml плей нацелен на группу web, строка become: true поднимает права через sudo, дальше две задачи. Задача (task) — один шаг с человеческим именем name и ровно одним модулем. Модуль — готовое действие с аргументами: не «выполни bash как получится», а «приведи кусок системы к такому виду».",
              "Порядок внутри плейя сверху вниз. Сначала пакет, потом файл, потом сервис — обычная цепочка для портала. Два модуля в одной задаче Ansible не примет: будет ошибка conflicting action statements. Имя задачи нужно людям и попадает в строку TASK в выводе; на логику модуля оно не влияет. Отступы в YAML только пробелами, таб ломает разбор всего файла ещё до первой задачи.",
            ],
            {
              terms: [
                ["Плей", "кусок плейбука: hosts, become, tasks, handlers"],
                ["Задача", "один шаг плейя с одним модулем"],
                ["Модуль", "готовое действие: apt, copy, service, template"],
              ],
              ex: [
                {
                  c: ["cat ~/ansible/site.yml"],
                  look: "hosts: web — кому плей. become: true — sudo. Две задачи: модуль apt и модуль service.",
                },
              ],
            },
          ),
          q(
            "В одной задаче написали и ключ apt, и ключ service. Чем это кончится?",
            "Ошибка conflicting action statements, шаг не пойдёт",
            [
              "Сначала выполнится apt, следом за ним service",
              "Ansible соберёт из этого handler и отложит на конец",
              "Второй ключ молча затрёт первый, отработает service",
            ],
            "У задачи один модуль. Второе действие — это уже другая задача.",
            "Ansible видит два действия в одном шаге и останавливается с conflicting action statements. Он не выполняет их по очереди и не превращает второе в handler. service выносят в следующую задачу со своим name.",
          ),
          theory(
            "Четыре модуля, которыми живут серверы портала",
            [
              "apt ставит и снимает пакеты Debian и Ubuntu. Для nginx пишут name: nginx и state: present — «пакет должен быть установлен». state: absent снимает пакет. Модуль package на Ubuntu внутри выбирает тот же apt, его берут, когда плейбук хотят носить и на другие семейства; в «Реактиве» серверы на Ubuntu, поэтому в плейбуке честно пишут apt. yum и dnf — про RPM, на web01 ими nginx не ставят.",
              "copy кладёт файл как есть: src с управляющей машины или content прямо в задаче, dest — путь на хосте. template делает то же, но сначала прогоняет текст через Jinja2: {{ server_name }} заменяется значением переменной. Если скобки нужно сохранить буквально, берут copy, не template. service управляет юнитом systemd: state: started или stopped, плюс enabled: true, чтобы юнит поднялся после перезагрузки. state: present у service нет, это слово из apt.",
            ],
            {
              terms: [
                ["apt", "пакет установлен или снят, state present или absent"],
                ["copy", "файл байт в байт на dest"],
                ["template", "файл после подстановки {{ переменных }}"],
                ["service", "состояние юнита: started, stopped, restarted"],
              ],
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml"],
                  setup: (t) => seed(t, { "/home/sasha/ansible/banner.yml": COPY_YML }),
                  look: "TASK с модулем copy и changed у web01: файла баннера ещё не было, его записали в /etc/portal.",
                },
              ],
            },
          ),
          q(
            "В конфиге nginx нужно подставить имя портала из переменной. Какой модуль кладёт такой файл?",
            "template: он прогоняет текст через Jinja2",
            [
              "copy: он тоже раскрывает двойные фигурные скобки",
              "apt: state present сам раскладывает конфиги пакета",
              "service: state started переписывает unit-файл",
            ],
            "Скобки {{ }} — признак шаблона, не обычного копирования.",
            "template рендерит Jinja2 и уже потом пишет dest. copy переносит байты как есть, скобки останутся в файле текстом. apt ставит пакет, service меняет состояние юнита, ни один из них не подставляет переменные в конфиг.",
          ),
          c(
            "Открой плейбук, который уже лежит у sasha, и по нему назови хосты и модули. Файл править не нужно.",
            ["cat ~/ansible/site.yml", "cat /home/sasha/ansible/site.yml"],
            "В site.yml плей на группу web, права поднимает become: true, модуль apt описывает пакет nginx, модуль service — что nginx запущен и включён в автозапуск.",
          ),
          theory(
            "become и куда имеет право писать задача",
            [
              "По умолчанию Ansible заходит на хост обычным пользователем из инвентаря, на вебе «Реактива» это deploy. Каталоги /etc, /usr, /var ему не принадлежат. Задача copy в /etc/portal без become получает Permission denied ещё на проверке файла. Задача apt без become не может взять lock dpkg: в сообщении будет lock-frontend и Permission denied. Лечится это одной строкой плейя: become: true. Метод по умолчанию — sudo, то есть повышение привилегий (privilege escalation).",
              "become на плее действует на все его задачи, включая обработчики. Ставить его «на всякий случай» на debug не нужно: debug только печатает текст на управляющей стороне вывода и файлы не трогает. Зато любой модуль, который пишет в системный путь или звает systemd, без become на Ubuntu 24.04 падает, даже если плейбук синтаксически верный и хост в группе выбран правильно.",
            ],
            {
              terms: [["become", "выполнить задачу от root через sudo"]],
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/nobecome.yml"],
                  setup: (t) => seed(t, { "/home/sasha/ansible/nobecome.yml": NOBECOME }),
                  look: "FAILED и Permission denied на /etc/portal/db.txt: become выключен, в каталог root писать нельзя.",
                },
              ],
            },
          ),
          q(
            "Портал крутится на Ubuntu. Каким модулем в плейбуке описывают «nginx должен быть установлен»?",
            "apt со state: present",
            [
              "yum со state: present",
              "service со state: present",
              "copy со state: present",
            ],
            "Семейство пакетов Ubuntu — deb. Вспомни, чем ставят пакеты на web01.",
            "На Ubuntu пакет описывает apt, state: present. yum рассчитан на RPM, на этих хостах он не про пакет nginx. У service нет состояния present, им запускают уже установленный юнит. copy раскладывает файлы, а не пакеты.",
          ),
          q(
            "Нужно, чтобы юнит nginx был запущен сейчас. Что пишут модулю service?",
            "state: started",
            [
              "state: present",
              "state: install",
              "state: package",
            ],
            "Сервис описывают словами started и stopped, пакет — другими.",
            "state: started приводит юнит в запущенное состояние и при повторном запуске даст ok, если он уже работает. present, install и package — не значения state у service, из-за них задача падает на проверке аргумента.",
          ),
          x({
            goal: "В ~/ansible/banner.yml копирование баннера на db01 падает: нет прав. Перезапиши плейбук с become: true и добейся, чтобы файл появился у базы.",
            setup: (t) => seed(t, { "/home/sasha/ansible/banner.yml": BANNER_BROKEN }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/banner.yml") || "";
              const st = t.flags.an2state;
              const file = st && st.files["db01:/etc/portal/banner.txt"];
              return /become:\s*true/.test(body) && file === "reaktiv" && lastOk(t);
            },
            hints: [
              "В выводе ищи Permission denied: задаче не хватает become, хост db01 при этом выбран верно.",
              "Перезапиши плейбук так, чтобы в плее было become: true и модуль copy, затем ansible-playbook.",
              "echo '- hosts: db01' > ~/ansible/banner.yml → echo '  become: true' >> файл → echo '  tasks:' >> файл → echo '    - name: Баннер портала' >> файл → echo '      copy:' >> файл → echo '        dest: /etc/portal/banner.txt' >> файл → echo '        content: reaktiv' >> файл → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml",
            ],
            sol: [
              "echo '- hosts: db01' > ~/ansible/banner.yml",
              "echo '  become: true' >> ~/ansible/banner.yml",
              "echo '  tasks:' >> ~/ansible/banner.yml",
              "echo '    - name: Баннер портала' >> ~/ansible/banner.yml",
              "echo '      copy:' >> ~/ansible/banner.yml",
              "echo '        dest: /etc/portal/banner.txt' >> ~/ansible/banner.yml",
              "echo '        content: reaktiv' >> ~/ansible/banner.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml"],
            why: [
              "Старый плей целился в db01, но без become copy в /etc/portal получал Permission denied.",
              "В новом плее become: true, модуль copy, текст баннера reaktiv.",
              "Повторный запуск записал файл на db01, в итоге failed=0.",
            ],
          }),
          q(
            "Поле hosts у плейя стоит webs, а в инвентаре есть только web и db. Что произойдёт?",
            "Предупреждение и skipping: no hosts matched",
            [
              "Плей молча выполнится на web01 как на текущей машине",
              "Ansible создаст группу webs и положит туда все хосты",
              "Упадёт синтаксис YAML ещё до чтения инвентаря",
            ],
            "hosts — это шаблон по инвентарю. Чего не найдено, того в прогоне нет.",
            "Нет ни группы, ни хоста webs, поэтому будет warning и строка skipping: no hosts matched. Задачи не стартуют. Текущая машина сама не подставляется, группу Ansible не выдумывает, YAML при этом может быть совершенно ровным.",
          ),
          c(
            "Прежде чем нести плей на web01, проверь SSH к одному хосту списком. Не забудь хвостовую запятую у -i.",
            ["ansible web01 -i web01, -m ping"],
            "web01, — это инвентарь из одной машины, не путь к файлу. SUCCESS и pong значат, что плейбуку есть куда подключаться.",
          ),
          x({
            goal: "Плейбук ~/ansible/mod.yml называет модуль nginx, и Ansible такой модуль не находит. Поставь модуль apt и добейся прогона без ошибки.",
            setup: (t) => seed(t, { "/home/sasha/ansible/mod.yml": MOD_BAD }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/mod.yml") || "";
              return /^\s+apt:/m.test(body) && !/^\s+nginx:/m.test(body) && lastOk(t);
            },
            hints: [
              "В ошибке будет couldn't resolve module/action и то имя, которого нет.",
              "Замени строку модуля nginx на apt через sed и запусти ansible-playbook.",
              "sed -i 's/      nginx:/      apt:/' ~/ansible/mod.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/mod.yml",
            ],
            sol: [
              "sed -i 's/      nginx:/      apt:/' ~/ansible/mod.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/mod.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/mod.yml"],
            why: [
              "Модуля с именем nginx в Ansible нет, поэтому прогон обрывался до установки пакета.",
              "Пакет на Ubuntu описывает модуль apt со state: present.",
              "После замены плей завершился без ошибки: nginx на web01 описан как установленный пакет.",
            ],
          }),
        ],
      },
      {
        id: "an2-3",
        t: "Идемпотентность — не скрипт",
        goal: "Отличить описание состояния от shell-скрипта и получить повторный прогон с changed=0.",
        steps: [
          theory(
            "Скрипт делает шаг, плейбук описывает итог",
            [
              "Обычный скрипт — это список действий: выполни apt-get, допиши строку в файл, перезапусти сервис. Второй запуск делает те же действия ещё раз. `echo строка >> /etc/portal/banner.txt` на втором круге добавит вторую такую же строку, и конфиг уже другой. Идемпотентность (idempotence) — другое обещание: сколько раз ни запусти описание, итог один. Если сервер уже такой, как написано, Ansible ничего не меняет.",
              "В выводе это видно по словам. changed значит: в этом прогоне объект привели к описанию. ok значит: смотреть было на что, менять не пришлось. В PLAY RECAP поле changed=0 — хороший повторный прогон. ok при этом не ноль: сбор фактов и сами проверки тоже считаются успешными шагами, changed у них просто нет. Скрипт такого различия не показывает: у него есть только «команда отработала».",
            ],
            {
              terms: [
                ["Идемпотентность", "повторный запуск оставляет тот же итог и не копит лишние изменения"],
                ["changed", "в этом прогоне Ansible реально поменял объект"],
                ["ok", "проверили, объект уже был таким, как описано"],
              ],
              ex: [
                {
                  c: [
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/shell.yml",
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/shell.yml",
                  ],
                  setup: (t) => seed(t, { "/home/sasha/ansible/shell.yml": SHELL_YML }),
                  look: "Оба прогона пишут changed у задачи shell. changed=0 нет, хотя nginx на web01 уже мог стоять.",
                },
              ],
            },
          ),
          q(
            "Повторный прогон закончился changed=0, failed=0. Что с сервером?",
            "Он уже совпал с плейбуком, правок не было",
            [
              "Плейбук сломан и задачи пропустили",
              "SSH не открылся, хосты unreachable",
              "Нужно срочно добавить become и повторить",
            ],
            "Сравни changed и failed в одной строке RECAP.",
            "changed=0 при failed=0 значит: проверки прошли, состояние уже нужное. Это не поломка и не потеря SSH. become тут ни при чём: при нехватке прав была бы строка FAILED, а не нули.",
          ),
          theory(
            "Почему shell всегда changed, а apt — нет",
            [
              "Модули command и shell запускают команду и по умолчанию всегда рапортуют changed. Они не знают, установился пакет или файл уже был нужным: команда завершилась — значит, «изменили». Поэтому `shell: apt-get install -y nginx` будет changed и на третий, и на десятый запуск, даже если nginx давно стоит на web01. У shell есть костыли: creates: /usr/sbin/nginx скажет «не запускай, если файл уже есть», changed_when: false заставит писать ok всегда. Это ручные заплатки, их легко забыть.",
              "Модуль apt сам спрашивает состояние пакета. state: present при уже установленном nginx даёт ok. state: absent при отсутствующем пакете тоже ok. В примере ниже пакета на web01 ещё нет: первый прогон changed, второй уже ok и changed=0. copy и template сравнивают текст файла с тем, что должно лежать на dest. Совпало — ok. Отличается хоть байт — changed и запись. service со state: started не дёргает systemd, если юнит и так запущен. state: restarted — исключение: перезапуск каждый раз считается изменением, поэтому его обычно прячут в handler, а не в обычную задачу.",
            ],
            {
              terms: [
                ["shell", "команда через оболочку, по умолчанию всегда changed"],
                ["command", "команда без оболочки: без пайпов, перенаправлений и &&"],
              ],
              ex: [
                {
                  c: [
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/apt.yml",
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/apt.yml",
                  ],
                  setup: (t) =>
                    seed(t, { "/home/sasha/ansible/apt.yml": APT_YML }, { pk: { web01: { nginx: false } } }),
                  look: "Первый RECAP с changed больше нуля: пакет поставили. Второй: ok и changed=0.",
                },
              ],
            },
          ),
          q(
            "Почему shell: apt-get install -y nginx плохо описывает «nginx должен быть установлен»?",
            "Каждый запуск будет changed, даже если пакет уже есть",
            [
              "shell не умеет работать на Ubuntu, только на RPM",
              "apt-get из shell ставит пакет, но стирает конфиг nginx",
              "Такую задачу Ansible откажется читать из-за YAML",
            ],
            "Подумай, умеет ли shell проверить, стоит пакет уже или нет.",
            "shell не смотрит в dpkg. Команда завершилась — в отчёте changed, и так на каждом прогоне. На Ubuntu apt-get как раз умеет ставить deb, конфиг он сам по себе не стирает, YAML с этой строкой читается. Плохо именно отсутствие проверки состояния.",
          ),
          c(
            "Открой учебный плейбук site.yml и найди, где пакет описан состоянием, а не командой apt-get.",
            ["cat ~/ansible/site.yml"],
            "У задачи apt стоит state: present: это желаемый итог, а не скрипт установки. Рядом service описывает запущенный nginx. Повторный прогон такого файла не будет каждый раз «устанавливать заново».",
          ),
          theory(
            "--check показывает правки и ничего не пишет",
            [
              "Ключ --check (короткий -C) — сухой прогон. Модули, которые умеют проверять состояние, считают, что было бы changed или ok, но на хост ничего не записывают. --diff (короткий -D) добавляет фрагмент «было / стало» для файлов. На проде «Реактива» сначала смотрят --check --diff, и только потом запускают тот же плейбук без этих ключей. Скрипт так не умеет: у bash нет режима «посчитай, но не дописывай строку».",
              "command отличается от shell тем, что не зовёт оболочку. Пайп, перенаправление и точка с запятой для command — обычные символы аргумента, а не операторы. `command: cat /etc/hostname | grep web` не отфильтрует имя: вертикальная черта уйдёт в программу cat как аргумент, и смысл развалится. Нужен пайп — берут shell, и сразу помнят, что это уже не идемпотентное описание, пока сами не зададут changed_when или creates.",
            ],
            {
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/apt.yml --check"],
                  setup: (t) =>
                    seed(t, { "/home/sasha/ansible/apt.yml": APT_YML }, { pk: { web01: { nginx: false } } }),
                  look: "Есть changed: пакет был бы установлен. Это --check, на хост пакет при этом не ставится.",
                },
              ],
            },
          ),
          q(
            "Зачем перед боевым прогоном запускать тот же плейбук с --check?",
            "Увидеть changed и diff, не трогая серверы",
            [
              "Так плейбук выполняется заметно быстрее",
              "Без --check Ansible откажется стартовать",
              "Ключ проверяет пароль vault и больше ничего",
            ],
            "Имя режима в разговоре — сухой прогон. Что он обязан не сделать?",
            "--check показывает, какие задачи были бы changed, и при --diff ещё и текст правки. Файлы и пакеты остаются как были. Это не ускоритель, не обязательный флаг синтаксиса и не проверка пароля vault.",
          ),
          q(
            "Почему command: cat /etc/hostname | grep web не фильтрует имя хоста?",
            "command не вызывает оболочку, пайп для него просто символы",
            [
              "grep не установлен на Ubuntu 24.04",
              "Такой пайп работает только вместе с --check",
              "Нужен become, иначе вертикальная черта запрещена",
            ],
            "Вспомни, чем command отличается от shell: кто из них зовёт /bin/sh.",
            "Модуль command не прогоняет строку через оболочку, поэтому | не соединяет программы. grep на системе есть, --check тут ни при чём, become не включает разбор пайпа. Нужна оболочка — модуль shell, с оговоркой про changed.",
          ),
          x({
            goal: "Плейбук ~/ansible/idem.yml ставит nginx через shell, поэтому каждый прогон changed. Замени модуль на apt и запусти по-настоящему дважды: последний RECAP должен быть с changed=0.",
            setup: (t) =>
              seed(t, { "/home/sasha/ansible/idem.yml": SHELL_YML }, { pk: { web01: { nginx: false } } }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/idem.yml") || "";
              const last = t.flags.an2last || {};
              return (
                /apt:/.test(body) &&
                !/apt-get/.test(body) &&
                !last.check &&
                last.changedSum === 0 &&
                t.flags.an2sawChanged &&
                Number(t.flags.an2real) >= 2
              );
            },
            hints: [
              "Пока в задаче shell, повторный RECAP снова с changed. Нужен модуль, который смотрит пакет.",
              "Замени строку shell на apt с name=nginx и state=present, затем два раза ansible-playbook без --check.",
              "sed -i 's/shell: apt-get install -y nginx/apt: name=nginx state=present/' ~/ansible/idem.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
            ],
            sol: [
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
              "sed -i 's/shell: apt-get install -y nginx/apt: name=nginx state=present/' ~/ansible/idem.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
            ],
            bad: [
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/idem.yml",
            ],
            why: [
              "shell: apt-get каждый запуск помечал changed и не проверял, стоит ли пакет.",
              "Модуль apt со state: present описывает итог: пакет nginx установлен.",
              "Первый боевой прогон apt поставил пакет, второй показал changed=0.",
            ],
          }),
          q(
            "copy второй раз пишет тот же content в тот же dest. Какая строка будет у хоста?",
            "ok, в RECAP вклад этой задачи в changed нулевой",
            [
              "changed, copy всегда переписывает файл заново",
              "FAILED, второй раз dest уже занят",
              "UNREACHABLE, хост помнит первый прогон",
            ],
            "Сравни текст, который уже лежит на dest, с content в задаче.",
            "Если байты совпали, copy пишет ok и не увеличивает changed. Он не перезаписывает файл «для верности» и не падает из-за того, что файл уже есть. UNREACHABLE был бы про SSH, не про повтор файла.",
          ),
          c(
            "Проверь SSH к обоим фронтам одним списком, без файла инвентаря: web01 и web02.",
            ["ansible all -i web01,web02, -m ping"],
            "Запятая собирает разовый инвентарь. Две строки SUCCESS значат, что оба веб-сервера доступны до того, как ты понесёшь на них плейбук.",
          ),
          x({
            goal: "Плейбук ~/ansible/banner.yml копирует баннер на web01. Запусти его дважды по-настоящему и убедись, что второй прогон ничего не меняет (changed=0).",
            setup: (t) => seed(t, { "/home/sasha/ansible/banner.yml": COPY_YML }),
            check: (t) => {
              const last = t.flags.an2last || {};
              const st = t.flags.an2state;
              const file = st && st.files["web01:/etc/portal/banner.txt"];
              return (
                file === "portal.reaktiv.ru" &&
                !last.check &&
                last.changedSum === 0 &&
                t.flags.an2sawChanged &&
                Number(t.flags.an2real) >= 2
              );
            },
            hints: [
              "Первый прогон должен показать changed, второй — ok и changed=0. --check файлы не пишет.",
              "Два раза ansible-playbook без --check, один и тот же файл.",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml",
            ],
            sol: [
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/banner.yml --check"],
            why: [
              "Первый прогон создал /etc/portal/banner.txt, задача copy была changed.",
              "Второй прогон увидел тот же текст и написал ok.",
              "В последнем RECAP changed=0: описание и сервер совпали.",
            ],
          }),
        ],
      },
      {
        id: "an2-4",
        t: "Handlers и статус changed",
        goal: "Перезапускать nginx обработчиком только когда конфиг реально изменился, и только по точному имени.",
        steps: [
          theory(
            "Handler — отложенный перезапуск",
            [
              "Перезапускать nginx на каждый прогон вредно: портал на секунду отвалится, даже если конфиг не менялся. Поэтому state: restarted не ставят обычной задачей «на всякий случай». Рядом с copy или template пишут notify: Перезапустить nginx, а внизу плейя, в секции handlers, описывают обработчик с тем же именем. Обработчик — такая же задача с модулем, чаще всего service и state: restarted.",
              "Правило простое: notify срабатывает только если задача этого хоста завершилась changed. Если copy увидел тот же файл и написал ok, обработчик молчит, nginx не дёргают. Если в одном плее два разных конфига зовут один и тот же handler, он выполнится один раз на хост, в конце плейя, а не после каждой задачи. Порядок — как обработчики записаны в секции handlers, а не как их уведомляли. Пока плей не дошёл до конца, перезапуска нет: сначала раскладываются все файлы.",
            ],
            {
              terms: [
                ["notify", "имя обработчика, которого звать, если задача changed"],
                ["handler", "задача в секции handlers, обычно перезапуск сервиса"],
              ],
              ex: [
                {
                  c: [
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
                  ],
                  setup: (t) => seed(t, { "/home/sasha/ansible/handler.yml": HANDLER_OK }),
                  look: "Первый прогон: copy changed и строка RUNNING HANDLER. Второй: copy ok, строки RUNNING HANDLER нет.",
                },
              ],
            },
          ),
          q(
            "Когда Ansible реально выполнит handler?",
            "В конце плейя, если уведомлявшая задача была changed",
            [
              "В начале плейя, ещё до первой задачи",
              "После каждой задачи, даже если она ok",
              "Только если запустить плейбук с ключом --check",
            ],
            "Связка из двух условий: что случилось с задачей и в какой момент плейя идут handlers.",
            "Обработчик копится и запускается в конце плейя, и только для хостов, где notify пришёл от changed. ok обработчик не будит. --check как раз ничего не применяет, он не является условием запуска.",
          ),
          theory(
            "Имя должно совпасть буква в букву",
            [
              "notify ищет обработчик по строке имени, без «примерно похоже». notify: restart nginx не найдёт handler с именем Перезапустить nginx и не найдёт Restart nginx: другая строка. В конце плейя будет ошибка: requested handler was not found. Задача, которая уже успела записать файл, при этом считается выполненной, а перезапуск не случится — nginx останется со старым процессом и новым файлом на диске. Для портала это как раз тихий простой: конфиг обновили, воркеры его не перечитали.",
              "Имя лучше писать одинаково в обоих местах и не экономить на ясности: «Перезапустить nginx», не «restart». Слушать можно и несколько имён через listen, но на старте хватает одного name. force_handlers: true заставляет выполнить уже уведомленные обработчики, даже если более поздняя задача плейя упала; по умолчанию падение плейя обработчики не запускает. В учебном плейбуке проще не падать: поправить имя и прогнать ещё раз так, чтобы copy снова была changed, иначе notify не повторится.",
            ],
            {
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/bad-handler.yml"],
                  setup: (t) => seed(t, { "/home/sasha/ansible/bad-handler.yml": HANDLER_BAD }),
                  look: "ERROR про requested handler 'restart nginx': такого имени в секции handlers нет.",
                },
              ],
            },
          ),
          q(
            "notify: restart nginx, а у обработчика name: Перезапустить nginx. Что увидишь в конце плейя?",
            "Ошибку: handler с именем restart nginx не найден",
            [
              "Nginx перезапустится, имена Ansible сравнивает по смыслу",
              "Строку ok, обработчик молча пропустится",
              "Плейбук не прочитается: YAML сломается на notify",
            ],
            "Сравни две строки как текст, включая язык и пробелы.",
            "Поиск идёт по точному имени. restart nginx и Перезапустить nginx — разные строки, будет requested handler was not found. Смысл фразы Ansible не переводит. YAML при этом нормальный, молчаливого пропуска нет.",
          ),
          c(
            "Покажи site.yml и убедись, что перезапуска там нет: в коротком плейбуке только пакет и запуск сервиса, секции handlers нет.",
            ["cat ~/ansible/site.yml"],
            "Задача service со state: started приводит юнит в «запущен», но не перезапускает его на каждом прогоне. Отдельного notify в этом файле нет, поэтому handlers не описаны.",
          ),
          theory(
            "changed — единственный билет в notify",
            [
              "Статус changed — это и есть сигнал. template поменял хотя бы одну подставленную строку — changed — nginx стоит перезапустить. Второй прогон, файл тот же — ok — обработчик не нужен, открытые соединения портала не рвутся. debug, сбор фактов и задача, которая и так увидела нужный пакет, notify не зажигают. Если повесить notify на shell, который всегда changed, nginx будет перезапускаться каждый прогон: обработчик честно сделает то, о чём его попросили, и идемпотентность развалится уже на перезапуске.",
              "Поэтому связка для конфига портала такая: template или copy на файл в /etc/nginx или /etc/portal, notify на обработчик, у обработчика service со state: restarted и become: true. В RECAP перезапуск виден отдельной пачкой RUNNING HANDLER и своей строкой changed. Нет строки RUNNING HANDLER — сервис не трогали. Это полезнее, чем гадать по времени ответа сайта.",
            ],
            {
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml"],
                  setup: (t) =>
                    seed(t, { "/home/sasha/ansible/handler.yml": HANDLER_OK }, {
                      files: { "web01:/etc/portal/portal.conf": "v1" },
                    }),
                  look: "copy пишет ok, строки RUNNING HANDLER нет: текст v1 уже лежал на web01, changed не было.",
                },
              ],
            },
          ),
          q(
            "Две задачи копируют разные файлы и обе делают notify одного и того же обработчика. Обе changed. Сколько раз на хосте выполнится handler?",
            "Один раз, в конце плейя",
            [
              "Два раза, сразу после каждой задачи",
              "Ни разу: два notify отменяют друг друга",
              "Три раза: ещё один добавит сбор фактов",
            ],
            "Обработчик копят, а не запускают на месте. Повторы одного имени схлопываются.",
            "Одинаковые уведомления на одном хосте превращаются в один запуск в конце плейя. Иначе nginx перезапускался бы после каждого файла. Сбор фактов обработчики не зовёт.",
          ),
          q(
            "Задача copy завершилась ok и у неё стоит notify. Будет ли перезапуск?",
            "Нет: ok не уведомляет обработчик",
            [
              "Да, notify срабатывает на любом успешном шаге",
              "Да, но только если плей с --check",
              "Да, один раз в сутки по таймеру cron",
            ],
            "Какой статус задачи вообще имеет право звать notify?",
            "Уведомление уходит только вместе с changed. ok значит «файл уже такой», перезапуск был бы лишним. --check не включает notify сам по себе, cron к handlers не приставлен.",
          ),
          x({
            goal: "В ~/ansible/handler.yml notify зовёт restart nginx, а обработчик назван иначе. Поправь notify на точное имя обработчика и добейся строки RUNNING HANDLER.",
            setup: (t) => seed(t, { "/home/sasha/ansible/handler.yml": HANDLER_BAD }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/handler.yml") || "";
              const last = t.flags.an2last || {};
              return (
                /notify:\s*Перезапустить nginx/.test(body) &&
                last.handler &&
                !last.error &&
                last.failed === 0 &&
                !last.check
              );
            },
            hints: [
              "Текст ошибки повторяет имя из notify. В секции handlers имя другое — их надо сделать одинаковыми.",
              "sed меняет строку notify, затем ansible-playbook без --check.",
              "sed -i 's/notify: restart nginx/notify: Перезапустить nginx/' ~/ansible/handler.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
            ],
            sol: [
              "sed -i 's/notify: restart nginx/notify: Перезапустить nginx/' ~/ansible/handler.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml"],
            why: [
              "notify ссылался на restart nginx, а такого handler в списке не было.",
              "Имя поправили на «Перезапустить nginx», как у обработчика внизу файла.",
              "copy изменила конфиг, в конце плейя прошла строка RUNNING HANDLER.",
            ],
          }),
          q(
            "Где в плейбуке живут обработчики одного плейя?",
            "В секции handlers того же плейя",
            [
              "В отдельном инвентаре рядом с [web]",
              "Внутри модуля copy, аргументом dest",
              "Только в ansible.cfg на управляющей машине",
            ],
            "Это такая же часть плейя, как tasks, со своим ключом.",
            "handlers: пишут в том же плее, обычно после tasks. Инвентарь перечисляет хосты, dest — путь файла, ansible.cfg — настройки запуска. Имя обработчика лежит в этом списке, notify на него ссылается.",
          ),
          c(
            "База тоже должна отвечать на ping, прежде чем ты понесёшь на неё плей с конфигом. Проверь db01 списком из одного хоста.",
            ["ansible db01 -i db01, -m ping"],
            "Хвостовая запятая делает db01 инвентарём, а не именем файла. SUCCESS значит, что SSH до базы есть и плей с hosts: db01 сможет стартовать.",
          ),
          x({
            goal: "Конфиг на web01 уже совпадает с плейбуком, поэтому handler молчит. Запусти прогон, затем поменяй content с v1 на v2 и запусти ещё раз — во втором прогоне nginx должен перезапуститься.",
            setup: (t) =>
              seed(t, { "/home/sasha/ansible/handler.yml": HANDLER_OK }, {
                files: { "web01:/etc/portal/portal.conf": "v1" },
              }),
            check: (t) => {
              const st = t.flags.an2state;
              const file = st && st.files["web01:/etc/portal/portal.conf"];
              const last = t.flags.an2last || {};
              return file === "v2" && t.flags.an2quiet && last.handler && !last.check && Number(t.flags.an2real) >= 2;
            },
            hints: [
              "Первый прогон без правки: copy ok и нет RUNNING HANDLER. Чтобы появился changed, в файле плейбука должен смениться content.",
              "Сначала ansible-playbook, потом sed content v1 на v2, потом ansible-playbook ещё раз.",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml → sed -i 's/content: v1/content: v2/' ~/ansible/handler.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
            ],
            sol: [
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
              "sed -i 's/content: v1/content: v2/' ~/ansible/handler.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
            ],
            bad: [
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/handler.yml",
            ],
            why: [
              "Первый прогон увидел тот же текст v1, задача была ok, обработчик не вызывался.",
              "В плейбуке content стал v2, copy отметила changed.",
              "В конце второго прогона сработал handler и перезапустил nginx.",
            ],
          }),
        ],
      },
      {
        id: "an2-5",
        t: "Переменные, vault и типичный провал",
        goal: "Перекрыть переменную ключом -e, не хранить секрет открытым в git и починить провал: не тот хост или нет become.",
        steps: [
          theory(
            "Откуда берётся значение",
            [
              "В шаблоне пишут {{ db_host }}, а значение живёт отдельно. В плее его задают блоком vars. Для группы — файл group_vars/db.yml рядом с инвентарём или плейбуком, либо секция [db:vars]. Для одного хоста — host_vars/db01.yml: оно перекрывает переменную группы. На практике запоминают короткую лестницу, она совпадает с настоящим порядком: переменные плейя сильнее инвентаря, а ключ -e на командной строке (extra vars) сильнее переменных плейя. Полная лестница длиннее, наверху у неё всё те же extra vars, внизу — значения по умолчанию ролей.",
              "Поэтому аварийная подмена на один прогон не требует правки файла: `ansible-playbook -i hosts.ini site.yml -e db_host=10.20.3.7`. В шаблон попадёт 10.20.3.7, даже если в vars осталось 127.0.0.1. Путать нечего: 127.0.0.1 на web01 — это сам web01, а база портала живёт на db01, адрес 10.20.3.7. Если переменную не задали нигде, шаблон останавливает задачу: Jinja2 пишет, что имя не задано, и файл на хост не кладут.",
            ],
            {
              terms: [
                ["vars", "переменные плейя, видны его задачам и шаблонам"],
                ["extra vars", "пары ключ=значение у ключа -e, перекрывают плей"],
                ["group_vars", "каталог с YAML на целую группу"],
              ],
              ex: [
                {
                  c: [
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/vars.yml",
                    "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/vars.yml -e db_host=10.20.3.7",
                  ],
                  setup: (t) => seed(t, { "/home/sasha/ansible/vars.yml": VARS_YML }),
                  look: "Первый msg — 127.0.0.1 из vars плейя. Второй msg — 10.20.3.7: так сработало -e.",
                },
              ],
            },
          ),
          q(
            "В плее db_host: 127.0.0.1, а запуск с -e db_host=10.20.3.7. Что попадёт в шаблон?",
            "10.20.3.7, потому что -e перекрывает vars плейя",
            [
              "127.0.0.1, файл плейя всегда главнее командной строки",
              "Оба значения через запятую, шаблон сам выберет",
              "Пустая строка: два источника взаимно отменяются",
            ],
            "Вспомни, кто на лестнице выше: vars плейя или extra vars.",
            "Ключ -e задаёт extra vars, они перекрывают блок vars. В шаблоне будет адрес базы 10.20.3.7. Значения не склеиваются и не обнуляют друг друга.",
          ),
          theory(
            "Секрет в git не лежит открытым",
            [
              "Пароль базы портала нельзя коммитить строкой db_password: .... в group_vars/all.yml. Репозиторий клонируют разработчики, его видит CI, его иногда случайно зеркалят. ansible-vault шифрует файл целиком. Команда ansible-vault encrypt group_vars/all/vault.yml превращает текст в шифртекст. Первая строка такого файла — метка $ANSIBLE_VAULT;1.1;AES256, дальше не читаемый человеком блок. Зашифрованный файл как раз можно хранить в git: без пароля vault из него пароль базы не достать.",
              "Пароль от самого vault в репозиторий не кладут ни в README, ни в ansible.cfg, ни рядом в файле .vault_pass. Его держат в менеджере паролей команды или передают на запуск через --ask-vault-pass (спросит в терминале) либо --vault-password-file на файл вне каталога проекта. Расшифровать глазами шифртекст нельзя; править содержимое — ansible-vault edit, посмотреть — ansible-vault view. В плейбуке после расшифровки переменная обычная, vault не меняет её место на лестнице приоритетов.",
            ],
            {
              terms: [
                ["ansible-vault", "шифрует файл с секретами, в git остаётся шифртекст"],
                ["пароль vault", "ключ от шифртекста, в репозиторий его не коммитят"],
              ],
              ex: [
                {
                  c: ["cat ~/ansible/group_vars/all/vault.yml", "cat ~/ansible/group_vars/all/plain.yml"],
                  setup: (t) => {
                    putFile(t, "/home/sasha/ansible/hosts.ini", INV);
                    EXT.api.putDir(t, "/home/sasha/ansible/group_vars");
                    EXT.api.putDir(t, "/home/sasha/ansible/group_vars/all");
                    putFile(
                      t,
                      "/home/sasha/ansible/group_vars/all/vault.yml",
                      "$ANSIBLE_VAULT;1.1;AES256\n3636613263306632\n",
                    );
                    putFile(t, "/home/sasha/ansible/group_vars/all/plain.yml", "db_password: portal-db-secret\n");
                  },
                  look: "vault.yml начинается с $ANSIBLE_VAULT — это шифртекст. В plain.yml пароль написан открыто, такой файл в git не коммитят.",
                },
              ],
            },
          ),
          q(
            "Что из этого нормально положить в git проекта портала?",
            "Файл, который начинается с $ANSIBLE_VAULT",
            [
              "group_vars/all.yml с паролем базы открытым текстом",
              "Файл .vault_pass с паролем от vault",
              "README, где пароль vault написан для смены",
            ],
            "Отдели шифртекст, который бесполезен без ключа, от самого ключа и от открытого пароля.",
            "Зашифрованный vault-файл в git хранят. Открытый db_password, пароль vault и шпаргалка с ним в README — нет: это и есть секрет. Кто клонирует репозиторий, не должен прочитать пароль базы глазами.",
          ),
          c(
            "Открой site.yml и найди become. По нему видно, хватает ли плейю прав на apt и на сервис.",
            ["cat ~/ansible/site.yml"],
            "become: true стоит на плее web. Поэтому apt и service в этом файле идут от root. Если строку убрать, те же модули получат Permission denied.",
          ),
          theory(
            "Три провала, которые выглядят как «Ansible сломался»",
            [
              "Первый: не тот хост. hosts: webs при группах web и db даёт warning Could not match supplied host pattern и skipping: no hosts matched. Задачи не идут. Код выхода при таком предупреждении часто нулевой, поэтому смотреть надо текст, а не только «команда завершилась». Бывает наоборот: hosts: db, когда правили конфиг портала для web, и баннер уезжает на базу. Лечится чтением инвентаря и поля hosts, иногда ключом --limit web01, чтобы прогнать один сервер.",
              "Второй: нет become. apt пишет, что не открыл lock dpkg, Permission denied. copy в /etc пишет Permission denied на dest. service упирается в Interactive authentication required. Хост при этом живой, YAML ровный, модуль выбран верно — не хватает sudo. Третий: не тот модуль. Имени nginx среди модулей нет, будет couldn't resolve module/action. state: present у service — чужое слово из apt, аргумент не примут. shell вместо apt формально «работает», но каждый прогон changed. На Ubuntu пакет — это apt, файл с {{ }} — это template, юнит — это service.",
            ],
            {
              ex: [
                {
                  c: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/webs.yml"],
                  setup: (t) => seed(t, { "/home/sasha/ansible/webs.yml": BADHOST }),
                  look: "warning про шаблон webs и строка skipping: no hosts matched — ни web01, ни db01 не трогали.",
                },
              ],
            },
          ),
          q(
            "apt на web01 падает: не открылся lock-файл dpkg, Permission denied. Хост при этом в ping отвечал. В чём дело?",
            "В плее нет become, apt запускают не от root",
            [
              "Группа web пустая, хостов не нашли",
              "Модуль apt на Ubuntu не существует, нужен yum",
              "Пакет nginx называется иначе, lock ни при чём",
            ],
            "ping прошёл, значит SSH есть. Кто имеет право брать lock dpkg?",
            "lock dpkg принадлежит root. Без become: true apt получает Permission denied, хотя хост доступен. Группа здесь ни при чём: задача до модуля дошла. apt на Ubuntu как раз тот модуль, которым ставят nginx.",
          ),
          q(
            "Плей с hosts: webs завершился без FAILED, но в выводе skipping: no hosts matched. Что сделано на серверах?",
            "Ничего: шаблон не совпал ни с одним хостом",
            [
              "Плей прошёл по web01, webs — это опечатка только в заголовке",
              "Создана новая группа webs из всех хостов инвентаря",
              "nginx перезапущен на db01, раз веб-группа не нашлась",
            ],
            "Найди в выводе warning про host pattern и строку skipping.",
            "Нет группы webs — нет хостов в плее. Задачи, пакеты и сервисы не менялись. Заголовок PLAY — это и есть шаблон, не подпись «для красоты». Ansible не подставляет web01 и не собирает новую группу сам.",
          ),
          x({
            goal: "Плейбук ~/ansible/webs.yml целится в группу webs, которой нет. Поправь hosts на web и добейся прогона по настоящим веб-серверам.",
            setup: (t) => seed(t, { "/home/sasha/ansible/webs.yml": BADHOST }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/webs.yml") || "";
              const last = t.flags.an2last || {};
              return /^-\s+hosts:\s+web\s*$/m.test(body) && !/hosts:\s+webs/.test(body) && last.matched >= 1 && lastOk(t);
            },
            hints: [
              "В выводе будет skipping: no hosts matched и имя webs. В инвентаре группа называется web.",
              "sed заменяет hosts: webs на hosts: web, затем ansible-playbook.",
              "sed -i 's/hosts: webs/hosts: web/' ~/ansible/webs.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/webs.yml",
            ],
            sol: [
              "sed -i 's/hosts: webs/hosts: web/' ~/ansible/webs.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/webs.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/webs.yml"],
            why: [
              "Шаблон webs не совпал ни с одной группой, задачи не запускались.",
              "hosts исправили на web: это web01 и web02.",
              "Повторный прогон дошёл до хостов и завершился без ошибки.",
            ],
          }),
          q(
            "Где хранить пароль, которым расшифровывается vault, если шифртекст уже лежит в git?",
            "В менеджере паролей или в файле вне каталога репозитория",
            [
              "В том же коммите, в файле .vault_pass рядом с vault",
              "Вторая строка vault-файла, Ansible читает её сам",
              "В поле ansible_password у группы all",
            ],
            "Шифртекст без этого пароля бесполезен. Куда тогда нельзя класть сам пароль?",
            "Пароль vault держат вне git: менеджер паролей, --ask-vault-pass или --vault-password-file на файл не из репозитория. .vault_pass в коммите, строка внутри шифртекста и ansible_password в инвентаре выдают секрет всем, кто клонирует проект.",
          ),
          c(
            "Проверь SSH и к фронту, и к базе одним списком: от опечатки в hosts страдают именно эти машины.",
            ["ansible all -i web01,db01, -m ping"],
            "Две строки SUCCESS — web01 и db01 отвечают. Если плейбук потом пишет no hosts matched, дело в имени группы в поле hosts, а не в том, что серверы выключены.",
          ),
          x({
            goal: "Плейбук ~/ansible/db.yml копирует конфиг на db01, но become выключен и задача падает. Включи become и добейся записи файла.",
            setup: (t) => seed(t, { "/home/sasha/ansible/db.yml": NOBECOME }),
            check: (t) => {
              const body = EXT.api.z().text(t, "/home/sasha/ansible/db.yml") || "";
              const st = t.flags.an2state;
              const file = st && st.files["db01:/etc/portal/db.txt"];
              return /become:\s*true/.test(body) && file === "db01" && lastOk(t);
            },
            hints: [
              "FAILED с Permission denied на /etc/portal при живом хосте — задаче не хватает прав root.",
              "Поменяй become: false на become: true и запусти ansible-playbook.",
              "sed -i 's/become: false/become: true/' ~/ansible/db.yml → ansible-playbook -i ~/ansible/hosts.ini ~/ansible/db.yml",
            ],
            sol: [
              "sed -i 's/become: false/become: true/' ~/ansible/db.yml",
              "ansible-playbook -i ~/ansible/hosts.ini ~/ansible/db.yml",
            ],
            bad: ["ansible-playbook -i ~/ansible/hosts.ini ~/ansible/db.yml"],
            why: [
              "copy в /etc/portal без become упирался в права: каталог принадлежит root.",
              "become: true включает sudo для задач этого плейя.",
              "После этого файл db.txt записался на db01, прогон без failed.",
            ],
          }),
        ],
      },
    ],
  },
});
