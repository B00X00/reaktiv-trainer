// PostgreSQL: запросы, дамп с db01, проверка готовности. psql и pg_dump — только обёртки над штатными командами.
{
  const { out, err, ok, fail, opt, parse, withoutOpts, node, writeFile } = EXT.api;

  const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "web01", "/var/run/postgresql"]);
  const PLAIN_DUMP = `-- PostgreSQL database dump
CREATE TABLE public.orders (id integer, total numeric);
CREATE TABLE public.users (id integer, email text);
COPY public.orders FROM stdin;
-- PostgreSQL database dump complete`;
  const SCHEMA_DUMP = `-- PostgreSQL database dump
CREATE TABLE public.orders (id integer, total numeric);
CREATE TABLE public.users (id integer, email text);
-- PostgreSQL database dump complete`;

  const USERS = [
    { id: "1", email: "misha@reaktiv.ru", city: "Пермь" },
    { id: "2", email: "anna@reaktiv.ru", city: "Пермь" },
    { id: "4", email: "ira@reaktiv.ru", city: "Пермь" },
    { id: "3", email: "oleg@reaktiv.ru", city: "Москва" },
    { id: "5", email: "petr@reaktiv.ru", city: "Казань" },
  ];
  const ORDERS = [
    { id: "4101", user_id: "1", total: "1500.00", status: "new" },
    { id: "4102", user_id: "2", total: "890.50", status: "paid" },
    { id: "4103", user_id: "3", total: "2400.00", status: "new" },
    { id: "4104", user_id: "1", total: "120.00", status: "new" },
    { id: "4105", user_id: "4", total: "3100.00", status: "shipped" },
    { id: "4106", user_id: "2", total: "75.00", status: "new" },
  ];
  const TABLES = { users: USERS, orders: ORDERS };
  const COLS = {
    users: ["id", "email", "city"],
    orders: ["id", "user_id", "total", "status"],
  };
  const STATS = {
    orders: { "status=new": 37, "status=paid": 6402, "status=shipped": 2682 },
    users: { "city=Пермь": 128, "city=Москва": 96, "city=Казань": 40 },
  };
  const BASE_COUNT = { orders: 9121, users: 412 };
  const REPL_COLS = ["client_addr", "state", "sync_state", "replay_lag"];

  const hostOf = (args) => opt(args, "-h", "--host") || "";
  const whereOf = (args) => {
    const host = hostOf(args);
    if (LOCAL_HOSTS.has(host)) return "local";
    if (host === "db01" || host === "10.20.3.7") return "db01";
    return "other";
  };
  const roleOf = (t, args) => opt(args, "-U", "--username") || (t.user === "root" ? "root" : t.user);
  const dbOf = (args) => {
    const named = opt(args, "-d", "--dbname");
    if (named) return named;
    const { pos } = parse(withoutOpts(args, ["-U", "-f", "-h", "-d", "-F"]));
    return pos.find((p) => p && !p.startsWith("-")) || "";
  };
  const isCustomFormat = (args) =>
    args.some((r) => r === "-Fc" || r === "-F" || /^-F/.test(r)) &&
    (args.some((r) => r === "-Fc" || r === "c" || r === "-F" || (typeof r === "string" && /^-Fc?$/.test(r))) ||
      opt(args, "-F") === "c");

  function customFormat(args) {
    if (args.includes("-Fc")) return true;
    if (opt(args, "-F") === "c") return true;
    return args.some((r) => r === "-Fc");
  }

  function failLines(lines) {
    return fail(lines);
  }

  function otherHost(cmd, host) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      return failLines([
        err(
          `${cmd}: error: connection to server at "${host}", port 5432 failed: Connection refused`,
          "По этому IP порт 5432 никто не слушает. База портала — db01, адрес 10.20.3.7.",
        ),
        err(
          "\tIs the server running on that host and accepting TCP/IP connections?",
          "libpq уточняет: на этом адресе PostgreSQL не принимает TCP.",
        ),
      ]);
    }
    return failLines([
      err(
        `${cmd}: error: could not translate host name "${host}" to address: Name or service not known`,
        "Такого имени нет в /etc/hosts. База портала называется db01.",
      ),
    ]);
  }

  function downRemote(cmd, host) {
    const shown = host || "db01";
    return failLines([
      err(
        `${cmd}: error: connection to server at "${shown}" (10.20.3.7), port 5432 failed: Connection refused`,
        "На db01 порт 5432 закрыт: PostgreSQL там не запущен или не слушает сеть.",
      ),
      err(
        "\tIs the server running on that host and accepting TCP/IP connections?",
        "Пока служба не слушает порт, ни psql, ни pg_dump к базе портала не подключатся.",
      ),
    ]);
  }

  function slotsError(cmd, where, host) {
    const detail =
      where === "db01"
        ? `connection to server at "${host || "db01"}" (10.20.3.7), port 5432 failed: FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute`
        : `connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute`;
    return failLines([
      err(
        `${cmd}: error: ${detail}`,
        "Обычной роли места нет: последние слоты оставлены суперпользователю. Зайди как postgres и посмотри pg_stat_activity.",
      ),
    ]);
  }

  function missingDb(cmd, db) {
    return failLines([
      err(
        `${cmd}: error: connection to server failed: FATAL:  database "${db}" does not exist`,
        "Такой базы нет. Список баз: sudo -u postgres psql -c '\\l'. У портала база называется app.",
      ),
    ]);
  }

  // null — можно работать дальше; { orig: true } — отдать штатной команде; иначе готовый ответ.
  function gate(t, args, cmd) {
    const where = whereOf(args);
    const host = hostOf(args);
    if (where === "other") return otherHost(cmd, host);
    if (where === "db01" && t.flags.db01Down) return downRemote(cmd, host);
    if (where === "local" && !t.svc.postgresql.act) return { orig: true };
    const db = opt(args, "-d", "--dbname");
    if (db && !["app", "postgres", "template1"].includes(db)) return missingDb(cmd, db);
    const role = roleOf(t, args);
    if (!["postgres", "app"].includes(role)) return { orig: true };
    if (t.flags.pgSlotsFull && role !== "postgres") return slotsError(cmd, where, host);
    return null;
  }

  function normSql(sql) {
    let out = "";
    let q = "";
    const src = String(sql).trim().replace(/;\s*$/, "");
    for (const c of src) {
      if (q) {
        out += c;
        if (c === q) q = "";
      } else if (c === "'") {
        q = "'";
        out += c;
      } else if (/\s/.test(c)) {
        if (!out.endsWith(" ")) out += " ";
      } else out += c >= "A" && c <= "Z" ? c.toLowerCase() : c;
    }
    return out
      .trim()
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")")
      .replace(/ as [a-z_][a-z0-9_]*/g, "");
  }

  function lit(raw) {
    if (raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1);
    return raw;
  }

  function parseSelect(sql) {
    const m =
      /^select (.+) from ([a-z0-9_.]+)(?: where ([a-z_][a-z0-9_]*) = ('(?:[^']*)'|-?\d+|\S+))?(?: group by ([a-z_][a-z0-9_]*))?(?: order by ([a-z_][a-z0-9_]*)(?: (asc|desc))?)?(?: limit (\d+))?$/.exec(
        sql,
      );
    if (!m) return null;
    return {
      cols: m[1].trim() === "*" ? ["*"] : m[1].split(",").map((s) => s.trim()),
      table: m[2],
      where: m[3] ? { col: m[3], val: lit(m[4]) } : null,
      group: m[5] || "",
      order: m[6] || "",
      desc: m[7] === "desc",
      limit: m[8] != null ? Number(m[8]) : null,
    };
  }

  function render(headers, rows, explainRow, foot) {
    const numeric = headers.map(
      (_, i) => rows.length > 0 && rows.every((r) => /^-?\d+(\.\d+)?$/.test(String(r[i]).trim())),
    );
    const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
    const cell = (v, i) => {
      const s = String(v);
      return numeric[i] ? s.padStart(widths[i]) : s.padEnd(widths[i]);
    };
    const line = (vals) => vals.map(cell).join(" | ");
    const sep = widths.map((w) => "-".repeat(Math.max(w, 1))).join("-+-");
    const lines = [
      out(line(headers), "Заголовок результата: " + headers.join(", ") + "."),
      out(sep, "Линия под заголовком, как печатает psql."),
    ];
    rows.forEach((r, i) => lines.push(out(line(r), explainRow(r, i))));
    const n = rows.length;
    const label = n === 1 ? "(1 row)" : `(${n} rows)`;
    lines.push(out(label, foot || (n ? `В ответе ${n} стр.` : "Под условие не попало ни одной строки.")));
    return ok(lines);
  }

  function oneValue(header, value, explain) {
    return render([header], [[value]], () => explain, "Одна строка результата.");
  }

  function sample(table, where) {
    const rows = (TABLES[table] || []).filter((r) => !where || String(r[where.col]) === String(where.val));
    return rows.map((r) => ({ ...r }));
  }

  function countOf(table, where) {
    if (!where) return BASE_COUNT[table];
    const key = where.col + "=" + where.val;
    const map = STATS[table] || {};
    if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    const folded = Object.keys(map).find((k) => k.toLowerCase() === key.toLowerCase());
    if (folded) return map[folded];
    return sample(table, where).length;
  }

  function activity(t) {
    if (t.flags.pgSlotsFull) {
      return [
        ["idle", "90"],
        ["active", "4"],
        ["idle in transaction", "3"],
      ];
    }
    return [
      ["idle", "5"],
      ["active", "2"],
    ];
  }

  function activityExplain(row) {
    const state = row[0];
    const n = row[1];
    if (state === "idle") return `Сессий idle: ${n}. Запроса нет, но слот соединения они всё равно занимают.`;
    if (state === "active") return `Сессий active: ${n}. Они прямо сейчас выполняют запрос.`;
    return `Сессий idle in transaction: ${n}. Транзакция открыта и не закрыта, снимок данных держится.`;
  }

  function replRow(t) {
    return {
      client_addr: "10.20.3.8",
      state: "streaming",
      sync_state: "async",
      replay_lag: t.flags.replayLag || "00:00:01.204",
    };
  }

  function replExplain(row) {
    const lag = row[row.length - 1];
    return `Реплика ${row[0] || "10.20.3.8"} получает журнал, режим async, отставание ${lag}.`;
  }

  function selectRows(q) {
    const known = COLS[q.table];
    if (!known) return null;
    const cols = q.cols[0] === "*" ? known : q.cols;
    const bad = cols.find((c) => c !== "count(*)" && !known.includes(c));
    if (bad) {
      return failLines([
        err(
          `ERROR:  column "${bad}" does not exist`,
          `В таблице ${q.table} нет столбца ${bad}. Есть: ${known.join(", ")}.`,
        ),
      ]);
    }
    if (q.where && !known.includes(q.where.col)) {
      return failLines([
        err(
          `ERROR:  column "${q.where.col}" does not exist`,
          `В условии WHERE столбец ${q.where.col} не найден. Есть: ${known.join(", ")}.`,
        ),
      ]);
    }
    if (cols.length === 1 && cols[0] === "count(*)") {
      if (!q.where) return null;
      const n = countOf(q.table, q.where);
      return oneValue(
        "count",
        String(n),
        `Сколько строк таблицы ${q.table} подошло под условие: ${n}. Это вся таблица, не учебная выборка.`,
      );
    }
    if (q.order && !known.includes(q.order)) {
      return failLines([
        err(
          `ERROR:  column "${q.order}" does not exist`,
          `Сортировать по ${q.order} нельзя: такого столбца нет.`,
        ),
      ]);
    }
    let rows = sample(q.table, q.where);
    if (q.order) {
      rows.sort((a, b) => {
        const av = a[q.order];
        const bv = b[q.order];
        const an = Number(av);
        const bn = Number(bv);
        const cmp = Number.isFinite(an) && Number.isFinite(bn) ? an - bn : String(av).localeCompare(String(bv), "ru");
        return q.desc ? -cmp : cmp;
      });
    }
    if (q.limit != null) rows = rows.slice(0, q.limit);
    const body = rows.map((r) => cols.map((c) => r[c]));
    return render(
      cols,
      body,
      (r) => `Строка ${q.table}: ${cols.map((c, i) => c + " = " + r[i]).join(", ")}.`,
      q.limit != null
        ? `Показано ${body.length} стр. после LIMIT. Полное число строк даёт count(*).`
        : `Показаны учебные строки таблицы ${q.table}. Полный размер таблицы — у count(*).`,
    );
  }

  function renderSql(t, raw, ctx) {
    const sql = normSql(raw);
    if (sql === "\\du" || sql === "\\du+") {
      return render(
        ["Role name", "Attributes"],
        [
          ["app", ""],
          ["postgres", "Superuser, Create role, Create DB, Replication, Bypass RLS"],
        ],
        (r) =>
          r[0] === "postgres"
            ? "Роль postgres — суперпользователь кластера. Ей можно всё, приложению её не дают."
            : "Роль app может входить (LOGIN по умолчанию) и не является суперпользователем.",
        "Две роли. Учётки Linux portal и sasha в этот список не входят.",
      );
    }
    if (sql === "select current_user" || sql === "select current_user()") {
      return oneValue(
        "current_user",
        ctx.role,
        `Сейчас ты подключён ролью ${ctx.role}. Это имя внутри базы, не имя учётки Linux.`,
      );
    }
    const show = /^show ([a-z_]+)$/.exec(sql);
    if (show) {
      const name = show[1];
      const values = {
        max_connections: ["100", "Потолок клиентских сессий — 100. Три из них держат для суперпользователя."],
        superuser_reserved_connections: ["3", "Три слота из max_connections оставлены ролям с атрибутом SUPERUSER."],
        reserved_connections: ["0", "Дополнительный резерв pg_use_reserved_connections в этой базе не включён, стоит 0."],
      };
      if (!values[name]) {
        return failLines([
          err(
            `ERROR:  unrecognized configuration parameter "${name}"`,
            "Такого параметра PostgreSQL 16 не знает. Рядом по смыслу: max_connections.",
          ),
        ]);
      }
      return oneValue(name, values[name][0], values[name][1]);
    }
    if (sql === "select pg_is_in_recovery()") {
      const on = !!t.flags.pgRecovery;
      return oneValue(
        "pg_is_in_recovery",
        on ? "t" : "f",
        on
          ? "t: сервер в recovery, это replica. Запись клиентов он не принимает, только применяет журнал."
          : "f: это primary. Сюда портал пишет новые заявки.",
      );
    }
    const size = /^select pg_size_pretty\(pg_database_size\('([a-z0-9_]+)'\)\)$/.exec(sql);
    if (size) {
      const db = size[1];
      if (db !== "app" && db !== "postgres") {
        return failLines([
          err(
            `ERROR:  database "${db}" does not exist`,
            "Размер можно спросить у базы app или служебной postgres.",
          ),
        ]);
      }
      const pretty = db === "app" ? "2289 MB" : "7969 kB";
      return oneValue(
        "pg_size_pretty",
        pretty,
        db === "app"
          ? "База app занимает около 2,2 ГБ. Это размер данных, не занятость всего диска."
          : "Служебная база postgres маленькая, в ней нет заявок портала.",
      );
    }
    const q = parseSelect(sql);
    if (!q) return null;
    if (q.table === "pg_roles") {
      const all = [
        { rolname: "app", rolsuper: "f" },
        { rolname: "postgres", rolsuper: "t" },
      ];
      const cols = q.cols[0] === "*" ? ["rolname", "rolsuper"] : q.cols;
      const allowed = ["rolname", "rolsuper", "count(*)"];
      const bad = cols.find((c) => !allowed.includes(c));
      if (bad) {
        return failLines([
          err(`ERROR:  column "${bad}" does not exist`, "У pg_roles в тренажёре есть rolname и rolsuper."),
        ]);
      }
      let rows = all.filter((r) => !q.where || String(r[q.where.col] ?? "") === String(q.where.val));
      if (q.where && !["rolname", "rolsuper"].includes(q.where.col)) {
        return failLines([
          err(`ERROR:  column "${q.where.col}" does not exist`, "Фильтровать pg_roles здесь можно по rolname или rolsuper."),
        ]);
      }
      if (cols.length === 1 && cols[0] === "count(*)") {
        const n = q.where ? rows.length : all.length;
        return oneValue("count", String(n), `Ролей подошло под условие: ${n}.`);
      }
      return render(
        cols,
        rows.map((r) => cols.map((c) => r[c])),
        (r) =>
          String(r[cols.indexOf("rolsuper")] ?? r[1]) === "t" || r[0] === "postgres"
            ? "У этой роли rolsuper = t: суперпользователь."
            : "У этой роли rolsuper = f: прав суперпользователя нет.",
        "Список ролей кластера, не пользователей Linux.",
      );
    }
    if (q.table === "pg_stat_activity") {
      const rows = activity(t);
      if (q.cols.join(",") === "count(*)" && !q.where && !q.group) {
        const n = rows.reduce((s, r) => s + Number(r[1]), 0);
        return oneValue(
          "count",
          String(n),
          `Клиентских сессий сейчас ${n}. Сравни с max_connections (100) и резервом суперпользователя (3).`,
        );
      }
      if (q.group === "state" && q.cols.includes("state") && q.cols.includes("count(*)")) {
        return render(
          ["state", "count"],
          rows,
          activityExplain,
          t.flags.pgSlotsFull
            ? "В сумме 97 сессий: для роли app свободных слотов уже нет, postgres ещё войдёт."
            : "Сессий немного, до потолка в 100 далеко.",
        );
      }
      return null;
    }
    if (q.table === "pg_stat_replication") {
      const cols = q.cols[0] === "*" ? REPL_COLS : q.cols;
      const bad = cols.find((c) => !REPL_COLS.includes(c));
      if (bad) {
        return failLines([
          err(
            `ERROR:  column "${bad}" does not exist`,
            `В этом представлении смотри: ${REPL_COLS.join(", ")}.`,
          ),
        ]);
      }
      const show = ctx.remote && !t.flags.pgRecovery;
      const body = show ? [cols.map((c) => replRow(t)[c])] : [];
      return render(
        cols,
        body,
        replExplain,
        show
          ? "Одна подключённая реплика. Пустой список значил бы, что поток репликации оборван."
          : "Строк нет: с этого сервера журнал никуда не уезжает. Для портала смотри primary на db01.",
      );
    }
    if (q.table === "users" || q.table === "orders") return selectRows(q);
    return null;
  }

  function dumpText(args) {
    const schemaOnly = args.includes("--schema-only");
    const custom = customFormat(args);
    if (custom) return { text: schemaOnly ? "PGDMP schema app" : "PGDMP custom app", custom: true };
    return { text: schemaOnly ? SCHEMA_DUMP : PLAIN_DUMP, custom: false };
  }

  function explainDumpLine(r, custom) {
    if (custom) return "Сжатый дамп формата custom: читать его через pg_restore, не через head.";
    if (r.startsWith("CREATE")) return "Команда создаст таблицу, когда дамп будут заливать обратно.";
    if (r.startsWith("COPY")) return "Маркер данных таблицы. Есть COPY — это не дамп одной только схемы.";
    if (r.includes("complete")) return "Хвост дампа: pg_dump дописал файл до конца, а не оборвался на середине.";
    return "Шапка текстового дампа: таким файлом потом кормят psql.";
  }

  function emitDump(t, args) {
    const db = dbOf(args);
    if (!db) {
      return failLines([
        err("pg_dump: error: no database specified", "Укажи базу: pg_dump -d app или pg_dump app."),
      ]);
    }
    if (db !== "app") return missingDb("pg_dump", db);
    const { text, custom } = dumpText(args);
    const file = opt(args, "-f", "--file");
    if (file) {
      const problem = writeFile(t, file, text, false);
      if (problem) return failLines([problem]);
      if (custom) {
        const nd = node(t, file);
        if (nd) nd.sz = 19e8;
      }
      return ok([]);
    }
    return ok(text.split("\n").map((r) => out(r, explainDumpLine(r, custom))));
  }

  EXT.overrides.psql = (orig) => (t, args, io) => {
    const gated = gate(t, args, "psql");
    if (gated && gated.orig) return orig(t, args, io);
    if (gated) return gated;
    const sql = (opt(args, "-c", "--command") || "").trim();
    if (!sql) return orig(t, args, io);
    const rendered = renderSql(t, sql, { role: roleOf(t, args), remote: whereOf(args) === "db01" });
    if (rendered) return rendered;
    return orig(t, args, io);
  };

  EXT.overrides.pg_dump = (orig) => (t, args, io) => {
    const gated = gate(t, args, "pg_dump");
    if (gated && gated.orig) return orig(t, args, io);
    if (gated) return gated;
    const remoteWhileLocalDown = whereOf(args) === "db01" && !t.svc.postgresql.act;
    if (args.includes("--schema-only") || remoteWhileLocalDown) return emitDump(t, args);
    return orig(t, args, io);
  };

  EXT.cmds.pg_isready = (t, args) => {
    const { fl } = parse(args);
    if (fl.has("-V") || fl.has("--version") || args.includes("--version")) {
      return ok([out("pg_isready (PostgreSQL) 16.4", "Версия клиента pg_isready. На сервере портала тоже PostgreSQL 16.")]);
    }
    const timeout = opt(args, "-t", "--timeout");
    if (timeout !== undefined && !/^\d+$/.test(timeout)) {
      return fail(
        [err(`pg_isready: error: invalid value for option -t: "${timeout}"`, "После -t нужно число секунд, например 3.")],
        3,
      );
    }
    const port = opt(args, "-p", "--port") || "5432";
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      return fail(
        [err(`pg_isready: error: invalid port number: "${port}"`, "Порт — число от 1 до 65535. У PostgreSQL обычно 5432.")],
        3,
      );
    }
    const host = hostOf(args);
    const where = whereOf(args);
    const quiet = fl.has("-q") || fl.has("--quiet") || args.includes("--quiet");
    const label = !host || host === "/var/run/postgresql" ? `/var/run/postgresql:${port}` : `${host}:${port}`;
    let status = "accepting connections";
    let code = 0;
    let explain = "Сервер отвечает и готов принимать подключения. Свободный слот для роли app это ещё не гарантирует.";
    if (where === "other" || port !== "5432") {
      status = "no response";
      code = 2;
      explain =
        port !== "5432"
          ? `На порту ${port} PostgreSQL не слушает. У базы портала порт 5432.`
          : "Хост не ответил за время ожидания: неверное имя, сеть или на порту никого нет.";
    } else if (where === "db01" && t.flags.db01Down) {
      status = "no response";
      code = 2;
      explain = "db01 не ответил. Служба PostgreSQL там не слушает 5432, либо адрес недоступен.";
    } else if (where === "local" && !t.svc.postgresql.act) {
      status = "no response";
      code = 2;
      explain = "Локальный PostgreSQL на web01 не запущен: сокет /var/run/postgresql пустой.";
    } else if (t.flags.pgStartup) {
      status = "rejecting connections";
      code = 1;
      explain = "Процесс уже есть, но сессии ещё не принимает: идёт старт или восстановление. Код выхода будет 1.";
    } else if (where === "db01") {
      explain = "На db01 PostgreSQL принимает подключения к базе портала. Это ещё не проверка свободных слотов.";
    }
    if (quiet) return code ? fail([], code) : ok([]);
    const line = out(label + " - " + status, explain, code === 0 ? "ok" : "err");
    return code ? fail([line], code) : ok([line]);
  };
}
