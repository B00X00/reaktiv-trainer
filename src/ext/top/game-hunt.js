// Мини-игра «Охотник по логам»: поток строк, тап только по настоящим проблемам.
{
  const IPS = ["10.20.0.5", "10.20.1.16", "185.244.172.9", "203.0.113.44", "198.51.100.20", "10.8.0.4"];
  const PATHS = ["/", "/api/orders", "/static/app.js", "/health", "/favicon.ico", "/login", "/admin", "/wp-login.php"];

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }
  function ip(rng) {
    return pick(rng, IPS);
  }

  const BAD = [
    { kind: "attack", why: "Много Failed password с одного внешнего IP — это подбор пароля, не обычный логин.", text: (r) => "sshd: Failed password for invalid user admin from " + ip(r) + " port 51200 ssh2" },
    { kind: "attack", why: "Корень по паролю с внешнего адреса принимать нельзя. Норма — ключ и не root.", text: (r) => "sshd: Accepted password for root from " + pick(r, ["185.244.172.9", "203.0.113.44"]) + " port 40112 ssh2" },
    { kind: "attack", why: "В адресе запроса переход ../ к /etc/passwd — попытка прочитать файл вне сайта.", text: () => 'nginx: GET /../../etc/passwd HTTP/1.1" 400' },
    { kind: "attack", why: "sqlmap в User-Agent — сканер SQL-инъекций, не браузер клиента.", text: (r) => "nginx: " + ip(r) + ' "GET /api/users?id=1%20OR%201=1 HTTP/1.1" 500 "sqlmap/1.7"' },
    { kind: "attack", why: "nikto сканирует типичные дыры. Один такой запрос — повод смотреть, кто стучится.", text: (r) => "nginx: " + ip(r) + ' "GET /admin HTTP/1.1" 404 "Nikto/2.5"' },
    { kind: "crash", why: "OOM-killer убил процесс: кончилась память, ядро выбрало жертву. Это авария, не предупреждение.", text: () => "kernel: Out of memory: Killed process 4242 (java) total-vm:2400000kB" },
    { kind: "crash", why: "Пачка 502 значит, что nginx не дождался бэкенда. Клиенты уже видят ошибку.", text: (r) => "nginx: " + ip(r) + ' "GET /api/orders HTTP/1.1" 502 0' },
    { kind: "crash", why: "connection refused к базе — postgres не слушает или слушает не там. Сайт без базы падает.", text: () => "portal: error: connect ECONNREFUSED 10.20.3.7:5432" },
    { kind: "crash", why: "Диск заполнен. Следующая запись в лог или в базу не сохранится.", text: () => "kernel: EXT4-fs warning: filesystem / is full, no space left on device" },
    { kind: "crash", why: "Сервис nginx упал. active (failed) — сайт не отвечает, пока его не поднять.", text: () => "systemd: nginx.service: Main process exited, code=exited, status=1/FAILURE" },
    { kind: "crash", why: "CrashLoopBackOff: контейнер стартует и сразу падает. Смотреть логи предыдущего запуска.", text: () => "kubelet: Back-off restarting failed container portal in pod portal-7d9" },
    { kind: "perf", why: "Запрос дольше 5 секунд — пользователи ждут. Это уже не нормальный ответ.", text: (r) => "nginx: " + ip(r) + ' "POST /api/order HTTP/1.1" 200 ' + (6000 + Math.floor(r() * 4000)) + "ms" },
    { kind: "perf", why: "Лаг реплики PostgreSQL в минуты: чтение со второй базы отдаёт старые данные.", text: () => "postgres: replication lag 95s on replica db01-b, threshold 10s" },
    { kind: "perf", why: "Очередь Kafka выросла на сотню тысяч. Консьюмер не успевает, заказы зависнут.", text: () => "kafka: consumer group orders-api lag 120000 on topic orders partition 0" },
    { kind: "attack", why: "Один и тот же внешний IP за секунды открыл десятки портов — это скан, не клиент.", text: (r) => "kernel: scan: " + pick(r, ["185.244.172.9", "203.0.113.44"]) + " probed ports 22,80,443,5432,6379 in 2s" },
    { kind: "crash", why: "Сертификат уже просрочен. Браузер покажет предупреждение, даже если nginx жив.", text: () => "nginx: SSL_do_handshake() failed, certificate expired for portal.reaktiv.ru" },
    { kind: "perf", why: "Load average далеко выше числа ядер. Машина не успевает, новые запросы встанут в очередь.", text: () => "kernel: load average: 24.10, 18.02, 9.55 — 2 cores" },
    { kind: "attack", why: "Попытка залить веб-шелл в каталог загрузок. 201 на .php в uploads — беда.", text: (r) => "nginx: " + ip(r) + ' "PUT /uploads/shell.php HTTP/1.1" 201' },
  ];

  const GOOD = [
    { why: "Проверка живости раз в несколько секунд с кодом 200 — так и задумано.", text: () => 'nginx: 10.20.0.10 "GET /health HTTP/1.1" 200 12' },
    { why: "404 на favicon.ico есть почти у каждого сайта. Это не атака и не падение.", text: (r) => "nginx: " + ip(r) + ' "GET /favicon.ico HTTP/1.1" 404 0' },
    { why: "Вход по ключу с офисного адреса — обычная работа админа.", text: () => "sshd: Accepted publickey for deploy from 10.20.0.5 port 51122 ssh2" },
    { why: "Успешный запрос страницы с кодом 200. Так выглядит нормальный трафик.", text: (r) => "nginx: " + ip(r) + ' "GET / HTTP/1.1" 200 8421' },
    { why: "Статика отдалась быстро. Длинной задержкой это не назовёшь.", text: (r) => "nginx: " + ip(r) + ' "GET /static/app.js HTTP/1.1" 200 18ms' },
    { why: "Плановый рестарт nginx после reload конфига, код 0. Это не падение.", text: () => "systemd: nginx.service: Deactivated successfully." },
    { why: "Бэкап завершился. Строка с OK в cron — штатная, её не надо глушить.", text: () => "CRON: backup-portal finished OK, dump 240MB" },
    { why: "Реплика догнала основную базу. Лаг в доли секунды — норма.", text: () => "postgres: replication lag 0.2s on replica db01-b" },
    { why: "Консьюмер читает топик без отставания. Lag 0 — очередь пустая.", text: () => "kafka: consumer group orders-api lag 0 on topic orders" },
    { why: "Под готов и проба проходит. Running + Ready — это рабочее состояние.", text: () => "kubelet: Readiness probe succeeded for pod portal-7d9" },
    { why: "404 на чужой путь /wp-login.php один раз — сканер ткнул, nginx отказал. Один 404 не авария.", text: (r) => "nginx: " + ip(r) + ' "GET /wp-login.php HTTP/1.1" 404 162' },
    { why: "Неудачный вход с офисного IP один раз — человек опечатался. Это не пачка снаружи.", text: () => "sshd: Failed password for sasha from 10.20.0.5 port 49811 ssh2" },
    { why: "Код 401 на /login без пароля — клиент ещё не вошёл. Так форма и работает.", text: (r) => "nginx: " + ip(r) + ' "POST /login HTTP/1.1" 401 35' },
    { why: "Диск занят наполовину. Место ещё есть, алерт рано.", text: () => "node_exporter: filesystem / used 48%" },
    { kind: "ok", why: "Сертификат живёт ещё три месяца. Напоминать рано.", text: () => "nginx: certificate portal.reaktiv.ru expires in 96d" },
    { why: "Заказ записался за нормальное время. 200 и десятки миллисекунд — успех.", text: (r) => "nginx: " + ip(r) + ' "POST /api/order HTTP/1.1" 201 40ms' },
  ];

  function spawnLine(rng, t, id) {
    const hard = t > 28;
    const bad = rng() < (t < 18 ? 0.42 : 0.34);
    const src = bad ? pick(rng, BAD) : pick(rng, GOOD);
    if (!bad && hard && rng() < 0.15) {
      const tricky = GOOD[11];
      return { id, bad: false, kind: "ok", why: tricky.why, text: tricky.text(rng), y: -8, vy: 11 + t / 18 };
    }
    return {
      id,
      bad,
      kind: bad ? src.kind : "ok",
      why: src.why,
      text: src.text(rng),
      y: -8,
      vy: (bad && t < 18 ? 9 : 12) + Math.min(14, t / 12),
    };
  }

  function newGame(rng = Math.random) {
    return {
      rng,
      t: 0,
      lines: [],
      seq: 1,
      next: 0.4,
      hp: 5,
      score: 0,
      combo: 0,
      bestCombo: 0,
      hits: 0,
      miss: 0,
      wrong: 0,
      catOk: 0,
      catBad: 0,
      missedWhy: [],
      wrongWhy: [],
      focus: null,
      over: false,
      limit: 100,
      hint: "Тапни красное: ошибка, атака, падение. Серые строки не трогай.",
    };
  }

  function award(g, line, cat) {
    if (line.bad && (!cat || cat === line.kind)) {
      g.combo++;
      g.bestCombo = Math.max(g.bestCombo, g.combo);
      const add = 32 + Math.min(7, g.combo) * 6 + (cat ? 18 : 0);
      g.score += add;
      g.hits++;
      if (cat) g.catOk++;
      return add;
    }
    g.combo = 0;
    g.score = Math.max(0, g.score - 22);
    g.wrong++;
    if (cat) g.catBad++;
    if (g.wrongWhy.length < 4) g.wrongWhy.push(line.why);
    return 0;
  }

  function tap(g, id, cat) {
    const line = g.lines.find((l) => l.id === id);
    if (!g || g.over || !line || line.dead) return { ok: false };
    if (g.t > 42 && !cat) {
      g.focus = id;
      return { ok: false, focus: true };
    }
    const add = award(g, line, cat);
    line.dead = true;
    g.focus = null;
    return { ok: add > 0, add };
  }

  function tick(g, dt) {
    if (g.over) return;
    g.t += dt;
    g.next -= dt;
    const gap = Math.max(0.55, 1.35 - g.t / 80);
    if (g.next <= 0 && g.lines.filter((l) => !l.dead).length < 5) {
      g.lines.push(spawnLine(g.rng, g.t, g.seq++));
      g.next = gap;
    }
    for (const line of g.lines) {
      if (line.dead) continue;
      line.y += line.vy * dt;
      if (line.y >= 100) {
        line.dead = true;
        if (line.bad) {
          g.hp--;
          g.miss++;
          g.combo = 0;
          if (g.missedWhy.length < 4) g.missedWhy.push(line.why);
        }
      }
    }
    g.lines = g.lines.filter((l) => !l.dead || l.y < 120);
    if (g.focus && !g.lines.some((l) => l.id === g.focus && !l.dead)) g.focus = null;
    if (g.hp <= 0 || g.t >= g.limit) {
      g.over = true;
      if (g.t >= g.limit && g.hp > 0) g.score += 60;
      g.score = Math.max(0, Math.min(2100, Math.round(g.score)));
    }
  }

  function summary(g) {
    const lessons = [];
    if (g.missedWhy[0]) lessons.push("Пропущено: " + g.missedWhy[0]);
    if (g.missedWhy[1]) lessons.push("И ещё: " + g.missedWhy[1]);
    if (g.wrongWhy[0]) lessons.push("Лишний тап: " + g.wrongWhy[0]);
    lessons.push("В жизни так же: journalctl -p err, а не чтение всего потока. 4xx один раз — часто норма, пачка 5xx — авария.");
    lessons.push("Failed password пачкой с внешнего IP — подбор. Один промах коллеги из офиса — нет.");
    return {
      title: g.hp <= 0 ? "Проблемы пролетели мимо" : "Смена по логам закрыта",
      stats: [
        ["поймано", String(g.hits)],
        ["пропущено", String(g.miss)],
        ["ложные", String(g.wrong)],
      ],
      lessons: lessons.slice(0, 5),
    };
  }

  function HuntGame({ fx, onEnd }) {
    const { h, useEffect, useRef, useState } = EXT.ui;
    const gref = useRef(null);
    const alive = useRef(true);
    const ended = useRef(false);
    const [, bump] = useState(0);
    if (!gref.current) gref.current = newGame();
    useEffect(() => {
      alive.current = true;
      let raf = 0;
      let last = performance.now();
      const loop = (now) => {
        if (!alive.current) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const g = gref.current;
        const miss = g.miss;
        tick(g, dt);
        if (g.miss > miss) {
          fx.snd("bad");
          fx.hap(24);
        }
        if (g.over && !ended.current) {
          ended.current = true;
          onEnd(g.score, summary(g));
          return;
        }
        bump((x) => (x + 1) % 100000);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => {
        alive.current = false;
        cancelAnimationFrame(raf);
      };
    }, []);
    const g = gref.current;
    const focus = g.lines.find((l) => l.id === g.focus && !l.dead);
    const mark = (id, cat) => {
      const r = tap(g, id, cat);
      if (r.focus) fx.snd("tap");
      else fx.snd(r.ok ? "ok" : "bad");
      bump((x) => x + 1);
    };
    return h(
      "div",
      { className: "hu-board" },
      h(
        "div",
        { className: "hu-top" },
        h("span", null, "щит " + Math.max(0, g.hp)),
        h("b", null, g.score),
        h("span", null, g.combo > 1 ? "×" + g.combo : ""),
        h("span", null, Math.max(0, Math.ceil(g.limit - g.t)) + " с"),
      ),
      h(
        "div",
        { className: "hu-field" },
        g.lines
          .filter((l) => !l.dead)
          .map((l) =>
            h(
              "button",
              {
                key: l.id,
                type: "button",
                className: "hu-line" + (l.id === g.focus ? " on" : "") + (l.bad && g.t < 16 ? " hot" : ""),
                style: { top: l.y + "%" },
                onClick: () => mark(l.id),
              },
              l.text,
            ),
          ),
        h("div", { className: "hu-dead" }),
      ),
      focus
        ? h(
            "div",
            { className: "hu-cats" },
            h("button", { type: "button", onClick: () => mark(focus.id, "attack") }, "🔐 атака"),
            h("button", { type: "button", onClick: () => mark(focus.id, "crash") }, "💥 сбой"),
            h("button", { type: "button", onClick: () => mark(focus.id, "perf") }, "🐌 тормоза"),
          )
        : h("div", { className: "hu-hint" }, g.t < 16 ? g.hint : g.t > 42 ? "Сначала тап по строке, потом выбери: атака, сбой или тормоза." : "Не тапай обычные 200, health и 404 на favicon."),
    );
  }

  EXT.games.push({
    id: "hunt",
    t: "Охотник по логам",
    ico: "🔎",
    price: 300,
    teaches: "отличать аварию и атаку от обычного шума в nginx, ssh и ядре",
    how: "Строки падают сверху. Тапай только проблемы. Обычный 200, health и одинокий 404 трогать не надо.",
    rules: [
      "Пропущенная проблема долетает до красной черты и снимает щит.",
      "Лишний тап по норме сбивает комбо.",
      "Со второй минуты после тапа выбери тип: атака, сбой или тормоза.",
    ],
    len: "1,5 мин",
    comp: HuntGame,
    logic: { spawnLine, newGame, tap, tick, summary, BAD, GOOD },
  });

  EXT.css += `
.hu-board{display:flex;flex-direction:column;gap:8px}
.hu-top{display:flex;justify-content:space-between;color:var(--tx2);font-size:14px}
.hu-top b{color:var(--tx);font-size:18px}
.hu-field{position:relative;height:min(52dvh,420px);overflow:hidden;border-radius:14px;background:var(--card);border:1px solid var(--ln)}
.hu-line{position:absolute;left:6px;right:6px;text-align:left;border:0;border-radius:8px;background:var(--card2);color:var(--tx);font:12px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;padding:8px;min-height:44px;cursor:pointer}
.hu-line.hot{box-shadow:inset 3px 0 0 var(--bad)}
.hu-line.on{outline:2px solid var(--acc)}
.hu-dead{position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--bad)}
.hu-hint{font-size:13px;color:var(--tx3);min-height:44px}
.hu-cats{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.hu-cats button{min-height:48px;border-radius:12px;border:1px solid var(--ln);background:var(--card);color:var(--tx);font-weight:700}
`;
}
