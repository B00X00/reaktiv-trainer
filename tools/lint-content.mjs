// Проверка качества и работоспособности содержимого курса.
//   node tools/lint-content.mjs                 — всё
//   node tools/lint-content.mjs --mod=net2,sec  — только указанные модули курса (id) + их инциденты
//   EXT_ONLY="^net2-" node tools/lint-content.mjs --mod=net2   — собрать приложение только с файлами net2-*
// Выход 1, если есть ошибки (✘). Предупреждения (⚠) показываются, но не валят проверку.
process.env.EXPORTS = "za,lc,Fp,sa,hS,co,oo,Ip,ao,hn,Ge,tn,z,jt,$b";
const { loadApp } = await import("./dump.mjs");
const X = loadApp();
const { lc, Fp, sa } = X;

const modArg = process.argv.find((a) => a.startsWith("--mod="));
const only = modArg ? new Set(modArg.slice(6).split(",")) : null;
const strictWarn = process.argv.includes("--strict");

let errors = 0,
  warns = 0;
const E = (m) => (errors++, console.log("✘ " + m));
const W = (m) => (warns++, console.log("⚠ " + m));

const BAD_OUT = /command not found|undefined|\[object|NaN|TypeError|ReferenceError|is not a function/;
const txt = (s) => (typeof s === "string" ? s.trim() : "");

function fresh(step) {
  const t = lc();
  if (step.setup) step.setup(t);
  t.seen = [];
  t.ran = [];
  return t;
}
function run(t, cmds) {
  const lines = [];
  for (const c of cmds) lines.push(...Fp(t, c));
  return lines;
}
function badOutput(lines) {
  return lines.find((l) => BAD_OUT.test(l.t) || BAD_OUT.test(l.x || ""));
}
const strictlyLongest = (o) => {
  const L = o.map((x) => x.length);
  const max = Math.max(...L);
  return L[0] === max && L.filter((x) => x === max).length === 1;
};

const totals = { lessons: 0, steps: 0, theory: 0, q: 0, c: 0, x: 0, ex: 0 };
const allQ = new Map();

for (const m of X.za) {
  if (only && !only.has(m.id)) continue;
  if (!m.id || !m.t || !m.ico || !m.g || !m.sub) E(`модуль ${m.id}: нужны id, t, ico, g, sub`);
  let modQ = 0,
    modLong = 0;
  for (const l of m.ls || []) {
    totals.lessons++;
    const W_ = `${l.id}`;
    if (!l.id?.startsWith(m.id + "-")) E(`${l.id}: id урока должен начинаться с «${m.id}-»`);
    if (!txt(l.t) || !txt(l.goal)) E(`${W_}: нет t или goal`);
    const kinds = { t: 0, q: 0, c: 0, x: 0 };
    let theoryChars = 0;
    l.steps.forEach((s, i) => {
      totals.steps++;
      const w = `${l.id}[${i}]`;
      kinds[s.k] = (kinds[s.k] || 0) + 1;
      if (s.k === "t") {
        totals.theory++;
        if (!txt(s.h)) E(`${w}: у теории нет заголовка h`);
        if (!Array.isArray(s.p) || !s.p.length) E(`${w}: у теории нет абзацев p`);
        (s.p || []).forEach((p) => {
          theoryChars += p.length;
          if (p.length < 30) W(`${w}: слишком короткий абзац «${p}»`);
          if (BAD_OUT.test(p)) E(`${w}: подозрительный текст в абзаце: ${p.slice(0, 60)}`);
        });
        (s.ex || []).forEach((ex, j) => {
          totals.ex++;
          if (!txt(ex.look)) E(`${w}.ex[${j}]: нет look («на что смотреть») — обязателен`);
          if (!Array.isArray(ex.c) || !ex.c.length) return E(`${w}.ex[${j}]: нет команд c`);
          try {
            const t = lc();
            ex.setup && ex.setup(t);
            const lines = run(t, ex.c);
            const bad = badOutput(lines);
            if (bad) E(`${w}.ex[${j}]: в выводе «${bad.t}» (${ex.c.join(" ; ")})`);
            if (!lines.length) W(`${w}.ex[${j}]: пример ничего не вывел`);
          } catch (e) {
            E(`${w}.ex[${j}]: исключение ${e.message}`);
          }
        });
      } else if (s.k === "q") {
        totals.q++;
        if (!txt(s.q)) E(`${w}: пустой вопрос`);
        if (!s.o || s.o.length !== 4) return E(`${w}: должно быть 4 варианта ответа`);
        if (new Set(s.o).size !== 4 || s.o.some((x) => !txt(x))) E(`${w}: варианты пустые или повторяются`);
        if (!txt(s.h) || s.h.length < 15) E(`${w}: нужна подсказка h (≥15 символов)`);
        if (!txt(s.e) || s.e.length < 30) E(`${w}: нужно пояснение e (≥30 символов, почему верно и чем плохи остальные)`);
        const maxWrong = Math.max(...s.o.slice(1).map((x) => x.length));
        if (s.o[0].length > maxWrong * 1.6 && s.o[0].length > 40) E(`${w}: верный ответ заметно длиннее остальных — выровняй длину`);
        modQ++;
        if (strictlyLongest(s.o)) modLong++;
        if (allQ.has(s.q)) W(`${w}: вопрос повторяет ${allQ.get(s.q)}`);
        allQ.set(s.q, w);
        if (s.sc) {
          try {
            const lines = run(Object.assign(lc(), {}), []);
          } catch {}
        }
      } else if (s.k === "c") {
        totals.c++;
        if (!txt(s.q) || !Array.isArray(s.a) || !s.a.length) return E(`${w}: у ввода команды нужны q и a[]`);
        if (!txt(s.e)) E(`${w}: нет пояснения e`);
        s.a.forEach((a) => {
          if (!sa(a, s.a)) E(`${w}: ответ «${a}» не принимается`);
        });
        const lines = run(lc(), [s.a[0]]);
        const bad = badOutput(lines);
        if (bad) E(`${w}: эталонная команда «${s.a[0]}» даёт «${bad.t}»`);
      } else if (s.k === "x") {
        totals.x++;
        if (!txt(s.goal) || s.goal.length < 25) E(`${w}: goal слишком короткий`);
        if (!Array.isArray(s.sol) || !s.sol.length) return E(`${w}: нет sol`);
        if (!Array.isArray(s.hints) || s.hints.length !== 3) E(`${w}: ровно 3 подсказки (куда смотреть / какая команда / решение)`);
        if (!Array.isArray(s.why) || s.why.length < 2) E(`${w}: why — минимум 2 пункта`);
        try {
          let t = fresh(s);
          if (s.check(t)) E(`${w}: check проходит на пустом терминале`);
          t = fresh(s);
          const lines = run(t, s.sol);
          if (!s.check(t)) E(`${w}: эталонное решение не проходит check\n     sol: ${JSON.stringify(s.sol)}`);
          const bad = badOutput(lines);
          if (bad) E(`${w}: в выводе решения «${bad.t}»`);
          if (s.bad) {
            t = fresh(s);
            run(t, s.bad);
            if (s.check(t)) E(`${w}: «плохое» решение проходит check: ${JSON.stringify(s.bad)}`);
          } else W(`${w}: нет bad (типичной неверной попытки)`);
        } catch (e) {
          E(`${w}: исключение ${e.stack.split("\n").slice(0, 2).join(" | ")}`);
        }
      } else E(`${w}: неизвестный тип шага ${s.k}`);
    });
    if (l.steps.length < 7) W(`${W_}: всего ${l.steps.length} шагов — маловато (цель 8–12)`);
    if ((kinds.t || 0) < 2) W(`${W_}: теории меньше двух шагов`);
    if ((kinds.q || 0) < 3) W(`${W_}: вопросов меньше трёх`);
    if (!(kinds.x || 0)) W(`${W_}: нет задачи в терминале`);
    if (!(kinds.c || 0)) W(`${W_}: нет ввода команды`);
    if (theoryChars < 500) W(`${W_}: теории всего ${theoryChars} знаков — объясни подробнее (цель ≥ 800)`);
  }
  if (modQ >= 6) {
    const pct = Math.round((100 * modLong) / modQ);
    if (pct > 40) E(`модуль ${m.id}: верный ответ — самый длинный в ${pct}% вопросов (допустимо ≤ 40%)`);
    else console.log(`  ${m.id}: вопросов ${modQ}, верный самый длинный в ${pct}%`);
  }
  // инциденты модуля
  for (const id of m.inc || []) {
    const inc = X.co[id];
    if (!inc) {
      E(`инцидент ${id} из модуля ${m.id} не найден`);
      continue;
    }
    lintIncident(inc);
  }
}

const seenInc = new Set();
function lintIncident(inc) {
  if (seenInc.has(inc.id)) return;
  seenInc.add(inc.id);
  const w = `инцидент ${inc.id}`;
  if (!txt(inc.t) || !Array.isArray(inc.ticket) || !inc.ticket.length) E(`${w}: нужны t и ticket[]`);
  if (inc.lvl === "guided" && (!Array.isArray(inc.plan) || inc.plan.length < 3)) E(`${w}: у guided нужен plan (≥3 пункта)`);
  if (!Array.isArray(inc.hints) || inc.hints.length !== 3) E(`${w}: 3 подсказки`);
  if (!txt(inc.cause) || !Array.isArray(inc.pro) || inc.pro.length < 2) E(`${w}: нужны cause и pro (≥2)`);
  try {
    const mk = () => {
      const t = lc();
      inc.setup(t);
      t.seen = [];
      t.ran = [];
      return t;
    };
    let t = mk();
    if (inc.check(t)) E(`${w}: check проходит до начала работы`);
    t = mk();
    const lines = run(t, inc.sol);
    if (!inc.check(t)) E(`${w}: эталонное решение не проходит check\n     sol: ${JSON.stringify(inc.sol)}`);
    const bad = badOutput(lines);
    if (bad) E(`${w}: в выводе решения «${bad.t}»`);
    for (const b of inc.bad || []) {
      t = mk();
      run(t, [b]);
      if (inc.check(t)) E(`${w}: «плохое» решение проходит: ${b}`);
    }
  } catch (e) {
    E(`${w}: исключение ${e.stack.split("\n").slice(0, 2).join(" | ")}`);
  }
}
if (!only) for (const inc of X.hS) lintIncident(inc);
else for (const inc of X.hS) if ([...only].some((o) => inc.id.startsWith(o + ":") || inc.mod === o)) lintIncident(inc);

// Учебник
for (const d of X.Ip) {
  if (only && !only.has(d.m)) continue;
  try {
    const t = lc();
    d.setup && d.setup(t);
    const lines = run(t, d.ex);
    const bad = badOutput(lines);
    if (bad) E(`учебник ${d.c}: в примере «${bad.t}»`);
  } catch (e) {
    E(`учебник ${d.c}: исключение ${e.message}`);
  }
  if (d.look.length < 25) W(`учебник ${d.c}: look слишком короткий`);
}
if (!only) {
  const documented = new Set(X.Ip.map((d) => d.c));
  const missing = X.ao.filter((c) => !documented.has(c) && !["apt-get", "netstat", "more", "yum", "man", "explain", "clear", "history", "nano", "vim"].includes(c));
  if (missing.length) W("команды без карточки в учебнике: " + missing.join(", "));
}

console.log(
  `\nуроков: ${totals.lessons}, шагов: ${totals.steps} (теория ${totals.theory}, вопросов ${totals.q}, команд ${totals.c}, задач ${totals.x}, примеров ${totals.ex})`,
);
console.log(`ошибок: ${errors}, предупреждений: ${warns}`);
process.exit(errors || (strictWarn && warns) ? 1 : 0);
