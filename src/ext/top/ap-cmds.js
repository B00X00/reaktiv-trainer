// Apache на Ubuntu: apache2ctl и a2ensite. nginx их не вызывает.
{
  const { out, err, ok, fail, node, parse } = EXT.api;

  const KNOWN = new Set([
    "ServerRoot",
    "PidFile",
    "Timeout",
    "KeepAlive",
    "MaxKeepAliveRequests",
    "KeepAliveTimeout",
    "User",
    "Group",
    "HostnameLookups",
    "ErrorLog",
    "LogLevel",
    "IncludeOptional",
    "Include",
    "Listen",
    "ServerName",
    "ServerAdmin",
    "ServerAlias",
    "DocumentRoot",
    "Require",
    "AllowOverride",
    "Options",
    "Allow",
    "Deny",
    "Order",
    "ProxyPass",
    "ProxyPassReverse",
    "ProxyPreserveHost",
    "ProxyRequests",
    "CustomLog",
    "Redirect",
    "RewriteEngine",
    "RewriteRule",
    "ServerTokens",
    "ServerSignature",
    "AddDefaultCharset",
    "LogFormat",
    "TransferLog",
    "DirectoryIndex",
  ]);
  const TAGS = new Set(["VirtualHost", "Directory", "IfModule", "Files", "FilesMatch", "Location", "RequireAll", "RequireAny"]);

  const APACHE_CONF = `# web01: снаружи портал принимает nginx (80 и 443).
# Apache поднят рядом и слушает только 8081, чтобы не отбирать 80-й порт.
ServerRoot "/etc/apache2"
Listen 8081
User www-data
Group www-data
ErrorLog \${APACHE_LOG_DIR}/error.log
LogLevel warn
IncludeOptional sites-enabled/*.conf
`;

  const DEFAULT_SITE = `<VirtualHost *:8081>
    ServerName web01
    DocumentRoot /var/www/portal
    <Directory /var/www/portal>
        AllowOverride None
        Require all granted
    </Directory>
    ErrorLog \${APACHE_LOG_DIR}/error.log
    CustomLog \${APACHE_LOG_DIR}/access.log combined
</VirtualHost>
`;

  const PORTAL_SITE = `<VirtualHost *:8081>
    ServerName portal.reaktiv.ru
    ServerAdmin ops@reaktiv.ru
    ProxyPreserveHost On
    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
    ErrorLog \${APACHE_LOG_DIR}/portal-error.log
    CustomLog \${APACHE_LOG_DIR}/portal-access.log combined
</VirtualHost>
`;

  EXT.stateInit.push((t) => {
    const { putDir, putFile } = EXT.api;
    putDir(t, "/etc/apache2", "root", 493);
    putDir(t, "/etc/apache2/sites-available", "root", 493);
    putDir(t, "/etc/apache2/sites-enabled", "root", 493);
    putFile(t, "/etc/apache2/apache2.conf", APACHE_CONF, "root", 420);
    putFile(t, "/etc/apache2/sites-available/000-default.conf", DEFAULT_SITE, "root", 420);
    putFile(t, "/etc/apache2/sites-available/portal.conf", PORTAL_SITE, "root", 420);
    const src = node(t, "/etc/apache2/sites-available/000-default.conf");
    node(t, "/etc/apache2/sites-enabled").ch["000-default.conf"] = src;
    t.svc.apache2 = {
      n: "apache2",
      d: "The Apache HTTP Server",
      act: false,
      en: false,
      port: [8081],
      proc: "apache2 -k start",
      user: "root",
      log: [],
      failed: false,
    };
  });

  function enabledFiles(t) {
    const dir = node(t, "/etc/apache2/sites-enabled");
    if (!dir || !dir.ch) return [];
    return Object.keys(dir.ch)
      .sort()
      .filter((name) => dir.ch[name] && !dir.ch[name].d)
      .map((name) => ["/etc/apache2/sites-enabled/" + name, String(dir.ch[name].c || "")]);
  }

  function configtest(t) {
    const main = node(t, "/etc/apache2/apache2.conf");
    if (!main || main.d) {
      return {
        ok: false,
        lines: [
          err(
            "apache2: Could not open configuration file /etc/apache2/apache2.conf: No such file or directory",
            "Нет главного конфига Apache.",
          ),
        ],
      };
    }
    const files = [["/etc/apache2/apache2.conf", String(main.c || "")], ...enabledFiles(t)];
    for (const [path, text] of files) {
      const rows = text.split("\n");
      const stack = [];
      for (let i = 0; i < rows.length; i++) {
        const line = rows[i].replace(/#.*/, "").trim();
        if (!line) continue;
        const close = /^<\/(\w+)\s*>/.exec(line);
        if (close) {
          const top = stack.pop();
          if (top !== close[1]) {
            return {
              ok: false,
              lines: ah(path, i + 1, "</" + close[1] + "> without matching <" + close[1] + ">"),
            };
          }
          continue;
        }
        const open = /^<(\w+)\b([^>]*)>$/.exec(line);
        if (open) {
          if (!TAGS.has(open[1])) {
            return { ok: false, lines: ah(path, i + 1, "Invalid command '<" + open[1] + ">', perhaps misspelled or defined by a module not included in the server configuration") };
          }
          stack.push(open[1]);
          continue;
        }
        if (line.startsWith("<")) {
          return { ok: false, lines: ah(path, i + 1, "Unclosed tag " + line) };
        }
        const word = line.split(/\s+/)[0];
        if (!KNOWN.has(word)) {
          return {
            ok: false,
            lines: ah(
              path,
              i + 1,
              "Invalid command '" + word + "', perhaps misspelled or defined by a module not included in the server configuration",
            ),
          };
        }
      }
      if (stack.length) {
        return { ok: false, lines: ah(path, rows.length, "Expected </" + stack[stack.length - 1] + ">") };
      }
    }
    return { ok: true, lines: [out("Syntax OK", "Синтаксис конфигов Apache верный. Это ещё не значит, что портал на 3000 жив.")] };
  }

  function ah(path, line, detail) {
    return [
      err("AH00526: Syntax error on line " + line + " of " + path + ":", "Apache нашёл строку, которую не понимает."),
      err(detail, "Имя директивы или скобка тега написаны не так, как ждёт Apache."),
      err("Action 'configtest' failed.", "Пока Syntax OK нет, сайт этим конфигом лучше не запускать."),
    ];
  }

  function vhostRows(t) {
    const rows = [];
    for (const [path, text] of enabledFiles(t)) {
      let addr = "";
      let at = 1;
      let server = "";
      text.split("\n").forEach((line, i) => {
        const raw = line.replace(/#.*/, "").trim();
        const vh = /^<VirtualHost\s+(\S+)>/.exec(raw);
        if (vh) {
          addr = vh[1];
          at = i + 1;
        }
        const sn = /^ServerName\s+(\S+)/.exec(raw);
        if (sn) server = sn[1];
      });
      if (addr) rows.push({ addr, server: server || "(none)", path, at });
    }
    return rows;
  }

  EXT.cmds.apache2ctl = (t, args) => {
    const { pos } = parse(args);
    const mode = args.find((a) => a === "-t" || a === "-S" || a === "-v" || a === "-V" || a === "configtest" || a === "status");
    if (!mode && !pos.length) {
      return fail([
        err(
          "Usage: apache2ctl [-t|configtest|-S|-v|status]",
          "Нужен режим: -t проверка, -S список сайтов, -v версия.",
        ),
      ]);
    }
    if (mode === "-v" || mode === "-V") {
      return ok([out("Server version: Apache/2.4.58 (Ubuntu)", "Версия Apache из пакета Ubuntu 24.04.")]);
    }
    const test = configtest(t);
    if (mode === "-t" || mode === "configtest") return test.ok ? ok(test.lines) : fail(test.lines);
    if (mode === "status") {
      const up = !!(t.svc.apache2 && t.svc.apache2.act);
      return ok([
        out(
          up ? "Apache2 is running" : "Apache2 is not running",
          up ? "Служба apache2 сейчас запущена." : "Служба apache2 установлена, но процесс не запущен.",
          up ? "ok" : "warn",
        ),
      ]);
    }
    if (!test.ok) return fail(test.lines);
    const hosts = vhostRows(t);
    const lines = [out("VirtualHost configuration:", "Дальше только сайты из sites-enabled, не вся полка sites-available.")];
    if (!hosts.length) lines.push(out("(no virtual hosts)", "В sites-enabled пусто, Apache не знает ни одного сайта."));
    for (const h of hosts) {
      lines.push(
        out(
          h.addr.padEnd(23) + h.server + " (" + h.path + ":" + h.at + ")",
          "Имя " + h.server + " слушает " + h.addr + ", описание в " + h.path + ".",
        ),
      );
    }
    lines.push(out('ServerRoot: "/etc/apache2"', "Корень настроек Apache на этом сервере."));
    lines.push(out('Main DocumentRoot: "/var/www/portal"', "Папка файлов по умолчанию, если в сайте не задали свою."));
    return ok(lines);
  };

  EXT.cmds.a2ensite = (t, args) => {
    const { fl, pos } = parse(args);
    const name = pos[0];
    if (!name) return fail([err("Usage: a2ensite [site]", "Укажи сайт: a2ensite portal или a2ensite portal.conf")]);
    if (t.user !== "root") {
      return fail([
        err(
          "ln: failed to create symbolic link '/etc/apache2/sites-enabled/" + name + "': Permission denied",
          "Ссылку в sites-enabled может создать только root. Добавь sudo.",
        ),
      ]);
    }
    const base = name.endsWith(".conf") ? name.slice(0, -5) : name;
    const file = base + ".conf";
    const avail = node(t, "/etc/apache2/sites-available/" + file);
    if (!avail || avail.d) {
      return fail([
        err("ERROR: Site " + name + " does not exist!", "В sites-available нет файла " + file + ". Смотри ls /etc/apache2/sites-available."),
      ]);
    }
    const dir = node(t, "/etc/apache2/sites-enabled");
    if (!dir || !dir.ch) return fail([err("ERROR: /etc/apache2/sites-enabled is missing", "Нет папки включённых сайтов.")]);
    if (dir.ch[file]) {
      return ok([out(file + " already enabled", "Ссылка в sites-enabled уже есть, второй раз её создавать не нужно.")]);
    }
    dir.ch[file] = avail;
    const lines = [out("Enabling site " + base + ".", "В sites-enabled появилась ссылка на sites-available/" + file + ".")];
    if (!fl.has("-q")) {
      lines.push(out("To activate the new configuration, you need to run:", "Apache читает сайты при старте и при reload, не в момент a2ensite."));
      lines.push(out("  systemctl reload apache2", "Если служба ещё не запущена, reload не сработает: нужен systemctl start apache2."));
    }
    return ok(lines);
  };
}
