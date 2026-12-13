// Команды модуля «Безопасность Linux»: ssh-keygen, ufw, fail2ban-client, last.
{
  const { out, err, ok, fail, parse, opt, node, putFile, putDir, abs } = EXT.api;

  const ED_PUB = "AAAAC3NzaC1lZDI1NTE5AAAAIReaktivSashaWeb01Ed25519Key";
  const RSA_PUB = "AAAAB3NzaC1yc2EAAAADAQABAAABgQReaktivSashaWeb01RSAKey";

  EXT.stateInit.push((t) => {
    t.fw = {
      active: false,
      logging: "on (low)",
      defIn: "deny",
      defOut: "allow",
      defRoute: "disabled",
      rules: [],
    };
    t.f2b = {
      up: true,
      bantime: 600,
      findtime: 600,
      maxretry: 5,
      jails: {
        sshd: {
          failed: 2,
          totalFailed: 2,
          banned: [],
          totalBanned: 0,
          log: "/var/log/auth.log",
        },
      },
    };
    t.wtmp = [
      { user: "sasha", tty: "pts/0", host: "10.20.0.50", start: "Sun Dec 13 09:12", end: "still logged in", dur: "" },
      { user: "sasha", tty: "pts/0", host: "10.20.0.10", start: "Sat Dec 12 18:02", end: "18:40", dur: "(00:37)" },
      { user: "deploy", tty: "pts/1", host: "10.20.1.16", start: "Fri Dec 11 11:03", end: "11:11", dur: "(00:07)" },
      { user: "reboot", tty: "system boot", host: "6.8.0-49-generic", start: "Fri Dec 11 10:58", end: "still running", dur: "" },
    ];
    t.wtmpBegins = "Fri Dec 11 10:58:02 2026";
  });

  function homeOf(user) {
    return user === "root" ? "/root" : "/home/" + user;
  }

  function expandPath(t, p) {
    if (p === "~") p = homeOf(t.user);
    else if (p.startsWith("~/")) p = homeOf(t.user) + p.slice(1);
    return abs(t, p);
  }

  function needRoot(t, cmd) {
    if (t.user === "root") return null;
    if (cmd === "ufw")
      return fail([
        err(
          "ERROR: You need to be root to run this script",
          "ufw меняет защиту сервера. Запускай через sudo, обычный пользователь не имеет права.",
        ),
      ]);
    return fail(
      [
        err(
          "fail2ban-client: ERROR  Permission denied",
          "Сокет fail2ban доступен только root. Добавь sudo перед командой.",
        ),
      ],
      255,
    );
  }

  function validIp(ip) {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip || "")) return false;
    return ip.split(".").every((n) => Number(n) <= 255);
  }

  function normFrom(raw) {
    if (!raw || raw === "any" || raw === "Anywhere" || raw === "0.0.0.0" || raw === "0.0.0.0/0") return "Anywhere";
    return raw;
  }

  function parseSpec(words) {
    let from = "Anywhere";
    let port = null;
    let proto = "tcp";
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w === "from") {
        from = normFrom(words[++i]);
        continue;
      }
      if (w === "to") {
        i++;
        continue;
      }
      if (w === "port") {
        port = words[++i];
        continue;
      }
      if (w === "proto") {
        proto = (words[++i] || "tcp").toLowerCase();
        continue;
      }
      if (w === "any" || w === "in") continue;
      if (w === "OpenSSH" || w === "ssh" || w === "SSH") {
        port = "22";
        proto = "tcp";
        continue;
      }
      const slash = /^(\d+)\/(tcp|udp)$/i.exec(w);
      if (slash) {
        port = slash[1];
        proto = slash[2].toLowerCase();
        continue;
      }
      if (/^\d+$/.test(w)) {
        port = w;
        continue;
      }
    }
    if (!port) return null;
    return { port: Number(port), proto, from };
  }

  function sameRule(a, b) {
    return a.action === b.action && a.port === b.port && a.proto === b.proto && a.from === b.from;
  }

  function ruleLabel(r) {
    return r.port + "/" + r.proto;
  }

  function actionLabel(action) {
    return action === "DENY" ? "DENY IN" : "ALLOW IN";
  }

  function pad(s, n) {
    s = String(s);
    return s.length >= n ? s + " " : s + " ".repeat(n - s.length);
  }

  function tableLines(rules, numbered) {
    const headTo = numbered ? "     To" : "To";
    const lines = [
      out(pad(headTo, 30) + pad("Action", 12) + "From", "Шапка таблицы: куда, что делаем, откуда пускаем."),
      out(pad(numbered ? "     --" : "--", 30) + pad("------", 12) + "----", "Линия под шапкой, чтобы колонки читались."),
    ];
    rules.forEach((r, i) => {
      const to = numbered ? pad("[" + String(i + 1).padStart(2, " ") + "] " + ruleLabel(r), 30) : pad(ruleLabel(r), 30);
      const fromNote =
        r.from === "Anywhere"
          ? "Правило для любого адреса в интернете, не только для офиса."
          : "Правило только для сети " + r.from + ", остальные адреса под него не попадают.";
      lines.push(out(to + pad(actionLabel(r.action), 12) + r.from, fromNote));
    });
    return lines;
  }

  function explainLast(r) {
    if (r.user === "reboot")
      return "Это не человек: сервер перезагружался, в колонке хоста ядро " + r.host + ".";
    if (r.end === "still logged in")
      return "Сессия ещё открыта. " + r.user + " зашёл с адреса " + r.host + ".";
    return "Сессия " + r.user + " с " + r.host + " уже закрыта, в скобках сколько она длилась.";
  }

  function formatLast(r) {
    const left = pad(r.user, 9) + pad(r.tty, 13) + pad(r.host, 18) + r.start;
    if (r.end === "still logged in" || r.end === "still running") return left + "   " + r.end;
    return left + " - " + r.end + "  " + r.dur;
  }

  EXT.cmds["ssh-keygen"] = (t, args) => {
    const type = (opt(args, "-t") || "rsa").toLowerCase();
    if (type !== "ed25519" && type !== "rsa")
      return fail([
        err(
          "ssh-keygen: unknown key type " + type,
          "В тренажёре есть ed25519 и rsa. Для новых ключей Реактива бери ed25519.",
        ),
      ]);
    const comment = opt(args, "-C") || t.user + "@" + t.host;
    const def = type === "ed25519" ? "~/.ssh/id_ed25519" : "~/.ssh/id_rsa";
    const file = expandPath(t, opt(args, "-f") || def);
    const dir = file.slice(0, file.lastIndexOf("/")) || "/";
    const dirNode = node(t, dir);
    if (!dirNode) {
      if (!dir.endsWith("/.ssh"))
        return fail([
          err(
            'Saving key "' + file + '" failed: No such file or directory',
            "Папки для ключа нет. Для домашней папки ssh-keygen сам создаёт только .ssh.",
          ),
        ]);
      const home = dir.slice(0, -"/.ssh".length);
      const homeNode = node(t, home);
      if (!homeNode || !homeNode.d)
        return fail([
          err(
            'Saving key "' + file + '" failed: No such file or directory',
            "Домашней папки нет, создать .ssh некуда.",
          ),
        ]);
      putDir(t, dir, t.user, 448);
    } else if (!dirNode.d)
      return fail([
        err("ssh-keygen: " + dir + ": Not a directory", "На месте папки для ключа лежит файл."),
      ]);
    if (node(t, file) || node(t, file + ".pub"))
      return fail([
        err(
          file + " already exists.",
          "Ключ с таким именем уже есть. ssh-keygen не затирает его молча: укажи другой -f или это не тот шаг.",
        ),
      ]);
    const pubLine =
      (type === "ed25519" ? "ssh-ed25519 " + ED_PUB : "ssh-rsa " + RSA_PUB) + " " + comment;
    const fp =
      type === "ed25519"
        ? "SHA256:k7ReaktivEd25519KeyForWeb01Sasha01"
        : "SHA256:n4ReaktivRSAKeyForWeb01SashaTrain1";
    putFile(
      t,
      file,
      "-----BEGIN OPENSSH PRIVATE KEY-----\n" + type + " " + comment + "\n-----END OPENSSH PRIVATE KEY-----\n",
      t.user,
      384,
    );
    putFile(t, file + ".pub", pubLine + "\n", t.user, 420);
    const art = type === "ed25519" ? "ED25519 256" : "RSA 3072";
    const quiet = parse(args).fl.has("-q");
    const lines = [
      out(
        "Generating public/private " + type + " key pair.",
        "Создаётся пара: приватный файл остаётся секретом, .pub можно передать на сервер.",
      ),
      out(
        "Your identification has been saved in " + file,
        "Приватный ключ. Его не копируют на web01 и не кладут в чат.",
      ),
      out(
        "Your public key has been saved in " + file + ".pub",
        "Публичная половина. Её строку добавляют в authorized_keys на сервере.",
      ),
      out("The key fingerprint is:", "Короткий отпечаток, чтобы глазами отличить этот ключ от другого."),
      out(fp + " " + comment, "Отпечаток SHA256 и комментарий. Комментарий — подпись, не пароль."),
    ];
    if (!quiet) {
      lines.push(
        out("The key's randomart image is:", "Картинка из отпечатка. На допуск по SSH она не влияет."),
        out("+--[" + art + "]--+", "Рамка типа ключа. ED25519 — то, что мы ставим сотрудникам."),
        out("|      .+o.      |", "Строка псевдографики. У двух разных ключей картинка разная."),
        out("|     . o. .     |", "Продолжение картинки отпечатка, к правам доступа отношения не имеет."),
        out("|      = S .     |", "Буква S — центр картинки, не признак sudo и не пользователь."),
        out("+----[SHA256]-----+", "Конец картинки. Дальше ключ уже лежит в файлах."),
      );
    }
    return ok(lines);
  };

  EXT.cmds.ufw = (t, args) => {
    const denied = needRoot(t, "ufw");
    if (denied) return denied;
    const fw = t.fw;
    const { pos } = parse(args);
    const sub = pos[0];
    if (sub === "status") {
      if (!fw.active)
        return ok([
          out(
            "Status: inactive",
            "Фильтр выключен: правила могли уже быть записаны, но пакеты они пока не режут.",
          ),
        ]);
      const lines = [out("Status: active", "Файрвол включён, входящие соединения проходят по правилам ниже.", "ok")];
      if (pos[1] === "verbose") {
        lines.push(
          out("Logging: " + fw.logging, "Журнал ufw. low значит писать заблокированные пакеты без потока."),
          out(
            "Default: " +
              fw.defIn +
              " (incoming), " +
              fw.defOut +
              " (outgoing), " +
              fw.defRoute +
              " (routed)",
            "Политика по умолчанию. deny incoming закрывает всё, чему нет отдельного allow.",
          ),
          out("New profiles: skip", "Новые профили приложений сами не открывают порты."),
        );
      }
      lines.push(...tableLines(fw.rules, pos[1] === "numbered"));
      return ok(lines);
    }
    if (sub === "enable") {
      const hasSsh = fw.rules.some((r) => r.action === "ALLOW" && r.port === 22);
      fw.active = true;
      const lines = [];
      if (!hasSsh)
        lines.push(
          out(
            "WARNING: no allow rule for port 22",
            "SSH ещё не разрешён. На живом сервере эта команда оборвала бы твою сессию.",
            "warn",
          ),
        );
      lines.push(
        out(
          "Firewall is active and enabled on system startup",
          "Фильтр включён и поднимется снова после перезагрузки web01.",
          "ok",
        ),
      );
      return ok(lines);
    }
    if (sub === "disable") {
      fw.active = false;
      return ok([
        out(
          "Firewall stopped and disabled on system startup",
          "Фильтр выключен. Порты снова доступны снаружи, как будто ufw нет.",
          "warn",
        ),
      ]);
    }
    if (sub === "reload") {
      if (!fw.active)
        return ok([
          out(
            "Firewall not enabled (skipping reload)",
            "Перечитывать нечего: фильтр выключен. Правила в конфиге при этом не стираются.",
          ),
        ]);
      return ok([out("Firewall reloaded", "Ядро заново применило текущие правила ufw.")]);
    }
    if (sub === "default") {
      const policy = pos[1];
      const dir = pos[2];
      if ((policy !== "allow" && policy !== "deny") || (dir !== "incoming" && dir !== "outgoing"))
        return fail([
          err(
            "ERROR: Invalid syntax",
            "Нужно так: ufw default deny incoming или ufw default allow outgoing.",
          ),
        ]);
      if (dir === "incoming") fw.defIn = policy;
      else fw.defOut = policy;
      const which = dir === "incoming" ? "incoming" : "outgoing";
      return ok([
        out(
          "Default " + which + " policy changed to '" + policy + "'",
          which === "incoming"
            ? "Входящие по умолчанию: " + policy + ". Разрешено будет только то, что ты добавишь через allow."
            : "Исходящие по умолчанию: " + policy + ". Для сервера обычно оставляют allow.",
        ),
        out(
          "(be sure to update your rules accordingly)",
          "Напоминание: проверь, что SSH и сайт всё ещё разрешены, иначе default deny их закроет.",
        ),
      ]);
    }
    if (sub === "allow" || sub === "deny") {
      const spec = parseSpec(pos.slice(1));
      if (!spec)
        return fail([
          err(
            "ERROR: Invalid syntax",
            "Укажи порт: ufw allow 80/tcp или ufw allow from 10.20.0.0/24 to any port 22 proto tcp.",
          ),
        ]);
      const rule = { action: sub === "allow" ? "ALLOW" : "DENY", ...spec };
      if (fw.rules.some((r) => sameRule(r, rule)))
        return ok([
          out("Skipping adding existing rule", "Такое правило уже есть, копия не нужна."),
        ]);
      fw.rules.push(rule);
      const what =
        rule.action === "ALLOW"
          ? "Разрешён порт " + rule.port + "/" + rule.proto + " с адреса " + rule.from + "."
          : "Явный запрет порта " + rule.port + "/" + rule.proto + " с адреса " + rule.from + ".";
      return ok([
        out(
          "Rules updated",
          what + " Пока статус inactive, в таблице status это правило не показывают.",
        ),
      ]);
    }
    if (sub === "delete") {
      const num = /^[0-9]+$/.test(pos[1] || "") ? Number(pos[1]) : 0;
      if (num) {
        if (num < 1 || num > fw.rules.length)
          return fail([
            err(
              "ERROR: Could not delete rule " + num,
              "Номера смотри в sudo ufw status numbered. Такого номера сейчас нет.",
            ),
          ]);
        const gone = fw.rules.splice(num - 1, 1)[0];
        return ok([
          out(
            "Rule deleted",
            "Удалено правило " + ruleLabel(gone) + " " + gone.action + " с " + gone.from + ".",
          ),
        ]);
      }
      const actionWord = pos[1];
      if (actionWord !== "allow" && actionWord !== "deny")
        return fail([
          err(
            "ERROR: Invalid syntax",
            "Удали по номеру (ufw delete 2) или так: ufw delete allow 5432/tcp.",
          ),
        ]);
      const spec = parseSpec(pos.slice(2));
      if (!spec)
        return fail([
          err("ERROR: Invalid syntax", "После delete allow укажи порт, например 5432/tcp."),
        ]);
      const want = actionWord === "allow" ? "ALLOW" : "DENY";
      const idx = fw.rules.findIndex(
        (r) => r.action === want && r.port === spec.port && r.proto === spec.proto && (pos.join(" ").includes(" from ") ? r.from === spec.from : true),
      );
      if (idx < 0)
        return fail([
          err(
            "ERROR: Could not delete non-existent rule",
            "Такого правила нет. Сверь порт и proto с выводом ufw status.",
          ),
        ]);
      fw.rules.splice(idx, 1);
      return ok([
        out(
          "Rule deleted",
          "Правило " + actionWord + " для порта " + spec.port + "/" + spec.proto + " снято.",
        ),
      ]);
    }
    return fail([
      err("ERROR: Invalid syntax", "Не понял подкоманду. Начни с ufw status, allow, deny, default, enable или delete."),
      out(
        "usage: ufw [--force] status|enable|disable|default|allow|deny|delete",
        "Коротко, что умеет ufw в этом тренажёре.",
      ),
    ]);
  };

  EXT.cmds["fail2ban-client"] = (t, args) => {
    const denied = needRoot(t, "fail2ban-client");
    if (denied) return denied;
    const fb = t.f2b;
    if (!fb.up)
      return fail(
        [
          err(
            "Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?",
            "Служба fail2ban не запущена, клиенту некуда слать команду.",
          ),
        ],
        255,
      );
    const { pos } = parse(args);
    const jail = fb.jails.sshd;
    if (pos[0] === "status" && !pos[1])
      return ok([
        out("Status", "fail2ban отвечает. Ниже список jail, а не список забаненных адресов."),
        out("|- Number of jail:\t1", "Включён один jail. Для SSH на Ubuntu он называется sshd."),
        out("`- Jail list:\tsshd", "Дальше смотри конкретно его: fail2ban-client status sshd."),
      ]);
    if (pos[0] === "status" && pos[1]) {
      if (pos[1] !== "sshd")
        return fail(
          [
            err(
              "Sorry but the jail '" + pos[1] + "' does not exist",
              "Такого jail нет. На web01 следим за SSH через jail sshd.",
            ),
          ],
          255,
        );
      const ips = jail.banned.join(" ");
      return ok([
        out("Status for the jail: sshd", "Подробности jail, который читает неудачные входы SSH."),
        out("|- Filter", "Фильтр — как fail2ban узнаёт неудачу в журнале."),
        out(
          "|  |- Currently failed:\t" + jail.failed,
          "Сколько неудач сейчас в окне findtime. Это ещё не бан, а счётчик.",
        ),
        out("|  |- Total failed:\t" + jail.totalFailed, "Сколько неудач jail насчитал с запуска."),
        out("|  `- File list:\t" + jail.log, "Журнал, который читает jail. На Ubuntu это /var/log/auth.log."),
        out("`- Actions", "Действие — что сделать с адресом после серии неудач. Здесь это бан."),
        out("|  |- Currently banned:\t" + jail.banned.length, "Сколько адресов в бане прямо сейчас."),
        out("|  |- Total banned:\t" + jail.totalBanned, "Сколько банов было всего, включая уже снятые."),
        out(
          "`- Banned IP list:\t" + (ips || ""),
          ips ? "Эти адреса сейчас не пускают. Свой офисный адрес здесь видеть не хочется." : "Список пуст: сейчас никто не забанен.",
        ),
      ]);
    }
    if (pos[0] === "get") {
      if (pos[1] !== "sshd")
        return fail(
          [err("Sorry but the jail '" + (pos[1] || "") + "' does not exist", "Спрашивать настройки можно у jail sshd.")],
          255,
        );
      const map = { bantime: fb.bantime, findtime: fb.findtime, maxretry: fb.maxretry };
      if (!Object.prototype.hasOwnProperty.call(map, pos[2]))
        return fail([
          err(
            "Invalid command (no get action or not yet implemented)",
            "В тренажёре есть get sshd bantime, findtime и maxretry.",
          ),
        ]);
      const hints = {
        bantime: "Сколько секунд длится бан. 600 секунд — это 10 минут.",
        findtime: "Окно в секундах, за которое считают неудачи. 600 — десять минут.",
        maxretry: "Сколько неудач за findtime нужно, чтобы адрес ушёл в бан. Сейчас порог " + fb.maxretry + ".",
      };
      return ok([out(String(map[pos[2]]), hints[pos[2]])]);
    }
    if (pos[0] === "set" && (pos[2] === "banip" || pos[2] === "unbanip")) {
      if (pos[1] !== "sshd")
        return fail(
          [err("Sorry but the jail '" + (pos[1] || "") + "' does not exist", "Банить нужно в jail sshd.")],
          255,
        );
      const ip = pos[3];
      if (!validIp(ip))
        return fail([
          err(
            "Invalid command (no set action or not yet implemented)",
            "После banip нужен IPv4, например 203.0.113.50. Сеть /24 так не банят.",
          ),
        ]);
      if (pos[2] === "banip") {
        if (!jail.banned.includes(ip)) {
          jail.banned.push(ip);
          jail.totalBanned += 1;
        }
        return ok([
          out("1", "Код 1 у fail2ban-client здесь значит «адрес добавлен в бан», это не ошибка команды."),
        ]);
      }
      const i = jail.banned.indexOf(ip);
      if (i >= 0) jail.banned.splice(i, 1);
      return ok([out(i >= 0 ? "1" : "0", i >= 0 ? "Адрес снят с бана." : "Этого адреса в бане не было.")]);
    }
    return fail([
      err(
        "Invalid command (no set action or not yet implemented)",
        "Ждали status, status sshd, get sshd bantime или set sshd banip АДРЕС.",
      ),
    ]);
  };

  EXT.cmds.last = (t, args) => {
    const { pos } = parse(args);
    const nRaw = opt(args, "-n");
    let rows = (t.wtmp || []).slice();
    const who = pos.find((p) => p !== nRaw && !/^-/.test(p));
    if (who) rows = rows.filter((r) => r.user === who);
    if (nRaw != null) {
      const n = Number(nRaw);
      if (!Number.isFinite(n) || n < 0)
        return fail([err("last: invalid number of lines", "После -n нужно целое число, например last -n 5.")]);
      rows = rows.slice(0, n);
    }
    const lines = rows.map((r) => out(formatLast(r), explainLast(r)));
    lines.push(
      out(
        "wtmp begins " + (t.wtmpBegins || "Fri Dec 11 10:58:02 2026"),
        "Журнал wtmp начинается с этой даты. Более старых успешных входов здесь нет.",
      ),
    );
    return ok(lines);
  };

  function worldish(from) {
    return from === "Anywhere";
  }

  EXT.checks.secUfwPortal = (t) => {
    const fw = t.fw;
    if (!fw || !fw.active || fw.defIn !== "deny" || fw.defOut !== "allow") return false;
    const allow = (fw.rules || []).filter((r) => r.action === "ALLOW");
    const sshOffice = allow.some((r) => r.port === 22 && r.from === "10.20.0.0/24");
    const sshWorld = allow.some((r) => r.port === 22 && worldish(r.from));
    const open = (port) => allow.some((r) => r.port === port && worldish(r.from));
    const db = allow.some((r) => r.port === 5432);
    return sshOffice && !sshWorld && open(80) && open(443) && !db;
  };
}
