// lx6: lsblk, crontab, vmstat, lsof. Существующие systemctl/journalctl/df/free/top/ps не трогаем.
{
  const { out, err, ok, fail, node, readLines, putFile, putDir } = EXT.api;

  EXT.stateInit.push((t) => {
    const ensureDir = (p, own, mode) => {
      if (!node(t, p)) putDir(t, p, own, mode);
    };
    ensureDir("/var/spool", "root", 493);
    ensureDir("/var/spool/cron", "root", 493);
    ensureDir("/var/spool/cron/crontabs", "root", 984);
    ensureDir("/mnt", "root", 493);
    ensureDir("/mnt/archive", "root", 493);
    ensureDir("/etc/logrotate.d", "root", 493);
    if (!node(t, "/mnt/archive/README.txt"))
      putFile(
        t,
        "/mnt/archive/README.txt",
        "Архив бэкапов портала. Диск sdb1, не корневой раздел.\n",
        "root",
        420,
      );
    if (!node(t, "/etc/fstab"))
      putFile(
        t,
        "/etc/fstab",
        "UUID=3f1b9c2e-7a4d-4e0b-8c61-a5d97e20f4b3 / ext4 defaults 0 1\nUUID=a91c0d11-2b33-4c55-9e10-b0c1a2d3e4f5 /mnt/archive ext4 defaults 0 2\n",
        "root",
        420,
      );
    if (!node(t, "/etc/logrotate.d/portal"))
      putFile(
        t,
        "/etc/logrotate.d/portal",
        "/var/log/portal/*.log {\n    daily\n    rotate 7\n    compress\n    missingok\n    notifempty\n    copytruncate\n}\n",
        "root",
        420,
      );
  });

  const svcPid = {
    ssh: 737,
    nginx: 812,
    portal: 2214,
    postgresql: 981,
    docker: 885,
    cron: 922,
    node_exporter: 959,
    prometheus: 996,
  };
  const svcCmd = {
    ssh: "sshd",
    nginx: "nginx",
    portal: "node",
    postgresql: "postgres",
    docker: "dockerd",
    cron: "cron",
    node_exporter: "node_export",
    prometheus: "prometheus",
  };

  function listeners(t) {
    const rows = [];
    for (const name of Object.keys(t.svc)) {
      const s = t.svc[name];
      if (!s.act || !s.port) continue;
      const cmd = svcCmd[name] || name.slice(0, 11);
      const pid = svcPid[name] || 1500;
      const user = s.user || "root";
      s.port.forEach((port, i) => {
        const local = port === 3000 || port === 5432;
        rows.push({
          cmd,
          pid,
          user,
          fd: 20 + i + "u",
          type: "IPv4",
          dev: String(12000 + port),
          size: "0t0",
          node: String(30000 + port),
          name: "TCP " + (local ? "127.0.0.1:" : "*:") + port + " (LISTEN)",
          port,
          deleted: false,
        });
      });
    }
    for (const p of t.ps)
      if (p.port)
        rows.push({
          cmd: String(p.cmd || "proc").split("/").pop().split(" ")[0].slice(0, 11),
          pid: p.pid,
          user: p.user,
          fd: "8u",
          type: "IPv4",
          dev: String(13000 + p.port),
          size: "0t0",
          node: String(40000 + p.pid),
          name: "TCP *:" + p.port + " (LISTEN)",
          port: p.port,
          deleted: false,
        });
    const api = t.dk && t.dk.ct && t.dk.ct.find((c) => c.name === "api" && c.st === "up");
    if (api)
      rows.push({
        cmd: "docker-prox",
        pid: 1880,
        user: "root",
        fd: "12u",
        type: "IPv4",
        dev: "14080",
        size: "0t0",
        node: "48080",
        name: "TCP *:8080 (LISTEN)",
        port: 8080,
        deleted: false,
      });
    if (t.flags.lsofHold)
      rows.push({
        cmd: t.flags.lsofHold.cmd || "node",
        pid: t.flags.lsofHold.pid || 2214,
        user: t.flags.lsofHold.user || "portal",
        fd: "22w",
        type: "REG",
        dev: "8,1",
        size: String(t.flags.lsofHold.size || t.flags.deletedOpen || 0),
        node: "8841",
        name: (t.flags.lsofHold.path || t.flags.openFile || "/var/log/portal/debug.log") + " (deleted)",
        port: 0,
        deleted: true,
      });
    else if (t.flags.deletedOpen && t.flags.openFile)
      rows.push({
        cmd: "node",
        pid: 2214,
        user: "portal",
        fd: "22w",
        type: "REG",
        dev: "8,1",
        size: String(t.flags.deletedOpen),
        node: "8841",
        name: t.flags.openFile + " (deleted)",
        port: 0,
        deleted: true,
      });
    return rows;
  }

  function paintLsof(rows) {
    const head = ["COMMAND", "PID", "USER", "FD", "TYPE", "DEVICE", "SIZE/OFF", "NODE", "NAME"];
    const body = rows.map((r) => [
      String(r.cmd).slice(0, 11),
      String(r.pid),
      r.user,
      r.fd,
      r.type,
      r.dev,
      r.size,
      r.node,
      r.name,
    ]);
    const width = head.map((h, i) => Math.max(h.length, ...body.map((b) => String(b[i]).length), 1));
    const right = { 1: 1, 5: 1, 6: 1, 7: 1 };
    const line = (cols) =>
      cols
        .map((c, i) => {
          const s = String(c);
          if (i === cols.length - 1) return s;
          return right[i] ? s.padStart(width[i]) : s.padEnd(width[i]);
        })
        .join(" ");
    const explain = (r) =>
      r.deleted
        ? "Файл уже стёрт из каталога, но процесс " +
          r.cmd +
          " (pid " +
          r.pid +
          ") всё ещё держит его открытым, поэтому блоки на диске живы, пока процесс не закроет дескриптор."
        : "Процесс " +
          r.cmd +
          " (pid " +
          r.pid +
          ", пользователь " +
          r.user +
          ") слушает " +
          r.name.replace("TCP ", "") +
          ".";
    return [
      out(line(head), "Заголовок lsof: программа, pid, владелец, дескриптор, тип, устройство, размер, inode и имя файла или сокета."),
      ...rows.map((r, i) => out(line(body[i]), explain(r), r.deleted ? "warn" : undefined)),
    ];
  }

  EXT.cmds.lsblk = (t, args) => {
    for (const a of args)
      if (a.startsWith("-") && a !== "-f" && a !== "-d" && a !== "-o" && !a.startsWith("--"))
        return fail([err("lsblk: invalid option -- '" + a.replace(/^-+/, "") + "'", "Рабочие ключи: -f (файловые системы), -d (только диски), -o список столбцов.")]);
    const fl = new Set(args.filter((a) => a === "-f" || a === "-d"));
    let cols = null;
    const pos = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-o") {
        cols = (args[++i] || "").split(",").filter(Boolean);
        if (!cols.length) return fail([err("lsblk: option requires an argument -- 'o'", "После -o перечисли столбцы через запятую, например NAME,SIZE,MOUNTPOINTS.")]);
      } else if (!args[i].startsWith("-")) pos.push(args[i]);
    }
    const disks = [
      { name: "sda", tree: "sda", maj: "8:0", size: "40G", type: "disk", mount: "", fs: "", uuid: "", avail: "", use: "" },
      { name: "sda1", tree: "└─sda1", maj: "8:1", size: "40G", type: "part", mount: "/", fs: "ext4", uuid: "3f1b9c2e-7a4d-4e0b-8c61-a5d97e20f4b3", avail: "28G", use: "29%" },
      { name: "sdb", tree: "sdb", maj: "8:16", size: "200G", type: "disk", mount: "", fs: "", uuid: "", avail: "", use: "" },
      { name: "sdb1", tree: "└─sdb1", maj: "8:17", size: "200G", type: "part", mount: "/mnt/archive", fs: "ext4", uuid: "a91c0d11-2b33-4c55-9e10-b0c1a2d3e4f5", avail: "139G", use: "31%" },
    ];
    let rows = disks.filter((d) => !fl.has("-d") || d.type === "disk");
    if (pos.length) {
      const want = pos[0].replace(/^\/dev\//, "");
      const hit = rows.filter((d) => d.name === want || d.name.startsWith(want));
      if (!hit.length)
        return fail([
          err(
            "lsblk: " + pos[0] + ": not a block device",
            "Такого диска нет. На web01 есть sda (система, 40G) и sdb (архив, 200G).",
          ),
        ]);
      rows = hit;
    }
    const why = (d) =>
      d.type === "disk"
        ? "Диск " + d.name + " целиком, " + d.size + ". Файловая система живёт на разделе внутри, не на всём диске."
        : "Раздел " +
          d.name +
          " (" +
          d.size +
          ", " +
          (d.fs || "без ФС") +
          ") смонтирован в " +
          (d.mount || "никуда") +
          ".";
    if (fl.has("-f")) {
      const head = "NAME   FSTYPE FSVER LABEL UUID                                   FSAVAIL FSUSE% MOUNTPOINTS";
      const line = (d) =>
        d.tree.padEnd(7) +
        (d.fs || "").padEnd(7) +
        (d.fs ? "1.0   " : "      ") +
        " ".padEnd(6) +
        (d.uuid || "").padEnd(38) +
        (d.avail || "").padStart(6) +
        " " +
        (d.use || "").padStart(6) +
        " " +
        d.mount;
      return ok([
        out(head, "Имя, тип файловой системы, UUID, сколько свободно и куда смонтирован раздел."),
        ...rows.map((d) =>
          out(
            line(d).trimEnd(),
            d.fs
              ? why(d) + " UUID совпадает со строкой в /etc/fstab. Занятость в процентах сверь с df -h."
              : why(d),
          ),
        ),
      ]);
    }
    const known = { NAME: 1, SIZE: 1, TYPE: 1, MOUNTPOINT: 1, MOUNTPOINTS: 1, MAJ: 1, MIN: 1, "MAJ:MIN": 1, RM: 1, RO: 1 };
    if (cols && cols.some((c) => !known[c.toUpperCase()]))
      return fail([
        err(
          "lsblk: unknown column: " + cols.find((c) => !known[c.toUpperCase()]),
          "На этом сервере есть столбцы NAME, SIZE, TYPE, MOUNTPOINTS, MAJ:MIN.",
        ),
      ]);
    if (cols) {
      const key = cols.map((c) => c.toUpperCase());
      const cell = (d, k) =>
        k === "NAME" ? d.tree : k === "SIZE" ? d.size : k === "TYPE" ? d.type : k === "MOUNTPOINT" || k === "MOUNTPOINTS" ? d.mount : k === "MAJ:MIN" ? d.maj : k === "RM" || k === "RO" ? "0" : "";
      const head = key.join(" ");
      return ok([
        out(head, "Только запрошенные столбцы. MOUNTPOINTS — каталог, куда подключён раздел."),
        ...rows.map((d) => out(key.map((k) => cell(d, k)).join(" "), why(d))),
      ]);
    }
    const head = "NAME    MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS";
    const line = (d) =>
      d.tree.padEnd(8) + d.maj.padEnd(8) + "0   " + d.size.padStart(5) + "  0 " + d.type.padEnd(4) + " " + d.mount;
    return ok([
      out(head, "Имя устройства, номер ядра, съёмный ли диск, размер, только чтение, тип и точка монтирования."),
      ...rows.map((d) => out(line(d).trimEnd(), why(d))),
    ]);
  };

  function cronPath(user) {
    return "/var/spool/cron/crontabs/" + user;
  }
  function cronField(f) {
    if (f === "*") return true;
    if (/^\*\/\d{1,2}$/.test(f)) return true;
    if (/^\d{1,2}(-\d{1,2})?(\/\d{1,2})?$/.test(f)) return true;
    if (/^(\d{1,2},)+\d{1,2}$/.test(f)) return true;
    return false;
  }
  function explainCron(line) {
    const s = line.trim();
    if (!s) return "Пустая строка в crontab ничего не запускает.";
    if (s.startsWith("#")) return "Комментарий: cron эту строку пропускает.";
    const p = s.split(/\s+/);
    if (/^@(reboot|hourly|daily|weekly|monthly)$/.test(p[0]))
      return "Короткое расписание " + p[0] + ": cron сам подставит нужное время и выполнит команду дальше.";
    const spec = p.slice(0, 5).join(" ");
    const cmd = p.slice(5).join(" ");
    return "Расписание «" + spec + "»: минута, час, день месяца, месяц, день недели. Команда: " + cmd + ".";
  }
  function checkCron(text) {
    const lines = String(text).replace(/\r/g, "").split("\n");
    const kept = [];
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const s = raw.trim();
      if (!s) continue;
      if (s.startsWith("#")) {
        kept.push(s);
        continue;
      }
      if (/^@(reboot|yearly|annually|monthly|weekly|daily|hourly)\s+\S/.test(s)) {
        kept.push(s);
        continue;
      }
      const p = s.split(/\s+/);
      if (p.length < 6)
        return {
          error: "crontab: line " + (i + 1) + ": bad crontab line",
          explain: "Нужно пять полей времени и команда. Пример: */10 * * * * /usr/local/bin/pg-backup.sh",
        };
      if (!p.slice(0, 5).every(cronField))
        return {
          error: '"' + p.slice(0, 5).join(" ") + '": bad time specifier',
          explain: "Минута 0–59, час 0–23, день 1–31, месяц 1–12, день недели 0–7. Звезда — любое значение, */5 — шаг.",
        };
      if (/^(root|sasha|postgres|portal|www-data|deploy)$/.test(p[5]) && p.length >= 7)
        return {
          error: "crontab: line " + (i + 1) + ": username is not allowed in a personal crontab",
          explain: "Колонка пользователя есть только в /etc/crontab. В личном crontab после пяти полей времени сразу команда.",
        };
      kept.push(p.slice(0, 5).join(" ") + " " + p.slice(5).join(" "));
    }
    if (!kept.some((l) => !l.startsWith("#")))
      return { error: "crontab: empty crontab, not installed", explain: "Пустое расписание не записываем: добавь хотя бы одну команду." };
    return { text: kept.join("\n") + "\n" };
  }

  EXT.cmds.crontab = (t, args, io) => {
    let user = t.user;
    const rest = [];
    let list = false,
      remove = false,
      edit = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-u") {
        user = args[++i];
        if (!user) return fail([err("crontab: -u requires a user name", "После -u напиши пользователя: crontab -u root -l")]);
        continue;
      }
      if (a === "-l") list = true;
      else if (a === "-r") remove = true;
      else if (a === "-e" || a === "-i") edit = true;
      else if (a.startsWith("-") && a !== "-")
        return fail([err("crontab: invalid option -- '" + a.replace(/^-/, "") + "'", "Нужно -l (показать), -r (удалить) или путь к файлу с расписанием.")]);
      else rest.push(a);
    }
    if (user !== t.user) {
      if (t.user !== "root")
        return fail([err("must be privileged to use -u", "Чужой crontab смотрит и меняет только root. Для себя достаточно crontab -l.")]);
      if (!t.users[user]) return fail([err("crontab: user '" + user + "' unknown", "Такого пользователя на web01 нет.")]);
    }
    if (edit)
      return fail([
        err(
          "crontab: no crontab editor in this session",
          "Редактор не открывается. Запиши строки в файл и установи его: crontab файл. Посмотреть текущее: crontab -l.",
        ),
      ]);
    if ((list && remove) || ((list || remove) && rest.length))
      return fail([err("crontab: usage error: only one operation", "Либо -l, либо -r, либо файл. Вместе их не передают.")]);
    const path = cronPath(user);
    if (remove) {
      const n = node(t, path);
      if (!n) return fail([err("no crontab for " + user, "Удалять нечего: личного расписания у " + user + " нет.")]);
      const dir = node(t, "/var/spool/cron/crontabs");
      if (dir && dir.ch) delete dir.ch[user];
      return ok([]);
    }
    if (list || (rest.length === 0 && !(io && io.stdin))) {
      if (!list && rest.length === 0 && !(io && io.stdin))
        return fail([
          err("usage: crontab [-u user] file", "Показать: crontab -l. Установить из файла: crontab путь. Системное расписание — это файл /etc/crontab, не эта команда."),
          err("usage: crontab [-u user] [-l | -r]", "Ключ -l печатает личный crontab. У пользователя root он может быть пуст, даже если /etc/crontab заполнен."),
        ]);
      const lines = readLines(t, path, "crontab");
      if (!Array.isArray(lines))
        return fail([
          err(
            "no crontab for " + user,
            "Личного расписания нет. Это не ошибка поиска команды: задания системы лежат отдельно, в /etc/crontab.",
          ),
        ]);
      const shown = lines.filter((l, i) => !(l === "" && i === lines.length - 1));
      return ok(shown.map((l) => out(l, explainCron(l))));
    }
    let text = "";
    if (io && io.stdin && (rest[0] === "-" || rest.length === 0)) text = io.stdin.join("\n");
    else if (rest[0] && rest[0] !== "-") {
      const lines = readLines(t, rest[0], "crontab");
      if (!Array.isArray(lines)) return fail([lines]);
      text = lines.join("\n");
    } else return fail([err("crontab: no input", "Передай файл: crontab /home/sasha/backup.cron или строки через crontab -.")]);
    const checked = checkCron(text);
    if (checked.error)
      return fail([
        err(checked.error, checked.explain),
        err("errors in crontab file, can't install.", "Файл не принят, старое расписание не изменилось."),
      ]);
    putFile(t, path, checked.text, user, 384);
    return ok([
      out(
        "crontab: installing new crontab",
        "Новое личное расписание пользователя " + user + " записано. Проверь его командой crontab -l.",
      ),
    ]);
  };

  function vmParts(runaway, sample) {
    if (runaway)
      return sample === 0
        ? { r: 6, b: 0, swpd: 0, free: 204800, buff: 40960, cache: 860000, si: 0, so: 0, bi: 4, bo: 20, inn: 900, cs: 2400, us: 78, sy: 6, id: 16, wa: 0, st: 0 }
        : { r: 8, b: 0, swpd: 0, free: 198000, buff: 40960, cache: 840000, si: 0, so: 0, bi: 2, bo: 12, inn: 1100, cs: 3100, us: 91, sy: 5, id: 4, wa: 0, st: 0 };
    return sample === 0
      ? { r: 0, b: 0, swpd: 0, free: 317440, buff: 53248, cache: 1689600, si: 0, so: 0, bi: 3, bo: 18, inn: 110, cs: 220, us: 5, sy: 1, id: 94, wa: 0, st: 0 }
      : { r: 1, b: 0, swpd: 0, free: 310200, buff: 53248, cache: 1694000, si: 0, so: 0, bi: 0, bo: 8, inn: 95, cs: 180, us: 6, sy: 1, id: 93, wa: 0, st: 0 };
  }
  function vmText(o) {
    const n = (v, w) => String(v).padStart(w);
    return (
      n(o.r, 2) +
      " " +
      n(o.b, 2) +
      " " +
      n(o.swpd, 6) +
      " " +
      n(o.free, 8) +
      " " +
      n(o.buff, 7) +
      " " +
      n(o.cache, 8) +
      " " +
      n(o.si, 4) +
      " " +
      n(o.so, 4) +
      " " +
      n(o.bi, 5) +
      " " +
      n(o.bo, 5) +
      " " +
      n(o.inn, 4) +
      " " +
      n(o.cs, 5) +
      " " +
      n(o.us, 2) +
      " " +
      n(o.sy, 2) +
      " " +
      n(o.id, 2) +
      " " +
      n(o.wa, 2) +
      " " +
      n(o.st, 2)
    );
  }
  function vmExplain(o, sample, runaway) {
    const when = sample === 0 ? "Среднее с загрузки сервера" : "Замер номер " + (sample + 1);
    if (runaway)
      return (
        when +
        ": r=" +
        o.r +
        " при 4 ядрах — процессы стоят в очереди на процессор, us=" +
        o.us +
        "% и id=" +
        o.id +
        "%. wa=0, значит диск тут ни при чём."
      );
    return (
      when +
      ": r=" +
      o.r +
      ", процессор простаивает (id=" +
      o.id +
      "%), своп не трогается (si=so=0). free около 310 МБ — это пустая память без кеша, сам кеш в колонке cache."
    );
  }

  EXT.cmds.vmstat = (t, args) => {
    const pos = [];
    for (const a of args) {
      if (a === "-n" || a === "-w") continue;
      if (a.startsWith("-"))
        return fail([
          err(
            "vmstat: invalid option -- '" + a.replace(/^-+/, "") + "'",
            "Формат: vmstat, либо vmstat задержка число. Пример: vmstat 1 3.",
          ),
        ]);
      if (!/^\d+$/.test(a))
        return fail([err("vmstat: " + a + ": invalid argument", "Задержка и число замеров — целые числа: vmstat 1 3.")]);
      pos.push(+a);
    }
    let count = 1;
    let forever = false;
    if (pos.length >= 2) count = Math.min(6, Math.max(1, pos[1]));
    else if (pos.length === 1) {
      count = 3;
      forever = true;
    }
    const run = !!t.flags.runaway;
    const lines = [
      out(
        "procs -----------memory---------- ---swap-- -----io---- -system-- -------cpu-------",
        "Группы колонок: процессы, память в килобайтах, своп, дисковый ввод-вывод, переключения, проценты процессора.",
      ),
      out(
        " r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st",
        "r — очередь на процессор, b — ждут диск, free/cache — память, si/so — своп, bi/bo — чтение и запись диска, us/sy/id/wa/st — чем занят процессор.",
      ),
    ];
    for (let i = 0; i < count; i++) {
      const o = vmParts(run, i);
      lines.push(out(vmText(o), vmExplain(o, i, run), run && o.us >= 70 ? "warn" : undefined));
    }
    if (forever)
      lines.push(
        out(
          "(в тренажёре три замера; в жизни vmstat с одной цифрой печатает, пока не нажмёшь Ctrl+C)",
          "Второе число — сколько строк снять. Без него команда не заканчивается.",
          "tip",
        ),
      );
    return ok(lines);
  };

  EXT.cmds.lsof = (t, args) => {
    let port = null;
    let pid = null;
    let plus = false;
    let anyFilter = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "+L1") {
        plus = true;
        anyFilter = true;
        continue;
      }
      if (a === "-i") {
        anyFilter = true;
        const spec = args[i + 1] && !args[i + 1].startsWith("-") && !args[i + 1].startsWith("+") ? args[++i] : "";
        const m = /(\d+)\s*$/.exec(spec);
        if (spec && !m)
          return fail([err("lsof: unknown service '" + spec + "'", "Порт пиши числом: lsof -i :3000")]);
        if (m) port = +m[1];
        continue;
      }
      if (a.startsWith("-i")) {
        anyFilter = true;
        const m = /(\d+)\s*$/.exec(a.slice(2));
        if (!m) return fail([err("lsof: unknown service '" + a.slice(2) + "'", "Пример: lsof -i :3000 или lsof -i:3000")]);
        port = +m[1];
        continue;
      }
      if (a === "-p") {
        anyFilter = true;
        pid = +(args[++i] || 0);
        if (!pid) return fail([err("lsof: no PID specified", "После -p нужен номер процесса из ps.")]);
        continue;
      }
      if (a.startsWith("-p") && /^-\d/.test(a) === false && a.length > 2) {
        anyFilter = true;
        pid = +a.slice(2);
        continue;
      }
      if (a === "-n" || a === "-P" || a === "-w" || a === "-t") continue;
      if (a.startsWith("-") || a.startsWith("+"))
        return fail([err("lsof: unsupported option: " + a, "Здесь работают -i :порт, -p PID и +L1 для удалённых, но ещё открытых файлов.")]);
    }
    let rows = listeners(t);
    if (plus) rows = rows.filter((r) => r.deleted);
    else if (port != null) rows = rows.filter((r) => r.port === port);
    else if (pid != null) rows = rows.filter((r) => r.pid === pid);
    else rows = rows.filter((r) => !r.deleted || plus);
    if (!plus && port == null && pid == null) rows = rows.filter((r) => !r.deleted);
    if (t.user !== "root") {
      const hidden = rows.some((r) => r.user !== t.user);
      rows = rows.filter((r) => r.user === t.user);
      if (!rows.length)
        return fail([
          err(
            "lsof: no visible descriptors for user " + t.user,
            hidden
              ? "Чужие процессы скрыты. Повтори от root: sudo lsof -i :" + (port || "порт") + "."
              : "Ничего не найдено. Проверь номер порта или pid.",
          ),
        ]);
    }
    if (!rows.length)
      return fail([
        err(
          plus
            ? "lsof: no open files with a link count < 1"
            : "lsof: no files found for the criteria",
          plus
            ? "Удалённых, но ещё открытых файлов нет: место от такого файла сейчас никто не держит."
            : "Фильтр пустой. Слушающие порты: sudo lsof -i :3000, процесс: lsof -p PID.",
        ),
      ]);
    const lines = paintLsof(rows);
    if (!anyFilter)
      lines.push(
        out(
          "(показаны слушающие сокеты; полный список без фильтра на живом сервере на тысячи строк)",
          "Сужай вывод: -i :порт, -p PID или +L1.",
          "tip",
        ),
      );
    return ok(lines);
  };
}
