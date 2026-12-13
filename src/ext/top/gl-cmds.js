// Ветки, merge request и разбор пайплайна портала.
// Уже существующие git/glab (status, log, add, commit, push, ci status/trace/retry)
// остаются у симулятора: сюда попадаем только за новым смыслом и зовём orig в остальных случаях.
{
  const PORTAL = "/home/sasha/portal";
  const YML = PORTAL + "/.gitlab-ci.yml";
  const REMOTE = "gitlab.reaktiv.ru:portal.git";
  const HASHES = ["c31ab90", "d40e551", "e51f662", "f62a773", "a73b884", "b84c995", "c95daa6", "da6eb17"];

  const line = () => {
    const { out, err, ok, fail } = EXT.api;
    return { out, err, ok, fail };
  };
  const inRepo = (t) => t.cwd === PORTAL || t.cwd.startsWith(PORTAL + "/");
  const yml = (t) => EXT.api.node(t, YML)?.c ?? "";

  function nextHash(g) {
    const h = HASHES[g.seq] || ("e" + (g.seq + 10).toString(16) + "a91c").slice(0, 7);
    g.seq += 1;
    return h;
  }

  function ensure(t) {
    if (t.flags.gl) return t.flags.gl;
    const committed = typeof t.flags.glYmlCommitted === "string" ? t.flags.glYmlCommitted : yml(t);
    const g = {
      branch: "main",
      branches: ["main"],
      logs: {
        main: [
          ["a91c2f3", "Обновить зависимости"],
          ["7d02be1", "Добавить загрузку файлов"],
          ["3f18a90", "Миграция: поле discount"],
        ],
      },
      files: { main: committed },
      remoteYml: { main: committed },
      remote: { main: "a91c2f3" },
      stagedYml: null,
      protect: false,
      seq: 0,
      reverted: null,
    };
    t.flags.gl = g;
    if (t.flags.glBoot) applyBoot(g, t.flags.glBoot);
    return g;
  }

  function applyBoot(g, b) {
    if (b.commits) {
      for (const br of Object.keys(b.commits)) {
        if (!g.branches.includes(br)) g.branches.push(br);
        const prev = (g.logs[br] || g.logs.main).map((p) => p.slice());
        g.logs[br] = b.commits[br].map((p) => p.slice()).concat(prev);
        if (g.files[br] == null) g.files[br] = g.files.main;
      }
    }
    if (b.branch && b.branch !== g.branch) {
      if (!g.branches.includes(b.branch)) g.branches.push(b.branch);
      if (!g.logs[b.branch]) g.logs[b.branch] = g.logs.main.map((p) => p.slice());
      if (g.files[b.branch] == null) g.files[b.branch] = g.files.main;
      g.branch = b.branch;
    }
    for (const br of g.branches) {
      const unpushed = !!(b.unpushed && b.unpushed.includes(br));
      g.remote[br] = unpushed ? null : g.logs[br][0][0];
      g.remoteYml[br] = unpushed ? null : g.files[br];
    }
    if (b.protect) g.protect = true;
  }

  function dirty(t, g) {
    return yml(t) !== g.files[g.branch];
  }

  function writeBranchFile(t, g, br) {
    const nd = EXT.api.node(t, YML);
    if (nd && g.files[br] != null) nd.c = g.files[br];
  }

  function validBranch(name) {
    return !!name && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name) && !name.includes("..") && !name.endsWith("/") && !name.endsWith(".lock");
  }

  function localBlocked(t, g) {
    const { err, fail } = line();
    if (g.stagedYml || dirty(t, g)) {
      return fail([
        err(
          "error: Your local changes to the following files would be overwritten by checkout:",
          "Есть незакоммиченная правка. Сначала commit, либо не переключайся, пока файл изменён.",
        ),
        err("\t.gitlab-ci.yml", "Этот файл в рабочей копии отличается от последнего коммита ветки.", "warn"),
        err("Please commit your changes or stash them before you switch branches.", "Новую ветку заводят до правок либо после коммита."),
        err("Aborting", "Переключение отменено, текущая ветка не изменилась."),
      ]);
    }
    return null;
  }

  function ahead(g, br) {
    if (g.remote[br] == null) return null;
    const idx = g.logs[br].findIndex((p) => p[0] === g.remote[br]);
    return idx < 0 ? g.logs[br].length : idx;
  }

  function runsDeploy(branch, src) {
    if (/only:\s*\[main\]/.test(src)) return branch === "main";
    if (/CI_COMMIT_BRANCH == "main"/.test(src)) return branch === "main";
    if (/CI_COMMIT_BRANCH == \$CI_DEFAULT_BRANCH/.test(src)) return branch === "main";
    return true;
  }

  function evalCi(t, branch, src) {
    const n = { build: "ok", test: "ok", deploy_prod: "ok" };
    const deploy = runsDeploy(branch, src);
    if (!/^stages:/m.test(src) || src.includes("\t")) {
      n.build = "fail";
      n.test = "skip";
      n.deploy_prod = "skip";
      t.flags.trace_build =
        "$ gitlab-ci lint\nERROR: .gitlab-ci.yml: jobs config should contain at least one visible job";
    } else if (/npm tset|npm run tset/.test(src)) {
      n.test = "fail";
      n.deploy_prod = "skip";
      t.flags.trace_build = "Job succeeded";
      t.flags.trace_test = '$ npm tset\nnpm ERR! Unknown command: "tset"\nERROR: Job failed: exit code 1';
    } else if (src.includes("dockr")) {
      n.build = "pending";
      n.test = "created";
      n.deploy_prod = "created";
      t.flags.trace_build =
        "This job is stuck because you don't have any active runners online or available with any of these tags assigned to them: dockr";
    } else {
      t.flags.trace_build =
        src.includes("artifacts:") && src.includes("- build/")
          ? "$ npm run build\nUploading artifacts for successful job\nWARNING: build/: no matching files. Ensure that the artifact path is relative to the working directory\nJob succeeded"
          : "Job succeeded";
      t.flags.trace_test = "Job succeeded";
      if (!deploy) {
        n.deploy_prod = "skip";
        t.flags.trace_deploy_prod = "skipped: rules did not match this pipeline";
      } else if (!t.svc.postgresql.act) {
        n.deploy_prod = "fail";
        t.flags.trace_deploy_prod =
          "$ npm run migrate\nError: connect ECONNREFUSED 127.0.0.1:5432\nERROR: Job failed: exit code 1";
      } else if (src.includes("artifacts:") && src.includes("- build/")) {
        n.deploy_prod = "fail";
        t.flags.trace_deploy_prod =
          "$ test -f dist/main.js\ntest: dist/main.js: No such file or directory\nERROR: Job failed: exit code 1";
      } else if (t.flags.glSecret && branch !== "main") {
        n.deploy_prod = "fail";
        t.flags.trace_deploy_prod =
          "$ ./deploy.sh\ndeploy.sh: line 4: DEPLOY_TOKEN: unbound variable\nERROR: Job failed: exit code 1";
      } else {
        t.flags.trace_deploy_prod = "Job succeeded";
        if (branch === "main") {
          const g = t.flags.gl;
          if (g && g.reverted && g.reverted === t.flags.glBad) {
            t.ci.ver = "2.5.0";
            t.flags.portalBroken = false;
            t.flags.trace_deploy_prod = "$ ./deploy.sh\nDeployed portal 2.5.0\nJob succeeded";
          } else {
            t.ci.ver = "2.6.0";
            t.flags.trace_deploy_prod = "$ ./deploy.sh\nDeployed portal 2.6.0\nJob succeeded";
          }
        }
      }
    }
    t.ci.st = n;
    t.flags.glPipeBranch = branch;
    t.flags.pushes = (Number(t.flags.pushes) || 0) + 1;
    t.flags.ciOrig = src;
  }

  function pipelineSrc(t, branch) {
    const g = t.flags.gl;
    if (g && g.remoteYml && g.remoteYml[branch] != null) return g.remoteYml[branch];
    if (typeof t.flags.glYmlCommitted === "string") return t.flags.glYmlCommitted;
    return yml(t);
  }

  function doStatus(t, g) {
    const { out, ok } = line();
    const br = g.branch;
    const rows = [out("On branch " + br, "Сейчас HEAD указывает на ветку " + br + ".")];
    const n = ahead(g, br);
    if (n == null) {
      rows.push(
        out(
          "no upstream configured for branch '" + br + "'",
          "У ветки нет связи с GitLab: её ещё не отправляли (git push -u origin HEAD).",
        ),
      );
    } else if (n > 0) {
      rows.push(
        out(
          "Your branch is ahead of 'origin/" + br + "' by " + n + " commit.",
          "Столько коммитов есть только у тебя. На GitLab их ещё нет, нужен git push.",
        ),
      );
    }
    const disk = yml(t);
    const committed = g.files[br];
    const staged = g.stagedYml;
    if (staged && staged !== committed) {
      rows.push(out("Changes to be committed:", "Это попадёт в следующий коммит. Рабочая копия уже отмечена через git add."));
      rows.push(out("\tmodified:   .gitlab-ci.yml", "Файл пайплайна лежит в индексе и отличается от последнего коммита.", "warn"));
    }
    if (disk !== (staged || committed)) {
      rows.push(out("Changes not staged for commit:", "Файл на диске изменён, но в коммит это ещё не отмечено."));
      rows.push(out("\tmodified:   .gitlab-ci.yml", "Изменён .gitlab-ci.yml. Следующий шаг — git add этого файла.", "warn"));
      rows.push(out('no changes added to commit (use "git add" and/or "git commit -a")', "Пока индекс пустой, git commit откажется."));
    } else if (!(staged && staged !== committed)) {
      rows.push(out("nothing to commit, working tree clean", "Рабочая копия совпадает с последним коммитом этой ветки."));
    }
    return ok(rows);
  }

  function doLog(t, g) {
    const { out, ok } = line();
    const br = g.branch;
    return ok(
      g.logs[br].map((p, i) =>
        out(
          p[0] + (i === 0 ? " (HEAD -> " + br + ") " : " ") + p[1],
          i === 0
            ? "Верхний коммит: на него указывает ветка " + br + " и HEAD."
            : "Более ранний коммит той же истории. Его хеш — " + p[0] + ".",
        ),
      ),
    );
  }

  function doAdd(t, g, args) {
    const { err, fail, ok } = line();
    const rest = args.slice(1);
    if (!rest.some((a) => !a.startsWith("-")) && !rest.includes("-A") && !rest.includes("--all") && !rest.includes("-u")) {
      return fail([err("Nothing specified, nothing added.", "Укажи файл: git add .gitlab-ci.yml")]);
    }
    if (!dirty(t, g)) return ok([]);
    g.stagedYml = yml(t);
    return ok([]);
  }

  function commitMessage(args) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if ((a === "-m" || a === "--message" || a === "-am") && args[i + 1]) return args[i + 1];
      if (a.startsWith("--message=")) return a.slice("--message=".length);
    }
    return "";
  }

  function doCommit(t, g, args) {
    const { out, err, ok, fail } = line();
    const msg = commitMessage(args).trim();
    if (!msg) {
      return fail([
        err("Aborting commit due to empty commit message.", "Коммит без сообщения не создаётся. Добавь -m 'что и зачем'."),
      ]);
    }
    if (args.includes("-a") || args.includes("-am") || args.includes("--all")) {
      if (dirty(t, g)) g.stagedYml = yml(t);
    }
    if (!g.stagedYml || g.stagedYml === g.files[g.branch]) {
      return fail([err("no changes added to commit", "Сначала отметь правку: git add .gitlab-ci.yml")]);
    }
    const hash = nextHash(g);
    g.logs[g.branch].unshift([hash, msg]);
    g.files[g.branch] = g.stagedYml;
    g.stagedYml = null;
    return ok([
      out(
        "[" + g.branch + " " + hash + "] " + msg,
        "Новый коммит в ветке " + g.branch + ". Старые снимки на месте, ветка просто сдвинулась на этот хеш.",
        "ok",
      ),
    ]);
  }

  function findHere(g, spec) {
    if (!spec || spec.length < 4) return null;
    const hits = g.logs[g.branch].filter((p) => p[0] === spec || p[0].startsWith(spec));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return "ambiguous";
    return null;
  }

  function doRevert(t, g, args) {
    const { out, err, ok, fail } = line();
    const blocked = localBlocked(t, g);
    if (blocked) return blocked;
    const spec = args.slice(1).find((a) => !a.startsWith("-"));
    const hit = findHere(g, spec || "");
    if (hit === "ambiguous") {
      return fail([err("error: short SHA is ambiguous: " + spec, "Допиши хеш подлиннее: в истории несколько коммитов с таким началом.")]);
    }
    if (!hit) {
      return fail([
        err(
          "fatal: bad revision '" + (spec || "") + "'",
          "Такого коммита нет в текущей ветке. Хеш смотри в git log.",
        ),
      ]);
    }
    const msg = 'Revert "' + hit[1] + '"';
    const hash = nextHash(g);
    g.logs[g.branch].unshift([hash, msg]);
    g.reverted = hit[0];
    g.files[g.branch] = yml(t);
    return ok([
      out(
        "[" + g.branch + " " + hash + "] " + msg,
        "Новый коммит отменяет изменения " + hit[0] + ". Сам " + hit[0] + " из истории не стирается.",
        "ok",
      ),
    ]);
  }

  function doPush(t, g) {
    const { out, err, ok, fail } = line();
    const br = g.branch;
    const head = g.logs[br][0][0];
    if (g.remote[br] === head) {
      return ok([out("Everything up-to-date", "На GitLab уже есть верхний коммит этой ветки. Отправлять нечего.")]);
    }
    if (br === "main" && g.protect) {
      return fail([
        err(
          "remote: GitLab: You are not allowed to push code to protected branches on this project.",
          "main защищена: Developer не может отправить коммит прямо в неё.",
        ),
        err("To " + REMOTE, "Удалённый репозиторий портала."),
        err(" ! [remote rejected] main -> main (pre-receive hook declined)", "GitLab отклонил обновление main до того, как коммит стал общим."),
        err("error: failed to push some refs to '" + REMOTE + "'", "Коммит остался только на ноутбуке. Нужна отдельная ветка и merge request."),
      ]);
    }
    const isNew = g.remote[br] == null;
    const old = g.remote[br];
    g.remote[br] = head;
    g.remoteYml[br] = g.files[br];
    evalCi(t, br, g.files[br]);
    if (isNew) {
      return ok([
        out("To " + REMOTE, "Отправляем коммиты в GitLab портала."),
        out(
          " * [new branch]      " + br + " -> " + br,
          "На сервере появилась ветка " + br + ". Пайплайн пойдёт по ней, в main эти коммиты сами не попадут.",
          "ok",
        ),
      ]);
    }
    return ok([
      out("To " + REMOTE, "Отправляем коммиты в GitLab портала."),
      out(
        "   " + old + ".." + head + "  " + br + " -> " + br,
        "Новые коммиты ветки " + br + " теперь на GitLab, для этого рефа запустится пайплайн.",
        "ok",
      ),
    ]);
  }

  function createBranch(t, g, name) {
    const { out, err, ok, fail } = line();
    if (!validBranch(name)) {
      return fail([err("fatal: '" + (name || "") + "' is not a valid branch name", "Имя ветки: буквы, цифры, дефис и слэш. Пробелы нельзя.")]);
    }
    if (g.branches.includes(name)) {
      return fail([err("fatal: a branch named '" + name + "' already exists", "Такая ветка уже есть. Перейди на неё: git switch " + name)]);
    }
    const blocked = localBlocked(t, g);
    if (blocked) return blocked;
    g.logs[name] = g.logs[g.branch].map((p) => p.slice());
    g.files[name] = g.files[g.branch];
    g.branches.push(name);
    g.remote[name] = null;
    g.remoteYml[name] = null;
    g.branch = name;
    return ok([
      out(
        "Switched to a new branch '" + name + "'",
        "Ветка " + name + " создана от текущего коммита, HEAD переведён на неё. main пока на старом месте.",
        "ok",
      ),
    ]);
  }

  function switchTo(t, g, name) {
    const { out, err, ok, fail } = line();
    if (!g.logs[name]) {
      return fail([
        err(
          "fatal: invalid reference: " + name,
          "Такой ветки нет. Создай её: git switch -c " + name,
        ),
      ]);
    }
    if (g.branch === name) return ok([out("Already on '" + name + "'", "Ты и так на ветке " + name + ".")]);
    const blocked = localBlocked(t, g);
    if (blocked) return blocked;
    g.branch = name;
    writeBranchFile(t, g, name);
    return ok([out("Switched to branch '" + name + "'", "HEAD теперь на ветке " + name + ". Рабочая копия совпадает с её последним коммитом.", "ok")]);
  }

  function doBranch(t, g, args) {
    const { out, ok } = line();
    const name = args.slice(1).find((a) => !a.startsWith("-"));
    if (!name) {
      const names = g.branches.slice().sort();
      return ok(
        names.map((n) =>
          out(
            (n === g.branch ? "* " : "  ") + n,
            n === g.branch ? "Звёздочка — текущая ветка, на неё указывает HEAD." : "Ветка есть локально. Сейчас ты не на ней.",
          ),
        ),
      );
    }
    const { err, fail } = line();
    if (!validBranch(name)) return fail([err("fatal: '" + name + "' is not a valid branch name", "Проверь имя ветки.")]);
    if (g.branches.includes(name)) return fail([err("fatal: a branch named '" + name + "' already exists", "Ветка уже создана.")]);
    g.logs[name] = g.logs[g.branch].map((p) => p.slice());
    g.files[name] = g.files[g.branch];
    g.branches.push(name);
    g.remote[name] = null;
    g.remoteYml[name] = null;
    return ok([]);
  }

  function doMerge(t, g, args) {
    const { out, err, ok, fail } = line();
    const name = args.slice(1).find((a) => !a.startsWith("-"));
    if (!name || !g.logs[name]) {
      return fail([err("merge: " + (name || "") + " - not something we can merge", "Укажи локальную ветку, которую влить в текущую.")]);
    }
    const blocked = localBlocked(t, g);
    if (blocked) return blocked;
    const head = g.logs[g.branch][0][0];
    const theirs = g.logs[name];
    if (theirs[0][0] === head) return ok([out("Already up to date.", "В ветке " + name + " нет коммитов, которых не было бы у " + g.branch + ".")]);
    const idx = theirs.findIndex((p) => p[0] === head);
    if (idx < 0) {
      return fail([
        err(
          "Automatic merge failed; fix conflicts and then commit the result.",
          "Истории разошлись. В портале такое разбирают в merge request, а не сливают вслепую в main.",
        ),
      ]);
    }
    g.logs[g.branch] = theirs.map((p) => p.slice());
    g.files[g.branch] = g.files[name];
    writeBranchFile(t, g, g.branch);
    return ok([
      out("Updating " + head + ".." + theirs[0][0], "Текущая ветка подвинется вперёд до коммита " + theirs[0][0] + "."),
      out("Fast-forward", "Отдельного merge-коммита нет: твоя ветка была прямым предком.", "ok"),
    ]);
  }

  function gitActive(t, args, io, orig) {
    const g = ensure(t);
    const sub = args[0] || "";
    if (sub === "status") return doStatus(t, g);
    if (sub === "log") return doLog(t, g);
    if (sub === "diff") {
      const { out, ok } = line();
      if (!dirty(t, g) && !g.stagedYml) return ok([]);
      return ok([
        out("--- a/.gitlab-ci.yml", "Файл в последнем коммите."),
        out("+++ b/.gitlab-ci.yml", "Файл в рабочей копии."),
      ]);
    }
    if (sub === "add") return doAdd(t, g, args);
    if (sub === "commit") return doCommit(t, g, args);
    if (sub === "push") return doPush(t, g);
    if (sub === "pull") {
      const { out, ok } = line();
      return ok([out("Already up to date.", "Новых коммитов на сервере для этой ветки тренажёр не подкладывает.")]);
    }
    if (sub === "revert") return doRevert(t, g, args);
    if (sub === "branch") return doBranch(t, g, args);
    if (sub === "switch") {
      if (args.includes("-c") || args.includes("--create")) {
        const name = args.filter((a) => !a.startsWith("-") && a !== "switch")[0];
        if (!name) {
          const { err, fail } = line();
          return fail([err("fatal: missing branch name", "Так: git switch -c имя-ветки")]);
        }
        return createBranch(t, g, name);
      }
      const name = args.filter((a) => !a.startsWith("-") && a !== "switch").pop();
      if (!name) {
        const { err, fail } = line();
        return fail([err("fatal: missing branch or commit argument", "Укажи ветку: git switch main")]);
      }
      return switchTo(t, g, name);
    }
    if (sub === "checkout") {
      if (args.includes("-b")) {
        const name = args.filter((a) => !a.startsWith("-") && a !== "checkout")[0];
        if (!name) {
          const { err, fail } = line();
          return fail([err("fatal: missing branch name", "Так: git checkout -b имя-ветки")]);
        }
        return createBranch(t, g, name);
      }
      const name = args.filter((a) => !a.startsWith("-") && a !== "checkout").pop();
      if (!name) return orig(t, args, io);
      return switchTo(t, g, name);
    }
    if (sub === "merge") return doMerge(t, g, args);
    return orig(t, args, io);
  }

  EXT.overrides.git = (orig) => (t, args, io) => {
    if (args[0] === "-C") {
      const { err, fail } = line();
      if (!args[1]) return fail([err("error: switch `C' requires a value", "После -C нужен каталог: git -C ~/portal status")]);
      const dest = EXT.api.abs(t, args[1]);
      const nd = EXT.api.node(t, dest);
      if (!nd || !nd.d) {
        return fail([
          err(
            "fatal: cannot change to " + args[1] + ": No such file or directory",
            "Такой папки нет. Репозиторий портала лежит в ~/portal.",
          ),
        ]);
      }
      const prev = t.cwd;
      t.cwd = dest;
      try {
        return runGit(orig, t, args.slice(2), io);
      } finally {
        t.cwd = prev;
      }
    }
    return runGit(orig, t, args, io);
  };

  function runGit(orig, t, args, io) {
    const sub = args[0];
    const extended = sub === "branch" || sub === "switch" || sub === "checkout" || sub === "merge" || sub === "revert";
    const primed = !!(t.flags.gl || t.flags.glBoot || typeof t.flags.glYmlCommitted === "string");
    if (!extended && !primed) return orig(t, args, io);
    if (!inRepo(t)) return orig(t, args, io);
    return gitActive(t, args, io, orig);
  }

  function flagVal(args, names) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      for (const n of names) {
        if (a === n) return args[i + 1] || "";
        if (n.startsWith("--") && a.startsWith(n + "=")) return a.slice(n.length + 1);
      }
    }
    return null;
  }

  function mrList(t) {
    const { out, ok } = line();
    const mr = t.flags.glMr;
    if (!mr || mr.state !== "opened") {
      return ok([
        out("No open merge requests available on portal.", "Открытых запросов на вливание в проект портала сейчас нет."),
      ]);
    }
    return ok([
      out(
        "Showing 1 open merge request on portal. (Page 1)",
        "Список открытых merge request проекта portal.",
      ),
      out(
        "!" + mr.iid + "\t" + mr.title + "\t(" + mr.target + ") <- (" + mr.source + ")",
        "MR !" + mr.iid + ": влить ветку " + mr.source + " в " + mr.target + ".",
      ),
    ]);
  }

  function mrView(t, args) {
    const { out, err, ok, fail } = line();
    const mr = t.flags.glMr;
    const want = args.find((a) => /^\d+$/.test(a));
    if (!mr || (want && String(mr.iid) !== want)) {
      return fail([err("mr: no open merge request found", "Сначала создай запрос: glab mr create --fill -y")]);
    }
    return ok([
      out("title:\t" + mr.title, "Заголовок merge request — по нему ревьюер понимает суть."),
      out("state:\topen", "Запрос открыт: ветка ещё не влита в " + mr.target + "."),
      out("author:\tsasha", "Автор — ты, пользователь sasha."),
      out("source:\t" + mr.source, "Откуда берутся коммиты."),
      out("target:\t" + mr.target, "Куда их просят влить. Для портала это обычно main."),
      out(
        "url:\thttps://gitlab.reaktiv.ru/portal/-/merge_requests/" + mr.iid,
        "Страница запроса в GitLab: там diff, пайплайн и обсуждение.",
      ),
    ]);
  }

  function mrCreate(t, args) {
    const { out, err, ok, fail } = line();
    const g = ensure(t);
    const source = g.branch;
    const target = flagVal(args, ["--target-branch", "-b"]) || "main";
    if (source === target) {
      return fail([
        err(
          "You must use a different source and target branch.",
          "Нельзя открыть merge request из " + source + " в ту же ветку. Заведи рабочую ветку.",
        ),
      ]);
    }
    const head = g.logs[source][0][0];
    if (g.remote[source] !== head) {
      return fail([
        err(
          "branch " + source + " has no upstream",
          "Этого коммита ещё нет на GitLab. Сначала git push -u origin HEAD.",
        ),
      ]);
    }
    if (t.flags.glMr && t.flags.glMr.state === "opened" && t.flags.glMr.source === source) {
      return fail([
        err(
          "a merge request for branch " + source + " already exists",
          "Запрос уже открыт. Посмотреть: glab mr view",
        ),
      ]);
    }
    let title = flagVal(args, ["--title", "-t"]);
    if (title == null && args.includes("--fill")) title = g.logs[source][0][1];
    if (!title) {
      return fail([
        err(
          "flag needs an argument: --title",
          "Дай заголовок флагом -t или возьми сообщение коммита: --fill.",
        ),
      ]);
    }
    const mr = { iid: 42, source, target, title, state: "opened" };
    t.flags.glMr = mr;
    return ok([
      out(
        "Creating merge request for " + source + " into " + target + " in portal",
        "GitLab откроет запрос: влить " + source + " в " + target + ".",
      ),
      out(
        "https://gitlab.reaktiv.ru/portal/-/merge_requests/" + mr.iid,
        "Номер !" + mr.iid + ". Пока его не вольют, main и выкладка портала не изменятся.",
        "ok",
      ),
    ]);
  }

  function jobView(st) {
    if (st === "ok") return ["✓", "passed", "ok", "Задача прошла."];
    if (st === "fail") return ["✗", "failed", "err", "Задача упала. Текст ошибки — в glab ci trace и в конце лога."];
    if (st === "pending") return ["·", "pending", "warn", "Задача ждёт раннер. Это не failed: пайплайн завис, а не стал красным."];
    if (st === "created") return ["·", "created", "warn", "Задача ещё не стартовала: предыдущая в этой цепочке не забрана раннером."];
    if (st === "running") return ["·", "running", "warn", "Раннер уже выполняет задачу."];
    return ["○", "skipped", undefined, "Задача не запускалась: не сошлись rules либо упал предыдущий этап."];
  }

  function ciStatus(t) {
    const { out, ok } = line();
    const br = t.flags.glPipeBranch || (t.flags.gl && t.flags.gl.branch) || "main";
    const num = 418 + (Number(t.flags.pushes) || 0);
    const rows = [
      out(
        "Pipeline #" + num + " (" + br + ") · " + t.ci.ver,
        "Последний пайплайн ветки " + br + ". Число после точки — версия портала, которая сейчас считается выкатанной.",
      ),
    ];
    for (const name of Object.keys(t.ci.st)) {
      const [mark, word, color, why] = jobView(t.ci.st[name]);
      rows.push(out("  " + mark + " " + name.padEnd(12) + " " + word, "Задача " + name + ". " + why, color));
    }
    return ok(rows);
  }

  function specialJobs(t) {
    const st = t.ci && t.ci.st;
    if (!st) return false;
    return Object.values(st).some((s) => s === "pending" || s === "created" || s === "running");
  }

  EXT.overrides.glab = (orig) => (t, args, io) => {
    if (args[0] === "mr") {
      const sub = args[1] || "list";
      if (sub === "list") return mrList(t);
      if (sub === "view" || sub === "show") return mrView(t, args.slice(2));
      if (sub === "create") return mrCreate(t, args.slice(2));
      const { err, fail } = line();
      return fail([err("glab: unknown command mr " + sub, "Здесь есть mr list, mr view и mr create.")]);
    }
    const sub = args[1];
    const custom = !!(t.flags.glPipeBranch || t.flags.portalBroken || t.flags.glBoot || specialJobs(t));
    if (args[0] === "ci" && (sub === "status" || sub === "view") && custom) return ciStatus(t);
    if (args[0] === "ci" && (sub === "retry" || sub === "run") && (custom || t.flags.gl)) {
      if (t.flags.portalBroken) {
        t.ci.ver = "2.6.0";
        t.ci.st = { build: "ok", test: "ok", deploy_prod: "ok" };
        t.flags.glPipeBranch = "main";
        t.flags.trace_build = "Job succeeded";
        t.flags.trace_test = "Job succeeded";
        t.flags.trace_deploy_prod = "$ ./deploy.sh\nDeployed portal 2.6.0\nJob succeeded";
        t.flags.pushes = (Number(t.flags.pushes) || 0) + 1;
        return ciStatus(t);
      }
      const br = t.flags.glPipeBranch || (t.flags.gl && t.flags.gl.branch) || "main";
      evalCi(t, br, pipelineSrc(t, br));
      return ciStatus(t);
    }
    return orig(t, args, io);
  };
}
