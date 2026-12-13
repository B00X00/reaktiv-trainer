// Модуль «os» — команды: dnf (РЕД ОС), getenforce / setenforce / restorecon, ветки apt и ls -Z, curl при SELinux.
// Каталоги, репозитории и метки берутся из EXT.osw. На Ubuntu dnf и apt остаются прежними.
{
  const api = () => EXT.api;
  const osw = () => EXT.osw;

  function out(text, explain, cls) {
    return api().out(text, explain, cls);
  }
  function er(text, explain) {
    return api().err(text, explain);
  }
  function done(lines, code) {
    return code ? { out: lines, code } : api().ok(lines);
  }

  function kb(n) {
    const v = Number(n) || 0;
    if (v >= 1024) return (v / 1024).toFixed(1).replace(/\.0$/, "") + " M";
    return v + " k";
  }
  function splitVr(vr) {
    const s = String(vr || "");
    const i = s.lastIndexOf("-");
    if (i <= 0) return { version: s, release: "" };
    return { version: s.slice(0, i), release: s.slice(i + 1) };
  }
  function normPkg(name) {
    return String(name || "").replace(/\.(x86_64|noarch|amd64)$/, "");
  }
  function verOf(t, name, spec) {
    return (t.osw && t.osw.ver && t.osw.ver[name]) || (spec.v && spec.v[t.os]) || "";
  }
  function isInst(t, name, spec) {
    if (Object.prototype.hasOwnProperty.call(t.pk, name)) return !!t.pk[name];
    return !!spec.base;
  }
  function rpmCat(os) {
    const cat = {};
    for (const [name, spec] of Object.entries(osw().RPM)) {
      if (!spec.v || !spec.v[os]) continue;
      cat[name] = spec;
    }
    return cat;
  }
  function debCat(os) {
    const cat = {};
    for (const [name, spec] of Object.entries(osw().DEB)) {
      if (!spec.v || !spec.v[os]) continue;
      cat[name] = spec;
    }
    return cat;
  }
  function materialize(t, spec) {
    for (const p of spec.f || []) {
      if (osw().node(t, p)) continue;
      const base = p.slice(p.lastIndexOf("/") + 1);
      const bin = /\/s?bin\//.test(p) && !base.includes(".");
      if (!bin && !base.includes(".")) continue;
      osw().put(t, p, "", "root", bin ? 493 : 420);
    }
  }
  function pushHist(t, cmd, act, pks) {
    if (!t.osw.hist) t.osw.hist = [];
    const id = t.osw.hist.reduce((m, h) => Math.max(m, h.id || 0), 0) + 1;
    t.osw.hist.push({ id, cmd, date: "2026-12-13 12:40", act, n: pks.length, pk: pks.slice() });
  }

  // ---------- репозитории apt (Astra / Альт) ----------
  function aptSources(t) {
    const files = [];
    const main = osw().node(t, "/etc/apt/sources.list");
    if (main && !main.d) files.push(main.c || "");
    const dir = osw().node(t, "/etc/apt/sources.list.d");
    if (dir && dir.ch) {
      for (const f of Object.keys(dir.ch).sort()) if (!dir.ch[f].d) files.push(dir.ch[f].c || "");
    }
    const repos = [];
    for (const content of files) {
      for (const raw of String(content).split("\n")) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        let m = /^deb(?:-src)?\s+(\S+)\s+(\S+)\s+(.*)$/.exec(line);
        if (m) {
          repos.push({ kind: "deb", url: m[1], suite: m[2], comp: m[3] });
          continue;
        }
        m = /^rpm\s+\[[^\]]+\]\s+(\S+)\s+(\S+)\s+(\S+)/.exec(line);
        if (m) repos.push({ kind: "rpm", url: m[1], suite: m[2], comp: m[3] });
      }
    }
    return repos;
  }
  function aptReachable(t) {
    const repos = aptSources(t);
    return { repos, ok: repos.some((r) => osw().reachable(t, r.url)) };
  }

  function aptFamily(t, args) {
    const { fl, pos } = api().parse(args);
    const cmd = pos[0] || "";
    const pkgs = pos.slice(1).map(normPkg).filter(Boolean);
    const cat = t.os === "alt" ? rpmCat("alt") : debCat(t.os);
    const arch = t.os === "alt" ? "x86_64" : "amd64";
    const rootCmds = ["update", "install", "remove", "purge", "upgrade", "makecache"];
    if (rootCmds.includes(cmd) && t.user !== "root") {
      const lock = t.os === "alt" ? "/var/lib/rpm/.rpm.lock" : "/var/lib/dpkg/lock-frontend";
      return api().fail([
        er(
          "E: Could not open lock file " + lock + " - open (13: Permission denied)",
          "Ставить пакеты и обновлять списки может только root. Добавь sudo.",
        ),
      ]);
    }
    if (cmd === "update" || cmd === "makecache") return aptUpdate(t);
    if (cmd === "install") return aptInstall(t, pkgs, cat, arch);
    if (cmd === "remove" || cmd === "purge") return aptRemove(t, pkgs, cat);
    if (cmd === "list" || cmd === "search") return aptList(t, cmd, pkgs, fl, cat, arch);
    if (cmd === "show" || cmd === "info") return aptShow(t, pkgs, cat, arch);
    return api().fail([
      er(
        "apt: unknown command " + (cmd || ""),
        "Частые команды: update, install, remove, list, show.",
      ),
    ]);
  }

  function aptUpdate(t) {
    const { repos } = aptReachable(t);
    const lines = [];
    if (!repos.length) {
      lines.push(out("Reading package lists... Done", "Файлы источников прочитаны, рабочих строк репозитория нет."));
      lines.push(er("E: The repository list is empty.", "В sources.list нет ни одной активной строки deb или rpm."));
      return done(lines, 100);
    }
    let failed = false;
    let n = 1;
    for (const r of repos) {
      const label = r.url + " " + r.suite;
      if (!osw().reachable(t, r.url)) {
        failed = true;
        lines.push(
          er(
            "Err:" + n + " " + label + " Could not resolve '" + osw().hostOf(r.url) + "'",
            "Хост репозитория из закрытого контура не открывается: интернета нет, зеркало *.reaktiv.local или сеть 10.* — открывается.",
          ),
        );
      } else if (r.kind === "rpm") {
        lines.push(
          out(
            "Hit:" + n + " " + label + " " + r.comp,
            "Альт ходит в rpm-репозиторий через apt. Это не deb-строка Ubuntu и не dnf.",
          ),
        );
      } else {
        lines.push(
          out(
            "Hit:" + n + " " + label + " InRelease",
            "Список пакетов с этого зеркала прочитан, ему можно доверять в текущей сети.",
          ),
        );
      }
      n++;
    }
    lines.push(
      out(
        t.os === "alt" ? "Reading Package Lists... Done" : "Reading package lists... Done",
        "Локальный список пакетов обновлён по тем зеркалам, которые ответили.",
      ),
    );
    if (failed) {
      lines.push(
        er(
          "E: Some index files failed to download. They have been ignored, or old ones used instead.",
          "Часть адресов недоступна. Пока строка смотрит в интернет, из закрытого контура пакет не скачать.",
        ),
      );
    }
    return done(lines, failed ? 100 : 0);
  }

  function aptInstall(t, pkgs, cat, arch) {
    if (!pkgs.length) return api().fail([er("E: No packages specified", "Укажи имя: sudo apt install htop")]);
    const { repos, ok } = aptReachable(t);
    if (!repos.length || !ok) {
      return api().fail([
        er(
          "E: Failed to fetch " + ((repos[0] && repos[0].url) || "archive") + " Could not resolve host",
          "Скачивать неоткуда: все активные репозитории вне досягаемости. Поправь адрес на зеркало и повтори.",
        ),
      ]);
    }
    const lines = [
      out(
        t.os === "alt" ? "Reading Package Lists... Done" : "Reading package lists... Done",
        "Берём индекс с доступного зеркала, не из интернета.",
      ),
      out(
        t.os === "alt" ? "Building Dependency Tree... Done" : "Building dependency tree... Done",
        "Проверяем, хватает ли уже установленных пакетов.",
      ),
    ];
    const fresh = [];
    let bad = false;
    for (const name of pkgs) {
      const spec = cat[name];
      if (!spec) {
        bad = true;
        lines.push(er("E: Unable to locate package " + name, "Такого пакета нет в каталоге этой ОС. Проверь имя."));
        continue;
      }
      const ver = spec.v[t.os];
      if (isInst(t, name, spec)) {
        lines.push(
          out(
            name + " is already the newest version (" + ver + ").",
            "Пакет " + name + " уже стоит, повторно качать его не нужно.",
          ),
        );
        continue;
      }
      fresh.push({ name, spec, ver });
    }
    if (bad) return done(lines, 100);
    if (!fresh.length) return api().ok(lines);
    const repo = repos.find((r) => osw().reachable(t, r.url)) || repos[0];
    lines.push(
      out(
        "The following NEW packages will be installed:",
        "Эти пакеты будут поставлены впервые.",
      ),
    );
    lines.push(out("  " + fresh.map((p) => p.name).join(" "), "Имена пакетов в этой транзакции."));
    lines.push(
      out(
        "0 upgraded, " + fresh.length + " newly installed, 0 to remove and 0 not upgraded.",
        "Счётчик apt: только новые установки, обновлений и удалений нет.",
      ),
    );
    for (const p of fresh) {
      if (t.os === "alt") {
        lines.push(
          out(
            "Installing " + p.name + "-" + p.ver + "." + arch,
            "apt-rpm ставит rpm " + p.name + " версии " + p.ver + " из зеркала " + osw().hostOf(repo.url) + ".",
            "ok",
          ),
        );
      } else {
        lines.push(
          out(
            "Get:1 " + repo.url + " " + repo.suite + "/" + (repo.comp.split(/\s+/)[0] || "main") + " " + arch + " " + p.name + " " + arch + " " + p.ver,
            "Пакет скачан с зеркала " + osw().hostOf(repo.url) + ", версия " + p.ver + " — та, что лежит в репозитории этой ОС.",
          ),
        );
        lines.push(out("Unpacking " + p.name + " (" + p.ver + ") ...", "Распаковываем deb " + p.name + "."));
        lines.push(
          out("Setting up " + p.name + " (" + p.ver + ") ...", "Пакет " + p.name + " установлен и настроен.", "ok"),
        );
      }
      t.pk[p.name] = true;
      materialize(t, p.spec);
    }
    if (t.os === "alt") lines.push(out("Complete.", "Транзакция apt-rpm закончена.", "ok"));
    return api().ok(lines);
  }

  function aptRemove(t, pkgs, cat) {
    if (!pkgs.length) return api().fail([er("E: No packages specified", "Укажи, что снять: sudo apt remove htop")]);
    const lines = [];
    for (const name of pkgs) {
      const spec = cat[name];
      if (spec && spec.base) {
        lines.push(er("E: refusing to remove essential package " + name, "Базовый пакет системы так не снимают."));
        continue;
      }
      if (spec && isInst(t, name, spec)) t.pk[name] = false;
      lines.push(out("Removing " + name + " ...", "Пакет " + name + " снят с учёта установленных."));
    }
    return done(lines, lines.some((l) => l.c === "err") ? 100 : 0);
  }

  function aptList(t, cmd, pkgs, fl, cat, arch) {
    const wantInst = fl.has("--installed") || cmd === "search";
    const q = (pkgs[0] || "").toLowerCase();
    const lines = [];
    const names = Object.keys(cat).sort();
    for (const name of names) {
      if (q && !name.includes(q) && !cat[name].s.toLowerCase().includes(q)) continue;
      const inst = isInst(t, name, cat[name]);
      if (fl.has("--installed") && !inst) continue;
      const ver = cat[name].v[t.os];
      const mark = inst ? " [installed]" : "";
      if (cmd === "search") {
        lines.push(out(name + " - " + cat[name].s, inst ? "Пакет " + name + " уже стоит." : "Пакет " + name + " есть в репозитории и не стоит."));
      } else {
        lines.push(
          out(
            name + "/" + (inst ? "now" : "stable") + " " + ver + " " + arch + mark,
            inst ? "Установленная версия " + name + " — " + ver + "." : "В репозитории есть " + name + " " + ver + ", на диск ещё не ставили.",
          ),
        );
      }
    }
    if (!lines.length) lines.push(out("(ничего не найдено)", "В каталоге этой ОС такого имени нет."));
    if (wantInst && !fl.has("--installed") && cmd !== "search") {
      /* список и установленных, и доступных уже собран */
    }
    return api().ok(lines);
  }

  function aptShow(t, pkgs, cat, arch) {
    const name = pkgs[0];
    if (!name) return api().fail([er("E: No packages found", "Укажи имя: apt show htop")]);
    const spec = cat[name];
    if (!spec) return api().fail([er("E: No packages found", "В каталоге этой ОС пакета " + name + " нет.")]);
    const ver = spec.v[t.os];
    const inst = isInst(t, name, spec);
    return api().ok([
      out("Package: " + name, "Имя пакета, как его писать в apt install."),
      out("Version: " + ver, "Версия в репозитории этой ОС, не «последняя в интернете»."),
      out("Architecture: " + arch, t.os === "alt" ? "Альт на этом сервере — x86_64, пакеты rpm." : "Архитектура deb на этом сервере — amd64."),
      out("Installed-Size: " + (spec.sz || 0) + " kB", "Сколько место займёт пакет после установки, поле Installed-Size."),
      out("Section: " + (spec.sec || "utils"), "Раздел репозитория, к делу на собеседовании почти не относится."),
      out(
        "Status: " + (inst ? "install ok installed" : "not installed"),
        inst ? "Пакет уже стоит." : "Пакет в индексе есть, на систему ещё не ставили.",
      ),
      out("Description: " + spec.s, "Короткое описание из каталога пакета."),
    ]);
  }

  function aptDispatch(orig, t, args, io) {
    if (t.os === "redos") {
      return api().fail([
        er(
          "bash: apt: No such file or directory",
          "На РЕД ОС пакеты ставят через dnf. Программы apt в системе нет.",
        ),
      ]);
    }
    if (t.os === "astra" || t.os === "alt") return aptFamily(t, args, io);
    return orig(t, args, io);
  }

  // ---------- dnf (РЕД ОС) ----------
  function metaError(t) {
    const repos = osw().parseRepos(t).filter((r) => r.enabled);
    if (!repos.length) {
      return [er("Error: There are no enabled repositories.", "В /etc/yum.repos.d нет включённого репозитория. Ставить пакет неоткуда.")];
    }
    const bad = repos.filter((r) => !osw().reachable(t, r.baseurl || ""));
    if (!bad.length) return null;
    const lines = [];
    for (const r of bad) {
      const url = (r.baseurl || "").replace(/\/?$/, "/") + "repodata/repomd.xml";
      lines.push(
        er(
          "Errors during downloading metadata for repository '" + r.id + "':",
          "dnf не смог прочитать индекс репозитория " + r.id + ".",
        ),
      );
      lines.push(
        er(
          "  - Curl error (6): Couldn't resolve host name for " + url,
          "Имя " + osw().hostOf(r.baseurl || "") + " из закрытого контура не резолвится. Нужно зеркало *.reaktiv.local или адрес из сети 10.*",
        ),
      );
    }
    lines.push(
      er(
        "Error: Failed to download metadata for repo '" + bad[0].id + "': Cannot download repomd.xml: Curl error (6)",
        "Пока хотя бы один включённый репозиторий недоступен, установка не начнётся. Имя пакета здесь ни при чём.",
      ),
    );
    return lines;
  }

  function dnfImpl(t, args) {
    const global = new Set();
    const rest = [];
    for (const a of args) {
      if (!rest.length && (a === "-y" || a === "--assumeyes" || a === "-q" || a === "--quiet")) {
        if (a === "-y" || a === "--assumeyes") global.add("-y");
        continue;
      }
      rest.push(a);
    }
    const cmd = rest[0] || "";
    const yes = global.has("-y") || rest.includes("-y") || rest.includes("--assumeyes");
    const pos = rest.slice(1).filter((a) => a !== "-y" && a !== "--assumeyes" && a !== "-q" && a !== "--quiet").map(normPkg);
    const cat = rpmCat("redos");
    if (!cmd || cmd === "--help" || cmd === "help") {
      return api().ok([
        out("usage: dnf install -y <pkg> | remove | list | info | search | repolist | check-update | history | upgrade", "Основные подкоманды dnf на РЕД ОС."),
      ]);
    }
    if (cmd === "repolist") return dnfRepolist(t);
    if (cmd === "history") return dnfHistory(t);
    const needsNet = ["install", "upgrade", "search", "check-update", "makecache"].includes(cmd);
    if (needsNet && cmd !== "list" && cmd !== "info") {
      const errLines = metaError(t);
      if (errLines && cmd !== "repolist") return done(errLines, 1);
    }
    if ((cmd === "list" && pos[0] !== "installed") || cmd === "info") {
      const onlyLocal = cmd === "info" && pos[0] && cat[pos[0]] && isInst(t, pos[0], cat[pos[0]]);
      const installedList = cmd === "list" && (pos[0] === "installed" || (!pos.length && false));
      if (!onlyLocal && !installedList) {
        const errLines = metaError(t);
        if (errLines && !(cmd === "list" && pos[0] === "installed")) return done(errLines, 1);
      }
    }
    if (cmd === "makecache") {
      if (t.user !== "root") return needRoot();
      const errLines = metaError(t);
      if (errLines) return done(errLines, 1);
      t.osw.cache = true;
      return api().ok([out("Metadata cache created.", "Индекс включённых репозиториев сохранён. Теперь install знает версии.", "ok")]);
    }
    if (cmd === "list") return dnfList(t, cat, pos);
    if (cmd === "info") return dnfInfo(t, cat, pos);
    if (cmd === "search") return dnfSearch(t, cat, pos);
    if (cmd === "check-update") return dnfCheck(t, cat);
    if (cmd === "install") return dnfInstall(t, cat, pos, yes);
    if (cmd === "remove" || cmd === "erase") return dnfRemove(t, cat, pos, yes);
    if (cmd === "upgrade" || cmd === "update") return dnfUpgrade(t, cat, yes);
    return api().fail([
      er("No such command: " + cmd + ". Please use dnf --help", "Такой подкоманды нет. Частые: install, list, repolist, check-update."),
    ]);
  }

  function needRoot() {
    return api().fail([
      er(
        "Error: This command has to be run under the root user.",
        "Менять пакеты может только root. Добавь sudo.",
      ),
    ]);
  }

  function dnfRepolist(t) {
    const repos = osw().parseRepos(t).filter((r) => r.enabled);
    const lines = [out("repo id          repo name", "Заголовок: короткий id репозитория и подпись из строки name.")];
    if (!repos.length) lines.push(out("(no repositories)", "Включённых файлов .repo нет.") );
    for (const r of repos) {
      lines.push(
        out(
          r.id.padEnd(16) + " " + r.name,
          "Репозиторий " + r.id + " включён, baseurl " + (r.baseurl || "не задан") + ".",
        ),
      );
    }
    return api().ok(lines);
  }

  function dnfHistory(t) {
    const hist = (t.osw && t.osw.hist) || [];
    const lines = [
      out(
        "ID     | Command line                         | Date and time    | Action         | Altered",
        "Журнал dnf: номер, команда, дата, действие и сколько пакетов затронуто.",
      ),
    ];
    if (!hist.length) lines.push(out("(no transactions)", "Транзакций ещё не было."));
    for (const h of hist.slice().reverse()) {
      lines.push(
        out(
          String(h.id).padStart(6) + " | " + String(h.cmd).padEnd(36).slice(0, 36) + " | " + h.date + " | " + String(h.act).padEnd(14) + " | " + String(h.n).padStart(3),
          "Транзакция " + h.id + ": " + h.act + ", пакетов " + h.n + ".",
        ),
      );
    }
    return api().ok(lines);
  }

  function dnfList(t, cat, pos) {
    let mode = "all";
    let q = "";
    if (pos[0] === "installed" || pos[0] === "available") {
      mode = pos[0];
      q = (pos[1] || "").toLowerCase();
    } else q = (pos[0] || "").toLowerCase();
    if (mode !== "installed") {
      const errLines = metaError(t);
      if (errLines) return done(errLines, 1);
    }
    const lines = [];
    const names = Object.keys(cat).sort();
    const show = (title, pred, repoOf) => {
      const rows = names.filter((n) => pred(n) && (!q || n.includes(q)));
      if (!rows.length) return;
      lines.push(out(title, title.startsWith("Installed") ? "Пакеты, которые уже стоят в rpm-базе." : "Пакеты, которые можно поставить из репозитория."));
      for (const n of rows) {
        const spec = cat[n];
        lines.push(
          out(
            n + ".x86_64".padEnd(4) + "   " + verOf(t, n, spec).padEnd(18) + " " + repoOf(n),
            n + " версии " + verOf(t, n, spec) + (isInst(t, n, spec) ? " уже установлен." : " доступен в репозитории."),
          ),
        );
      }
    };
    if (mode !== "available") show("Installed Packages", (n) => isInst(t, n, cat[n]), () => "@redos-base");
    if (mode !== "installed") show("Available Packages", (n) => !isInst(t, n, cat[n]), () => "redos-base");
    if (!lines.length) lines.push(out("(no matches)", "Под этот фильтр пакетов нет."));
    return api().ok(lines);
  }

  function dnfInfo(t, cat, pos) {
    const name = pos[0];
    if (!name) return api().fail([er("Error: no package specified", "Укажи имя: dnf info htop")]);
    const spec = cat[name];
    if (!spec) return api().fail([er("Error: No matching Packages to list", "В каталоге РЕД ОС пакета " + name + " нет.")]);
    if (!isInst(t, name, spec)) {
      const errLines = metaError(t);
      if (errLines) return done(errLines, 1);
    }
    const vr = verOf(t, name, spec);
    const parts = splitVr(vr);
    const inst = isInst(t, name, spec);
    return api().ok([
      out("Name         : " + name, "Имя пакета для dnf install."),
      out("Version      : " + parts.version, "Версия без релиза."),
      out("Release      : " + parts.release, "Релиз сборки РЕД ОС, его пишут после дефиса в полной версии " + vr + "."),
      out("Architecture : x86_64", "Этот сервер РЕД ОС — x86_64."),
      out("Size         : " + kb(spec.dl), "Сколько скачивать, поле из каталога."),
      out("Installed size : " + kb(spec.sz), "Сколько займёт на диске после установки."),
      out("Repository   : " + (inst ? "@redos-base" : "redos-base"), inst ? "Знак @ значит: пакет уже стоит из этого репозитория." : "Пакет пока только в репозитории redos-base."),
      out("Summary      : " + spec.s, "Короткое описание пакета."),
      out("URL          : " + (spec.url || ""), "Сайт проекта, не адрес yum-репозитория."),
      out("License      : " + (spec.lic || ""), "Лицензия сборки из метаданных пакета."),
    ]);
  }

  function dnfSearch(t, cat, pos) {
    const errLines = metaError(t);
    if (errLines) return done(errLines, 1);
    const q = pos.join(" ").toLowerCase();
    if (!q) return api().fail([er("Error: search pattern is required", "Укажи слово: dnf search htop")]);
    const lines = [];
    for (const name of Object.keys(cat).sort()) {
      const spec = cat[name];
      if (!name.includes(q) && !spec.s.toLowerCase().includes(q)) continue;
      lines.push(
        out(
          name + ".x86_64 : " + spec.s,
          isInst(t, name, spec) ? "Совпадение, пакет уже стоит." : "Совпадение в репозитории, пакет ещё не стоит.",
        ),
      );
    }
    if (!lines.length) lines.push(out("No matches found.", "В каталоге РЕД ОС такого слова нет."));
    return api().ok(lines);
  }

  function dnfCheck(t, cat) {
    const upd = (t.osw && t.osw.upd) || {};
    const names = Object.keys(upd).filter((n) => cat[n] && isInst(t, n, cat[n]));
    if (!names.length) return api().ok([out("Nothing to do.", "Установленные пакеты не старше версий в репозитории.")]);
    const lines = [];
    for (const n of names) {
      lines.push(
        out(
          n + ".x86_64".padEnd(16) + " " + String(upd[n]).padEnd(16) + " redos-updates",
          "Для " + n + " в redos-updates есть " + upd[n] + ", сейчас стоит " + verOf(t, n, cat[n]) + ".",
        ),
      );
    }
    return done(lines, 100);
  }

  function planPkgs(names, cat) {
    const unknown = names.filter((n) => !cat[n]);
    if (unknown.length) return { unknown };
    const order = [];
    const seen = new Set();
    const add = (n, asDep) => {
      if (seen.has(n)) return;
      if (!cat[n]) return;
      seen.add(n);
      for (const d of cat[n].dep || []) add(d, true);
      order.push({ name: n, asDep });
    };
    for (const n of names) add(n, false);
    const missingDep = [];
    for (const n of names) for (const d of cat[n].dep || []) if (!cat[d]) missingDep.push(d);
    return { unknown: [], order, missingDep };
  }

  function dnfInstall(t, cat, pos, yes) {
    if (t.user !== "root") return needRoot();
    const errLines = metaError(t);
    if (errLines) return done(errLines, 1);
    if (!pos.length) return api().fail([er("Error: no package specified", "Укажи имя: sudo dnf install -y htop")]);
    const plan = planPkgs(pos, cat);
    if (plan.unknown.length) {
      const lines = plan.unknown.map((n) => er("No match for argument: " + n, "Пакета " + n + " нет в репозиториях РЕД ОС."));
      lines.push(er("Error: Unable to find a match: " + plan.unknown.join(" "), "Транзакция остановлена, ничего не установлено."));
      return done(lines, 1);
    }
    if (plan.missingDep.length) {
      return api().fail([er("Error: nothing provides " + plan.missingDep[0], "Зависимости нет в каталоге, ставить нечего.")]);
    }
    const todo = plan.order.filter((p) => !isInst(t, p.name, cat[p.name]));
    const lines = [out("Dependencies resolved.", "Зависимости посчитаны, конфликтных пакетов нет.")];
    if (!todo.length) {
      lines.push(out("Nothing to do.", "Все запрошенные пакеты уже стоят."));
      lines.push(out("Complete!", "Транзакция пустая.", "ok"));
      return api().ok(lines);
    }
    const deps = todo.filter((p) => p.asDep);
    const main = todo.filter((p) => !p.asDep);
    lines.push(out("================================================================================", "Начало таблицы транзакции."));
    lines.push(out(" Package                Arch          Version              Repository      Size", "Колонки: имя, архитектура, версия, репозиторий, размер скачивания."));
    lines.push(out("================================================================================", "Конец шапки таблицы."));
    const emitGroup = (title, group) => {
      if (!group.length) return;
      lines.push(out(title, title.indexOf("depend") >= 0 ? "Эти пакеты тянутся зависимостью, их не просили по имени." : "Эти пакеты запрошены в команде."));
      for (const p of group) {
        const spec = cat[p.name];
        const vr = verOf(t, p.name, spec);
        lines.push(
          out(
            " " + p.name.padEnd(22) + " x86_64".padEnd(14) + vr.padEnd(21) + "redos-base".padEnd(16) + kb(spec.dl),
            p.name + " " + vr + ", скачать " + kb(spec.dl) + ", на диске будет " + kb(spec.sz) + ".",
          ),
        );
      }
    };
    emitGroup("Installing:", main);
    emitGroup("Installing dependencies:", deps);
    const dl = todo.reduce((s, p) => s + (Number(cat[p.name].dl) || 0), 0);
    const sz = todo.reduce((s, p) => s + (Number(cat[p.name].sz) || 0), 0);
    lines.push(out("Transaction Summary", "Итог: что изменится в системе."));
    lines.push(out("================================================================================", "Разделитель итога."));
    lines.push(out("Install  " + todo.length + " Package" + (todo.length > 1 ? "s" : ""), "Столько rpm будет установлено."));
    lines.push(out("Total download size: " + kb(dl), "Суммарный размер скачивания."));
    lines.push(out("Installed size: " + kb(sz), "Суммарное место на диске после установки."));
    if (!yes) {
      lines.push(out("Is this ok [y/N]: ", "Без -y dnf ждёт подтверждения и в неинтерактивном запуске считает ответом «нет»."));
      lines.push(er("Operation aborted.", "Пакеты не изменились. Повтори команду с -y."));
      return done(lines, 1);
    }
    lines.push(out("Downloading Packages:", "Качаем rpm с доступного зеркала."));
    for (const p of todo) {
      const vr = verOf(t, p.name, cat[p.name]);
      lines.push(out(p.name + "-" + vr + ".x86_64.rpm", "Файл пакета " + p.name + " получен."));
    }
    lines.push(out("Running transaction", "Ставим пакеты в rpm-базу."));
    for (const p of todo) {
      const vr = verOf(t, p.name, cat[p.name]);
      lines.push(out("  Installing       : " + p.name + "-" + vr + ".x86_64", "Пакет " + p.name + " устанавливается.", "ok"));
      t.pk[p.name] = true;
      if (!t.osw.ver) t.osw.ver = {};
      t.osw.ver[p.name] = vr;
      materialize(t, cat[p.name]);
    }
    lines.push(out("Installed:", "Что появилось в системе после транзакции."));
    for (const p of todo) {
      lines.push(out("  " + p.name + "-" + verOf(t, p.name, cat[p.name]) + ".x86_64", p.name + " теперь установлен.", "ok"));
    }
    lines.push(out("Complete!", "dnf закончил без ошибки.", "ok"));
    pushHist(t, "install -y " + pos.join(" "), "Install", todo.map((p) => p.name));
    return api().ok(lines);
  }

  function dnfRemove(t, cat, pos, yes) {
    if (t.user !== "root") return needRoot();
    if (!pos.length) return api().fail([er("Error: no package specified", "Укажи имя: sudo dnf remove htop")]);
    const protectedPk = pos.filter((n) => cat[n] && cat[n].base);
    if (protectedPk.length) {
      return api().fail([
        er(
          "Error: The operation would result in removing the following protected packages: " + protectedPk.join(" "),
          "Базовые пакеты системы dnf снимать отказывается.",
        ),
      ]);
    }
    const have = pos.filter((n) => cat[n] && isInst(t, n, cat[n]));
    if (!have.length) return api().ok([out("No packages marked for removal.", "Этих пакетов и так нет среди установленных."), out("Complete!", "Делать нечего.")]);
    if (!yes) {
      return done(
        [
          out("Dependencies resolved.", "Пакеты к удалению найдены."),
          out("Is this ok [y/N]: ", "Без -y удаление не начинается."),
          er("Operation aborted.", "База пакетов не изменилась."),
        ],
        1,
      );
    }
    const lines = [out("Running transaction", "Снимаем пакеты.")];
    for (const n of have) {
      t.pk[n] = false;
      lines.push(out("  Erasing          : " + n + "-" + verOf(t, n, cat[n]) + ".x86_64", "Пакет " + n + " снят.", "ok"));
    }
    lines.push(out("Complete!", "Удаление закончено.", "ok"));
    pushHist(t, "remove -y " + have.join(" "), "Erase", have);
    return api().ok(lines);
  }

  function dnfUpgrade(t, cat, yes) {
    if (t.user !== "root") return needRoot();
    const errLines = metaError(t);
    if (errLines) return done(errLines, 1);
    const upd = Object.assign({}, (t.osw && t.osw.upd) || {});
    const names = Object.keys(upd).filter((n) => cat[n] && isInst(t, n, cat[n]));
    if (!names.length) return api().ok([out("Nothing to do.", "Обновлять нечего."), out("Complete!", "Система уже на версиях из репозитория.", "ok")]);
    const lines = [out("Dependencies resolved.", "Есть пакеты новее установленных.")];
    for (const n of names) {
      lines.push(out("Upgrading:", "Пакеты, для которых в redos-updates лежит версия новее."));
      lines.push(
        out(
          " " + n + " x86_64 " + upd[n] + " redos-updates",
          n + " будет обновлён с " + verOf(t, n, cat[n]) + " до " + upd[n] + ".",
        ),
      );
    }
    if (!yes) {
      lines.push(out("Is this ok [y/N]: ", "Без -y обновление не применяется."));
      lines.push(er("Operation aborted.", "Версии пакетов не изменились."));
      return done(lines, 1);
    }
    if (!t.osw.ver) t.osw.ver = {};
    for (const n of names) {
      t.osw.ver[n] = upd[n];
      delete t.osw.upd[n];
      lines.push(out("  Upgrading        : " + n + "-" + upd[n] + ".x86_64", "Пакет " + n + " обновлён до " + upd[n] + ".", "ok"));
    }
    lines.push(out("Complete!", "Обновление закончено.", "ok"));
    pushHist(t, "upgrade -y", "Upgrade", names);
    return api().ok(lines);
  }

  function noDnf(t) {
    const why = t.os === "astra"
      ? "Astra Linux ставит пакеты через apt, как Debian. Команды dnf в системе нет."
      : "На этом Альт пакеты ставит apt (apt-rpm). dnf здесь нет, репозитории лежат в /etc/apt, не в yum.repos.d.";
    return api().fail([er("bash: dnf: No such file or directory", why)]);
  }

  // ---------- SELinux ----------
  function seLabel(mode) {
    if (mode === "permissive") return "Permissive";
    if (mode === "disabled") return "Disabled";
    return "Enforcing";
  }
  function modeExplain(label) {
    if (label === "Enforcing") return "Запрет SELinux настоящий: доступ не дадут, даже если chmod файл разрешает.";
    if (label === "Permissive") return "Отказ только пишется в аудит, доступ при этом разрешают. Так проверяют догадку, сервер так не оставляют.";
    return "SELinux выключен, метки на доступ не влияют.";
  }

  EXT.cmds.getenforce = (t) => {
    if (t.os !== "redos") {
      return api().ok([
        out(
          "Disabled",
          "На Ubuntu, Astra и Альт в этом тренажёре SELinux не включён. На РЕД ОС здесь было бы Enforcing, Permissive или Disabled.",
        ),
      ]);
    }
    const label = seLabel(t.selinux.mode);
    return api().ok([out(label, modeExplain(label))]);
  };

  EXT.cmds.setenforce = (t, args) => {
    if (t.os !== "redos") {
      return api().fail([
        er("setenforce: SELinux is disabled", "На этой ОС SELinux выключен. Команда нужна на РЕД ОС: sudo setenforce 1 или 0."),
      ]);
    }
    if (!t.selinux || t.selinux.mode === "disabled") {
      return api().fail([er("setenforce: SELinux is disabled", "SELinux выключен целиком, setenforce его не включит.")]);
    }
    if (t.user !== "root") {
      return api().fail([er("setenforce: setenforce() failed", "Менять режим может только root. Напиши sudo setenforce 0 или 1.")]);
    }
    const a = String(args[0] || "").toLowerCase();
    let mode = null;
    if (a === "0" || a === "permissive") mode = "permissive";
    else if (a === "1" || a === "enforcing") mode = "enforcing";
    else {
      return api().fail([
        er(
          "usage: setenforce [ Enforcing | Permissive | 1 | 0 ]",
          "1 или Enforcing включает запреты, 0 или Permissive только пишет их в журнал. Файл /etc/selinux/config эта команда не меняет.",
        ),
      ]);
    }
    t.selinux.mode = mode;
    // Настоящий setenforce молчит; строка нужна, чтобы по ней было пояснение. Режим всё равно проверяют getenforce.
    return api().ok([
      out(
        seLabel(mode),
        mode === "enforcing"
          ? "До перезагрузки режим Enforcing. Строка SELINUX= в /etc/selinux/config не изменилась."
          : "До перезагрузки режим Permissive. После reboot снова возьмётся SELINUX= из /etc/selinux/config.",
      ),
    ]);
  };

  EXT.cmds.restorecon = (t, args) => {
    if (t.os !== "redos") {
      return api().fail([
        er(
          "restorecon: SELinux is disabled",
          "Восстанавливать метки есть смысл на РЕД ОС. На этой ОС SELinux выключен.",
        ),
      ]);
    }
    const { fl, pos } = api().parse(args);
    if (!pos.length) {
      return api().fail([er("restorecon: no pathname specified", "Укажи путь: sudo restorecon -Rv /var/www/portal")]);
    }
    if (t.user !== "root") {
      return api().fail([er("restorecon: failed to set context: Permission denied", "Менять метки может root. Добавь sudo.")]);
    }
    const rec = fl.has("-R") || fl.has("-r");
    const verbose = fl.has("-v");
    const lines = [];
    let code = 0;
    for (const p of pos) {
      const abs = api().abs(t, p);
      const nd = api().node(t, abs);
      if (!nd) {
        code = 1;
        lines.push(er("restorecon: lstat(" + p + ") failed: No such file or directory", "Такого пути нет. Проверь имя через ls."));
        continue;
      }
      const items = rec ? osw().walk(t, abs, true) : [[abs, nd]];
      for (const [fp] of items) {
        const cur = osw().curCtx(t, fp);
        const next = osw().defCtx(fp);
        if (cur === next) continue;
        t.selinux.ctx[fp] = next;
        if (verbose) {
          lines.push(
            out(
              "Relabeled " + fp + " from " + cur + " to " + next,
              "Метка возвращена к политике. Для файлов сайта тип httpd_sys_content_t, его nginx в enforcing может читать.",
              "ok",
            ),
          );
        }
      }
    }
    return done(lines, code);
  };

  // ---------- переопределения уже существующих команд ----------
  EXT.overrides.apt = (orig) => (t, args, io) => aptDispatch(orig, t, args, io);
  EXT.overrides["apt-get"] = (orig) => (t, args, io) => aptDispatch(orig, t, args, io);

  EXT.overrides.dnf = (orig) => (t, args, io) => {
    if (t.os === "redos") return dnfImpl(t, args, io);
    if (t.os === "astra" || t.os === "alt") return noDnf(t);
    return orig(t, args, io);
  };
  EXT.overrides.yum = (orig) => (t, args, io) => {
    if (t.os === "redos") return dnfImpl(t, args, io);
    if (t.os === "astra" || t.os === "alt") return noDnf(t);
    return orig(t, args, io);
  };

  EXT.overrides.uname = (orig) => (t, args, io) => {
    const w = osw().W[t.os];
    if (!w || t.os === "ubuntu") return orig(t, args, io);
    const text = args.includes("-a")
      ? "Linux " + t.host + " " + w.kernel + " x86_64 GNU/Linux"
      : args.includes("-r")
        ? w.kernel
        : "Linux";
    return api().ok([
      out(text, "Это ядро и имя машины. Какой это дистрибутив, uname не говорит — смотри /etc/os-release."),
    ]);
  };

  function modeBits(nd) {
    const bit = (shift) => ((nd.mode >> shift) & 4 ? "r" : "-") + ((nd.mode >> shift) & 2 ? "w" : "-") + ((nd.mode >> shift) & 1 ? "x" : "-");
    return (nd.d ? "d" : "-") + bit(6) + bit(3) + bit(0);
  }
  function ctxExplain(ctx) {
    if (ctx === "?") return "SELinux на этой ОС нет, вместо метки стоит вопрос. На РЕД ОС здесь был бы тип вроде httpd_sys_content_t.";
    if (ctx.includes(":user_home_t:")) return "Тип user_home_t — метка домашнего каталога. Процесс httpd_t в режиме enforcing такой файл не отдаст, даже если режим 644.";
    if (ctx.includes(":httpd_sys_content_t:")) return "Тип httpd_sys_content_t — штатная метка файлов сайта, nginx может их читать.";
    if (ctx.includes(":httpd_sys_rw_content_t:")) return "Тип httpd_sys_rw_content_t — файлы сайта, в которые веб-серверу можно ещё и писать.";
    return "Метка SELinux из четырёх полей: пользователь, роль, тип, уровень. Для допуска nginx смотри тип — третье поле.";
  }
  function lsZ(t, args) {
    const { fl, pos } = api().parse(args);
    const paths = pos.length ? pos : ["."];
    const lines = [];
    let bad = false;
    for (const p of paths) {
      const nd = api().node(t, p);
      if (!nd) {
        bad = true;
        lines.push(er("ls: cannot access '" + p + "': No such file or directory", "Такого пути нет."));
        continue;
      }
      if (nd.d && !api().can(t, nd, "r")) {
        bad = true;
        lines.push(er("ls: cannot open directory '" + p + "': Permission denied", "Нет права читать каталог."));
        continue;
      }
      const abs = api().abs(t, p);
      const rows = nd.d
        ? Object.keys(nd.ch)
            .filter((k) => fl.has("-a") || !k.startsWith("."))
            .sort()
            .map((k) => [k, nd.ch[k], (abs === "/" ? "" : abs) + "/" + k])
        : [[p.split("/").pop(), nd, abs]];
      for (const [name, node, full] of rows) {
        const ctx = t.os === "redos" ? osw().curCtx(t, full) : "?";
        const why = ctxExplain(ctx);
        if (fl.has("-l")) {
          const dot = t.os === "redos" ? "." : "";
          lines.push(out(modeBits(node) + dot + " " + node.own + " " + node.grp + " " + ctx + " " + name, why));
        } else lines.push(out(ctx + " " + name, why));
      }
    }
    if (!lines.length && !bad) lines.push(out("(пусто)", "В каталоге нет файлов, которые ls может показать."));
    return { out: lines, code: bad ? 2 : 0 };
  }

  EXT.overrides.ls = (orig) => (t, args, io) => {
    const z = args.some((a) => a === "-Z" || a === "--context" || (/^-[A-Za-z]+$/.test(a) && a.includes("Z")));
    if (!z) return orig(t, args, io);
    return lsZ(t, args);
  };

  function httpTarget(args) {
    const raw = args.find((a) => /^https?:\/\//.test(a));
    if (!raw) return null;
    const https = raw.startsWith("https://");
    const rest = raw.replace(/^https?:\/\//, "");
    const hostport = rest.split("/")[0];
    const m = /^(.+):(\d+)$/.exec(hostport);
    const host = m ? m[1] : hostport;
    const port = m ? +m[2] : https ? 443 : 80;
    return { host, port };
  }

  function noteHttpDeny(t, path) {
    const tcon = osw().curCtx(t, path);
    osw().addAvc(t, {
      perm: "read",
      comm: "nginx",
      name: path.slice(path.lastIndexOf("/") + 1),
      path,
      tcon,
      tclass: "file",
      perm0: t.selinux.mode === "permissive",
    });
    const log = api().node(t, "/var/log/nginx/error.log");
    if (log && !log.d) {
      log.c = (log.c ? log.c + "\n" : "") + "2026/12/13 09:12:01 [error] 812#812: *55 open() \"" + path + "\" failed (13: Permission denied), client: 127.0.0.1, server: _, request: \"GET / HTTP/1.1\"";
    }
  }

  EXT.overrides.curl = (orig) => (t, args, io) => {
    if (t.os !== "redos" || !t.selinux || t.selinux.mode === "disabled") return orig(t, args, io);
    const tgt = httpTarget(args);
    const local = tgt && (tgt.port === 80 || tgt.port === 443) && ["localhost", "127.0.0.1", "web01", t.host, "portal.reaktiv.ru", "10.20.1.15"].includes(tgt.host);
    if (!local || !t.svc.nginx || !t.svc.nginx.act) return orig(t, args, io);
    const page = "/var/www/portal/index.html";
    if (osw().ctxOk(t, "/var/www/portal")) return orig(t, args, io);
    noteHttpDeny(t, page);
    if (t.selinux.mode === "permissive") return orig(t, args, io);
    const head = api().parse(args).fl.has("-I") || api().parse(args).fl.has("--head");
    const lines = [
      out(
        "HTTP/1.1 403 Forbidden",
        "nginx жив, но SELinux в enforcing не дал прочитать файл сайта: метка не httpd_sys_content_t. Это не «файла нет».",
        "err",
      ),
    ];
    if (!head) {
      lines.push(
        out(
          "<html><head><title>403 Forbidden</title></head><body><h1>403 Forbidden</h1></body></html>",
          "Тело ответа пустое по смыслу: страницу портала nginx не открыл, хотя файл на диске лежит.",
          "err",
        ),
      );
    }
    return api().ok(lines);
  };
}
