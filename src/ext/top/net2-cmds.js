// dig, traceroute, ipcalc и узкие ветки ping/ss для модуля net2.
const { out, err, ok, fail, node, opt, withoutOpts } = EXT.api;

const ZONE_A = {
  "portal.reaktiv.ru": "10.20.1.15",
  "web01.reaktiv.ru": "10.20.1.15",
  "web02.reaktiv.ru": "10.20.1.16",
  "app01.reaktiv.ru": "10.20.2.10",
  "db01.reaktiv.ru": "10.20.3.7",
  "bastion.reaktiv.ru": "10.20.0.10",
  "ns1.reaktiv.ru": "10.20.0.53",
  "ya.ru": "77.88.44.242",
  "google.com": "142.250.74.14",
  "dns.google": "8.8.8.8",
};
const ZONE_CNAME = {
  "www.reaktiv.ru": "portal.reaktiv.ru",
};
const ZONE_NS = {
  "reaktiv.ru": "ns1.reaktiv.ru",
};
const PUBLIC = new Set(["ya.ru", "google.com", "dns.google"]);

function normName(name) {
  return String(name || "").replace(/\.$/, "").toLowerCase();
}

function parseIp(s) {
  const p = String(s).split(".");
  if (p.length !== 4) return null;
  const n = p.map((x) => (/^\d+$/.test(x) ? Number(x) : NaN));
  if (n.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return null;
  return ((n[0] * 256 + n[1]) * 256 + n[2]) * 256 + n[3];
}

function ipStr(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

function maskOf(prefix) {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

function prefixOfMask(mask) {
  const bits = (mask >>> 0).toString(2).padStart(32, "0");
  if (!/^1*0*$/.test(bits)) return -1;
  const i = bits.indexOf("0");
  return i === -1 ? 32 : i;
}

function resolvConf(t) {
  const nd = node(t, "/etc/resolv.conf");
  const text = nd && !nd.d ? nd.c : "";
  const servers = [...text.matchAll(/^nameserver\s+(\S+)/gm)].map((m) => m[1]);
  const search = (text.match(/^search\s+(\S.*)$/m) || [])[1] || "";
  return {
    servers: servers.length ? servers : ["10.20.0.53"],
    domains: search ? search.trim().split(/\s+/) : [],
  };
}

function hostsLookup(t, name) {
  const nd = node(t, "/etc/hosts");
  if (!nd || nd.d) return null;
  const want = normName(name);
  for (const line of nd.c.split("\n")) {
    const s = line.replace(/#.*/, "").trim();
    if (!s) continue;
    const parts = s.split(/\s+/);
    if (parts.slice(1).some((h) => normName(h) === want)) return parts[0];
  }
  return null;
}

function serverKind(server) {
  if (server === "10.20.0.53" || server === "127.0.0.53") return "company";
  if (server === "8.8.8.8" || server === "8.8.4.4" || server === "1.1.1.1") return "public";
  return "dead";
}

function seenBy(fqdn, kind) {
  if (kind === "public" && !PUBLIC.has(fqdn)) return { nx: true };
  if (ZONE_CNAME[fqdn]) return { cname: ZONE_CNAME[fqdn] };
  if (ZONE_A[fqdn] || ZONE_NS[fqdn]) return { a: ZONE_A[fqdn] || null, ns: ZONE_NS[fqdn] || null };
  return { nx: true };
}

function candidates(t, name, useSearch) {
  const n = normName(name);
  if (!n) return [];
  if (!useSearch || n.includes(".")) return [n];
  const { domains } = resolvConf(t);
  return [...domains.map((d) => n + "." + d), n];
}

// type A follows CNAME once. Other types do not invent records.
function lookup(fqdn, type, kind) {
  const v = seenBy(fqdn, kind);
  if (v.nx) return { status: "NXDOMAIN", name: fqdn, rr: [] };
  if (type === "A" && v.cname) {
    const next = seenBy(v.cname, kind);
    const rr = [{ name: fqdn, type: "CNAME", data: v.cname + "." }];
    if (next.a) rr.push({ name: v.cname, type: "A", data: next.a });
    return { status: "NOERROR", name: fqdn, rr };
  }
  if (type === "CNAME" && v.cname) return { status: "NOERROR", name: fqdn, rr: [{ name: fqdn, type: "CNAME", data: v.cname + "." }] };
  if (type === "A" && v.a) return { status: "NOERROR", name: fqdn, rr: [{ name: fqdn, type: "A", data: v.a }] };
  if (type === "NS" && v.ns) return { status: "NOERROR", name: fqdn, rr: [{ name: fqdn, type: "NS", data: v.ns + "." }] };
  if (type === "AAAA" && (v.a || v.cname || v.ns)) return { status: "NOERROR", name: fqdn, rr: [] };
  if ((type === "CNAME" || type === "NS") && (v.a || v.cname || v.ns)) return { status: "NOERROR", name: fqdn, rr: [] };
  return { status: "NXDOMAIN", name: fqdn, rr: [] };
}

function askDns(t, name, type, useSearch, serverOpt) {
  const { servers } = resolvConf(t);
  const list = serverOpt ? [serverOpt] : servers;
  const names = candidates(t, name, useSearch);
  let lastDead = null;
  for (const server of list) {
    const kind = serverKind(server);
    if (kind === "dead") {
      lastDead = server;
      continue;
    }
    let result = null;
    for (const fqdn of names) {
      const hit = lookup(fqdn, type, kind);
      result = { server, ...hit };
      if (hit.status !== "NXDOMAIN" || hit.rr.length) break;
      result = { server, ...hit };
    }
    return result;
  }
  return { error: "timeout", server: lastDead || list[0] || "127.0.0.53" };
}

function dnsIp(t, name) {
  const r = askDns(t, name, "A", true, null);
  if (r.error) return r;
  const a = (r.rr || []).find((x) => x.type === "A");
  if (!a) return { error: r.status === "NXDOMAIN" ? "nxdomain" : "nodata" };
  return { ip: a.data };
}

function digLine(name, type, data) {
  const ttl = name.endsWith("reaktiv.ru") || name === "reaktiv.ru" ? 300 : 180;
  const owner = name.endsWith(".") ? name : name + ".";
  return `${owner}\t${ttl}\tIN\t${type}\t${data}`;
}

EXT.cmds.dig = (t, args) => {
  let server = null;
  let short = false;
  let useSearch = false;
  const pos = [];
  for (const a of args) {
    if (a === "+short") short = true;
    else if (a === "+search") useSearch = true;
    else if (a.startsWith("+"))
      return fail([err("dig: invalid option: " + a, "В тренажёре работают +short и +search. Остальные плюс-опции не включены.")]);
    else if (a.startsWith("@")) {
      server = a.slice(1);
      if (!server) return fail([err("dig: no nameserver given", "После @ нужен адрес сервера: dig @10.20.0.53 portal.reaktiv.ru")]);
    } else pos.push(a);
  }
  if (!pos.length) return fail([err("dig: usage: dig [@server] name [type]", "Укажи имя: dig portal.reaktiv.ru")]);
  const name = pos[0];
  const type = (pos[1] || "A").toUpperCase();
  if (!["A", "AAAA", "CNAME", "NS"].includes(type))
    return fail([err("dig: unknown query type: " + type, "Тип записи: A, AAAA, CNAME или NS.")]);
  if (pos.length > 2) return fail([err("dig: extra arguments", "Достаточно имени и, если нужно, одного типа записи.")]);

  const r = askDns(t, name, type, useSearch, server);
  if (r.error === "timeout")
    return fail(
      [
        err(
          ";; communications error to " + r.server + "#53: timed out",
          "DNS-сервер " + r.server + " не ответил. Пока он молчит, имя в адрес не превратить.",
        ),
        err(";; no servers could be reached", "Ни один nameserver из запроса не ответил. Проверь /etc/resolv.conf или спроси @10.20.0.53."),
      ],
      9,
    );

  const rr = r.rr || [];
  if (short) {
    // Настоящий dig +short при пустом ответе ничего не печатает.
    if (!rr.length) return ok([]);
    return ok(
      rr.map((x) =>
        out(
          x.data,
          x.type === "CNAME"
            ? "Короткий ответ: это псевдоним, дальше dig обычно показывает и адрес цели."
            : "Короткий ответ записи " + x.type + ": адрес или цель без служебного текста.",
        ),
      ),
    );
  }

  const qShown = (r.name || normName(name)) + ".";
  const lines = [
    out(
      "; <<>> DiG 9.18.28-0ubuntu0.24.04.1-Ubuntu <<>> " + args.join(" "),
      "dig повторяет команду. Пакет в Ubuntu 24.04 — bind9-dnsutils.",
    ),
    out(";; global options: +cmd", "Служебная пометка: в вывод включена сама команда."),
    out(";; Got answer:", "Сервер DNS прислал ответ, сеть до него жива."),
    out(
      ";; ->>HEADER<<- opcode: QUERY, status: " + r.status + ", id: 42817",
      r.status === "NOERROR"
        ? "NOERROR: запрос понят. Пустой ANSWER при этом значит «имени нет записи такого типа», а не «имени нет»."
        : "NXDOMAIN: такого имени в этой зоне нет. Это не таймаут и не обрыв сети.",
    ),
    out(
      ";; flags: qr rd ra; QUERY: 1, ANSWER: " + rr.length + ", AUTHORITY: 0, ADDITIONAL: 1",
      "qr — это ответ, rd/ra — рекурсия включена. Число ANSWER — сколько строк с данными ниже.",
    ),
    out(";; OPT PSEUDOSECTION:", "Служебное расширение EDNS, на сам адрес не влияет."),
    out("; EDNS: version: 0, flags:; udp: 1232", "Сервер готов принять DNS-пакет размером до 1232 байт."),
    out(";; QUESTION SECTION:", "Повтор вопроса: что именно спросили."),
    out(";" + qShown + "\t\tIN\t" + type, "Имя, класс IN (интернет) и тип записи " + type + "."),
  ];
  if (rr.length) {
    lines.push(out(";; ANSWER SECTION:", "Дальше полезные записи ответа."));
    for (const x of rr)
      lines.push(
        out(
          digLine(x.name, x.type, x.data),
          x.type === "A"
            ? "Запись A: имя " + x.name + " сейчас указывает на IPv4 " + x.data + "."
            : x.type === "CNAME"
              ? "Запись CNAME: " + x.name + " — псевдоним, настоящее имя — " + x.data
              : "Запись " + x.type + ": " + x.data,
        ),
      );
  }
  lines.push(
    out(";; Query time: " + (serverKind(r.server) === "public" ? "18" : "4") + " msec", "Сколько миллисекунд занял запрос."),
    out(
      ";; SERVER: " + r.server + "#53(" + r.server + ") (UDP)",
      "Кто ответил: адрес DNS, порт 53, протокол UDP. Это не адрес сайта.",
    ),
    out(";; WHEN: Sun Dec 13 22:57:01 +05 2026", "Метка времени ответа. У серверов в Перми пояс +05."),
    out(";; MSG SIZE  rcvd: " + (48 + rr.length * 28), "Сколько байт занял ответ целиком."),
  );
  return ok(lines);
};

function hopIps(ip) {
  if (ip.startsWith("10.20.1.")) return [ip];
  if (ip.startsWith("10.20.0.")) return ["10.20.1.1", ip];
  if (ip.startsWith("10.20.")) return ["10.20.1.1", "10.20.0.1", ip];
  if (ip === "10.20.9.9") return ["10.20.1.1", "10.20.0.1", null];
  return ["10.20.1.1", "10.20.0.1", ip];
}

EXT.cmds.traceroute = (t, args) => {
  const numeric = args.some((a) => a === "-n");
  const host = args.find((a) => !a.startsWith("-"));
  if (!host) return fail([err("traceroute: missing host", "Укажи, до кого строить путь: traceroute db01 или traceroute -n 10.20.3.7")]);
  if (args.some((a) => a.startsWith("-") && a !== "-n"))
    return fail([err("traceroute: unknown flag", "В тренажёре у traceroute есть ключ -n (не резолвить имена прыжков).")]);

  let ip = parseIp(host) !== null ? host : null;
  let label = host;
  if (!ip) {
    const fromHosts = hostsLookup(t, host);
    if (fromHosts) ip = fromHosts;
    else {
      const dns = dnsIp(t, host);
      if (dns.error === "timeout")
        return fail([
          err(
            "traceroute: " + host + ": Temporary failure in name resolution",
            "Имя не превратилось в адрес: DNS из /etc/resolv.conf не ответил, а в /etc/hosts этой строки нет.",
          ),
        ]);
      if (!dns.ip)
        return fail([
          err(
            host + ": Name or service not known",
            "Ни /etc/hosts, ни DNS не знают такое имя. Проверь опечатку или dig.",
          ),
        ]);
      ip = dns.ip;
    }
  }
  const hops = hopIps(ip);
  const times = [
    ["0.412 ms", "0.388 ms", "0.361 ms"],
    ["1.104 ms", "1.066 ms", "0.991 ms"],
    ["1.874 ms", "1.821 ms", "1.790 ms"],
  ];
  const lines = [
    out(
      "traceroute to " + label + " (" + ip + "), 30 hops max, 60 byte packets",
      "Цель " + label + " — это адрес " + ip + ". Дальше каждый прыжок — один маршрутизатор по пути.",
    ),
  ];
  hops.forEach((hop, i) => {
    const n = String(i + 1).padStart(2, " ");
    if (!hop) {
      lines.push(out(n + "  * * *", "На этом прыжке никто не ответил. Хост недоступен или пакеты по дороге выбрасывают."));
      return;
    }
    const shown = numeric ? hop : hop + " (" + hop + ")";
    let why = "Прыжок " + (i + 1) + ": пакет прошёл через " + hop + ".";
    if (hop === ip && hops.length === 1) why = "Единственный прыжок — сама цель. Хост в сети 10.20.1.0/24, шлюз не нужен.";
    else if (hop === "10.20.1.1") why = "Первый прыжок — шлюз по умолчанию web01. Чужие сети начинаются за ним.";
    else if (hop === "10.20.0.1") why = "Маршрутизатор ядра: через него web01 ходит в другие подсети Реактива, включая сеть db01.";
    else if (hop === ip) why = "Последний прыжок — адрес назначения " + ip + ". Путь до хоста собран.";
    lines.push(out(n + "  " + shown + "  " + times[i][0] + "  " + times[i][1] + "  " + times[i][2], why));
  });
  return ok(lines);
};

function ipClass(ip) {
  const a = ip >>> 24;
  if (a < 128) return "A";
  if (a < 192) return "B";
  if (a < 224) return "C";
  if (a < 240) return "D";
  return "E";
}

function isPrivate(ip) {
  const a = ip >>> 24;
  const b = (ip >>> 16) & 255;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

EXT.cmds.ipcalc = (t, args) => {
  const pos = args.filter((a) => !a.startsWith("-"));
  if (args.some((a) => a.startsWith("-")))
    return fail([err("ipcalc: unknown option", "Пиши адрес и префикс без ключей: ipcalc 10.20.1.15/24")]);
  if (!pos.length) return fail([err("ipcalc: ip address expected", "Нужен адрес и маска: ipcalc 10.20.1.15/24")]);
  if (pos.length > 2) return fail([err("ipcalc: extra arguments", "Достаточно адреса/префикса или адреса и маски.")]);

  let addr = pos[0];
  let prefix = null;
  const slash = addr.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/);
  if (slash) {
    addr = slash[1];
    prefix = Number(slash[2]);
  } else if (pos[1]) {
    const m = parseIp(pos[1]);
    if (m === null) return fail([err("ipcalc: bad netmask: " + pos[1], "Маска должна быть вида 255.255.255.0 или префиксом /24.")]);
    prefix = prefixOfMask(m);
    if (prefix < 0) return fail([err("ipcalc: bad netmask: " + pos[1], "В маске единицы должны идти подряд с начала, без дырок.")]);
  }
  const ip = parseIp(addr);
  if (ip === null) return fail([err("ipcalc: bad IPv4 address: " + addr, "Адрес IPv4 — четыре числа от 0 до 255.")]);
  if (prefix === null) return fail([err("ipcalc: prefix expected", "Добавь длину маски: ipcalc 10.20.1.15/24. Без неё непонятно, где граница сети.")]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32)
    return fail([err("ipcalc: bad prefix: " + prefix, "Префикс — число от 0 до 32. У сети web01 это /24.")]);

  const mask = maskOf(prefix);
  const network = (ip & mask) >>> 0;
  const wildcard = (~mask) >>> 0;
  const broadcast = (network | wildcard) >>> 0;
  const total = 2 ** (32 - prefix);
  const hosts = prefix >= 31 ? total : total - 2;
  const hostMin = prefix >= 31 ? network : (network + 1) >>> 0;
  const hostMax = prefix >= 31 ? broadcast : (broadcast - 1) >>> 0;
  const kind = "Class " + ipClass(ip) + (isPrivate(ip) ? ", Private Internet" : "");
  const row = (k, v) => k.padEnd(12) + v;

  return ok([
    out(row("Address:", ipStr(ip)), "Адрес, который ты передал. Сам по себе он ещё не говорит, какая это сеть."),
    out(
      row("Netmask:", ipStr(mask) + " = " + prefix),
      "Маска: " + prefix + " единиц слева — номер сети, остальные биты — номер хоста. /24 — это 255.255.255.0.",
    ),
    out(row("Wildcard:", ipStr(wildcard)), "Инверсия маски. В ACL её иногда пишут вместо маски, для обычного адреса она не нужна."),
    out("=>", "Ниже уже не ввод, а результат: границы сети."),
    out(
      row("Network:", ipStr(network) + "/" + prefix),
      "Номер сети. Хосты с одним и тем же Network и одной маской видят друг друга без шлюза.",
    ),
    out(row("HostMin:", ipStr(hostMin)), prefix >= 31 ? "Первый адрес диапазона." : "Первый адрес, который можно назначить машине. Номер сети (.0 при /24) сюда не входит."),
    out(row("HostMax:", ipStr(hostMax)), prefix >= 31 ? "Последний адрес диапазона." : "Последний адрес для машины. Broadcast на хост не назначают."),
    out(
      row("Broadcast:", ipStr(broadcast)),
      "Широковещательный адрес: пакет на него получат все хосты этой сети. Для /24 это последний адрес, обычно .255.",
    ),
    out(
      row("Hosts/Net:", String(hosts).padEnd(20) + kind),
      "Hosts/Net — сколько адресов можно отдать машинам (" +
        hosts +
        "), уже без номера сети и broadcast. " +
        kind +
        " — старая классовая пометка, граница сети берётся из /" +
        prefix +
        ", а не из неё.",
    ),
  ]);
};

function pingOk(host, ip, count, tip) {
  const local = ip.startsWith("10.") || ip.startsWith("127.");
  const lines = [out("PING " + host + " (" + ip + ") 56(84) bytes of data.", "Начинаем отправлять пакеты на " + ip + ".")];
  for (let i = 1; i <= count; i++)
    lines.push(
      out(
        "64 bytes from " + ip + ": icmp_seq=" + i + " ttl=" + (local ? 64 : 56) + " time=" + (local ? "0.41" : "12.3") + " ms",
        "Ответ пришёл за указанное время (time): связь до " + ip + " есть.",
      ),
    );
  lines.push(
    out("--- " + host + " ping statistics ---", "Итоги проверки."),
    out(count + " packets transmitted, " + count + " received, 0% packet loss", "Все пакеты вернулись: хост доступен.", "ok"),
  );
  if (tip)
    lines.push(
      out(
        "(в тренажёре ping останавливается сам; в жизни — Ctrl+C или ключ -c 4)",
        "Без -c настоящий ping работает, пока его не остановить.",
        "tip",
      ),
    );
  return ok(lines);
}

// Имена, которых нет в старом ping: /etc/hosts, затем DNS. Известные адреса и «битый» 10.20.9.9 не трогаем.
EXT.overrides.ping = (orig) => (t, args, io) => {
  const host = withoutOpts(args, ["-c", "-W", "-w"]).find((a) => !a.startsWith("-"));
  const pass = !host || parseIp(host) !== null || host === "localhost" || host === "db02" || host === "10.20.9.9";
  if (pass) return orig(t, args, io);
  const count = Math.min(5, +(opt(args, "-c") || 4));
  const tip = !opt(args, "-c");
  const fromHosts = hostsLookup(t, host);
  if (fromHosts && parseIp(fromHosts) !== null) return pingOk(host, fromHosts, count, tip);
  const dns = dnsIp(t, host);
  if (dns.ip) return pingOk(host, dns.ip, count, tip);
  if (dns.error === "timeout")
    return fail([
      err(
        "ping: " + host + ": Temporary failure in name resolution",
        "Имени нет в /etc/hosts, а DNS из /etc/resolv.conf не ответил. По IP тот же хост мог бы пинговаться.",
      ),
    ]);
  return orig(t, args, io);
};

// ss -tulpn остаётся как был. Ключ -a добавляет уже установленные соединения — их в базовом ss нет.
EXT.overrides.ss = (orig) => (t, args, io) => {
  const res = orig(t, args, io);
  const showAll = args.some((a) => a.startsWith("-") && !a.startsWith("--") && a.includes("a"));
  if (!showAll || !res || !res.out) return res;
  const proc = args.some((a) => a.startsWith("-") && !a.startsWith("--") && a.includes("p"));
  const extra = [
    out(
      "ESTAB   0      0      10.20.1.15:22      10.20.0.10:51122" + (proc ? ' users:(("sshd",pid=3302,fd=4))' : ""),
      "ESTAB — установленное соединение: bastion 10.20.0.10 уже вошёл по SSH на порт 22.",
    ),
    out(
      "ESTAB   0      0      10.20.1.15:443     85.12.4.9:54022" + (proc ? ' users:(("nginx",pid=1021,fd=11))' : ""),
      "ESTAB: клиент 85.12.4.9 держит HTTPS к nginx. Слушающий LISTEN при этом тоже остаётся.",
    ),
    out(
      "TIME-WAIT 0    0      10.20.1.15:443     85.12.4.21:40110",
      "TIME-WAIT: web01 уже закрыл соединение и около 60 секунд не отдаёт эту пару портов новому клиенту.",
    ),
  ];
  return { out: res.out.concat(extra), code: res.code || 0 };
};
