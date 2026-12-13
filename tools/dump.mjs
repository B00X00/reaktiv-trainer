// Загружает src/app.js в песочнице без DOM и выгружает данные курса в JSON для проверок.
// Запуск: node tools/dump.mjs [выходной_файл]
import fs from "node:fs";
import vm from "node:vm";
import { assemble } from "./assemble.mjs";

const EXPORTS = process.env.EXPORTS || "za,jt,$b,Ge,hS,uv,dv,pf,co";

export function loadApp(extra = "") {
  let src = assemble();
  const marker = "\n  sw();\n})();";
  if (!src.includes(marker)) throw new Error("не найден маркер запуска app.js");
  const obj = "{" + EXPORTS.split(",").map((n) => `get ${JSON.stringify(n)}(){return ${n}}`).join(",") + "}";
  src = src.replace(marker, `\n  Fv();\n  globalThis.__X = ${obj};\n  ${extra}\n})();`);
  const store = {};
  const noop = () => {};
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === "style" ? {} : k === "classList" ? { add: noop, remove: noop } : noop), set: () => true, apply: () => el() });
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Math,
    Date,
    JSON,
    TextEncoder,
    TextDecoder,
    URL,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { userAgent: "node", language: "ru" },
    document: { getElementById: () => el(), createElement: el, body: el(), head: el(), documentElement: el(), addEventListener: noop, createTextNode: el },
    addEventListener: noop,
    removeEventListener: noop,
    matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
    requestAnimationFrame: noop,
    cancelAnimationFrame: noop,
    AudioContext: undefined,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: "app.js" });
  return sandbox.__X;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("dump.mjs")) {
  const X = loadApp();
  const out = process.argv[2] || "dump.json";
  const replacer = (k, v) => (typeof v === "function" ? "[fn] " + v.toString() : v);
  const data = {};
  for (const k of EXPORTS.split(",")) data[k] = X[k];
  fs.writeFileSync(out, JSON.stringify(data, replacer, 1));
  console.log("ok", out, (fs.statSync(out).size / 1024).toFixed(0) + " KB");
}
