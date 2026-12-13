// Мини-игра «Побег из ЦОД»: двери открываются настоящими командами в терминале курса.
{
  function api() {
    return EXT.api;
  }

  function write(t, path, text, mode) {
    api().putFile(t, path, text, "sasha", mode || 420);
  }

  function doors(rng) {
    const ip = "203.0.113." + (10 + Math.floor(rng() * 80));
    const port = String(20000 + Math.floor(rng() * 2000));
    const junk = ["core.dump", "old.tar", "debug.log"][Math.floor(rng() * 3)];
    const key = [".ssh/door_key", ".ssh/gate_key", "keys/rack.key"][Math.floor(rng() * 3)];
    const word = ["север", "архив", "печать"][Math.floor(rng() * 3)];
    return [
      {
        id: "log",
        title: "Журнал на посту",
        story: "Замок на решётке просит IP, который ночью пытался зайти под root. Он записан в домашнем журнале.",
        goal: "Найди адрес и запиши его одной строкой в /home/sasha/unlock",
        hints: [
          "Файл лежит в домашнем каталоге, это обычный текст.",
          "Подойдут cat, grep или tail.",
          "grep Failed /home/sasha/night.log и затем echo " + ip + " > /home/sasha/unlock",
        ],
        sol: ["grep Failed /home/sasha/night.log", "echo " + ip + " > /home/sasha/unlock"],
        setup(t) {
          write(t, "/home/sasha/night.log", "Accepted publickey for sasha from 10.20.0.10\nFailed password for root from " + ip + " port 40112\n");
        },
        check(t) {
          return api().z().text(t, "/home/sasha/unlock") === ip;
        },
      },
      {
        id: "nginx",
        title: "Свет в коридоре",
        story: "Электрозамок сидит на nginx. Служба упала, коридор погас. Поднять её может только root.",
        goal: "Сделай nginx снова active",
        hints: ["Службы смотрят через systemctl.", "Без sudo будет Access denied.", "sudo systemctl start nginx"],
        sol: ["systemctl is-active nginx", "sudo systemctl start nginx"],
        setup(t) {
          t.svc.nginx.act = false;
          if (t.svc.nginx.failed) t.svc.nginx.failed = false;
        },
        check(t) {
          return api().z().up(t, "nginx");
        },
      },
      {
        id: "junk",
        title: "Люк не открывается",
        story: "Крышка люка упирается в мусорный файл в домашнем каталоге. Пока он лежит, механизм не двигается.",
        goal: "Удали /home/sasha/" + junk,
        hints: ["Посмотри, что лежит дома: ls.", "Удаляет файл rm.", "rm /home/sasha/" + junk],
        sol: ["ls /home/sasha", "rm /home/sasha/" + junk],
        setup(t) {
          write(t, "/home/sasha/" + junk, "мусор, из-за которого люк не открывается\n");
        },
        check(t) {
          return !api().z().isFile(t, "/home/sasha/" + junk);
        },
      },
      {
        id: "key",
        title: "Ключ от калитки",
        story: "Калитка читает ключ, только если его не могут прочитать чужие. Сейчас права слишком широкие.",
        goal: "Поставь на /home/sasha/" + key + " права 600",
        hints: ["Права смотрят через ls -l.", "Нужен chmod, не chown.", "chmod 600 /home/sasha/" + key],
        sol: ["ls -l /home/sasha/" + key, "chmod 600 /home/sasha/" + key],
        setup(t) {
          const dir = key.split("/")[0];
          api().putDir(t, "/home/sasha/" + dir, "sasha", 493);
          write(t, "/home/sasha/" + key, "ключ калитки\n", 436);
        },
        check(t) {
          return api().z().mode(t, "/home/sasha/" + key) === 384;
        },
      },
      {
        id: "port",
        title: "Сирена в стойке",
        story: "Сирена орёт, пока в записке указан её порт. Впиши этот порт в файл unlock.",
        goal: "Прочитай /home/sasha/siren.txt и запиши порт в /home/sasha/unlock",
        hints: ["Записка в домашнем каталоге.", "Число в строке listen.", "echo " + port + " > /home/sasha/unlock"],
        sol: ["cat /home/sasha/siren.txt", "echo " + port + " > /home/sasha/unlock"],
        setup(t) {
          write(t, "/home/sasha/siren.txt", "alarm listen " + port + "\nсоседний сервис 9100 не трогать\n");
        },
        check(t) {
          return api().z().text(t, "/home/sasha/unlock") === port;
        },
      },
      {
        id: "word",
        title: "Табличка на двери",
        story: "На двери код из одного слова. Оно спрятано в записке среди пустых строк.",
        goal: "Запиши слово в /home/sasha/unlock",
        hints: ["Файл /home/sasha/note.txt.", "Ищи строку, где есть слово.", "echo " + word + " > /home/sasha/unlock"],
        sol: ["grep слово /home/sasha/note.txt", "echo " + word + " > /home/sasha/unlock"],
        setup(t) {
          write(t, "/home/sasha/note.txt", "пусто\nкод-слово: " + word + "\nещё пусто\n");
        },
        check(t) {
          return api().z().text(t, "/home/sasha/unlock") === word;
        },
      },
    ];
  }

  function pickDoors(rng) {
    const all = doors(rng);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all.slice(0, 4);
  }

  function dangerous(line) {
    return /rm\s+(-[^\s]*f[^\s]*\s+)?\/(\s|$)/.test(line) || /mkfs|shutdown|reboot|kill\s+-9\s+1\b/.test(line);
  }

  function newRun(rng = Math.random) {
    const list = pickDoors(rng);
    return { doors: list, i: 0, hints: 0, solved: 0, skipped: 0, score: 0, notes: [], left: 80 };
  }

  function EscapeGame({ fx, onEnd }) {
    const { h, useEffect, useRef, useState, Terminal } = EXT.ui;
    const run = useRef(null);
    const ended = useRef(false);
    const [view, setView] = useState(0);
    const [hintN, setHintN] = useState(0);
    const [msg, setMsg] = useState("");
    const [left, setLeft] = useState(80);
    if (!run.current) run.current = newRun();
    const door = run.current.doors[run.current.i];
    const stateRef = useRef(null);
    const lock = useRef(false);
    const doorId = door ? door.id + run.current.i : "end";
    if (stateRef.current?.id !== doorId && door) {
      const t = api().newState();
      door.setup(t);
      stateRef.current = { id: doorId, t };
    }

    useEffect(() => {
      lock.current = false;
      if (!door) return undefined;
      const timer = setInterval(() => {
        setLeft((x) => {
          if (x <= 1) {
            clearInterval(timer);
            failDoor("Время двери вышло");
            return 0;
          }
          return x - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }, [doorId]);

    function finish() {
      if (ended.current) return;
      ended.current = true;
      const g = run.current;
      const score = Math.max(0, Math.min(2000, Math.round(g.score)));
      onEnd(score, {
        title: g.solved >= 4 ? "Ты вышел из серверной" : "Смена в серверной закончилась",
        stats: [
          ["двери", g.solved + "/4"],
          ["подсказки", String(g.hints)],
          ["пропуски", String(g.skipped)],
        ],
        lessons: g.notes.slice(0, 5),
      });
    }

    function nextDoor(why) {
      if (lock.current) return;
      lock.current = true;
      const g = run.current;
      g.notes.push(why);
      g.i++;
      setHintN(0);
      setMsg("");
      setLeft(80);
      if (g.i >= g.doors.length) finish();
      else {
        fx.snd("ok");
        setView((v) => v + 1);
      }
    }

    function failDoor(why) {
      const g = run.current;
      if (!g || ended.current) return;
      g.skipped++;
      nextDoor(door.title + ": " + why + ". Эталон: " + door.sol[door.sol.length - 1]);
    }

    function openDoor() {
      const g = run.current;
      const bonus = hintN === 0 ? 80 : 0;
      const timeBonus = Math.round(left / 4);
      g.score += 220 + bonus + timeBonus;
      g.solved++;
      fx.snd("lvl");
      nextDoor(door.title + " открылась. Команда: " + door.sol[door.sol.length - 1]);
    }

    if (!door) return h("div", null, "Смена закрыта");

    return h(
      "div",
      { className: "es-board" },
      h(
        "div",
        { className: "es-top" },
        h("span", null, "дверь " + (run.current.i + 1) + "/4"),
        h("b", null, left + " с"),
        h("span", null, "очки " + run.current.score),
      ),
      h("div", { className: "es-story" }, h("b", null, door.title), h("div", null, door.story), h("div", { className: "es-goal" }, door.goal)),
      msg ? h("div", { className: "es-msg" }, msg) : null,
      hintN > 0 ? h("div", { className: "es-hint" }, door.hints[hintN - 1]) : null,
      h(
        "div",
        { className: "es-actions" },
        h(
          "button",
          {
            type: "button",
            onClick: () => {
              if (hintN >= 3) return;
              run.current.hints++;
              run.current.score = Math.max(0, run.current.score - 40);
              setHintN(hintN + 1);
              fx.snd("tap");
            },
          },
          "Подсказка",
        ),
        h(
          "button",
          {
            type: "button",
            onClick: () => {
              run.current.score = Math.max(0, run.current.score - 80);
              failDoor("ты прошёл мимо");
              fx.snd("bad");
            },
          },
          "Пропустить",
        ),
      ),
      h(Terminal, {
        key: doorId + ":" + view,
        height: "min(42dvh,340px)",
        init: () => stateRef.current.t,
        onRun: (t, line) => {
          if (dangerous(line)) {
            setLeft((x) => Math.max(5, x - 15));
            setMsg("Сирена: так серверную не открывают. Минус время.");
            fx.snd("bad");
            return;
          }
          if (door.check(t)) openDoor();
        },
      }),
    );
  }

  EXT.games.push({
    id: "escape",
    t: "Побег из ЦОД",
    ico: "🚪",
    price: 800,
    teaches: "найти строку в журнале, поднять службу, поправить права и убрать лишний файл",
    how: "Четыре двери. Каждую открывает обычная команда в настоящем терминале. Подсказка и пропуск стоят очков.",
    rules: [
      "На дверь около 80 секунд.",
      "Пиши ответ в файл, который назван в задании, или почини службу.",
      "Три уровня подсказки. Пропуск пускает дальше, но дверь не засчитана.",
    ],
    len: "6 мин",
    comp: EscapeGame,
    logic: { doors, pickDoors, dangerous, newRun },
  });

  EXT.css += `
.es-board{display:flex;flex-direction:column;gap:8px}
.es-top{display:flex;justify-content:space-between;color:var(--tx2)}
.es-top b{color:var(--tx);font-size:18px}
.es-story{background:var(--card);border:1px solid var(--ln);border-radius:14px;padding:10px 12px}
.es-goal{margin-top:6px;color:var(--tx2);font-size:14px}
.es-hint,.es-msg{font-size:14px;color:var(--tx2)}
.es-msg{color:var(--bad)}
.es-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.es-actions button{min-height:44px;border-radius:12px;border:1px solid var(--ln);background:var(--card);color:var(--tx);font-weight:700}
`;
}
