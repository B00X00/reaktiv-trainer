// Мини-игра «Балансировщик»: запросы сами идут по выбранному алгоритму, игрок чинит апстрим.
{
  function makeBackends() {
    return [
      { id: "a", name: "app-1", max: 3, used: 0, up: true, slow: false, weight: 1, drain: false, ver: "v3" },
      { id: "b", name: "app-2", max: 3, used: 0, up: true, slow: false, weight: 1, drain: false, ver: "v3" },
      { id: "c", name: "app-3", max: 3, used: 0, up: true, slow: false, weight: 1, drain: false, ver: "v3" },
    ];
  }

  function newGame(rng = Math.random) {
    return {
      rng,
      t: 0,
      backs: makeBackends(),
      spare: true,
      algo: "rr",
      rr: 0,
      queue: [],
      seq: 1,
      next: 0.5,
      sessions: {},
      hp: 5,
      score: 0,
      ok: 0,
      err: 0,
      split: 0,
      combo: 0,
      bestCombo: 0,
      notes: [],
      over: false,
      limit: 110,
      event: "",
    };
  }

  function note(g, text) {
    if (!g.notes.includes(text) && g.notes.length < 5) g.notes.push(text);
  }

  function candidates(g, req) {
    return g.backs.filter((b) => b.up && !b.drain && b.used < b.max);
  }

  function choose(g, req) {
    const all = candidates(g, req);
    if (!all.length) return null;
    if (req.sticky && g.sessions[req.sid]) {
      const prev = g.backs.find((b) => b.id === g.sessions[req.sid]);
      if (prev && prev.up && !prev.drain && prev.used < prev.max) return prev;
      return { broken: prev };
    }
    if (g.algo === "least") return all.slice().sort((a, b) => a.used - b.used || a.name.localeCompare(b.name))[0];
    if (g.algo === "sticky") {
      const h = [...req.sid].reduce((s, ch) => s + ch.charCodeAt(0), 0);
      const pool = g.backs.filter((b) => b.up && !b.drain);
      if (!pool.length) return null;
      return pool[h % pool.length].used < pool[h % pool.length].max ? pool[h % pool.length] : null;
    }
    const pool = all;
    const b = pool[g.rr % pool.length];
    g.rr++;
    return b;
  }

  function spawn(g) {
    const t = g.t;
    const roll = g.rng();
    let kind = "get";
    let sticky = false;
    if (t > 24 && roll < 0.28) {
      kind = "login";
      sticky = true;
    } else if (t > 50 && roll < 0.18) kind = "ws";
    else if (roll < 0.22) kind = "post";
    const sid = sticky ? "s" + (1 + Math.floor(g.rng() * 3)) : "";
    g.queue.push({ id: g.seq++, kind, sticky, sid, wait: 4.5 });
  }

  function arrive(g, req) {
    const pick = choose(g, req);
    if (!pick || pick.broken) {
      g.err++;
      g.hp--;
      g.combo = 0;
      if (pick && pick.broken) {
        g.split++;
        note(g, "Сессия " + req.sid + " уехала на другой сервер: пользователя разлогинило. Для таких запросов нужен sticky или ip_hash.");
      } else note(g, "Запрос некуда положить: все серверы заняты, на drain или лежат. Это 502/503.");
      return;
    }
    if (req.sticky) {
      if (g.sessions[req.sid] && g.sessions[req.sid] !== pick.id) {
        g.split++;
        g.hp--;
        g.combo = 0;
        note(g, "Сессия " + req.sid + " попала на " + pick.name + ", а жила на другом. Round-robin так и делает.");
      }
      g.sessions[req.sid] = pick.id;
    }
    pick.used++;
    const slow = pick.slow || req.kind === "ws";
    pick.jobs = pick.jobs || [];
    pick.jobs.push({ left: slow ? 3.4 : req.kind === "post" ? 1.5 : 0.7 });
    g.ok++;
    g.combo++;
    g.bestCombo = Math.max(g.bestCombo, g.combo);
    g.score += 8 + Math.min(5, g.combo) + (g.algo === "least" && req.kind === "ws" ? 4 : 0);
  }

  function tick(g, dt) {
    if (g.over) return;
    g.t += dt;
    if (g.t > 36 && g.t < 36.2 && g.backs[1].up) {
      g.backs[1].up = false;
      g.event = g.backs[1].name + " не прошёл health check";
      note(g, g.backs[1].name + " упал. Пока он в upstream, запросы туда дают 502. Убери его: drain.");
    }
    if (g.t > 62 && g.t < 62.2) {
      g.backs[0].slow = true;
      g.event = g.backs[0].name + " отвечает медленно";
    }
    if (g.t > 78 && g.t < 78.2 && g.backs[0].slow) {
      g.event = "Всплеск заказов. Мало свободных слотов.";
    }
    for (const b of g.backs) {
      b.jobs = (b.jobs || []).map((j) => ({ left: j.left - dt })).filter((j) => j.left > 0);
      b.used = b.jobs.length;
    }
    if (g.queue.length) {
      g.queue[0].wait -= dt;
      if (g.queue[0].wait <= 0) {
        const req = g.queue.shift();
        g.err++;
        g.hp--;
        g.combo = 0;
        note(g, "Запрос " + req.kind + " протух в очереди. Не хватило живых слотов.");
      }
    }
    g.next -= dt;
    const gap = g.t < 20 ? 1.15 : g.t < 70 ? 0.82 : 0.62;
    if (g.next <= 0) {
      if (g.queue.length < 4) spawn(g);
      const req = g.queue[0];
      if (req) {
        const before = g.err;
        g.queue.shift();
        arrive(g, req);
        if (g.err === before) g.score += 0;
      }
      g.next = gap;
    }
    if (g.hp <= 0 || g.t >= g.limit) {
      g.over = true;
      if (g.t >= g.limit && g.hp > 0) g.score += 40;
      g.score = Math.max(0, Math.min(2200, Math.round(g.score)));
    }
  }

  function setAlgo(g, algo) {
    g.algo = algo;
    if (algo === "least") note(g, "least_conn кладёт запрос туда, где меньше активных соединений. Так живут долгие websocket.");
    if (algo === "sticky") note(g, "sticky / ip_hash держит одну сессию на одном сервере.");
  }

  function drain(g, id) {
    const b = g.backs.find((x) => x.id === id);
    if (!b) return;
    b.drain = !b.drain;
    if (b.drain) note(g, b.name + " выведен из ротации (drain). Старые соединения доживают, новые не приходят. Так делают rolling update.");
  }

  function addSpare(g) {
    if (!g.spare) return false;
    g.spare = false;
    g.backs.push({ id: "d", name: "app-4", max: 3, used: 0, up: true, slow: false, weight: 1, drain: false, ver: "v3", jobs: [] });
    g.score += 20;
    note(g, "Поднят ещё один backend. В жизни это autoscaling: он стартует не мгновенно, но снимает очередь.");
    return true;
  }

  function summary(g) {
    const lessons = g.notes.slice(0, 4);
    if (!lessons.length) lessons.push("Апстрим выдержал. В nginx это upstream, server и алгоритм: round_robin, least_conn или ip_hash.");
    lessons.push("Упавший сервер убирают из ротации (max_fails, drain), а не ждут, пока клиенты сами отвалятся.");
    return {
      title: g.hp <= 0 ? "Пользователи получили 502" : "Смена балансировщика закрыта",
      stats: [
        ["отдано", String(g.ok)],
        ["502", String(g.err)],
        ["сессии", String(g.split)],
      ],
      lessons: lessons.slice(0, 5),
    };
  }

  const KIND = { get: "GET", post: "POST", login: "сессия", ws: "ws" };

  function LbGame({ fx, onEnd }) {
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
        const err = g.err;
        tick(g, dt);
        if (g.err > err) {
          fx.snd("bad");
          fx.hap(18);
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
    const algos = [
      ["rr", "по кругу"],
      ["least", "кто свободнее"],
      ["sticky", "липкая сессия"],
    ];
    return h(
      "div",
      { className: "lb-board" },
      h(
        "div",
        { className: "lb-top" },
        h("span", null, "SLA " + Math.max(0, g.hp)),
        h("b", null, g.score),
        h("span", null, Math.max(0, Math.ceil(g.limit - g.t)) + " с"),
      ),
      h("div", { className: "lb-event" }, g.event || "Запросы идут сами. Меняй алгоритм и выводи из ротации то, что лежит."),
      h(
        "div",
        { className: "lb-q" },
        g.queue.map((q) => h("span", { key: q.id, className: "lb-req" + (q.sticky ? " stk" : "") }, KIND[q.kind] + (q.sid ? " " + q.sid : ""))),
        g.queue.length ? null : h("span", { className: "lb-quiet" }, "очередь пустая"),
      ),
      h(
        "div",
        { className: "lb-backs" },
        g.backs.map((b) =>
          h(
            "button",
            {
              key: b.id,
              type: "button",
              className: "lb-back" + (!b.up ? " down" : "") + (b.drain ? " drain" : "") + (b.slow ? " slow" : ""),
              onClick: () => {
                drain(g, b.id);
                fx.snd("tap");
                bump((x) => x + 1);
              },
            },
            h("b", null, b.name),
            h("div", null, !b.up ? "down" : b.drain ? "drain" : b.slow ? "slow" : b.ver),
            h(
              "div",
              { className: "lb-slots" },
              Array.from({ length: b.max }, (_, i) => h("i", { key: i, className: i < b.used ? "on" : "" })),
            ),
          ),
        ),
      ),
      h(
        "div",
        { className: "lb-algos" },
        algos.map(([id, label]) =>
          h(
            "button",
            {
              key: id,
              type: "button",
              className: g.algo === id ? "on" : "",
              onClick: () => {
                setAlgo(g, id);
                fx.snd("tap");
                bump((x) => x + 1);
              },
            },
            label,
          ),
        ),
      ),
      h(
        "button",
        {
          type: "button",
          className: "lb-spare",
          disabled: !g.spare,
          onClick: () => {
            if (addSpare(g)) fx.snd("ok");
            bump((x) => x + 1);
          },
        },
        g.spare ? "Поднять ещё один сервер" : "Запасной сервер уже в строю",
      ),
    );
  }

  EXT.games.push({
    id: "lb",
    t: "Балансировщик",
    ico: "⚖️",
    price: 500,
    teaches: "round-robin, least_conn, липкие сессии и вывод мёртвого сервера из ротации",
    how: "Запросы распределяются сами. Переключай алгоритм, тапом выводи упавший сервер (drain) и подними запасной, если слотов не хватает.",
    rules: [
      "По кругу все серверы равны. «Кто свободнее» бережнее к долгим соединениям.",
      "Сессию логина нельзя перекидывать: человека разлогинит.",
      "Упавший сервер, который остался в ротации, отвечает 502.",
    ],
    len: "2 мин",
    comp: LbGame,
    logic: { newGame, choose, tick, setAlgo, drain, addSpare, summary },
  });

  EXT.css += `
.lb-board{display:flex;flex-direction:column;gap:8px}
.lb-top{display:flex;justify-content:space-between;color:var(--tx2)}
.lb-top b{color:var(--tx);font-size:18px}
.lb-event{font-size:13px;color:var(--tx2);min-height:2.4em}
.lb-q{display:flex;gap:6px;flex-wrap:wrap;min-height:36px}
.lb-req{background:var(--card);border:1px solid var(--ln);border-radius:8px;padding:4px 6px;font-size:12px}
.lb-req.stk{box-shadow:inset 3px 0 0 var(--gold)}
.lb-quiet{color:var(--tx3);font-size:13px}
.lb-backs{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:8px}
.lb-back{text-align:left;border:1px solid var(--ln);background:var(--card);color:var(--tx);border-radius:14px;padding:8px;min-height:92px}
.lb-back.down{outline:2px solid var(--bad)}
.lb-back.drain{opacity:.7}
.lb-back.slow{box-shadow:inset 0 -3px 0 var(--gold)}
.lb-slots{display:flex;gap:4px;margin-top:8px}
.lb-slots i{width:18px;height:10px;border-radius:4px;background:var(--card2);display:block}
.lb-slots i.on{background:var(--acc)}
.lb-algos{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
.lb-algos button,.lb-spare{min-height:44px;border-radius:12px;border:1px solid var(--ln);background:var(--card);color:var(--tx);font-weight:700}
.lb-algos button.on{background:var(--acc);color:var(--onacc);border-color:var(--acc)}
.lb-spare:disabled{opacity:.45}
@media(min-width:560px){.lb-backs{grid-template-columns:repeat(4,1fr)}}
`;
}
