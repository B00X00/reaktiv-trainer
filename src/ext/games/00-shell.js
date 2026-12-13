// Оболочка мини-игр: экран правил, запуск игры, экран результата с разбором ошибок и монетами.
// Игра — React-компонент g.comp({ fx, best, onEnd, run }); по окончании вызывает onEnd(score, summary).
//   score   — целое число очков (250 очков = 1 монета, максимум 5 монет за раунд)
//   summary — необязательный разбор: { title?, stats?: [["подпись", "значение"]], lessons?: ["чему научила эта партия", ...] }
EXT.GameShell = function GameShell({ g, best, onFinish, onExit, fx, coinsLeftToday }) {
  const { h, useState, useRef } = EXT.ui;
  const [phase, setPhase] = useState("intro");
  const [run, setRun] = useState(0);
  const [res, setRes] = useState(null);
  const done = useRef(false);

  const start = () => {
    done.current = false;
    setRun((r) => r + 1);
    setRes(null);
    setPhase("play");
    fx.snd("tap");
    try {
      window.scrollTo({ top: 0 });
    } catch {}
  };
  const onEnd = (score, summary) => {
    if (done.current) return;
    done.current = true;
    const s = Math.max(0, Math.round(score || 0));
    const r = onFinish(s);
    setRes({ score: s, r, summary: summary || {} });
    setPhase("end");
    if (r && r.record) {
      fx.conf();
      fx.snd("lvl");
      fx.hap([20, 40, 20]);
    } else fx.snd("tap");
  };

  const head = (title) =>
    h(
      "div",
      { className: "lhead" },
      h("button", { className: "qchip", onClick: onExit, "aria-label": "Назад" }, phase === "play" ? "✕" : "←"),
      h("div", { style: { flex: 1, fontWeight: 900 } }, g.ico + " " + (title || g.t)),
    );

  if (phase === "intro")
    return h(
      "div",
      { className: "mgwrap" },
      head(),
      h(
        "div",
        { className: "qcard", style: { textAlign: "center" } },
        h("div", { style: { fontSize: 54 } }, g.ico),
        h("div", { className: "qh", style: { margin: "6px 0" } }, g.t),
        h("div", { className: "qsub" }, "Учит: " + g.teaches),
        h("div", { className: "mgrules", dangerouslySetInnerHTML: undefined }, g.how),
        g.rules && g.rules.length
          ? h(
              "ul",
              { className: "mgrules", style: { paddingLeft: 24 } },
              g.rules.map((x, i) => h("li", { key: i }, x)),
            )
          : null,
        h(
          "div",
          { className: "mgfacts" },
          h("span", { className: "qkind" }, "\u{1F3C6} рекорд: " + best),
          g.len ? h("span", { className: "qkind" }, "⏱ " + g.len) : null,
        ),
        h(
          "div",
          { className: "qsub", style: { marginTop: 10, fontSize: 13 } },
          "За раунд: 1 \u{1FA99} за каждые 250 очков, максимум 5. Сегодня ещё можно получить " + coinsLeftToday + ".",
        ),
        h("button", { className: "qb pulse", style: { marginTop: 16 }, onClick: start, "data-testid": "game-start" }, "▶ Начать"),
      ),
    );

  if (phase === "end" && res) {
    const { score, r, summary } = res;
    const rec = r && r.record;
    return h(
      "div",
      { className: "mgwrap", style: { textAlign: "center", paddingTop: 20 } },
      h("div", { className: "qbig" }, rec ? "\u{1F3C6}" : "\u{1F3C1}"),
      h("div", { className: "qh", style: { marginTop: 8 } }, summary.title || (rec ? "Новый рекорд!" : "Партия окончена")),
      h("div", { className: "qsub" }, g.t),
      h(
        "div",
        { className: "qcard", style: { marginTop: 16 } },
        h("div", { className: "big", "data-testid": "game-score" }, score),
        h("div", { className: "qsub" }, "очков"),
        summary.stats && summary.stats.length
          ? h(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(" + Math.min(3, summary.stats.length) + ",1fr)", gap: 8, marginTop: 14 } },
              summary.stats.map((s, i) =>
                h("div", { key: i }, h("div", { className: "big", style: { fontSize: 22 } }, s[1]), h("div", { className: "qsub" }, s[0])),
              ),
            )
          : null,
      ),
      h(
        "div",
        { className: "qcard", style: { marginTop: 10 } },
        rec
          ? h("div", null, "Прошлый рекорд: ", h("b", null, r.prev), " → теперь ", h("b", null, score))
          : h("div", null, "Рекорд: ", h("b", null, best), best - score > 0 ? h("span", { className: "qsub" }, " · не хватило " + (best - score)) : null),
        h(
          "div",
          { style: { marginTop: 6 } },
          r && r.gain > 0
            ? h("span", null, "Получено: ", h("b", { className: "coin" }, "+" + r.gain + " \u{1FA99}"))
            : h("span", { className: "qsub" }, "Монет за раунд: 0"),
          r && r.capped
            ? h("div", { className: "qsub", style: { fontSize: 13 } }, "Дневной лимит монет из игр исчерпан — основной заработок в уроках.")
            : null,
        ),
      ),
      summary.lessons && summary.lessons.length
        ? h(
            "div",
            { className: "qcard", style: { marginTop: 10, textAlign: "left" } },
            h("div", { className: "lbl" }, "Разбор партии"),
            h("ul", { className: "why" }, summary.lessons.map((x, i) => h("li", { key: i }, x))),
          )
        : null,
      h(
        "div",
        { style: { display: "grid", gap: 12, marginTop: 18 } },
        h("button", { className: "qb pulse", onClick: start }, "↻ Ещё раз"),
        h("button", { className: "qb sec", onClick: onExit }, "К играм"),
      ),
    );
  }

  const Comp = g.comp;
  return h("div", { className: "mgwrap" }, head(), h(Comp, { key: run, fx, best, onEnd, run }));
};

Mv += "\n" + EXT.css;
