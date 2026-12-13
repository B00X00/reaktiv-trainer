// dk2: тома, полный короткий inspect и код выхода. images и тело run/ps остаются в orig.
{
  const { out, err, ok, fail } = EXT.api;

  function ensureVols(t) {
    if (!Array.isArray(t.dk.vol)) t.dk.vol = [];
    return t.dk.vol;
  }

  function findCt(t, name) {
    if (!name) return null;
    return t.dk.ct.find((c) => c.name === name || (c.id && c.id.startsWith(name)));
  }

  function parseMount(spec) {
    if (!spec || spec.startsWith("-")) return null;
    const bits = spec.split(":");
    let mode = "rw";
    if (bits.length >= 3 && (bits[bits.length - 1] === "ro" || bits[bits.length - 1] === "rw")) {
      mode = bits.pop();
    }
    if (bits.length < 2) return null;
    const dest = bits.pop();
    const source = bits.join(":");
    if (!source || !dest.startsWith("/")) return null;
    const bind = source.startsWith("/") || source.startsWith(".") || source.startsWith("~");
    return { type: bind ? "bind" : "volume", source, dest, mode };
  }

  function mountSpecs(args) {
    const specs = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-v" || a === "--volume") {
        if (args[i + 1]) specs.push(args[++i]);
      } else if (a.startsWith("--volume=")) specs.push(a.slice("--volume=".length));
    }
    return specs;
  }

  function volumeCmd(t, args) {
    const sub = args[1];
    if (sub === "ls") {
      const flags = args.slice(2);
      const unknown = flags.filter((a) => a !== "-q" && a !== "--quiet");
      if (unknown.length)
        return fail([
          err(
            "unknown flag: " + unknown[0],
            "У docker volume ls здесь есть ключ -q: только имена, без колонки драйвера.",
          ),
        ]);
      const vols = ensureVols(t);
      if (flags.includes("-q") || flags.includes("--quiet"))
        return ok(
          vols.map((v) => out(v.name, "Имя тома " + v.name + ". Ключ -q убирает колонку драйвера.")),
        );
      return ok([
        out(
          "DRIVER".padEnd(10) + "VOLUME NAME",
          "Заголовок: драйвер тома и его имя. local — обычное хранилище Docker на диске сервера.",
        ),
        ...vols.map((v) =>
          out(
            v.driver.padEnd(10) + v.name,
            "Том " + v.name + " принадлежит Docker и не удаляется вместе с контейнером.",
          ),
        ),
      ]);
    }
    if (sub === "create") {
      const rest = args.slice(2);
      const flags = rest.filter((a) => a.startsWith("-"));
      const names = rest.filter((a) => !a.startsWith("-"));
      if (flags.length)
        return fail([
          err(
            "unknown flag: " + flags[0],
            "Здесь том создаётся без ключей: docker volume create имя.",
          ),
        ]);
      if (names.length !== 1)
        return fail([
          err(
            "docker volume create: requires a volume name",
            "Нужно одно имя: docker volume create portal-uploads.",
          ),
        ]);
      const name = names[0];
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name))
        return fail([
          err(
            "Error response from daemon: create " + name + ": invalid volume name",
            "Имя тома — буквы, цифры, точка, _ и -. Без пробелов и слэшей.",
          ),
        ]);
      const vols = ensureVols(t);
      if (!vols.some((v) => v.name === name)) vols.push({ name, driver: "local" });
      return ok([
        out(name, "Том " + name + " готов. Файл, записанный в него, переживёт docker rm контейнера."),
      ]);
    }
    return fail([
      err(
        "docker: 'volume " + (sub || "") + "' is not a docker command.",
        "Для томов здесь есть volume ls и volume create.",
      ),
    ]);
  }

  function inspectCmd(t, args) {
    const rest = args.slice(1);
    const flags = rest.filter((a) => a.startsWith("-"));
    if (flags.length)
      return fail([
        err("unknown flag: " + flags[0], "Здесь inspect показывает короткий набор полей, без --format."),
      ]);
    const target = rest[0];
    if (!target)
      return fail([
        err(
          "docker: 'docker inspect' requires at least 1 argument.",
          "Укажи контейнер: docker inspect api.",
        ),
      ]);
    const ct = findCt(t, target);
    if (!ct)
      return fail([
        err(
          "Error: No such object: " + target,
          "Нет такого контейнера. Имена смотри в docker ps -a.",
        ),
      ]);
    const status = ct.st === "up" ? "running" : ct.st === "restarting" ? "restarting" : "exited";
    const exitCode = status === "exited" ? (ct.code == null ? 0 : ct.code) : 0;
    const env = Object.keys(ct.env || {}).map((k) => k + "=" + ct.env[k]);
    const mounts = ct.mounts || [];
    const mountText = mounts.length
      ? mounts
          .map((m) => m.type + " " + m.source + " -> " + m.dest + (m.mode === "ro" ? ":ro" : ""))
          .join(", ")
      : "[]";
    return ok([
      out('"Name": "/' + ct.name + '"', "Имя контейнера в inspect пишется с ведущим слэшем."),
      out(
        '"Status": "' + status + '"',
        status === "running"
          ? "running — главный процесс контейнера ещё жив."
          : status === "restarting"
            ? "restarting — процесс падает, Docker запускает его снова."
            : "exited — главный процесс завершился, контейнер стоит.",
      ),
      out(
        '"Running": ' + (status === "running" ? "true" : "false"),
        status === "running" ? "Running true: процесс внутри ещё идёт." : "Running false: живого процесса внутри нет.",
      ),
      out(
        '"ExitCode": ' + exitCode,
        exitCode === 0
          ? "Код 0 — процесс завершился без ошибки. У работающего контейнера здесь тоже 0."
          : "Код " + exitCode + " не ноль: процесс упал с ошибкой. Текст — в docker logs " + ct.name + ".",
        exitCode ? "err" : undefined,
      ),
      out('"Image": "' + ct.img + '"', "Образ, из которого создан контейнер. Тег — часть имени после двоеточия."),
      out(
        '"Env": [' + env.map((e) => '"' + e + '"').join(", ") + "]",
        env.length
          ? "Переменные окружения фиксируются в момент создания контейнера."
          : "При создании переменные окружения не передавали.",
      ),
      out(
        '"Mounts": ' + mountText,
        mounts.length
          ? "Каталог смонтирован снаружи контейнера: именованный том или папка сервера."
          : "Томов и bind-mount нет. Файлы внутри контейнера пропадут после docker rm.",
      ),
      out(
        '"Ports": "' + (ct.ports || "") + '"',
        ct.ports
          ? "Слева адрес и порт сервера, справа порт процесса внутри контейнера."
          : "Порт на сервер не проброшен. Снаружи этот контейнер по порту недоступен.",
      ),
    ]);
  }

  function attachMounts(t, args) {
    const specs = mountSpecs(args);
    if (!specs.length || !t.dk.ct.length) return;
    const ct = t.dk.ct[t.dk.ct.length - 1];
    const mounts = [];
    for (const spec of specs) {
      const m = parseMount(spec);
      if (!m) continue;
      mounts.push(m);
      if (m.type === "volume") {
        const vols = ensureVols(t);
        if (!vols.some((v) => v.name === m.source)) vols.push({ name: m.source, driver: "local" });
      }
    }
    if (mounts.length) ct.mounts = mounts;
  }

  function paintExit(t, res) {
    if (!res || !Array.isArray(res.out)) return res;
    res.out = res.out.map((line) => {
      if (!line || typeof line.t !== "string" || !line.t.includes("Exited (")) return line;
      const name = line.t.trim().split(/\s+/).pop();
      const ct = t.dk.ct.find((c) => c.name === name);
      if (!ct || ct.st === "up" || ct.code == null) return line;
      const next = line.t.replace(/Exited \(\d+\)/, "Exited (" + ct.code + ")");
      if (next === line.t) return line;
      return out(
        next,
        ct.code === 0
          ? "Контейнер " + name + " завершился с кодом 0: главная программа отработала без ошибки."
          : "Контейнер " + name + " завершился с кодом " + ct.code + ". Не ноль — ошибка. Дальше смотри docker logs " + name + ".",
        ct.code ? "err" : undefined,
      );
    });
    return res;
  }

  EXT.overrides.docker = (orig) => (t, args, io) => {
    const allowed = t.user === "root" || !!t.users[t.user]?.g.includes("docker");
    if (!allowed) return orig(t, args, io);
    const sub = args[0];
    if (sub === "volume") return volumeCmd(t, args);
    if (sub === "inspect") return inspectCmd(t, args);
    if (sub === "images") return orig(t, args, io);
    if (sub === "run") {
      const res = orig(t, args, io);
      if (res && res.code === 0) attachMounts(t, args);
      return res;
    }
    if (sub === "ps") return paintExit(t, orig(t, args, io));
    return orig(t, args, io);
  };
}
