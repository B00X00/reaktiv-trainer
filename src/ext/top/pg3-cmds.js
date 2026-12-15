// Модуль «pg3»: PostgreSQL глубже — EXPLAIN и индексы, VACUUM, блокировки, миграции (учебный migrate).
// Дополняет перехватчик psql из pg2-cmds.js через EXT.chainOverride (файл грузится после него).
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const MIG = "/home/sasha/portal/db/migrations";
  const MIGS = [
    ["0001", "init"],
    ["0002", "add_users_city"],
    ["0003", "orders_status"],
    ["0004", "add_orders_paid_at"],
    ["0005", "paid_at_index"],
  ];
  EXT.stateInit.push((t) => {
    t.pg3 = { idx: null, conc: false, dead: 4812330, live: 2000000, vac: false, full: false, lock: false, killed: [], mig: { ver: 3, dirty: false }, paidAt: false };
  });
  const norm = (s) => String(s).trim().replace(/;\s*$/, "").replace(/\s+/g, " ").toLowerCase();
  const T = (headers, rows, ex, foot) => {
    const w = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
    const L = [o(headers.map((h, i) => " " + h.padEnd(w[i]) + " ").join("|"), "Заголовки колонок."), o(w.map((n) => "-".repeat(n + 2)).join("+"), "")];
    rows.forEach((r) => L.push(o(r.map((c, i) => " " + String(c).padEnd(w[i]) + " ").join("|"), ex(r))));
    L.push(o("(" + rows.length + (rows.length === 1 ? " row)" : " rows)"), foot || ""));
    return A().ok(L);
  };
  function sql(t, raw) {
    const s = norm(raw);
    const p = t.pg3;
    let m;
    if ((m = /^explain(?: \(([a-z, ]+)\))?( analyze)? select \* from orders where user_id = (\d+)$/.exec(s))) {
      const an = !!m[2] || /analyze/.test(m[1] || "");
      if (!p.idx || p.idx.col !== "user_id") {
        return A().ok([
          o("                         QUERY PLAN", ""),
          o("-------------------------------------------------------------", ""),
          o(" Seq Scan on orders  (cost=0.00..41250.00 rows=12 width=48)" + (an ? " (actual time=0.031..412.877 rows=14 loops=1)" : ""), "Seq Scan — Postgres читает всю таблицу строка за строкой. На 2 миллионах строк это медленно. Подходящего индекса нет.", "err"),
          o("   Filter: (user_id = " + m[3] + ")", "Условие проверяется уже после чтения каждой строки."),
          ...(an ? [o("   Rows Removed by Filter: 1999986", "Прочитали 2 миллиона строк, чтобы найти 14. Явный кандидат на индекс по user_id."), o(" Planning Time: 0.112 ms", "Время на выбор плана."), o(" Execution Time: 412.951 ms", "Запрос шёл 0,4 секунды. Для страницы «Мои заказы» это много.", "err")] : [o("", "Без ANALYZE план только оценочный: запрос не выполнялся, времени нет.")]),
        ]);
      }
      return A().ok([
        o("                         QUERY PLAN", ""),
        o("-------------------------------------------------------------", ""),
        o(" Index Scan using " + p.idx.name + " on orders  (cost=0.43..8.67 rows=12 width=48)" + (an ? " (actual time=0.019..0.041 rows=14 loops=1)" : ""), "Index Scan — Postgres нашёл строки по индексу, не читая всю таблицу."),
        o("   Index Cond: (user_id = " + m[3] + ")", "Условие применено прямо к индексу."),
        ...(an ? [o(" Planning Time: 0.098 ms", ""), o(" Execution Time: 0.072 ms", "Было 412 мс, стало 0,07 мс.")] : []),
      ]);
    }
    if ((m = /^create index( concurrently)?(?: if not exists)? ([a-z0-9_]+) on (?:public\.)?orders(?: using btree)? ?\(([a-z_]+)\)$/.exec(s))) {
      p.idx = { name: m[2], col: m[3] };
      p.conc = !!m[1];
      return A().ok([o("CREATE INDEX", m[1] ? "Индекс построен с CONCURRENTLY: таблица всё это время принимала записи." : "Индекс построен. Без CONCURRENTLY таблица была закрыта на запись, пока он строился. На проде с большой таблицей так делать опасно.")]);
    }
    if (s === "\\d orders") {
      const L = [o('                 Table "public.orders"', "Описание таблицы."), o(" Column  |  Type   ", ""), o("---------+---------", ""), o(" id      | bigint  ", "Номер заказа."), o(" user_id | bigint  ", "Чей заказ."), o(" total   | numeric ", "Сумма."), o(" status  | text    ", "Статус.")];
      if (p.paidAt) L.push(o(" paid_at | timestamptz", "Колонка из миграции 0004."));
      L.push(o("Indexes:", "Индексы таблицы."), o('    "orders_pkey" PRIMARY KEY, btree (id)', "Первичный ключ, индекс по id создаётся сам."));
      if (p.idx) L.push(o('    "' + p.idx.name + '" btree (' + p.idx.col + ")", "Твой индекс."));
      if (p.mig.ver >= 5 && p.paidAt) L.push(o('    "orders_paid_at_idx" btree (paid_at)', "Индекс из миграции 0005."));
      return A().ok(L);
    }
    if (/from pg_stat_user_tables/.test(s)) {
      return T(["relname", "n_live_tup", "n_dead_tup", "last_autovacuum"], [["orders", p.live, p.dead, p.vac ? "2026-12-15 10:41:07+07" : "2026-12-01 03:12:55+07"], ["users", 48211, 312, "2026-12-15 09:02:11+07"]], (r) => (r[0] === "orders" ? (r[2] > 1e6 ? "4,8 миллиона мёртвых строк при 2 миллионах живых. Таблица распухла: autovacuum давно не доходил до неё. Нужен VACUUM." : "Мёртвых строк нет: VACUUM их убрал.") : "users в порядке."), "n_dead_tup — мёртвые строки после UPDATE и DELETE.");
    }
    if ((m = /^vacuum( full)?(?: \(([a-z, ]+)\))?( analyze)?( verbose)? orders$/.exec(s))) {
      p.dead = 0;
      p.vac = true;
      p.full = !!m[1];
      return A().ok([o("VACUUM", m[1] ? "VACUUM FULL переписал таблицу заново и вернул место ОС, но всё это время таблица была полностью заблокирована: ни чтения, ни записи. На проде только в окно работ." : "VACUUM пометил место мёртвых строк как свободное, таблица работала как обычно." + (m[3] || /analyze/.test(m[2] || "") ? " ANALYZE заодно обновил статистику для планировщика." : ""))]);
    }
    if (p.lock && /pg_stat_activity/.test(s)) {
      const rows = [["4312", "idle in transaction", "", "", "02:14:09", "UPDATE orders SET status = 'paid' WHERE id = 4102;"], ["5120", "active", "Lock", "{4312}", "00:03:41", "ALTER TABLE orders ADD COLUMN paid_at timestamptz;"], ["5133", "active", "Lock", "{5120}", "00:03:12", "SELECT * FROM orders WHERE user_id = 1;"]].filter((r) => !p.killed.includes(r[0]));
      return T(["pid", "state", "wait_event_type", "blocked_by", "duration", "query"], rows, (r) => (r[0] === "4312" ? "Корень проблемы: транзакция открыта больше двух часов и ничего не делает (idle in transaction). Она держит блокировку строки и таблицы." : r[0] === "5120" ? "Миграция ждёт блокировку (wait_event_type Lock), её держит 4312." : "Обычный запрос сайта встал в очередь за миграцией. Так одна забытая транзакция кладёт сайт."), "blocked_by — pg_blocking_pids(pid): кто мешает этому процессу.");
    }
    if ((m = /^select pg_(terminate|cancel)_backend\((\d+)\)$/.exec(s))) {
      const pid = m[2];
      if (m[1] === "cancel") return T(["pg_cancel_backend"], [["t"]], () => (pid === "4312" ? "Сигнал отправлен, но 4312 сейчас не выполняет запрос (idle in transaction): отменять нечего, транзакция и блокировка остались." : "Текущий запрос процесса отменён."));
      if (p.lock && ["4312", "5120", "5133"].includes(pid)) {
        p.killed.push(pid);
        if (pid === "4312") { p.lock = false; p.paidAt = true; p.killed.push("5120", "5133"); }
      }
      return T(["pg_terminate_backend"], [["t"]], () => (pid === "4312" ? "Соединение 4312 закрыто, его транзакция откатилась, блокировка снята. Миграция и запросы сайта пошли дальше." : "Процесс завершён. Но если это не тот, кто держит блокировку, очередь никуда не денется."));
    }
    return null;
  }
  EXT.pg3 = {
    MIG,
    locks(t) { t.pg3.lock = true; t.pg3.paidAt = false; return t; },
    migs(t) {
      let pth = "";
      for (const part of MIG.split("/").filter(Boolean)) {
        pth += "/" + part;
        if (!A().node(t, pth)) A().putDir(t, pth, "sasha");
      }
      const body = { "0001": "CREATE TABLE users (...);\nCREATE TABLE orders (...);", "0002": "ALTER TABLE users ADD COLUMN city text;", "0003": "ALTER TABLE orders ADD COLUMN status text NOT NULL DEFAULT 'new';", "0004": "ALTER TABLE orders ADD COLUMN paid_at timestamptz;", "0005": "CREATE INDEX CONCURRENTLY orders_paid_at_idx ON orders (paid_at);" };
      const down = { "0001": "DROP TABLE orders;\nDROP TABLE users;", "0002": "ALTER TABLE users DROP COLUMN city;", "0003": "ALTER TABLE orders DROP COLUMN status;", "0004": "ALTER TABLE orders DROP COLUMN paid_at;", "0005": "DROP INDEX CONCURRENTLY orders_paid_at_idx;" };
      for (const [n, nm] of MIGS) {
        A().putFile(t, MIG + "/" + n + "_" + nm + ".up.sql", body[n]);
        A().putFile(t, MIG + "/" + n + "_" + nm + ".down.sql", down[n]);
      }
      t.pg3.mig = { ver: 4, dirty: true };
      t.pg3.paidAt = false;
      t.cwd = "/home/sasha/portal";
      return t;
    },
  };
  EXT.chainOverride("psql", (prev) => (t, args, io) => {
    const i = args.findIndex((a) => a === "-c" || a === "--command");
    const raw = i >= 0 ? args[i + 1] || "" : "";
    if (!raw) return prev(t, args, io);
    const probe = args.slice();
    probe[i + 1] = "select current_user";
    const g = prev(t, probe, io);
    const code = g && typeof g.code === "number" ? g.code : 0;
    if (code !== 0) return prev(t, args, io);
    const r = sql(t, raw);
    return r || prev(t, args, io);
  });
  EXT.cmds.migrate = (t, args) => {
    const opt = (k) => { const j = args.indexOf(k); return j >= 0 ? args[j + 1] : null; };
    const path = opt("-path") || opt("--path"), db = opt("-database") || opt("--database");
    const rest = args.filter((a, j) => !a.startsWith("-") && !["-path", "--path", "-database", "--database"].includes(args[j - 1]));
    const verb = rest[0];
    if (!path || !db) return A().fail([er("error: no path or database given", "Нужны два ключа: -path db/migrations и -database postgres://... Пример: migrate -path db/migrations -database postgres://portal@localhost/app version")]);
    if (!/^postgres(ql)?:\/\//.test(db)) return A().fail([er("error: unknown driver", "Адрес базы начинается с postgres://")]);
    const m = t.pg3.mig;
    const files = A().node(t, A().abs(t, path));
    if (!files || !files.d) return A().fail([er("error: open " + path + ": no such file or directory", "Папки с миграциями нет. Она в db/migrations внутри проекта.")]);
    if (verb === "version") return A().ok([o(m.ver + (m.dirty ? " (dirty)" : ""), m.dirty ? "Версия " + m.ver + " помечена dirty: миграция начала выполняться и упала посередине. migrate не знает, применилась она или нет, и дальше не пойдёт, пока человек не разберётся." : "База на версии " + m.ver + ", всё чисто.", m.dirty ? "err" : "")]);
    if (verb === "force") {
      const v = +rest[1];
      if (!Number.isInteger(v)) return A().fail([er("error: version argument required", "migrate force N — записать версию N без выполнения миграций.")]);
      m.ver = v;
      m.dirty = false;
      return A().ok([o("", "Версия " + v + " записана в таблицу schema_migrations, флаг dirty снят. Сами SQL не выполнялись.")]);
    }
    if (verb === "up") {
      if (m.dirty) return A().fail([er("error: Dirty database version " + m.ver + ". Fix and force version.", "Прошлая миграция упала посередине. Проверь руками, что успело примениться (\\d orders), и скажи migrate правильную версию через force.")]);
      const L = [];
      for (const [n, nm] of MIGS) {
        const v = +n;
        if (v <= m.ver) continue;
        if (v === 4) t.pg3.paidAt = true;
        if (v === 5 && !t.pg3.paidAt) return A().fail([...L, er("error: migration failed: column \"paid_at\" does not exist in line 0: CREATE INDEX CONCURRENTLY orders_paid_at_idx ON orders (paid_at);", "Миграция 0005 строит индекс по paid_at, а колонки нет: 0004 на самом деле не применилась. Значит, force поставил неверную версию.")]);
        m.ver = v;
        L.push(o(v + "/u " + nm + " (" + (12 + v * 7) + "ms)", "Миграция " + n + " применена."));
      }
      if (!L.length) return A().ok([o("no change", "Все миграции уже применены.")]);
      return A().ok(L);
    }
    if (verb === "down") {
      const k = +(rest[1] || 0);
      if (!k) return A().fail([er("error: down needs a number of steps, or -all", "Откат делают по шагам: migrate ... down 1 откатит одну последнюю миграцию.")]);
      const L = [];
      for (let j = 0; j < k && m.ver > 0; j++) {
        const nm = MIGS[m.ver - 1][1];
        if (m.ver === 4) t.pg3.paidAt = false;
        L.push(o(m.ver + "/d " + nm + " (15ms)", "Выполнен .down.sql миграции " + m.ver + "."));
        m.ver--;
      }
      return A().ok(L);
    }
    return A().fail([er("error: unknown command " + (verb || ""), "Команды: version, up, down N, force N.")]);
  };
}
