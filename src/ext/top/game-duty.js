// Мини-игра «Ночное дежурство»: одна пара рук, алерты с таймером и корневая причина.
{
  const DECK = [
    {
      id: "disk",
      title: "Диск db01 заполнен на 96%",
      svc: "postgres",
      prio: 1,
      sla: 70,
      cause: "disk",
      root: true,
      about: "База не пишет WAL. Пока диск полный, всё, что от неё зависит, будет красным.",
      actions: [
        { t: "Посмотреть, кто съел место", cost: 12, kind: "look", info: "du показывает /var/lib/postgresql/old и логи на 40 ГБ. Это причина, не симптом." },
        { t: "Перезапустить postgres", cost: 10, kind: "restart", back: 40 },
        { t: "Снести старые логи и VACUUM", cost: 18, kind: "fix" },
      ],
    },
    {
      id: "lag",
      title: "Реплика отстаёт на 2 минуты",
      svc: "postgres",
      prio: 2,
      sla: 120,
      cause: "disk",
      about: "Лаг часто следствие: реплике некуда писать или primary занят диском.",
      actions: [
        { t: "Смотреть лаг ещё раз", cost: 8, kind: "look", info: "Лаг растёт вместе с диском primary. Чинить надо диск." },
        { t: "Перезапустить реплику", cost: 10, kind: "restart", back: 36 },
        { t: "Подождать, пока починят диск", cost: 6, kind: "wait" },
      ],
    },
    {
      id: "api5",
      title: "На API больше 5% ответов 500",
      svc: "api",
      prio: 1,
      sla: 60,
      cause: "disk",
      about: "Пользователи уже видят ошибку. Часто это не баг API, а упавшая база под ним.",
      actions: [
        { t: "Открыть лог API", cost: 8, kind: "look", info: "В логе: connect ECONNREFUSED 5432 и no space. Корень — база." },
        { t: "Перезапустить API", cost: 8, kind: "restart", back: 30 },
        { t: "Масштабировать API", cost: 14, kind: "wrong" },
      ],
    },
    {
      id: "web",
      title: "Сайт отдаёт 502",
      svc: "nginx",
      prio: 1,
      sla: 55,
      cause: "disk",
      about: "502 у nginx значит, что бэкенд не ответил. Сам nginx при этом может быть жив.",
      actions: [
        { t: "Смотреть error.log", cost: 8, kind: "look", info: "upstream timed out на портал. Портал не достучался до базы." },
        { t: "reload nginx", cost: 6, kind: "restart", back: 28 },
        { t: "Править конфиг наугад", cost: 12, kind: "wrong" },
      ],
    },
    {
      id: "cert",
      title: "Сертификат портала кончится через 3 дня",
      svc: "nginx",
      prio: 3,
      sla: 400,
      cause: "cert",
      root: true,
      about: "Это ещё не пожар, но утром понедельника станет им. P3 можно сделать после P1.",
      actions: [
        { t: "Продлить сертификат", cost: 16, kind: "fix" },
        { t: "Отложить до утра", cost: 4, kind: "wait" },
        { t: "Замолчать навсегда", cost: 4, kind: "silence" },
      ],
    },
    {
      id: "kafka",
      title: "Очередь заказов отстала на 100 тысяч",
      svc: "kafka",
      prio: 2,
      sla: 140,
      cause: "kafka",
      root: true,
      about: "Консьюмер стоит. Заказы копятся, даже если сайт открывается.",
      actions: [
        { t: "Посмотреть лаг группы", cost: 8, kind: "look", info: "Группа orders-api не коммитит оффсет: процесс внутри в рестарте." },
        { t: "Перезапустить консьюмер", cost: 8, kind: "restart", back: 50 },
        { t: "Починить обработчик и поднять группу", cost: 18, kind: "fix" },
      ],
    },
    {
      id: "node",
      title: "Нода k8s-w2 NotReady",
      svc: "k8s",
      prio: 1,
      sla: 80,
      cause: "node",
      root: true,
      about: "Поды с этой ноды не обслуживают трафик. Новые туда тоже не встанут.",
      actions: [
        { t: "describe node", cost: 8, kind: "look", info: "Kubelet не отвечает 4 минуты. Ноду надо вывести, поды уедут на другие." },
        { t: "Удалить все поды сразу", cost: 10, kind: "wrong" },
        { t: "Cordon и drain ноды", cost: 16, kind: "fix" },
      ],
    },
    {
      id: "backup",
      title: "Ночной бэкап базы не собрался",
      svc: "backup",
      prio: 2,
      sla: 200,
      cause: "backup",
      root: true,
      about: "Прод сейчас жив. Дыра в том, что восстанавливаться будет нечем.",
      actions: [
        { t: "Прочитать лог задания", cost: 8, kind: "look", info: "pg_dump умер на no space. После очистки диска бэкап надо запустить снова." },
        { t: "Запустить бэкап ещё раз", cost: 14, kind: "fix" },
        { t: "Считать, что вчерашний ещё годится", cost: 4, kind: "wrong" },
      ],
    },
    {
      id: "oom",
      title: "API убит по памяти: OOMKilled",
      svc: "api",
      prio: 1,
      sla: 70,
      cause: "oom",
      root: true,
      about: "Контейнер упёрся в лимит и ядро его убило. Рестарт поднимет его ненадолго.",
      actions: [
        { t: "kubectl describe pod", cost: 8, kind: "look", info: "Last State: OOMKilled. Лимит 256 МиБ, процесс просит больше." },
        { t: "Перезапустить под", cost: 8, kind: "restart", back: 32 },
        { t: "Поднять лимит памяти", cost: 14, kind: "fix" },
      ],
    },
    {
      id: "brute",
      title: "Сотни Failed password на ssh",
      svc: "ssh",
      prio: 2,
      sla: 120,
      cause: "ssh",
      root: true,
      about: "Пароль ещё не подобрали, но стучат с одного адреса пачками.",
      actions: [
        { t: "Посмотреть auth.log", cost: 8, kind: "look", info: "Один внешний IP, пользователь admin. Своих адресов в пачке нет." },
        { t: "Закрыть ssh всему интернету", cost: 10, kind: "wrong" },
        { t: "Забанить адрес и оставить ключи", cost: 12, kind: "fix" },
      ],
    },
    {
      id: "noise-disk",
      title: "Диск web01 занят на 62%",
      svc: "nginx",
      prio: 3,
      sla: 300,
      cause: "noise",
      fake: true,
      about: "Порог алерта слишком низкий. Место есть, пожара нет.",
      actions: [
        { t: "Идти чистить логи", cost: 16, kind: "wrong" },
        { t: "Замолчать до 80%", cost: 4, kind: "silence" },
        { t: "Звонить коллеге", cost: 6, kind: "call" },
      ],
    },
    {
      id: "maint",
      title: "CPU бастиона 90% во время работ",
      svc: "vpn",
      prio: 3,
      sla: 240,
      cause: "noise",
      fake: true,
      about: "В календаре окно обслуживания. Нагрузка ожидаемая.",
      actions: [
        { t: "Откатывать бастион", cost: 14, kind: "wrong" },
        { t: "Подтвердить окно и замолчать", cost: 4, kind: "silence" },
        { t: "Смотреть top", cost: 8, kind: "look", info: "Грузит плановый apt. Это окно работ, не авария." },
      ],
    },
  ];

  function cloneDeck(rng) {
    const list = DECK.map((a) => ({ ...a, actions: a.actions.map((x) => ({ ...x })) }));
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function newGame(rng = Math.random) {
    return {
      rng,
      deck: cloneDeck(rng),
      open: [],
      clock: 0,
      next: 8,
      hp: 5,
      score: 0,
      fixed: 0,
      missed: 0,
      roots: 0,
      noiseOk: 0,
      restarts: 0,
      calls: 3,
      busy: 0,
      pending: null,
      info: "Ночь. Сначала бери P1. Один алерт за раз.",
      notes: [],
      returned: [],
      over: false,
      selected: null,
    };
  }

  function pushAlert(g, src, extra) {
    if (g.open.some((a) => a.id === src.id)) return;
    g.open.push({ ...src, born: g.clock, ...extra });
  }

  function note(g, text) {
    if (!g.notes.includes(text) && g.notes.length < 6) g.notes.push(text);
  }

  function spawn(g) {
    const src = g.deck.shift();
    if (!src) return;
    pushAlert(g, src, {});
  }

  function resolve(g) {
    const { alert, action } = g.pending;
    g.pending = null;
    g.open = g.open.filter((a) => a.id !== alert.id);
    if (action.kind === "look") {
      g.info = action.info;
      pushAlert(g, alert, { born: alert.born });
      return;
    }
    if (action.kind === "call") {
      if (g.calls <= 0) {
        g.info = "Коллега не берёт трубку. Звонки на ночь кончились.";
        pushAlert(g, alert, { born: alert.born });
        return;
      }
      g.calls--;
      g.score += 30;
      g.fixed++;
      g.info = "Коллега закрыл «" + alert.title + "». Звонков осталось: " + g.calls;
      note(g, "Эскалация уместна, когда сам не успеваешь P1. Звонков мало, их берегут.");
      return;
    }
    if (action.kind === "silence") {
      if (alert.fake) {
        g.score += 46;
        g.noiseOk++;
        g.info = "Шум замолчали. Настоящие алерты так глушить нельзя.";
        note(g, "Алерт на 62% диска или на плановые работы — шум. Silence с сроком, не навсегда.");
      } else {
        g.score = Math.max(0, g.score - 30);
        g.hp--;
        g.info = "Это была настоящая проблема. Замолчали — она никуда не делась.";
        pushAlert(g, alert, { born: g.clock });
        note(g, "Silence прячет симптом от дежурного. Для P1 это хуже, чем долгий ремонт.");
      }
      return;
    }
    if (action.kind === "restart") {
      g.restarts++;
      g.score += 18;
      g.info = "Поднялось. Это лечение симптома: вернётся.";
      g.returned.push({ at: g.clock + action.back, src: alert });
      note(g, "Рестарт " + alert.svc + " снял алерт ненадолго. Причина осталась, алерт повторится.");
      return;
    }
    if (action.kind === "fix") {
      g.fixed++;
      g.score += alert.prio === 1 ? 110 : alert.prio === 2 ? 74 : 40;
      if (alert.root) {
        g.roots++;
        g.score += 30;
        const n = g.open.length;
        g.open = g.open.filter((a) => a.cause !== alert.cause);
        const cleared = n - g.open.length;
        if (cleared) note(g, "Починил «" + alert.title + "» — снялись связанные алерты (" + cleared + "). Это были симптомы.");
      }
      g.info = "Закрыто: " + alert.title;
      return;
    }
    if (action.kind === "wait") {
      g.score += 8;
      g.info = "Подождал. Если причина ещё жива, алерт никуда не денется.";
      pushAlert(g, alert, { born: alert.born });
      return;
    }
    g.hp--;
    g.score = Math.max(0, g.score - 16);
    g.info = "Действие не помогло. «" + alert.title + "» всё ещё горит.";
    pushAlert(g, alert, { born: alert.born });
    note(g, "Лишнее действие по «" + alert.title + "» съело время и не сняло причину.");
  }

  function tick(g, dt) {
    if (g.over) return;
    const mins = dt * 3.2;
    g.clock += mins;
    if (g.busy > 0) {
      const burn = Math.min(g.busy, dt * 14);
      g.busy -= burn;
      g.clock += burn;
      if (g.busy <= 0 && g.pending) resolve(g);
    }
    g.next -= mins;
    if (g.next <= 0) {
      spawn(g);
      g.next = 28 + g.rng() * 18;
    }
    g.returned = g.returned.filter((r) => {
      if (g.clock >= r.at) {
        pushAlert(g, r.src, { born: g.clock, title: r.src.title + " (снова)" });
        return false;
      }
      return true;
    });
    const left = [];
    for (const a of g.open) {
      if (g.pending && g.pending.alert.id === a.id) {
        left.push(a);
        continue;
      }
      if (g.clock - a.born > a.sla) {
        g.missed++;
        g.hp -= a.prio === 1 ? 2 : 1;
        g.score = Math.max(0, g.score - (a.prio === 1 ? 40 : 16));
        note(g, "Просрочен " + (a.prio === 1 ? "P1" : "P" + a.prio) + ": " + a.title);
      } else left.push(a);
    }
    g.open = left;
    if (g.hp <= 0 || g.clock >= 480) {
      g.over = true;
      if (g.clock >= 480 && g.hp > 0) g.score += 50;
      g.score = Math.max(0, Math.min(2100, Math.round(g.score)));
    }
  }

  function startAction(g, alertId, index) {
    if (g.over || g.busy > 0) return false;
    const alert = g.open.find((a) => a.id === alertId);
    if (!alert) return false;
    const action = alert.actions[index];
    if (!action) return false;
    if (action.kind === "call" && g.calls <= 0) {
      g.info = "Звонков больше нет.";
      return false;
    }
    g.pending = { alert, action };
    g.busy = action.cost;
    g.selected = null;
    g.info = "Делаешь: " + action.t;
    return true;
  }

  function summary(g) {
    const lessons = g.notes.slice(0, 4);
    if (!lessons.length) lessons.push("Ночь прошла ровно. Так и надо: сначала причина, потом симптомы.");
    lessons.push("Хороший алерт говорит о боли пользователя. Шум на 60% диска лучше замолчать, чем чинить всю ночь.");
    return {
      title: g.hp <= 0 ? "Ночь развалилась" : "Дожил до утра",
      stats: [
        ["закрыто", String(g.fixed)],
        ["просрочено", String(g.missed)],
        ["корни", String(g.roots)],
      ],
      lessons: lessons.slice(0, 5),
    };
  }

  function clockLabel(mins) {
    const h = Math.min(8, Math.floor(mins / 60));
    const m = Math.min(59, Math.floor(mins % 60));
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }

  function DutyGame({ fx, onEnd }) {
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
        const hp = g.hp;
        tick(g, dt);
        if (g.hp < hp) fx.snd("bad");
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
    const sel = g.open.find((a) => a.id === g.selected);
    return h(
      "div",
      { className: "du-board" },
      h(
        "div",
        { className: "du-top" },
        h("b", null, clockLabel(g.clock)),
        h("span", null, "доверие " + Math.max(0, g.hp)),
        h("span", null, g.score + " · звонки " + g.calls),
      ),
      h("div", { className: "du-info" }, g.busy > 0 ? "Занят: " + (g.pending ? g.pending.action.t : "") : g.info),
      sel
        ? h(
            "div",
            { className: "du-card" },
            h("div", { className: "du-pt" }, "P" + sel.prio + " · " + sel.title),
            h("div", null, sel.about),
            h(
              "div",
              { className: "du-acts" },
              sel.actions.map((ac, i) =>
                h(
                  "button",
                  {
                    key: i,
                    type: "button",
                    disabled: g.busy > 0,
                    onClick: () => {
                      if (startAction(g, sel.id, i)) fx.snd("tap");
                      bump((x) => x + 1);
                    },
                  },
                  ac.t,
                ),
              ),
            ),
            h(
              "button",
              {
                type: "button",
                className: "du-back",
                onClick: () => {
                  g.selected = null;
                  bump((x) => x + 1);
                },
              },
              "К списку",
            ),
          )
        : h(
            "div",
            { className: "du-list" },
            g.open.length
              ? g.open.map((a) =>
                  h(
                    "button",
                    {
                      key: a.id,
                      type: "button",
                      className: "du-al p" + a.prio,
                      onClick: () => {
                        if (g.busy > 0) return;
                        g.selected = a.id;
                        fx.snd("tap");
                        bump((x) => x + 1);
                      },
                    },
                    h("b", null, "P" + a.prio + " " + a.title),
                    h("span", null, Math.max(0, Math.ceil(a.sla - (g.clock - a.born))) + " мин"),
                  ),
                )
              : h("div", { className: "du-quiet" }, "Тихо. Не расслабляйся: следующая пачка уже в пути."),
          ),
    );
  }

  EXT.games.push({
    id: "duty",
    t: "Ночное дежурство",
    ico: "🚨",
    price: 1200,
    teaches: "брать сначала P1, чинить причину, а не симптом, и не глушить настоящий пожар",
    how: "Ночь сжата в пару минут. Открывай алерт и выбирай действие. Пока руки заняты, таймеры остальных тикают.",
    rules: [
      "P1 важнее предупреждения о сертификате.",
      "Рестарт часто возвращает тот же алерт. Причина снимает и связанные.",
      "Шум можно замолчать. Настоящий P1 — нет. Звонков коллеге три за ночь.",
    ],
    len: "3 мин",
    comp: DutyGame,
    logic: { DECK, newGame, tick, startAction, summary },
  });

  EXT.css += `
.du-board{display:flex;flex-direction:column;gap:8px}
.du-top{display:flex;justify-content:space-between;color:var(--tx2)}
.du-top b{color:var(--tx);font-size:20px}
.du-info{font-size:14px;color:var(--tx2);min-height:2.6em}
.du-list{max-height:min(54dvh,460px);overflow:auto;display:flex;flex-direction:column;gap:8px}
.du-al{text-align:left;border:1px solid var(--ln);background:var(--card);color:var(--tx);border-radius:14px;padding:10px;min-height:58px}
.du-al span{display:block;color:var(--tx3);font-size:13px}
.du-al.p1{box-shadow:inset 4px 0 0 var(--bad)}
.du-al.p2{box-shadow:inset 4px 0 0 var(--gold)}
.du-card{background:var(--card);border:1px solid var(--ln);border-radius:14px;padding:10px;overflow:auto}
.du-pt{font-weight:800;margin-bottom:6px}
.du-acts{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.du-acts button,.du-back{min-height:48px;border-radius:12px;border:1px solid var(--ln);background:var(--card2);color:var(--tx);font-weight:700}
.du-back{margin-top:8px;width:100%}
.du-quiet{color:var(--tx3)}
`;
}
