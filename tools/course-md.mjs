// Выгружает курс в читаемый текст. Запуск: node tools/course-md.mjs out.md [moduleId...]
import fs from "node:fs";
import { loadApp } from "./dump.mjs";
const X = loadApp();
const [out, ...only] = process.argv.slice(2);
const L = [];
const f = (x) => (typeof x === "function" ? x.toString().replace(/\s+/g, " ") : x);
for (const m of X.za) {
  if (only.length && !only.includes(m.id)) continue;
  L.push(`\n# ${m.id} · ${m.t} (${m.sub})`);
  for (const l of m.ls || []) {
    L.push(`\n## ${l.id} «${l.t}»\nЦель: ${l.goal}`);
    l.steps.forEach((s, i) => {
      if (s.k === "t") {
        L.push(`\n[${i}] ТЕОРИЯ: ${s.h}`);
        (s.p || []).forEach((p) => L.push("  " + p));
        (s.terms || []).forEach((t) => L.push(`  • ${t[0]} — ${t[1]}`));
        (s.ex || []).forEach((e) => L.push(`  ПРИМЕР: ${e.c.join(" ; ")}  ⇒ ${e.look}`));
        const extra = Object.keys(s).filter((k) => !["k", "h", "p", "terms", "ex"].includes(k));
        if (extra.length) L.push("  (доп. поля: " + extra.join(",") + ")");
      } else if (s.k === "q") {
        L.push(`\n[${i}] ВОПРОС: ${s.q}`);
        s.o.forEach((o, j) => L.push(`  ${j === 0 ? "✔" : "✘"} ${o}`));
        L.push(`  подсказка: ${s.h || "—"}\n  разбор: ${s.e}`);
      } else if (s.k === "x") {
        L.push(`\n[${i}] ЗАДАЧА: ${s.goal}`);
        L.push(`  check: ${f(s.check)}`);
        if (s.setup) L.push(`  setup: ${f(s.setup)}`);
        L.push(`  hints: ${JSON.stringify(s.hints)}`);
        L.push(`  sol: ${JSON.stringify(s.sol)}  bad: ${JSON.stringify(s.bad)}`);
        L.push(`  why: ${JSON.stringify(s.why)}`);
      } else if (s.k === "c") {
        L.push(`\n[${i}] ВВЕДИ КОМАНДУ: ${s.q}  ответы: ${JSON.stringify(s.a)}\n  разбор: ${s.e}`);
      } else L.push(`\n[${i}] ??? ${JSON.stringify(s)}`);
    });
  }
}
fs.writeFileSync(out, L.join("\n"));
console.log("ok", out, (fs.statSync(out).size / 1024).toFixed(0) + " KB");
