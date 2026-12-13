EXT.docTitles.pg2 = "PostgreSQL: запросы и копии";
EXT.docs.push({
  c: "pg_isready",
  m: "pg2",
  s: "проверяет, принимает ли PostgreSQL подключения, и молча отдаёт код выхода",
  syn: "pg_isready [-h хост] [-p порт]",
  fl: [
    ["-h хост", "куда стучаться; без ключа — локальный сокет, db01 — база портала"],
    ["-p порт", "порт сервера, по умолчанию 5432"],
    ["-t секунды", "сколько ждать ответа, по умолчанию 3"],
    ["-q", "ничего не печатать: смотреть только код выхода"],
  ],
  ex: ["pg_isready", "pg_isready -h db01"],
  look: "accepting connections — сервер готов; rejecting — процесс есть, но сессии не принимает; no response — ответа нет.",
  valueFlags: ["-h", "--host", "-p", "--port", "-d", "--dbname", "-U", "--username", "-t", "--timeout"],
});
