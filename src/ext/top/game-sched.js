// Мини-игра «Планировщик подов»: поставить под на ноду так, как это делает kube-scheduler.
{
  const NODES = [
    { id: "w1", name: "k8s-w1", cpu: 4, mem: 8, labels: { disktype: "ssd", zone: "perm-a" }, taints: [] },
    { id: "w2", name: "k8s-w2", cpu: 4, mem: 8, labels: { disktype: "hdd", zone: "perm-a" }, taints: [] },
    {
      id: "w3",
      name: "k8s-w3",
      cpu: 2,
      mem: 4,
      labels: { disktype: "ssd", gpu: "true", zone: "perm-b" },
      taints: [{ key: "gpu", value: "true", effect: "NoSchedule" }],
    },
    {
      id: "cp",
      name: "k8s-cp",
      cpu: 2,
      mem: 4,
      labels: { "node-role.kubernetes.io/control-plane": "", zone: "perm-a" },
      taints: [{ key: "node-role.kubernetes.io/control-plane", value: "", effect: "NoSchedule" }],
    },
  ];

  function cloneNodes() {
    return NODES.map((n) => ({
      ...n,
      labels: { ...n.labels },
      taints: n.taints.map((t) => ({ ...t })),
      cpuUsed: 0,
      memUsed: 0,
      apps: {},
      pods: [],
      ready: true,
    }));
  }

  function reasons(node, pod) {
    const r = [];
    if (!node.ready) r.push("not ready");
    if (pod.cpu > node.cpu - node.cpuUsed) r.push("Insufficient cpu");
    if (pod.mem > node.mem - node.memUsed) r.push("Insufficient memory");
    if (pod.selector) {
      for (const [k, v] of Object.entries(pod.selector)) {
        if (String(node.labels[k] ?? "") !== String(v)) {
          r.push("didn't match Pod's node selector");
          break;
        }
      }
    }
    for (const t of node.taints) {
      const ok = (pod.tolerations || []).some((x) => x.key === t.key && (x.value == null || x.value === t.value));
      if (!ok) r.push("had untolerated taint {" + t.key + (t.value ? ": " + t.value : "") + ": " + t.effect + "}");
    }
    if (pod.anti && node.apps[pod.anti]) r.push("didn't match pod anti-affinity rules");
    return r;
  }

  function kubectlMsg(nodes, pod) {
    const counts = {};
    for (const node of nodes) for (const x of reasons(node, pod)) counts[x] = (counts[x] || 0) + 1;
    const parts = Object.entries(counts).map(([k, n]) =>
      k.startsWith("Insufficient") || k === "not ready" ? n + " " + k : n + " node(s) " + k,
    );
    return "0/" + nodes.length + " nodes are available: " + (parts.join(", ") || "no nodes") + ".";
  }

  const APPS = ["portal", "api", "redis", "nginx", "worker", "cron"];

  function makePod(rng, t, seq) {
    const phase = t < 22 ? 0 : t < 48 ? 1 : t < 78 ? 2 : 3;
    const roll = rng();
    let cpu = roll < 0.55 ? 1 : roll < 0.88 ? 2 : 3;
    let mem = cpu >= 3 ? 4 : cpu === 2 ? 2 : rng() < 0.5 ? 1 : 2;
    const app = APPS[Math.floor(rng() * APPS.length)];
    const pod = {
      id: seq,
      name: app + "-" + seq,
      app,
      cpu,
      mem,
      ttl: 8 + rng() * 5,
      wait: 8.5,
      selector: null,
      tolerations: [],
      anti: null,
    };
    if (phase >= 1 && rng() < 0.55) pod.selector = rng() < 0.55 ? { disktype: "ssd" } : { zone: "perm-a" };
    if (phase >= 2 && rng() < 0.22) {
      pod.cpu = 1;
      pod.mem = 1;
      pod.app = "ml";
      pod.name = "ml-" + seq;
      pod.selector = { gpu: "true" };
      pod.tolerations = [{ key: "gpu", value: "true", effect: "NoSchedule" }];
    } else if (phase >= 2 && rng() < 0.14) {
      pod.cpu = 1;
      pod.mem = 1;
      pod.app = "etcd";
      pod.name = "etcd-" + seq;
      pod.selector = { "node-role.kubernetes.io/control-plane": "" };
      pod.tolerations = [{ key: "node-role.kubernetes.io/control-plane", value: "", effect: "NoSchedule" }];
    }
    if (phase >= 3 && rng() < 0.55 && !pod.selector?.gpu) {
      pod.anti = pod.app;
      pod.name = pod.app + "-" + seq;
    }
    return pod;
  }

  function newGame(rng = Math.random) {
    return {
      rng,
      t: 0,
      nodes: cloneNodes(),
      queue: [],
      seq: 1,
      nextIn: 0.6,
      lives: 3,
      score: 0,
      combo: 0,
      bestCombo: 0,
      placed: 0,
      pending: 0,
      wrong: 0,
      balanced: 0,
      reasons: {},
      over: false,
      flash: "Тапни ноду. Сначала хватает свободных CPU и памяти.",
      flashBad: false,
      limit: 110,
    };
  }

  function place(g, nodeId) {
    if (g.over || !g.queue.length) return { ok: false };
    const pod = g.queue[0];
    const node = g.nodes.find((n) => n.id === nodeId);
    const rs = reasons(node, pod);
    if (rs.length) {
      g.wrong++;
      g.combo = 0;
      g.score = Math.max(0, g.score - 12);
      for (const r of rs) g.reasons[r] = (g.reasons[r] || 0) + 1;
      g.flash = node.name + ": " + rs.join("; ");
      g.flashBad = true;
      return { ok: false, msg: g.flash };
    }
    const fitting = g.nodes.filter((n) => reasons(n, pod).length === 0);
    const load = (n) => n.cpuUsed / n.cpu + n.memUsed / n.mem;
    const min = Math.min(...fitting.map(load));
    const fair = load(node) - min < 0.15;
    g.queue.shift();
    node.cpuUsed += pod.cpu;
    node.memUsed += pod.mem;
    const key = pod.anti || pod.app;
    node.apps[key] = (node.apps[key] || 0) + 1;
    node.pods.push({ ...pod, left: pod.ttl, key });
    g.combo++;
    if (g.combo > g.bestCombo) g.bestCombo = g.combo;
    let add = 16 + Math.min(6, g.combo) * 3;
    if (fair) {
      add += 8;
      g.balanced++;
    }
    g.score += add;
    g.placed++;
    g.flash = fair ? pod.name + " → " + node.name + ". Нода не перекошена." : pod.name + " встал, но эта нода уже плотнее других.";
    g.flashBad = !fair;
    return { ok: true, add };
  }

  function tick(g, dt) {
    if (g.over) return;
    g.t += dt;
    for (const n of g.nodes) {
      for (const p of n.pods) p.left -= dt;
      for (const p of n.pods.filter((p) => p.left <= 0)) {
        n.cpuUsed = Math.max(0, n.cpuUsed - p.cpu);
        n.memUsed = Math.max(0, n.memUsed - p.mem);
        n.apps[p.key] = Math.max(0, (n.apps[p.key] || 1) - 1);
      }
      n.pods = n.pods.filter((p) => p.left > 0);
      n.ready = !(g.t > 58 && g.t < 72 && n.id === "w2");
    }
    if (g.queue.length) {
      g.queue[0].wait -= dt;
      if (g.queue[0].wait <= 0) {
        const pod = g.queue.shift();
        g.pending++;
        g.lives--;
        g.combo = 0;
        g.reasons.Pending = (g.reasons.Pending || 0) + 1;
        g.flash = pod.name + " ушёл в Pending. " + kubectlMsg(g.nodes, pod);
        g.flashBad = true;
      }
    }
    g.nextIn -= dt;
    const gap = g.t < 22 ? 3.4 : g.t < 50 ? 2.7 : g.t < 80 ? 2.25 : 1.95;
    if (g.nextIn <= 0 && g.queue.length < 1) {
      g.queue.push(makePod(g.rng, g.t, g.seq++));
      g.nextIn = gap;
    } else if (g.nextIn <= 0) g.nextIn = 0.25;
    if (g.lives <= 0 || g.t >= g.limit) {
      g.over = true;
      if (g.t >= g.limit && g.lives > 0) g.score += 40;
      g.score = Math.max(0, Math.min(2200, Math.round(g.score)));
    }
  }

  function summary(g) {
    const lessons = [];
    if (g.reasons["Insufficient memory"] || g.reasons["Insufficient cpu"])
      lessons.push("Шедулер смотрит на requests, не на limits. В Events пода будет Insufficient cpu или Insufficient memory.");
    if (g.reasons["didn't match Pod's node selector"])
      lessons.push("nodeSelector — обязательный лейбл. Нет лейбла на ноде, под останется Pending, даже если ресурсы свободны.");
    if (Object.keys(g.reasons).some((k) => k.includes("untolerated")))
      lessons.push("Taint закрывает ноду. Без toleration с тем же key под туда не попадёт: так прячут control-plane и GPU.");
    if (g.reasons["didn't match pod anti-affinity rules"])
      lessons.push("Две реплики одного приложения на одной ноде падают вместе с ней. Anti-affinity это запрещает.");
    if (g.reasons["not ready"]) lessons.push("NotReady нода не принимает поды. В жизни её кордонят и смотрят kubelet.");
    if (g.pending) lessons.push("Pending " + g.pending + " раз. Команда та же, что в игре: kubectl describe pod и блок Events, фраза 0/N nodes are available.");
    if (g.placed > 4 && g.balanced < g.placed * 0.45)
      lessons.push("Много подов легло на уже занятые ноды. После фильтров шедулер считает score и берёт более свободную.");
    if (!lessons.length) lessons.push("Смена закрыта чисто. Так же читают Events и не завышают requests: иначе ноды «заняты» пустыми запросами.");
    return {
      title: g.lives <= 0 ? "Жизни кончились: поды остались Pending" : "Смена шедулера закрыта",
      stats: [
        ["размещено", String(g.placed)],
        ["Pending", String(g.pending)],
        ["комбо", "×" + g.bestCombo],
      ],
      lessons: lessons.slice(0, 5),
    };
  }

  function SchedGame({ fx, onEnd }) {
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
        const pend = g.pending;
        tick(g, dt);
        if (g.pending > pend) {
          fx.snd("bad");
          fx.hap(28);
        }
        if (g.over && !ended.current) {
          ended.current = true;
          onEnd(g.score, summary(g));
          return;
        }
        if (alive.current) bump((x) => (x + 1) % 100000);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      const onKey = (e) => {
        const map = { Digit1: "w1", Digit2: "w2", Digit3: "w3", Digit4: "cp" };
        if (!map[e.code]) return;
        e.preventDefault();
        const r = place(gref.current, map[e.code]);
        fx.snd(r.ok ? "ok" : "bad");
      };
      window.addEventListener("keydown", onKey);
      return () => {
        alive.current = false;
        cancelAnimationFrame(raf);
        window.removeEventListener("keydown", onKey);
      };
    }, []);
    const g = gref.current;
    const pod = g.queue[0];
    const tags = [];
    if (pod?.selector) tags.push("nodeSelector " + Object.entries(pod.selector).map(([k, v]) => k.split("/").pop() + (v ? "=" + v : "")).join(" "));
    if (pod?.tolerations.length) tags.push("toleration " + pod.tolerations.map((t) => t.key.split("/").pop()).join(" "));
    if (pod?.anti) tags.push("anti-affinity: не рядом с " + pod.anti);
    if (pod && !tags.length) tags.push("ограничений нет — только requests");
    return h(
      "div",
      { className: "sc-board" },
      h(
        "div",
        { className: "sc-top" },
        h("span", null, "❤".repeat(Math.max(0, g.lives)) + "♡".repeat(Math.max(0, 3 - g.lives))),
        h("b", null, g.score),
        h("span", null, g.combo > 1 ? "комбо ×" + g.combo : ""),
        h("span", null, Math.max(0, Math.ceil(g.limit - g.t)) + " с"),
      ),
      h("div", { className: "sc-time" }, h("i", { style: { width: Math.min(100, (g.t / g.limit) * 100) + "%" } })),
      pod
        ? h(
            "div",
            { className: "sc-pod" },
            h("div", { className: "sc-podh" }, h("b", null, pod.name), h("span", null, pod.cpu + " CPU · " + pod.mem + " ГиБ")),
            h(
              "div",
              { className: "sc-tags" },
              tags.map((t, i) => h("span", { key: i }, t)),
            ),
            h("div", { className: "sc-wait" }, h("i", { style: { width: Math.max(0, (pod.wait / 8.5) * 100) + "%" } })),
          )
        : h("div", { className: "sc-pod" }, "Следующий под уже в очереди шедулера…"),
      h("div", { className: "sc-flash" + (g.flashBad ? " bad" : "") }, g.flash),
      h(
        "div",
        { className: "sc-nodes" },
        g.nodes.map((n, idx) =>
          h(
            "button",
            {
              key: n.id,
              type: "button",
              className: "sc-node" + (n.ready ? "" : " down"),
              onClick: () => {
                const r = place(g, n.id);
                fx.snd(r.ok ? "ok" : "bad");
                if (!r.ok) fx.hap(16);
                bump((x) => x + 1);
              },
            },
            h("div", { className: "sc-nn" }, idx + 1 + " " + n.name + (n.ready ? "" : " NotReady")),
            h("div", { className: "sc-bar" }, h("i", { style: { width: Math.min(100, (100 * n.cpuUsed) / n.cpu) + "%" } }), h("em", null, "CPU " + n.cpuUsed + "/" + n.cpu)),
            h("div", { className: "sc-bar mem" }, h("i", { style: { width: Math.min(100, (100 * n.memUsed) / n.mem) + "%" } }), h("em", null, "RAM " + n.memUsed + "/" + n.mem)),
            h(
              "div",
              { className: "sc-meta" },
              Object.entries(n.labels)
                .map(([k, v]) => k.split("/").pop() + (v ? "=" + v : ""))
                .join(" · "),
            ),
            n.taints.length ? h("div", { className: "sc-taint" }, "taint " + n.taints.map((t) => t.key.split("/").pop() + ":NoSchedule").join(", ")) : null,
          ),
        ),
      ),
    );
  }

  EXT.games.push({
    id: "sched",
    t: "Планировщик подов",
    ico: "☸️",
    price: 60,
    teaches: "requests, nodeSelector, taint и anti-affinity глазами kube-scheduler",
    how: "Сверху прилетает под. Нажми ноду, куда его поставить. Отказ звучит той же фразой, что kubectl describe pod.",
    rules: [
      "Место считается по requests: свободные CPU и память.",
      "nodeSelector требует лейбл. Taint без toleration ноду закрывает.",
      "Реплики с anti-affinity нельзя ставить на одну ноду.",
      "Не успел, пока горит полоска, — под уходит в Pending и забирает жизнь.",
    ],
    len: "2 мин",
    comp: SchedGame,
    logic: { reasons, kubectlMsg, makePod, newGame, place, tick, summary },
  });

  EXT.css += `
.sc-board{display:flex;flex-direction:column;gap:8px}
.sc-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px;color:var(--tx2)}
.sc-top b{color:var(--tx);font-size:18px}
.sc-time,.sc-wait{height:6px;border-radius:99px;background:var(--card2);overflow:hidden}
.sc-time>i,.sc-wait>i{display:block;height:100%;background:var(--acc)}
.sc-pod{background:var(--card);border:1px solid var(--ln);border-radius:14px;padding:10px 12px}
.sc-podh{display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.sc-tags{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.sc-tags span{font-size:12px;background:var(--card2);border-radius:8px;padding:3px 6px;color:var(--tx2)}
.sc-flash{font-size:13px;line-height:1.35;min-height:2.7em;color:var(--tx2)}
.sc-flash.bad{color:var(--bad)}
.sc-nodes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sc-node{text-align:left;border:1px solid var(--ln);background:var(--card);color:var(--tx);border-radius:14px;padding:8px;min-height:108px;cursor:pointer}
.sc-node.down{outline:2px solid var(--bad)}
.sc-nn{font-weight:800;font-size:13px}
.sc-bar{position:relative;height:16px;margin-top:6px;background:var(--card2);border-radius:6px;overflow:hidden}
.sc-bar>i{display:block;height:100%;background:var(--ok)}
.sc-bar.mem>i{background:var(--acc)}
.sc-bar em{position:absolute;left:6px;top:0;font-style:normal;font-size:11px;line-height:16px;color:var(--tx)}
.sc-meta,.sc-taint{font-size:11px;color:var(--tx3);margin-top:4px;line-height:1.3}
.sc-taint{color:var(--fire)}
@media(min-width:560px){.sc-nodes{grid-template-columns:repeat(4,1fr)}}
`;
}
