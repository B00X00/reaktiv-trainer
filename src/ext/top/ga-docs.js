EXT.docTitles.ga = "По резюме: GitHub Actions";
EXT.docs.push({
  c: "gh",
  m: "ga",
  s: "консольный клиент GitHub: запуск workflow, список запусков, секреты",
  syn: "gh workflow run ФАЙЛ | gh run list | gh run view [ID] [--log] | gh secret set ИМЯ --body ЗНАЧЕНИЕ",
  fl: [
    ["workflow run ci.yml", "запустить workflow вручную (нужен workflow_dispatch в on)"],
    ["run list", "последние запуски и их статус"],
    ["run view [ID] --log", "задания и шаги запуска, с --log ещё и вывод шагов"],
    ["secret set ИМЯ --body ЗНАЧЕНИЕ", "задать секрет репозитория"],
    ["secret list", "имена секретов (значения не показываются)"],
  ],
  ex: ["gh run list", "gh secret list"],
  look: "В gh run list смотри первую колонку: ✓ — зелёный запуск, X — упал. Подробности: gh run view.",
});
EXT.docs.push({
  c: "actionlint",
  m: "ga",
  s: "проверяет файлы .github/workflows на ошибки до запуска",
  syn: "actionlint",
  fl: [],
  ex: ["actionlint"],
  look: "Пустой вывод значит, что ошибок нет. Иначе будет файл:строка:колонка и причина.",
});
