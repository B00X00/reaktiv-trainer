// «Вернись к уроку» и очередь «Повторить».
// Показывает спокойный блок со ссылкой на объяснение, когда ответ неверный или открыта 3-я подсказка,
// хранит слабые места в состоянии курса (cs.weak, едет вместе с кодом переноса RKT1) и возвращает их позже.
// Карта «задание → где объясняли» собирается генератором tools/gen-rv-map.mjs (src/ext/top/rv-map.js).
{
  const rv = (EXT.rv = {});
  const MAP = () => EXT.rvMap || { step: {}, quest: {}, hide: [], hard: {} };
  const ui = () => EXT.ui;
  const hh = (...a) => EXT.ui.h(...a);

  rv.ret = null; // куда вернуть ученика, пока он читает урок по ссылке
  rv.start = null; // какой шаг открыть при входе в урок
  rv.snap = null; // снимок экрана «Повторения» для возврата
  rv.hardState = null;
  rv.hardId = "";
  rv.weakKey = "";
  rv.autostart = "";
  rv.cs = null; // состояние курса, пока открыто «Повторение»
  rv.nav = null; // ставит главный компонент
  rv.goBack = null;

  // ---------- шаги, цели, доступность ----------
  const hideSet = () => (rv._hs = rv._hs || new Set(MAP().hide));
  rv.hideInit = () => {
    for (const id of hideSet()) {
      delete Ma[id];
      for (const k of Object.keys(Cn)) Cn[k] = Cn[k].filter((x) => x !== id);
    }
  };
  rv.qGate = (id) => {
    const v = MAP().quest[id];
    return v ? v.split("|")[1] || "" : "";
  };
  // вопрос «Повторения» доступен, если он есть и урок, где тема объяснена, пройден
  rv.qOk = (id) => {
    if (hideSet().has(id)) return false;
    const g = rv.qGate(id);
    return !g || !rv.cs || !!(rv.cs.done && rv.cs.done[g]);
  };
  rv.mk = (str, cur) => {
    if (!str) return null;
    const p = str.split(":");
    const lid = p[0];
    let idx = +p[1];
    const e = La[lid];
    if (!e) return null;
    const steps = e.l.steps;
    if (!steps[idx] || steps[idx].k !== "t") {
      idx = steps.findIndex((s) => s.k === "t");
      if (idx < 0) return null;
    }
    return { lid, idx, key: lid + ":" + idx, head: steps[idx].h || "", title: e.l.t, num: zc(lid), same: lid === cur };
  };
  rv.stepTarget = (key, cur) => rv.mk(MAP().step[key], cur);
  rv.questTarget = (id) => rv.mk((MAP().quest[id] || "").split("|")[0], "");
  rv.hardTarget = (sc, st) => {
    if (!sc || !st) return null;
    const hm = MAP().hard || {};
    if (["off", "user", "pass"].includes(st.loc)) return rv.mk(hm._vpn, "");
    const n = sc.hints.find((a) => !st.f[a[0]]);
    const s = n && !["status", "trace", "retried", "verified"].includes(n[0]);
    let to = "";
    if (s && st.loc === "pc" && !st.vpn) to = hm._vpn;
    else if (s && st.loc === "pc") to = hm._bastion;
    else if (s && st.loc === "bastion") to = hm._host;
    else if (n && (n[0] === "status" || n[0] === "trace") && st.loc === "pc" && !st.vpn) to = hm._vpn;
    else if (n) to = (hm[sc.id] || {})[n[0]] || "";
    return rv.mk(to, "");
  };

  // ---------- очередь «Повторить» ----------
  rv.mark = (cs, key, kind) => {
    const w = cs.weak || {};
    const e = w[key];
    return { ...cs, weak: { ...w, [key]: { k: kind, at: e && e.at ? e.at : Date.now(), n: (e ? e.n : 0) + 1 } } };
  };
  rv.clear = (cs, key) => {
    const w = cs.weak || {};
    if (!w[key]) return cs;
    const nw = { ...w };
    delete nw[key];
    return { ...cs, weak: nw };
  };
  rv.valid = (key, e, cs) => {
    if (e.k === "q") return !!Ma[key.slice(2)] && rv.qOk(key.slice(2));
    if (e.k === "h") return Ge.some((x) => x.id === key.slice(2));
    const p = key.split(":");
    const st = La[p[0]] && La[p[0]].l.steps[+p[1]];
    return !!st && st.k !== "t";
  };
  rv.list = (cs, kind) => {
    const w = (cs && cs.weak) || {};
    const prev = rv.cs;
    if (cs) rv.cs = cs;
    const r = Object.keys(w)
      .filter((k) => w[k].k === kind && rv.valid(k, w[k], null))
      .sort((a, b) => w[a].at - w[b].at);
    rv.cs = prev || cs;
    return r;
  };
  rv.count = (cs) => rv.list(cs, "s").length + rv.list(cs, "q").length + rv.list(cs, "h").length;
  // после ответа в уроке: верно с первой попытки или без 3-й подсказки, значит убираем из очереди
  rv.afterAnswer = (cs, key, ok) => (ok ? rv.clear(cs, key) : rv.mark(cs, key, "s"));
  rv.qMark = (props, id) => props.rvSet && props.rvSet((cs) => rv.mark(cs, "q:" + id, "q"));
  rv.qClear = (props, id) => props.rvSet && props.rvSet((cs) => rv.clear(cs, "q:" + id));
  rv.hMark = (props, id) => props.rvSet && props.rvSet((cs) => rv.mark(cs, "h:" + id, "h"));
  rv.hClear = (props, id) => props.rvSet && props.rvSet((cs) => rv.clear(cs, "h:" + id));
  rv.qWeakIds = () => (rv.cs ? rv.list(rv.cs, "q") : []).map((k) => (k.startsWith("q:") ? k.slice(2) : k));

  // ---------- переходы ----------
  rv.open = (tg, ret) => {
    rv.ret = ret ? { ...ret, to: tg.lid } : null;
    rv.start = { lid: tg.lid, key: tg.key };
    rv.nav && rv.nav(tg.lid);
  };
  rv.back = () => {
    const r = rv.ret;
    rv.ret = null;
    r && rv.goBack && rv.goBack(r);
  };
  rv.initStep = (steps, lid) => {
    const st = rv.start;
    if (st && st.lid === lid) {
      rv.start = null;
      const p = steps.findIndex((x) => x.key === st.key);
      return p >= 0 ? p : 0;
    }
    return 0;
  };
  rv.takeSnap = () => {
    const s = rv.snap;
    rv.snap = null;
    return s;
  };
  rv.takeHard = (id) => {
    if (rv.hardState && rv.hardId === id) {
      const s = rv.hardState;
      rv.hardState = null;
      return s;
    }
    return null;
  };

  // ---------- компоненты ----------
  rv.RvBlock = ({ tg, why, onOpen }) => {
    const note =
      why === "idk"
        ? "Задание добавлено в «Повторить» и вернётся позже, пока не получится самому с первой попытки."
        : why === "hint3"
        ? "Все три подсказки использованы. Задание добавлено в «Повторить» и вернётся позже, пока не получится без третьей подсказки."
        : "Задание добавлено в «Повторить» и вернётся позже, пока не получится с первой попытки.";
    return hh(
      "div",
      { className: "rvb", "data-testid": "rv-block" },
      hh(
        "div",
        { className: "rt" },
        (why === "idk" ? "Не знаешь, как решать? " : "Не получилось? ") + (tg.same ? "Перечитай объяснение в этом уроке: «" + tg.head + "»" : "Вернись к уроку: «" + tg.title + "»"),
      ),
      tg.same ? null : hh("div", { className: "rs" }, tg.num + (tg.head ? " · тема: " + tg.head : "")),
      hh(
        "button",
        { className: "qb sm", "data-testid": "rv-open", onClick: onOpen },
        tg.same ? "Открыть объяснение" : "Открыть урок",
      ),
      hh("div", { className: "rn" }, note),
    );
  };
  rv.qBlock = (props, id, s, o) => {
    const tg = rv.questTarget(id);
    return tg
      ? hh(rv.RvBlock, { tg, why: o && o.idk ? "idk" : "wrong", onOpen: () => props.rvOpen(tg, { kind: "quest", label: "Повторение", snap: { s, o } }) })
      : null;
  };
  rv.hBlock = (R, sc, st) => {
    if (!R || (st.hints < 3 && !st.helped) || st.done) return null;
    const tg = rv.hardTarget(sc, st);
    return tg ? hh(rv.RvBlock, { tg, why: st.helped ? "idk" : "hint3", onOpen: () => R.open(tg, st) }) : null;
  };
  rv.RvBack = ({ label, onBack }) =>
    hh(
      "div",
      { className: "rvback", "data-testid": "rv-back" },
      hh("div", { className: "t" }, label),
      hh("button", { className: "qb sm", "data-testid": "rv-back-btn", onClick: onBack }, "Вернуться к заданию"),
    );
  rv.MapCard = ({ cs, onOpen }) => {
    const n = rv.count(cs);
    if (!n) return null;
    return hh(
      "button",
      { className: "rvcard", "data-testid": "rv-card", onClick: onOpen },
      hh("span", { className: "ico" }, "\u{1F501}"),
      hh(
        "span",
        { style: { flex: 1 } },
        hh("b", null, "Повторить: " + n),
        hh("br", null),
        hh("span", { className: "qsub" }, "Задания, где не получилось. Они вернутся, пока не выйдут верно"),
      ),
      hh("span", { style: { fontWeight: 900, color: "var(--acc)" } }, "▶"),
    );
  };
  rv.WeakCard = ({ cs, onOpen }) => {
    const n = rv.count(cs);
    if (!n) return null;
    return hh(
      "button",
      { className: "qcard rvcard", "data-testid": "rv-qcard", onClick: onOpen },
      hh("span", { className: "ico" }, "\u{1F501}"),
      hh(
        "span",
        { style: { flex: 1 } },
        hh("b", null, "Слабые места: " + n),
        hh("br", null),
        hh("span", { className: "qsub" }, "Открыть список «Повторить»"),
      ),
      hh("span", { style: { fontWeight: 900, color: "var(--acc)" } }, "▶"),
    );
  };

  rv.WeakRun = ({ cs, setCs, fx, onExit, onQuest, onHard }) => {
    const { useState } = ui();
    const [items] = useState(() => rv.list(cs, "s"));
    const [i, setI] = useState(() => {
      const k = rv.weakKey;
      rv.weakKey = "";
      const p = k ? items.indexOf(k) : 0;
      return p > 0 ? p : 0;
    });
    const [res, setRes] = useState(null);
    const qn = rv.list(cs, "q").length;
    const hn = rv.list(cs, "h").length;
    const key = items[i];
    const head = hh(
      "div",
      { className: "lhead" },
      hh("button", { className: "qchip", onClick: onExit, "aria-label": "Выйти" }, "✕"),
      hh("div", { style: { flex: 1, fontWeight: 900 } }, "\u{1F501} Повторить"),
      key ? hh("span", { className: "qchip", style: { cursor: "default" } }, i + 1 + " из " + items.length) : null,
    );
    if (!key) {
      const total = rv.count(cs);
      return hh(
        "div",
        { "data-testid": "rv-weak" },
        head,
        hh(
          "div",
          { className: "qcard", style: { marginTop: 10 } },
          hh("div", { className: "sth" }, total ? "Шаги уроков повторены" : "Список пуст"),
          hh(
            "div",
            { className: "qq" },
            total
              ? "Осталось в других разделах: вопросов «Повторения» " + qn + ", смен сложного режима " + hn + "."
              : "Если в уроке ответить неверно или открыть третью подсказку, задание появится здесь и вернётся позже.",
          ),
        ),
        qn ? hh("button", { className: "qb", style: { marginTop: 12 }, onClick: onQuest }, "Повторить вопросы (" + qn + ")") : null,
        hn ? hh("button", { className: "qb sec", style: { marginTop: 12 }, onClick: onHard }, "Открыть сложный режим (" + hn + ")") : null,
        hh("button", { className: "qb sec", style: { marginTop: 12 }, onClick: onExit }, "К карте курса"),
      );
    }
    const p = key.split(":");
    const lid = p[0];
    const L = La[lid];
    const s = L.l.steps[+p[1]];
    const tg = rv.stepTarget(key, "");
    const finish = (v) => {
      const ok = s.k === "x" ? v < 3 : !!v;
      setRes(ok ? "ok" : "no");
      setCs((c) => {
        const b = Gv(c, key, ok);
        return ok ? rv.clear(b, key) : rv.mark(b, key, "s");
      });
    };
    const ctx = {
      key,
      target: tg,
      mark: () => setCs((c) => rv.mark(c, key, "s")),
      open: (t) => {
        rv.weakKey = key;
        rv.open(t, { kind: "weak", label: "Повторить" });
      },
    };
    const next = () => {
      setRes(null);
      setI(i + 1);
      try {
        window.scrollTo(0, 0);
      } catch (e) {}
    };
    return hh(
      "div",
      { "data-testid": "rv-weak" },
      head,
      hh("div", { className: "lmeta" }, zc(lid) + " · " + L.l.t),
      hh(
        "div",
        { className: "stepin", key: i },
        s.k === "q"
          ? hh(KS, { s, seed: i * 31 + 7, onDone: finish, fx, rv: ctx })
          : s.k === "c"
            ? hh(PS, { s, onDone: finish, fx, rv: ctx })
            : hh(JS, { s, onDone: finish, fx, review: true, rv: ctx }),
      ),
      res
        ? hh(
            "div",
            { className: "rvb ok", "data-testid": "rv-res" },
            res === "ok" ? "Получилось. Задание убрано из «Повторить»." : "Пока не вышло. Задание вернётся позже.",
          )
        : null,
      hh("div", { style: { height: 90 } }),
      res
        ? hh(
            "div",
            { className: "lfoot" },
            hh("div", null, hh("button", { className: "qb pulse", onClick: next, "data-testid": "rv-next" }, i + 1 < items.length ? "Дальше" : "Готово")),
          )
        : null,
    );
  };


  // ---------- «Не знаю, как решать»: разбор с показом ----------
  const BT = String.fromCharCode(96);
  const hasRu = (s) => /[а-яё]/i.test(s);
  const cmdOk = (c) => {
    try {
      return !hasRu(c) && !/[<>]/.test(c.replace(/\s[>]{1,2}\s/g, " ")) && !!hn[Ba(c)];
    } catch (e) {
      return false;
    }
  };
  const noisy = (ls) => ls.some((l) => /command not found|команда не найдена|не найден[а-я]* команд/i.test(l.t || ""));
  const demoOf = (cmds, setup) => {
    try {
      const ok = cmds.filter(cmdOk);
      if (!ok.length) return null;
      const l = oc(oo(ok, setup));
      return l.length > ok.length && !noisy(l) ? l : null;
    } catch (e) {
      return null;
    }
  };
  const spansOf = (txt) => {
    const out = [];
    const re = new RegExp(BT + "([^" + BT + "]+)" + BT, "g");
    let m;
    while ((m = re.exec(txt || ""))) out.push(m[1]);
    return out;
  };
  // команды из строки подсказки сложного режима: «Проверь: df -h», «A и B», «A, потом ...»
  const cmdsFromHint = (txt) => {
    const i = txt.indexOf(": ");
    const tail = i >= 0 ? txt.slice(i + 2) : txt;
    const out = [];
    for (const seg of tail.split(/\s+и\s+|,\s+/)) {
      const c = seg.trim().replace(/[.;]$/, "");
      if (c && cmdOk(c) && !out.includes(c)) out.push(c);
    }
    return out;
  };
  const asList = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

  rv.helpStep = (s) => {
    const I = EXT.ui.Inline;
    if (s.k === "q") {
      const ans = s.o[0];
      const cs = spansOf(ans).concat(cmdOk(ans) ? [ans] : []).filter(cmdOk).slice(0, 2);
      return {
        ans: hh(I, { s: ans }),
        cmds: cs,
        why: asList(s.e),
        demo: s.sc ? oc(oo(s.sc.c, s.sc.setup)) : cs[0] ? demoOf([cs[0]]) : null,
      };
    }
    if (s.k === "c") {
      return { ans: hh("code", { className: "qcode" }, s.a[0]), cmds: [s.a[0]], why: asList(s.e), demo: demoOf([s.a[0]], s.setup) };
    }
    return {
      ans: hh("span", null, s.sol.map((c, i) => hh("code", { className: "qcode", key: i, style: { marginRight: 8 } }, c))),
      cmds: s.sol.slice(0, 3),
      why: asList(s.why),
      demo: demoOf(s.sol, s.setup),
    };
  };
  rv.helpQuest = (x) => {
    let cs = (x.cmds || []).filter(cmdOk);
    if (!cs.length && x.opt) cs = spansOf(x.opt).concat(cmdOk(x.opt) ? [x.opt] : []).filter(cmdOk);
    cs = cs.slice(0, 2);
    return {
    ans: x.ws,
    cmds: cs,
    why: asList(x.re),
    walk: x.walk || null,
    demo: cs.length ? demoOf(cs.slice(0, 1)) : null,
    };
  };
  rv.helpHard = (sc) => {
    const needSrv = sc.hints.some((a) => !["status", "trace", "retried", "verified"].includes(a[0]));
    const walk = [
      "Включи ноутбук: напиши «включи пк», потом логин sasha и любой пароль.",
      "Подними VPN, без него серверы заказчика не видны: wg-quick up reaktiv",
    ];
    if (needSrv) {
      walk.push("Зайди на сервер-проходную: ssh bastion");
      walk.push("С bastion зайди на сервер из тикета: ssh " + sc.host);
    }
    sc.hints.forEach((a) => walk.push(a[1]));
    const cmds = [];
    walk.forEach((w) => cmdsFromHint(w).forEach((c) => cmds.includes(c) || cmds.push(c)));
    return { ans: null, cmds: cmds.slice(0, 6), why: asList(sc.debrief), walk, whyTitle: "Что было причиной и как закрепить" };
  };

  rv.IdkBtn = ({ onClick }) =>
    hh("button", { className: "qb sec sm rvidk", "data-testid": "rv-idk", onClick }, "\u{1F914} Не знаю, как решать");

  rv.Help = ({ s, d }) => {
    const { useState } = ui();
    const [open, setOpen] = useState(true);
    const I = EXT.ui.Inline;
    const data = d || rv.helpStep(s);
    const kids = [];
    const sec = (t) => hh("div", { className: "lbl", key: "l" + t }, t);
    if (data.ans) kids.push(sec("Правильный ответ"), hh("div", { className: "rva", key: "ans" }, data.ans));
    if (data.walk && data.walk.length)
      kids.push(
        sec("Пошагово"),
        hh("ol", { className: "why", key: "walk" }, data.walk.map((w, i) => hh("li", { key: i }, hh(I, { s: w })))),
      );
    if (data.cmds && data.cmds.length)
      kids.push(sec("Разбор по частям"), ...data.cmds.map((c, i) => hh(Xv, { c, open: true, key: "x" + i })));
    if (data.why && data.why.length)
      kids.push(
        sec(data.whyTitle || "Почему так"),
        hh("ul", { className: "why", key: "why" }, data.why.map((w, i) => hh("li", { key: i }, hh(I, { s: String(w) })))),
      );
    if (data.demo && data.demo.length)
      kids.push(sec("Как это выглядит"), hh(EXT.ui.TermView, { lines: data.demo, title: "sasha@web01", key: "demo" }));
    return hh(
      "div",
      { className: "rvh", "data-testid": "rv-help" },
      hh(
        "div",
        { className: "rvh-h" },
        hh("b", null, "\u{1F4D6} Разбор: как это решать"),
        hh("button", { className: "qchip", "data-testid": "rv-help-toggle", onClick: () => setOpen(!open) }, open ? "Скрыть" : "Показать"),
      ),
      open ? hh("div", { className: "rvh-b" }, ...kids) : null,
      open ? hh("div", { className: "rn" }, "Теперь введи ответ сам. Задание добавлено в «Повторить» и вернётся позже.") : null,
    );
  };

  rv.css = [
    ".rvb{margin-top:12px;padding:12px 14px;border-radius:14px;background:var(--card2);border-left:4px solid var(--acc);animation:qfade .3s}",
    ".rvb.ok{border-left-color:var(--okD)}",
    ".rvb .rt{font-weight:800;font-size:16px;line-height:1.35;overflow-wrap:anywhere}",
    ".rvb .rs{font-size:14px;color:var(--tx2);margin-top:3px}",
    ".rvb .rn{font-size:13px;color:var(--tx2);margin-top:8px;line-height:1.4}",
    ".rvb .qb{width:auto;margin-top:10px}",
    ".rvidk{margin-top:10px;width:auto}",
    ".rvh{margin-top:12px;padding:12px 14px;border-radius:14px;background:var(--card);box-shadow:0 1px 0 var(--ln),0 6px 18px var(--sh);animation:qfade .3s}",
    ".rvh-h{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".rvh-b{max-height:60vh;overflow-y:auto;padding-right:2px}",
    ".rvh .rva{font-size:16px;font-weight:700;overflow-wrap:anywhere;margin-bottom:4px}",
    ".rvh .rn{font-size:13px;color:var(--tx2);margin-top:8px;line-height:1.4}",
    ".rvback{position:sticky;top:6px;z-index:6;display:flex;gap:10px;align-items:center;padding:10px 12px;margin-bottom:12px;border-radius:14px;background:var(--card);box-shadow:0 1px 0 var(--ln),0 6px 18px var(--sh);border-left:4px solid var(--okD)}",
    ".rvback .t{flex:1;min-width:0;font-size:14px;color:var(--tx2);font-weight:700}",
    ".rvback .qb{width:auto;white-space:nowrap;margin:0}",
    ".rvcard{display:flex;align-items:center;gap:12px;width:100%;border:0;text-align:left;cursor:pointer;color:var(--tx);font-size:16px;margin-top:14px;padding:12px 14px;border-radius:16px;background:var(--card);box-shadow:0 1px 0 var(--ln),0 6px 18px var(--sh);font-family:inherit}",
    ".rvcard .ico{font-size:26px}",
    ".qtabs button{position:relative}",
    ".rvbadge{position:absolute;top:0;left:calc(50% + 6px);min-width:18px;height:18px;border-radius:9px;background:var(--acc);color:var(--onacc);font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;padding:0 5px;line-height:1}",
  ].join("\n");
// ---------- интервальное повторение: сначала слабые места (всё в браузере, без сервера) ----------
  // Вопрос квеста: srs[id] = { b: коробка 0..5, d: когда вернуть, w: ошибок, r: верных, s: когда видели,
  //   c: верных подряд без подсказки, h: с подсказкой, k: «Не знаю» }.
  const now = () => Date.now();
  rv.lapses = (r) => (r ? (r.w || 0) * 2 + (r.h || 0) + (r.k || 0) : 0);
  rv.mastered = (r) => !!r && (r.b || 0) >= 4 && (r.c || 0) >= 3;
  rv.struggled = (r) => !!r && rv.lapses(r) > 0 && !rv.mastered(r);
  const prio = (srs) => (a, b) => {
    const x = srs[a] || {},
      y = srs[b] || {};
    return (x.b || 0) - (y.b || 0) || rv.lapses(y) - rv.lapses(x) || (x.s || x.d || 0) - (y.s || y.d || 0);
  };
  // ошибки, подсказки и «Не знаю», которым пора вернуться
  rv.due = (e, t0) => {
    const T = t0 || now(),
      srs = (e && e.srs) || {};
    return Object.keys(srs)
      .filter((id) => Ma[id] && rv.qOk(id) && rv.struggled(srs[id]) && srs[id].d <= T)
      .sort(prio(srs));
  };
  // сессия «Повторения»: слабые места, потом то, чему пора, потом новое по текущей теме
  rv.pick = (e, B, topic) => {
    const T = now(),
      srs = (e && e.srs) || {},
      out = [];
    const add = (id) => {
      if (out.length < B && !out.includes(id) && Ma[id] && rv.qOk(id) && !rv.mastered(srs[id])) out.push(id);
    };
    rv.qWeakIds().slice().reverse().forEach(add);
    rv.due(e, T).forEach(add);
    Object.keys(srs)
      .filter((id) => srs[id].d <= T)
      .sort(prio(srs))
      .forEach(add);
    (topic || []).filter((id) => !srs[id]).forEach(add);
    Object.keys(srs)
      .filter((id) => rv.struggled(srs[id]))
      .sort((a, b) => srs[a].d - srs[b].d)
      .forEach(add);
    return out;
  };
  // запись после верного ответа в квесте: ошибка или «Не знаю» вернут вопрос через 10 минут,
  // подсказка через день, чистый ответ отодвигает его всё дальше (до 16 дней)
  rv.srsOk = (ce, Qa, I, o, O1) => {
    const base = { ...ce, r: (ce.r || 0) + 1, s: I };
    if (o.idk || o.att > 0) return { ...base, b: 0, d: I + O1[0], w: Math.max(ce.w || 0, o.idk ? 0 : 1), k: (ce.k || 0) + (o.idk ? 1 : 0), c: 0 };
    if (o.hint) return { ...base, b: Qa, d: I + O1[1], h: (ce.h || 0) + 1, c: 0 };
    return { ...base, b: Qa, d: I + O1[Qa], c: (ce.c || 0) + 1 };
  };
  // повторы внутри урока: сначала шаги из очереди «Повторить» и шаги с ошибками, которым пора;
  // случайные прошлые шаги только если слабых нет (или чтобы добрать до двух)
  rv.lessonPick = (t, l, rnd) => {
    const pool = vS(t.done, t.srs || {}, t.rvh || [], l.id).pool;
    const w = t.weak || {},
      srs = t.srs || {},
      T = now();
    const isW = (p) => !!(w[p.key] && w[p.key].k === "s");
    const due = (p) => {
      const r = srs[p.key];
      return !!r && r.w > 0 && r.b < 3 && r.d <= T;
    };
    const weak = pool
      .filter((p) => isW(p) || due(p))
      .sort((a, b) => {
        const d = (isW(b) ? 1 : 0) - (isW(a) ? 1 : 0);
        if (d) return d;
        const x = srs[a.key] || {},
          y = srs[b.key] || {};
        return (x.b || 0) - (y.b || 0) || (y.w || 0) - (x.w || 0) || (x.s || 0) - (y.s || 0);
      });
    rv.lastLessonWeak = weak.map((p) => p.key);
    if (!weak.length) return rnd(2);
    const pick = [];
    for (const p of weak) {
      if (pick.length >= 2) break;
      if (p.x && pick.some((q) => q.x)) continue;
      pick.push(p);
    }
    if (pick.length < 2)
      for (const p of rnd(3)) if (pick.length < 2 && !pick.some((q) => q.key === p.key) && !(p.x && pick.some((q) => q.x))) pick.push(p);
    return pick;
  };
  // спокойная плашка «слабые темы» на экране «Повторения»
  rv.TopicWeak = ({ e }) => {
    const srs = (e && e.srs) || {};
    const wk = new Set(rv.qWeakIds());
    const rows = [];
    for (const tp of jt) {
      const n = (Cn[tp.id] || []).filter((id) => Ma[id] && rv.qOk(id) && (wk.has(id) || rv.struggled(srs[id]))).length;
      if (n) rows.push([tp, n]);
    }
    if (!rows.length) return null;
    rows.sort((a, b) => b[1] - a[1]);
    return hh(
      "div",
      { className: "rvtopics", "data-testid": "rv-topics" },
      hh("div", { className: "qsub" }, "Слабые темы. Эти вопросы придут первыми:"),
      hh("div", { className: "rvtl" }, ...rows.slice(0, 4).map(([tp, n]) => hh("span", { key: tp.id, className: "rvt" }, tp.ico + " " + tp.t + " · " + n))),
    );
  };
  rv.css +=
    "\n.rvtopics{margin-top:12px;padding:10px 14px;border-radius:14px;background:var(--card);box-shadow:0 1px 0 var(--ln)}" +
    "\n.rvtl{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}" +
    "\n.rvt{font-size:13px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(127,127,127,.12);color:var(--tx2)}";
  // экзамен модуля: если брал подсказки, задачи экзамена уходят в «Повторить»
  rv.examDone = (cs, id, hints) => {
    const inc = co[id];
    if (!inc || !inc.exam1 || !hints) return cs;
    let r = cs;
    for (const k of inc.src || []) r = rv.mark(r, k, "s") || r;
    return r;
  };
}
