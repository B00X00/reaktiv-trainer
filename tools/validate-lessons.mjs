// Проверяет все задачи курса в симуляторе: решение (sol) должно проходить check, ошибочное (bad) — нет,
// пустой терминал не должен проходить. Команды-ответы (k:"c") должны приниматься.
// Запуск: node tools/validate-lessons.mjs
process.env.EXPORTS = "za,lc,Fp,sa,hS,Ge";
const { loadApp } = await import("./dump.mjs");
const X = loadApp();
const { lc, Fp, sa } = X;
let bad = 0;
const fail = (msg) => {
  bad++;
  console.log("✘ " + msg);
};

function fresh(step) {
  const t = lc();
  if (step.setup) step.setup(t);
  t.seen = [];
  t.ran = [];
  return t;
}
function run(t, cmds) {
  for (const c of cmds) Fp(t, c);
}

let tasks = 0,
  ccount = 0;
for (const m of X.za) {
  for (const l of m.ls || []) {
    l.steps.forEach((s, i) => {
      const where = `${l.id}[${i}]`;
      if (s.k === "x") {
        tasks++;
        let t = fresh(s);
        if (s.check(t)) fail(`${where} check проходит на пустом терминале`);
        t = fresh(s);
        run(t, s.sol);
        if (!s.check(t)) fail(`${where} эталонное решение не проходит check\n   sol: ${JSON.stringify(s.sol)}`);
        if (s.bad) {
          t = fresh(s);
          run(t, s.bad);
          if (s.check(t)) fail(`${where} «плохое» решение проходит check\n   bad: ${JSON.stringify(s.bad)}`);
        }
        if (!s.hints || s.hints.length !== 3) fail(`${where} нужно ровно 3 подсказки`);
        if (!s.why || s.why.length < 2) fail(`${where} мало пунктов в why`);
      } else if (s.k === "c") {
        ccount++;
        for (const a of s.a) if (!sa(a, s.a)) fail(`${where} ответ «${a}» не принимается сам собой`);
      } else if (s.k === "q") {
        if (!s.o || s.o.length !== 4) fail(`${where} вариантов должно быть 4, а их ${s.o && s.o.length}`);
        if (new Set(s.o).size !== s.o.length) fail(`${where} повторяются варианты ответа`);
      }
    });
  }
}
console.log(`\nзадач в терминале: ${tasks}, вводов команды: ${ccount}, ошибок: ${bad}`);
process.exit(bad ? 1 : 0);
