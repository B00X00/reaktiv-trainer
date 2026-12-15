EXT.docTitles.elk = "По резюме: логи в ELK";
EXT.docs.push({
  c: "filebeat",
  m: "elk",
  s: "агент доставки логов: проверка конфига и связи с Elasticsearch",
  syn: "filebeat test config | filebeat test output",
  fl: [
    ["test config", "проверить синтаксис /etc/filebeat/filebeat.yml"],
    ["test output", "проверить связь с адресом из output.elasticsearch.hosts"],
  ],
  ex: ["filebeat test config", "filebeat test output"],
  look: "В test output смотри строки dial up и talk to server: OK значит логи будут доходить.",
});
