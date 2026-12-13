// nginx: только обёртка. Старые ключи (-t, -s reload, -v) остаются у orig.
{
  const { out, err, ok, fail, node } = EXT.api;

  const LINE = {
    user: "Пользователь, от которого работают рабочие процессы nginx.",
    worker_processes: "Сколько рабочих процессов держать. auto — по числу ядер.",
    events: "Блок очереди соединений одного рабочего процесса.",
    worker_connections: "Сколько соединений держит один рабочий процесс.",
    http: "Блок всех сайтов: общие настройки и подключение sites-enabled.",
    include: "Подтянуть другие файлы. sites-enabled — это включённые сайты.",
    server: "Блок одного сайта: порт, имя и ветки location.",
    listen: "Порт, на котором этот server принимает запросы. 80 — обычный http.",
    server_name: "Имя сайта. nginx сравнивает его с заголовком Host.",
    location: "Ветка по началу адреса. Более длинный префикс побеждает короткий.",
    root: "Папка файлов: к ней дописывается весь путь из URL.",
    alias: "Папка файлов: она заменяет префикс location, а не дописывается к нему.",
    index: "Какой файл отдать, если в адресе одна папка.",
    proxy_pass: "Куда передать запрос. У портала это http://127.0.0.1:3000.",
    proxy_set_header: "Заголовок, который nginx добавляет, когда зовёт приложение.",
    return: "Сразу ответить кодом и уйти, часто редирект 301.",
    ssl_certificate: "Файл сертификата, публичная часть. Не закрытый ключ.",
    ssl_certificate_key: "Файл закрытого ключа. Не сертификат.",
    try_files: "Поискать файл на диске и только потом отдать управление дальше.",
    access_log: "Куда писать журнал запросов.",
    error_log: "Куда писать ошибки самого nginx.",
    client_max_body_size: "Максимальный размер тела запроса, например загрузки файла.",
    upstream: "Имя группы приложений, на которые смотрит proxy_pass.",
    proxy_read_timeout: "Сколько ждать ответ приложения. Дальше будет 504.",
    add_header: "Добавить заголовок уже в ответ клиенту.",
    rewrite: "Переписать адрес до выбора файла или прокси.",
  };

  function explainLine(line) {
    const raw = line.trim();
    if (!raw) return "Пустая строка в конфиге, nginx её не читает.";
    if (raw.startsWith("#")) return "Комментарий. На работу сайта не влияет.";
    if (raw === "{" || raw === "}" || raw.endsWith("{")) {
      const word = raw.replace(/[{\s]/g, "") || "блок";
      if (raw === "}") return "Закрывающая скобка блока server, location или http.";
      return LINE[word] || "Открывается блок настроек.";
    }
    const word = raw.split(/\s+/)[0].replace(/;$/, "");
    return LINE[word] || "Строка конфигурации nginx.";
  }

  function dumpConfig(t) {
    const lines = [];
    const add = (path) => {
      const n = node(t, path);
      if (!n || n.d) return;
      lines.push(out("# configuration file " + path + ":", "Дальше содержимое этого файла, как его собрал nginx -T."));
      for (const line of String(n.c || "").split("\n")) lines.push(out(line, explainLine(line)));
    };
    add("/etc/nginx/nginx.conf");
    const dir = node(t, "/etc/nginx/sites-enabled");
    if (dir && dir.ch) for (const name of Object.keys(dir.ch).sort()) add("/etc/nginx/sites-enabled/" + name);
    return lines;
  }

  // nginx -t сам не смотрит, сертификат ли лежит в ssl_certificate. Здесь — только эта проверка.
  function sslEmerg(t) {
    const dir = node(t, "/etc/nginx/sites-enabled");
    if (!dir || !dir.ch) return null;
    for (const name of Object.keys(dir.ch).sort()) {
      const path = "/etc/nginx/sites-enabled/" + name;
      const src = dir.ch[name];
      if (!src || src.d) continue;
      const rows = String(src.c || "").split("\n");
      for (let i = 0; i < rows.length; i++) {
        const line = rows[i].replace(/#.*/, "");
        const where = path + ":" + (i + 1);
        const cert = /^\s*ssl_certificate\s+(\S+);/.exec(line);
        if (cert) {
          const hit = pem(t, cert[1], "cert");
          if (hit) return formatSsl(hit, cert[1], where, "cert");
        }
        const key = /^\s*ssl_certificate_key\s+(\S+);/.exec(line);
        if (key) {
          const hit = pem(t, key[1], "key");
          if (hit) return formatSsl(hit, key[1], where, "key");
        }
      }
    }
    return null;
  }

  function pem(t, file, kind) {
    const n = node(t, file);
    if (!n || n.d) return "missing";
    const body = String(n.c || "");
    if (kind === "cert" && !/BEGIN CERTIFICATE/.test(body)) return "notcert";
    if (kind === "key" && !/PRIVATE KEY/.test(body)) return "notkey";
    return "";
  }

  function formatSsl(hit, file, where, kind) {
    const what = kind === "key" ? "certificate key" : "certificate";
    if (hit === "missing") {
      return {
        msg:
          'nginx: [emerg] cannot load ' +
          what +
          ' "' +
          file +
          '": BIO_new_file() failed (SSL: error:80000002:system library::No such file or directory) in ' +
          where,
        explain: "Этого файла нет. Проверь путь в ssl_certificate или ssl_certificate_key.",
      };
    }
    if (hit === "notcert") {
      return {
        msg:
          'nginx: [emerg] cannot load certificate "' +
          file +
          '": PEM_read_bio_X509_AUX() failed (SSL: error:0480006C:PEM routines::no start line:Expecting: TRUSTED CERTIFICATE) in ' +
          where,
        explain: "В ssl_certificate должен быть сертификат (BEGIN CERTIFICATE), а тут другой PEM, часто сам ключ.",
      };
    }
    return {
      msg:
        'nginx: [emerg] cannot load certificate key "' +
        file +
        '": PEM_read_bio_PrivateKey() failed (SSL: error:0480006C:PEM routines::no start line:Expecting: ANY PRIVATE KEY) in ' +
        where,
      explain: "В ssl_certificate_key должен быть закрытый ключ (PRIVATE KEY), а не сертификат.",
    };
  }

  EXT.overrides.nginx = (orig) => (t, args, io) => {
    const dump = args.includes("-T");
    const test = dump || args.includes("-t");
    if (!test) return orig(t, args, io);
    const syntax = orig(t, ["-t"], io);
    if (syntax.code) return syntax;
    const emerg = sslEmerg(t);
    if (emerg) {
      return fail([
        syntax.out[0],
        err(emerg.msg, emerg.explain),
        err(
          "nginx: configuration file /etc/nginx/nginx.conf test failed",
          "Проверка не пройдена: reload сейчас делать нельзя.",
        ),
      ]);
    }
    if (!dump) return syntax;
    return ok([...syntax.out, ...dumpConfig(t)]);
  };
}
