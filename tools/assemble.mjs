// Собирает исходник приложения: src/app.js + расширения из src/ext/<хук>/*.js.
// Каждый файл расширения оборачивается в блок { ... }, чтобы const/let не пересекались.
// Для разработки: переменная окружения EXT_ONLY="regex" оставляет только файлы, имя которых подходит под regex
// (файлы api/glue с префиксами 00- 90- 99- подключаются всегда). Так чужие недоделанные файлы не мешают.
import fs from "node:fs";
import path from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
export const HOOKS = ["top", "sim", "docs", "course", "economy", "games"];

export function assemble() {
  let src = fs.readFileSync(path.join(ROOT, "src/app.js"), "utf8");
  const only = process.env.EXT_ONLY ? new RegExp(process.env.EXT_ONLY) : null;
  // EXT_DEV=1 — тестовая сборка: ?dev=all в адресе открывает все игры и даёт монеты (в продакшн-сборке выключено)
  src = src.replace("var EXT = {", () => `var EXT = { dev: ${process.env.EXT_DEV ? "true" : "false"},`);
  for (const hook of HOOKS) {
    const marker = `/*@@EXT:${hook}@@*/`;
    if (src.split(marker).length !== 2) throw new Error(`маркер ${marker} должен встречаться ровно один раз`);
    const dir = path.join(ROOT, "src/ext", hook);
    let code = "";
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".js")).sort()) {
        const infra = /^(00|90|99)-/.test(f);
        if (only && !infra && !only.test(f)) continue;
        code += `\n/* ext/${hook}/${f} */\n{\n${fs.readFileSync(path.join(dir, f), "utf8")}\n}\n`;
      }
    }
    src = src.replace(marker, () => code);
  }
  return src;
}
