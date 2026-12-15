EXT.docTitles.pg3 = "По резюме: PostgreSQL глубже";
EXT.docs.push({
  c: "migrate",
  m: "pg3",
  s: "применяет и откатывает миграции схемы базы (golang-migrate)",
  syn: "migrate -path db/migrations -database postgres://... version | up | down N | force N",
  fl: [
    ["version", "текущая версия, (dirty) — прошлая миграция упала"],
    ["up", "применить все новые миграции"],
    ["down N", "откатить N последних миграций по .down.sql"],
    ["force N", "записать версию N без выполнения SQL (после ручной проверки)"],
  ],
  ex: ["ls db/migrations"],
  look: "Если версия dirty, сначала проверь схему в psql, потом force на реально применённую версию.",
});
