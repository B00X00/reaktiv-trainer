// Мини-игра «Фаервол-страж»: правила на порты и бан IP, пока пакеты ползут к серверу.
{
  const PORTS = [
    { port: 22, name: "ssh" },
    { port: 80, name: "http" },
    { port: 443, name: "https" },
    { port: 5432, name: "postgres" },
    { port: 6379, name: "redis" },
    { port: 3000, name: "portal" },
  ];
  const OFFICE = "10.20.0.";
  const VPN = "10.8.0.";
  const EVIL = ["185.244.172.9", "203.0.113.44", "198.51.100.77", "45.155.205.10"];
  const PEOPLE = ["10.20.0.15", "10.20.0.42", "10.8.0.4", "10.20.0.8"];
  const CUSTOMERS = ["5.16.180.20", "95.173.136.4", "46.21.250.10", "178.176.72.3"];

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }
  function isInside(ip) {
    return ip.startsWith(OFFICE) || ip.startsWith(VPN);
  }

  function decide(mode, pkt, banned) {
    if (banned[pkt.ip]) return "ban";
    if (mode === "deny") return "deny";
    if (mode === "office") return isInside(pkt.ip) ? "allow" : "deny";
    return "allow";
  }

  function spawn(rng, t, id) {
    let port = 80;
    let evil = false;
    let note = "клиент";
    const wave = t < 22 ? 0 : t < 48 ? 1 : t < 78 ? 2 : 3;
    const roll = rng();
    if (wave === 0) {
      if (roll < 0.55) {
        port = 5432;
        evil = true;
        note = "база снаружи";
      } else {
        port = rng() < 0.5 ? 443 : 80;
        note = "сайт";
      }
    } else if (wave === 1) {
      if (roll < 0.45) {
        port = 22;
        evil = true;
        note = "подбор ssh";
      } else if (roll < 0.65) {
        port = 22;
        note = "админ из офиса";
      } else {
        port = 443;
        note = "сайт";
      }
    } else if (wave === 2) {
      if (roll < 0.3) {
        port = pick(rng, [6379, 3000, 5432]);
        evil = true;
        note = "служебный порт";
      } else if (roll < 0.55) {
        port = 22;
        note = "админ";
      } else {
        port = rng() < 0.5 ? 80 : 443;
        note = "клиент";
      }
    } else if (roll < 0.5) {
      port = rng() < 0.5 ? 80 : 443;
      evil = rng() < 0.35;
      note = evil ? "пачка на сайт" : "клиент";
    } else {
      port = pick(rng, [22, 5432, 6379]);
      evil = rng() < 0.62;
      note = evil ? "лишний порт" : "свой";
    }
    const addr = evil ? pick(rng, EVIL) : port === 80 || port === 443 ? pick(rng, CUSTOMERS) : pick(rng, PEOPLE);
    if (!evil && port === 5432) note = "офис к базе";
    return { id, port, ip: addr, evil, note, x: 0, speed: 16 + Math.min(18, t / 6) };
  }

  function newGame(rng = Math.random) {
    const modes = {};
    for (const p of PORTS) modes[p.port] = "any";
    return {
      rng,
      t: 0,
      modes,
      banned: {},
      packets: [],
      seq: 1,
      next: 0.3,
      hp: 5,
      trust: 5,
      score: 0,
      combo: 0,
      bestCombo: 0,
      blocked: 0,
      leaked: 0,
      falsePos: 0,
      lessons: [],
      over: false,
      limit: 105,
    };
  }

  function cycle(g, port) {
    const order = ["any", "office", "deny"];
    const i = order.indexOf(g.modes[port]);
    g.modes[port] = order[(i + 1) % order.length];
  }

  function ban(g, id) {
    const pkt = g.packets.find((p) => p.id === id);
    if (!pkt || g.over) return;
    g.banned[pkt.ip] = true;
    pkt.dead = true;
    if (pkt.evil) {
      g.score += 18;
      g.blocked++;
      g.combo++;
    } else {
      g.combo = 0;
      g.trust--;
      g.falsePos++;
      g.score = Math.max(0, g.score - 20);
      if (g.lessons.length < 4) g.lessons.push("Бан " + pkt.ip + " закрыл и своих: это офис или VPN, не атакующий.");
    }
  }

  function resolve(g, pkt) {
    const how = decide(g.modes[pkt.port], pkt, g.banned);
    const blocked = how !== "allow";
    if (blocked && pkt.evil) {
      g.combo++;
      g.bestCombo = Math.max(g.bestCombo, g.combo);
      g.score += 12 + Math.min(5, g.combo) * 2;
      g.blocked++;
    } else if (blocked && !pkt.evil) {
      g.combo = 0;
      g.trust--;
      g.falsePos++;
      g.score = Math.max(0, g.score - 16);
      if (g.lessons.length < 4) g.lessons.push("Закрыт свой трафик на " + pkt.port + " с " + pkt.ip + ". Клиент или админ не попал на сервис.");
    } else if (!blocked && pkt.evil) {
      g.combo = 0;
      g.hp--;
      g.leaked++;
      if (g.lessons.length < 4) g.lessons.push("Атака прошла на порт " + pkt.port + " (" + pkt.note + "). Миру этот порт лучше не показывать.");
    } else {
      g.combo++;
      g.score += 8;
    }
  }

  function tick(g, dt) {
    if (g.over) return;
    g.t += dt;
    g.next -= dt;
    const gap = Math.max(0.42, 1.15 - g.t / 90);
    if (g.next <= 0 && g.packets.length < 7) {
      g.packets.push(spawn(g.rng, g.t, g.seq++));
      g.next = gap;
    }
    for (const pkt of g.packets) {
      if (pkt.dead) continue;
      pkt.x += pkt.speed * dt;
      if (pkt.x >= 100) {
        pkt.dead = true;
        resolve(g, pkt);
      }
    }
    g.packets = g.packets.filter((p) => !p.dead);
    if (g.hp <= 0 || g.trust <= 0 || g.t >= g.limit) {
      g.over = true;
      if (g.t >= g.limit && g.hp > 0 && g.trust > 0) g.score += 40;
      g.score = Math.max(0, Math.min(2100, Math.round(g.score)));
    }
  }

  function summary(g) {
    const lessons = g.lessons.slice(0, 3);
    lessons.push("Рабочая схема: наружу 80 и 443, ssh только из офиса или VPN, базы и redis — никому из интернета.");
    lessons.push("Бан IP (как fail2ban) бьёт все следующие пакеты этого адреса. Свой адрес банить нельзя.");
    return {
      title: g.hp <= 0 ? "Атака прошла" : g.trust <= 0 ? "Своих не пустили" : "Периметр удержан",
      stats: [
        ["отбито", String(g.blocked)],
        ["пропуски", String(g.leaked)],
        ["свои", String(g.falsePos)],
      ],
      lessons: lessons.slice(0, 5),
    };
  }

  const LABEL = { any: "всем", office: "только офис", deny: "закрыт" };

  function FwGame({ fx, onEnd }) {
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
        const trust = g.trust;
        tick(g, dt);
        if (g.hp < hp || g.trust < trust) {
          fx.snd("bad");
          fx.hap(20);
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
    return h(
      "div",
      { className: "fw-board" },
      h(
        "div",
        { className: "fw-top" },
        h("span", null, "щит " + Math.max(0, g.hp)),
        h("span", null, "свои " + Math.max(0, g.trust)),
        h("b", null, g.score),
        h("span", null, Math.max(0, Math.ceil(g.limit - g.t)) + " с"),
      ),
      h(
        "div",
        { className: "fw-lanes" },
        PORTS.map((p) =>
          h(
            "div",
            { key: p.port, className: "fw-lane" },
            h(
              "button",
              {
                type: "button",
                className: "fw-mode m-" + g.modes[p.port],
                onClick: () => {
                  cycle(g, p.port);
                  fx.snd("tap");
                  bump((x) => x + 1);
                },
              },
              p.port + " " + p.name,
              h("small", null, LABEL[g.modes[p.port]]),
            ),
            h(
              "div",
              { className: "fw-track" },
              g.packets
                .filter((pkt) => pkt.port === p.port && !pkt.dead)
                .map((pkt) =>
                  h(
                    "button",
                    {
                      key: pkt.id,
                      type: "button",
                      className: "fw-pkt" + (pkt.evil ? " evil" : "") + (isInside(pkt.ip) ? " home" : ""),
                      style: { left: pkt.x + "%" },
                      onClick: () => {
                        ban(g, pkt.id);
                        fx.snd("tap");
                        bump((x) => x + 1);
                      },
                    },
                    pkt.ip.replace(/^10\.20\.0\./, "офис.").replace(/^10\.8\.0\./, "vpn."),
                  ),
                ),
            ),
          ),
        ),
      ),
      h(
        "div",
        { className: "fw-hint" },
        g.t < 18
          ? "Жми название порта: всем → только офис → закрыт. Тап по пакету банит этот IP."
          : "80 и 443 нужны клиентам. Базу и redis снаружи закрой. SSH оставь офису.",
      ),
    );
  }

  EXT.games.push({
    id: "fw",
    t: "Фаервол-страж",
    ico: "🛡️",
    price: 150,
    teaches: "какие порты открывать миру, какие только офису, и когда банить адрес",
    how: "Пакеты ползут к портам. Переключай правило порта и бани чужой IP тапом по пакету.",
    rules: [
      "Сайт (80, 443) должен пускать клиентов из интернета.",
      "SSH — только офис и VPN. База 5432 и redis 6379 снаружи закрыты.",
      "Пропущенная атака бьёт по щиту. Закрытый свой сотрудник бьёт по «своим».",
    ],
    len: "2 мин",
    comp: FwGame,
    logic: { decide, spawn, newGame, cycle, ban, tick, summary, isInside },
  });

  EXT.css += `
.fw-board{display:flex;flex-direction:column;gap:8px;height:min(72dvh,580px)}
.fw-top{display:flex;justify-content:space-between;color:var(--tx2);font-size:14px}
.fw-top b{color:var(--tx);font-size:18px}
.fw-lanes{flex:1;display:flex;flex-direction:column;gap:6px;min-height:0}
.fw-lane{display:grid;grid-template-columns:108px 1fr;gap:6px;align-items:center;min-height:0;flex:1}
.fw-mode{min-height:48px;border-radius:12px;border:1px solid var(--ln);background:var(--card);color:var(--tx);font-weight:800;font-size:12px;line-height:1.2}
.fw-mode small{display:block;font-weight:600;color:var(--tx3)}
.fw-mode.m-deny{box-shadow:inset 3px 0 0 var(--bad)}
.fw-mode.m-office{box-shadow:inset 3px 0 0 var(--gold)}
.fw-mode.m-any{box-shadow:inset 3px 0 0 var(--ok)}
.fw-track{position:relative;height:100%;min-height:44px;background:var(--card2);border-radius:10px;overflow:hidden}
.fw-pkt{position:absolute;top:6px;transform:translateX(-10%);max-width:46%;border:0;border-radius:8px;background:var(--card);color:var(--tx);font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;padding:6px;min-height:32px}
.fw-pkt.evil{background:var(--badS);color:var(--bad)}
.fw-pkt.home{background:var(--okS);color:var(--okD)}
.fw-hint{font-size:13px;color:var(--tx3);min-height:36px}
`;
}
