// Модуль «elk»: учебный Elasticsearch на localhost:9200 (через curl) и filebeat test config/output.
// Файл назван x-…, чтобы грузиться после os-cmds.js: он дополняет перехватчик curl через EXT.chainOverride.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const FB = "/etc/filebeat/filebeat.yml";
  EXT.stateInit.push((t) => {
    t.elk = null;
  });
  const IDX = [
    ["logs-portal-2026.11.01", 182340, "96.1mb"],
    ["logs-portal-2026.11.10", 175902, "92.7mb"],
    ["logs-portal-2026.12.13", 201577, "104.3mb"],
    ["logs-portal-2026.12.14", 198220, "101.9mb"],
    ["logs-portal-2026.12.15", 64110, "33.2mb"],
  ];
  function world(t) {
    t.elk = { replicas: 1, idx: IDX.map((r) => ({ name: r[0], docs: r[1], size: r[2] })) };
    let p = "";
    for (const part of ["etc", "filebeat"]) {
      p += "/" + part;
      if (!A().node(t, p)) A().putDir(t, p, "root");
    }
    A().putFile(
      t,
      FB,
      "filebeat.inputs:\n  - type: filestream\n    id: portal\n    paths:\n      - /var/log/portal/*.log\n\noutput.elasticsearch:\n  hosts: [\"localhost:9201\"]\n  index: \"logs-portal-%{+yyyy.MM.dd}\"\n\nsetup.template.name: \"logs-portal\"\nsetup.template.pattern: \"logs-portal-*\"\n",
      "root",
      420,
    );
    const fbn = A().node(t, FB);
    if (fbn) fbn.mode = 438;
    return t;
  }
  EXT.elk = { world, FB };
  const health = (t) => (t.elk.replicas > 0 ? "yellow" : "green");
  function qsParse(str) {
    const m = {};
    for (const kv of str.split("&").filter(Boolean)) {
      const i = kv.indexOf("=");
      m[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
    }
    return { has: (k) => k in m, get: (k) => (k in m ? m[k] : null) };
  }
  function req(args) {
    let method = "GET", data = "", url = "";
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "-X" || a === "--request") method = String(args[++i] || "GET").toUpperCase();
      else if (a === "-d" || a === "--data" || a === "--data-raw") data = args[++i] || "";
      else if (a === "-H" || a === "--header" || a === "-u") i++;
      else if (a.startsWith("-")) continue;
      else url = a;
    }
    const m = /^(?:https?:\/\/)?(localhost|127\.0\.0\.1):9200(\/[^?]*)?(?:\?(.*))?$/.exec(url);
    if (!m) return null;
    if (data && method === "GET") method = "POST";
    return { method, data, path: (m[2] || "/").replace(/\/+$/, "") || "/", qs: qsParse(m[3] || "") };
  }
  const J = (lines) => A().ok(lines.map(([s, e]) => o(s, e)));
  function match(t, pat) {
    const re = new RegExp("^" + pat.split(",").map((p) => p.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")).join("|") + "$");
    return t.elk.idx.filter((i) => re.test(i.name));
  }
  function handle(t, r) {
    const parts = r.path.split("/").filter(Boolean);
    if (r.method === "GET" && !parts.length)
      return J([["{", ""], ['  "name" : "elk01",', "Имя узла Elasticsearch."], ['  "cluster_name" : "reaktiv-logs",', "Имя кластера."], ['  "version" : { "number" : "8.15.0" },', "Версия Elasticsearch."], ['  "tagline" : "You Know, for Search"', "Стандартная строка: сервер отвечает."], ["}", ""]]);
    if (r.method === "GET" && parts[0] === "_cluster" && parts[1] === "health") {
      const h = health(t), un = t.elk.replicas * t.elk.idx.length;
      return J([
        ["{", ""],
        ['  "cluster_name" : "reaktiv-logs",', "Кластер."],
        ['  "status" : "' + h + '",', h === "green" ? "green: все шарды, и основные, и реплики, на месте." : "yellow: основные шарды работают, но реплики не размещены. На одном узле реплику некуда положить: она не может лежать рядом со своим основным шардом."],
        ['  "number_of_nodes" : 1,', "Узел один."],
        ['  "active_primary_shards" : ' + t.elk.idx.length + ",", "Основные шарды, по одному на индекс."],
        ['  "unassigned_shards" : ' + un, un ? "Неразмещённые реплики. Для одного узла их надо отключить: number_of_replicas = 0." : "Неразмещённых шардов нет."],
        ["}", ""],
      ]);
    }
    if (r.method === "GET" && parts[0] === "_cat") {
      const v = r.qs.has("v");
      const list = parts[2] ? match(t, parts[2]) : t.elk.idx;
      if (parts[1] === "indices") {
        const L = v ? [o("health status index                   docs.count store.size", "Индексы: здоровье, имя, число документов и размер.")] : [];
        for (const i of list) L.push(o(health(t).padEnd(6) + " open   " + i.name.padEnd(24) + String(i.docs).padStart(10) + "  " + i.size.padStart(9), "Индекс за " + i.name.slice(-10) + ". Логи пишутся в новый индекс каждый день, старые удаляют целиком."));
        return A().ok(L);
      }
      if (parts[1] === "shards") {
        const L = v ? [o("index                  shard prirep state      node", "Шарды: p — основной, r — реплика.")] : [];
        for (const i of list) {
          L.push(o(i.name.padEnd(22) + " 0     p      STARTED    elk01", "Основной шард работает на узле elk01."));
          if (t.elk.replicas) L.push(o(i.name.padEnd(22) + " 0     r      UNASSIGNED", "Реплика не размещена: второго узла нет.", "err"));
        }
        return A().ok(L);
      }
      if (parts[1] === "nodes") return A().ok([o("ip        heap.percent ram.percent cpu node.role name", "Узлы кластера."), o("10.20.0.60          41          78   6 cdfhilmrstw elk01", "Один узел со всеми ролями.")]);
    }
    if (r.method === "PUT" && parts[parts.length - 1] === "_settings") {
      const m = /"number_of_replicas"\s*:\s*(\d+)/.exec(r.data);
      if (!m) return A().fail([er('{"error":{"type":"parse_exception","reason":"request body is required"},"status":400}', "Нужно тело запроса: -d '{\"index\":{\"number_of_replicas\":0}}' и заголовок Content-Type.")]);
      t.elk.replicas = +m[1];
      return J([['{"acknowledged":true}', "Настройка принята для всех индексов. Проверь здоровье: curl localhost:9200/_cluster/health?pretty"]]);
    }
    if ((parts[1] === "_search" || parts[1] === "_count") && r.method !== "DELETE") {
      const list = match(t, parts[0]);
      const q = r.qs.get("q") || "";
      let n = list.reduce((a, i) => a + i.docs, 0);
      if (/status:500/.test(q)) n = list.length ? 37 * list.length : 0;
      else if (/level:error/.test(q)) n = list.length ? 112 * list.length : 0;
      else if (q) n = Math.round(n / 50);
      if (parts[1] === "_count") return J([['{"count":' + n + ',"_shards":{"total":' + list.length + ',"successful":' + list.length + ',"failed":0}}', "Найдено документов: " + n + (q ? " по запросу " + q : "") + "."]]);
      return J([['{"took":12,"hits":{"total":{"value":' + n + ',"relation":"eq"},"hits":[', "Найдено " + n + " документов. Ниже первый."], ['  {"_index":"' + (list[list.length - 1] || { name: parts[0] }).name + '","_source":{"@timestamp":"2026-12-15T03:12:44Z","level":"error","status":500,"message":"POST /api/orders failed: connection to db01 timed out"}}', "Одна запись лога: время, уровень, код ответа, текст."], ["]}}", ""]]);
    }
    if (r.method === "DELETE" && parts.length === 1) {
      if (/[*,]|^_all$/.test(parts[0])) return A().fail([er('{"error":{"type":"illegal_argument_exception","reason":"Wildcard expressions or all indices are not allowed"},"status":400}', "В Elasticsearch 8 удаление по маске запрещено (action.destructive_requires_name). Удаляй индексы по точному имени.")]);
      const i = t.elk.idx.findIndex((x) => x.name === parts[0]);
      if (i < 0) return A().fail([er('{"error":{"type":"index_not_found_exception","reason":"no such index [' + parts[0] + ']"},"status":404}', "Такого индекса нет. Список: curl localhost:9200/_cat/indices?v")]);
      t.elk.idx.splice(i, 1);
      return J([['{"acknowledged":true}', "Индекс " + parts[0] + " удалён вместе со всеми его документами. Место на диске освободилось сразу."]]);
    }
    return A().fail([er('{"error":"no handler found for uri [' + r.path + '] and method [' + r.method + ']","status":400}', "В тренажёре: /, _cluster/health, _cat/indices, _cat/shards, _cat/nodes, ИНДЕКС/_search?q=, ИНДЕКС/_count?q=, PUT _all/_settings, DELETE /ИНДЕКС.")]);
  }
  EXT.chainOverride("curl", (prev) => (t, args, io) => {
    const r = req(args);
    if (!r) return prev(t, args, io);
    if (!t.elk) return A().fail([er("curl: (7) Failed to connect to localhost port 9200 after 0 ms: Couldn't connect to server", "На этом сервере Elasticsearch не запущен.")], 7);
    return handle(t, r);
  });
  EXT.cmds.filebeat = (t, args) => {
    if (args[0] !== "test") return A().fail([er("Usage: filebeat test config | filebeat test output", "В тренажёре: filebeat test config и filebeat test output.")]);
    const n = A().node(t, FB);
    if (!n || n.d) return A().fail([er("Exiting: error loading config file: stat " + FB + ": no such file or directory", "Конфига Filebeat нет.")]);
    if (args[1] === "config") return A().ok([o("Config OK", "Синтаксис filebeat.yml верный. Связь с Elasticsearch эта команда не проверяет, для этого test output.")]);
    if (args[1] === "output") {
      const m = /hosts:\s*\[\s*"?([a-z0-9.]+):(\d+)"?/.exec(n.c);
      const port = m ? m[2] : "9200";
      const L = [o("elasticsearch: http://" + (m ? m[1] : "localhost") + ":" + port + "...", "Filebeat проверяет связь с адресом из output.elasticsearch.hosts."), o("  parse url... OK", "Адрес записан верно."), o("  connection...", "")];
      if (port !== "9200" || !t.elk) {
        L.push(o("    dial up... ERROR dial tcp 127.0.0.1:" + port + ": connect: connection refused", "На этом порту никто не слушает. Elasticsearch работает на 9200.", "err"));
        return A().fail(L);
      }
      L.push(o("    dial up... OK", "Порт отвечает."), o("  talk to server... OK", "Elasticsearch ответил. Логи будут доходить."), o("  version: 8.15.0", "Версия сервера."));
      return A().ok(L);
    }
    return A().fail([er("Error: unknown command \"" + (args[1] || "") + "\" for \"filebeat test\"", "Есть config и output.")]);
  };
}
