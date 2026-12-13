// Печатает план курса: модули, уроки, шаги. Запуск: node tools/outline.mjs
import { loadApp } from "./dump.mjs";
const X = loadApp();
let n = 0;
for (const m of X.za) {
  console.log(`\n## ${m.id} · ${m.t} — ${m.sub}${m.exam ? " [экзамен]" : ""}${m.side ? " [побочный]" : ""}`);
  if (m.ls) {
    for (const l of m.ls) {
      n++;
      const k = {};
      for (const s of l.steps) k[s.k] = (k[s.k] || 0) + 1;
      console.log(`  #${n} ${l.id} «${l.t}» — ${JSON.stringify(k)}\n     цель: ${l.goal}`);
    }
  } else if (m.inc) {
    console.log("  инциденты:", m.inc.join(", "));
  }
}
console.log("\nвсего уроков:", n);
