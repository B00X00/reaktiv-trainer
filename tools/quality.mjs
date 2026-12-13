// Статистика качества вопросов: длина верного ответа, повторы, пустые подсказки и т.д.
process.env.EXPORTS = "za,jt,$b";
const { loadApp } = await import("./dump.mjs");
const X = loadApp();

function longest(item) {
  const o = item.o;
  const L = o.map((x) => x.length);
  const max = Math.max(...L);
  return L[0] === max && L.filter((x) => x === max).length === 1;
}
function stats(name, items) {
  const n = items.length;
  const lg = items.filter(longest).length;
  const noh = items.filter((i) => !i.h).length;
  console.log(`${name}: вопросов ${n}, верный ответ самый длинный у ${lg} (${Math.round((100 * lg) / n)}%), без подсказки ${noh}`);
}
// курс
const q = [];
for (const m of X.za) for (const l of m.ls || []) for (const s of l.steps) if (s.k === "q") q.push(s);
stats("курс (k:q)", q);
// квест: jt[i].qs = [вопрос, варианты, подсказка, разбор[]]
const mc = [];
for (const t of X.jt) for (const a of t.qs) mc.push({ q: a[0], o: a[1], h: a[2], e: a[3], topic: t.id });
stats("квест (mc)", mc);
console.log("темы квеста:", X.jt.map((t) => `${t.id}:${t.t}(${t.qs.length})`).join(", "));
const kinds = {};
for (const [k, arr] of Object.entries(X.$b)) for (const it of arr) kinds[it.k] = (kinds[it.k] || 0) + 1;
console.log("доп. задания квеста по типам:", kinds, "темы:", Object.keys(X.$b).join(","));
// повторы вопросов
const seen = new Map();
for (const s of [...q.map((x) => x.q), ...mc.map((x) => x.q)]) seen.set(s, (seen.get(s) || 0) + 1);
console.log("дубли формулировок:", [...seen].filter(([, c]) => c > 1).map(([s]) => s));
// длина ответа по порядку в mc (первый всегда верный?)
const firstLenRank = mc.map((x) => x.o.map((s) => s.length).sort((a, b) => b - a).indexOf(x.o[0].length));
console.log("квест: позиция длины верного ответа среди 4 (0=самый длинный):", [0, 1, 2, 3].map((r) => firstLenRank.filter((x) => x === r).length));
const courseRank = q.map((x) => x.o.map((s) => s.length).sort((a, b) => b - a).indexOf(x.o[0].length));
console.log("курс: то же:", [0, 1, 2, 3].map((r) => courseRank.filter((x) => x === r).length));
