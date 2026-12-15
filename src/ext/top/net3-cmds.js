// Модуль «net3» (сети сисадмина): dhcpd -t, ip link (VLAN), wg / wg-quick (WireGuard), iptables (NAT).
// Миры для setup уроков: EXT.net3.dhcp(t), EXT.net3.wg(t), EXT.net3.gw(t).
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);

  EXT.stateInit.push((t) => {
    t.vl = {};
    t.wg = { up: false, cfg: null };
    t.ipt = { nat: { PREROUTING: [], INPUT: [], OUTPUT: [], POSTROUTING: [] }, filter: { INPUT: [], FORWARD: [], OUTPUT: [] } };
  });

  const DHCP_CONF = [
    "# /etc/dhcp/dhcpd.conf: DHCP офиса Реактива, сеть 10.20.0.0/24",
    'option domain-name "reaktiv.local";',
    "option domain-name-servers 10.20.0.5;",
    "default-lease-time 86400;",
    "max-lease-time 172800;",
    "authoritative;",
    "",
    "subnet 10.20.0.0 netmask 255.255.255.0 {",
    "  range 10.20.0.100 10.20.0.200;",
    "  option routers 10.20.0.1;",
    "}",
    "",
    "host buh-pc1 { hardware ethernet 52:54:00:3a:11:07; fixed-address 10.20.0.31; }",
  ].join("\n");
  const LEASES = [
    "# The format of this file is documented in the dhcpd.leases(5) manual page.",
    "lease 10.20.0.117 {",
    "  starts 2 2026/12/15 02:11:40;",
    "  ends 3 2026/12/16 02:11:40;",
    "  binding state active;",
    "  hardware ethernet 52:54:00:9c:42:e1;",
    '  client-hostname "buh-pc4";',
    "}",
    "lease 10.20.0.121 {",
    "  starts 2 2026/12/15 03:05:12;",
    "  ends 3 2026/12/16 03:05:12;",
    "  binding state active;",
    "  hardware ethernet 52:54:00:aa:bb:cc;",
    '  client-hostname "printer-2floor";',
    "}",
  ].join("\n");
  const WG_CONF = [
    "[Interface]",
    "# web01 как клиент офисного VPN",
    "PrivateKey = yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=",
    "Address = 10.99.0.15/24",
    "",
    "[Peer]",
    "# vpn.reaktiv.ru, офисный шлюз",
    "PublicKey = xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=",
    "Endpoint = vpn.reaktiv.ru:51280",
    "AllowedIPs = 10.20.0.0/24",
    "PersistentKeepalive = 25",
  ].join("\n");

  const putP = (t, p, c, own, mode) => {
    EXT.osw.mkdirs(t, p.slice(0, p.lastIndexOf("/")));
    return A().putFile(t, p, c, own, mode);
  };
  EXT.net3 = {
    DHCP_CONF,
    dhcp(t) {
      putP(t, "/etc/dhcp/dhcpd.conf", DHCP_CONF, "root", 420);
      putP(t, "/var/lib/dhcp/dhcpd.leases", LEASES, "root", 420);
      t.svc["isc-dhcp-server"] = {
        n: "isc-dhcp-server",
        d: "ISC DHCP IPv4 server",
        act: true,
        en: true,
        port: [],
        proc: "dhcpd -user dhcpd -group dhcpd -f -4 -cf /etc/dhcp/dhcpd.conf",
        log: ["Server starting service.", "DHCPACK on 10.20.0.117 to 52:54:00:9c:42:e1 (buh-pc4) via eth0"],
      };
      t.host = "gw01";
      return t;
    },
    wg(t, fixed) {
      putP(t, "/etc/wireguard/wg0.conf", fixed ? WG_CONF.replace(":51280", ":51820") : WG_CONF, "root", 384);
      return t;
    },
    gw(t) {
      t.host = "gw01";
      return t;
    },
  };

  // ---------- dhcpd -t ----------
  function dhcpCheck(text) {
    const lines = text.split("\n");
    let depth = 0;
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].replace(/#.*$/, "").trim();
      if (!s) continue;
      for (const ch of s) depth += ch === "{" ? 1 : ch === "}" ? -1 : 0;
      if (depth < 0) return { ln: i + 1, msg: "unexpected '}'" };
      const parts = s.split(/[{}]/).map((p) => p.trim());
      for (let k = 0; k < parts.length; k++) {
        const stm = parts[k];
        if (!stm) continue;
        const isHead = k < parts.length - 1 && /^(subnet|host|group|pool|shared-network|class)\b/.test(stm);
        if (isHead) continue;
        const bits = stm.split(";").map((b) => b.trim());
        if (bits[bits.length - 1]) return { ln: i + 1, msg: "semicolon expected." };
        for (const b of bits.filter(Boolean)) {
          const hw = /^hardware ethernet (\S+)$/.exec(b);
          if (hw && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(hw[1])) return { ln: i + 1, msg: "expecting a colon-separated hardware address." };
          const fa = /^fixed-address (\S+)$/.exec(b);
          if (fa && !/^(\d{1,3}\.){3}\d{1,3}$/.test(fa[1])) return { ln: i + 1, msg: "expecting IP address." };
        }
      }
    }
    if (depth !== 0) return { ln: lines.length, msg: "unexpected end of file" };
    return null;
  }
  EXT.cmds.dhcpd = (t, args) => {
    if (!args.includes("-t")) return A().fail([er("dhcpd: в тренажёре только проверка: dhcpd -t -cf /etc/dhcp/dhcpd.conf", "Сам сервер запускает systemd: sudo systemctl restart isc-dhcp-server")]);
    const ci = args.indexOf("-cf");
    const path = ci >= 0 ? args[ci + 1] : "/etc/dhcp/dhcpd.conf";
    const nd = A().node(t, path);
    const head = [
      o("Internet Systems Consortium DHCP Server 4.4.3-P1", "Версия ISC DHCP в Ubuntu 24.04."),
      o("Copyright 2004-2022 Internet Systems Consortium.", "Строка об авторских правах, на работу не влияет."),
      o("All rights reserved.", "Служебная строка."),
      o("For info, please visit https://www.isc.org/software/dhcp/", "Служебная строка."),
    ];
    if (!nd || nd.d) return { out: [...head, er("Can't open " + path + ": No such file or directory", "Нет такого файла конфигурации.")], code: 1 };
    const bad = dhcpCheck(nd.c || "");
    if (bad) {
      t.flags.dhcpOk = null;
      return {
        out: [...head, er(path + " line " + bad.ln + ": " + bad.msg, "Ошибка в строке " + bad.ln + ". Чаще всего забыта точка с запятой или скобка."), er("Configuration file errors encountered -- exiting", "Конфиг не прошёл проверку. Если сейчас перезапустить службу, она упадёт и офис останется без адресов.")],
        code: 1,
      };
    }
    t.flags.dhcpOk = nd.c;
    return A().ok([...head, o("Config file: " + path, "Какой файл проверен."), o("Database file: /var/lib/dhcp/dhcpd.leases", "Где dhcpd хранит выданные адреса (аренды)."), o("PID file: /var/run/dhcpd.pid", "Файл с номером процесса. Ошибок нет: конфиг можно применять.", "ok")]);
  };

  // ---------- ip link: VLAN ----------
  const BASE = [
    ["lo", "<LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN", "link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00", "Петля: сервер сам с собой."],
    ["eth0", "<BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP", "link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff", "Физический порт. Для VLAN он подключён к trunk-порту коммутатора."],
  ];
  function linkLines(t, only, det) {
    const L = [];
    let n = 0;
    for (const [nm, fl, ln, ex] of BASE) {
      n++;
      if (only && only !== nm) continue;
      L.push(o(n + ": " + nm + ": " + fl + " mode DEFAULT group default qlen 1000", ex));
      L.push(o("    " + ln, "MAC-адрес интерфейса."));
    }
    for (const [nm, v] of Object.entries(t.vl)) {
      n++;
      if (only && only !== nm) continue;
      L.push(o(n + ": " + nm + "@" + v.parent + ": " + (v.up ? "<BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc noqueue state UP" : "<BROADCAST,MULTICAST> mtu 1500 qdisc noop state DOWN") + " mode DEFAULT group default qlen 1000", "VLAN-интерфейс поверх " + v.parent + (v.up ? ", включён." : ", выключен: нужен ip link set " + nm + " up."), v.up ? "ok" : "warn"));
      L.push(o("    link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff", "MAC тот же, что у " + v.parent + ": это логический интерфейс на том же порту."));
      if (det) L.push(o("    vlan protocol 802.1Q id " + v.id + " <REORDER_HDR>", "Кадры уходят с тегом 802.1Q, номер VLAN " + v.id + "."));
    }
    if (t.wg.up && (!only || only === "wg0")) {
      n++;
      L.push(o(n + ": wg0: <POINTOPOINT,NOARP,UP,LOWER_UP> mtu 1420 qdisc noqueue state UNKNOWN mode DEFAULT group default qlen 1000", "Туннель WireGuard. MTU 1420: 80 байт съедают заголовки шифрования."));
      L.push(o("    link/none", "У туннеля нет MAC-адреса."));
    }
    return L;
  }
  const root = (t) => t.user === "root";
  const noPerm = () => A().fail([er("RTNETLINK answers: Operation not permitted", "Менять интерфейсы может только root. Добавь sudo.")]);
  function ipLink(t, a) {
    const det = a[0] === "-d";
    if (det) a = a.slice(1);
    a = a.slice(1);
    const sub = a[0] || "show";
    if (sub === "show" || sub === "list") {
      const nm = a[1] === "dev" ? a[2] : a[1];
      if (nm && !BASE.some((b) => b[0] === nm) && !t.vl[nm] && !(nm === "wg0" && t.wg.up)) return A().fail([er('Device "' + nm + '" does not exist.', "Такого интерфейса нет.")]);
      return A().ok(linkLines(t, nm, det));
    }
    if (sub === "add") {
      if (!root(t)) return noPerm();
      const val = (k) => {
        const i = a.indexOf(k);
        return i >= 0 ? a[i + 1] : undefined;
      };
      const parent = val("link"),
        name = val("name"),
        type = val("type"),
        id = val("id");
      if (type !== "vlan" || !parent || !name || !id) return A().fail([er('Garbage instead of arguments "' + a.join(" ") + '".', "Формат: ip link add link eth0 name eth0.20 type vlan id 20")]);
      if (!BASE.some((b) => b[0] === parent)) return A().fail([er('Cannot find device "' + parent + '"', "Нет родительского интерфейса.")]);
      if (t.vl[name]) return A().fail([er("RTNETLINK answers: File exists", "Такой интерфейс уже создан.")]);
      if (!(+id >= 1 && +id <= 4094)) return A().fail([er('Error: argument "' + id + '" is wrong: id is invalid', "Номер VLAN от 1 до 4094.")]);
      t.vl[name] = { parent, id: +id, up: false, addr: [] };
      return A().ok([]);
    }
    if (sub === "set") {
      if (!root(t)) return noPerm();
      const nm = a[1] === "dev" ? a[2] : a[1];
      if (!t.vl[nm]) return A().fail([er('Cannot find device "' + nm + '"', "Такого интерфейса нет.")]);
      if (a.includes("up")) t.vl[nm].up = true;
      if (a.includes("down")) t.vl[nm].up = false;
      return A().ok([]);
    }
    if (sub === "del" || sub === "delete") {
      if (!root(t)) return noPerm();
      const nm = a[1] === "dev" ? a[2] : a[1];
      if (!t.vl[nm]) return A().fail([er('Cannot find device "' + nm + '"', "Такого интерфейса нет.")]);
      delete t.vl[nm];
      return A().ok([]);
    }
    return A().fail([er('Command "' + sub + '" is unknown, try "ip link help".', "Подкоманды: show, add, set, del.")]);
  }
  EXT.overrides.ip = (orig) => (t, args, io) => {
    const a = args.slice();
    if (a[0] === "link" || (a[0] === "-d" && a[1] === "link")) return ipLink(t, a);
    const isAddr = a[0] === "addr" || a[0] === "address" || a[0] === "a";
    const devI = a.indexOf("dev");
    const dev = devI >= 0 ? a[devI + 1] : isAddr && a[1] === "show" ? a[2] : undefined;
    if (isAddr && dev && t.vl[dev]) {
      if (a[1] === "add") {
        if (!root(t)) return noPerm();
        if (!t.vl[dev].addr.includes(a[2])) t.vl[dev].addr.push(a[2]);
        return A().ok([]);
      }
      const v = t.vl[dev];
      const L = [o("3: " + dev + "@" + v.parent + ": " + (v.up ? "<BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc noqueue state UP" : "<BROADCAST,MULTICAST> mtu 1500 qdisc noop state DOWN") + " group default qlen 1000", "VLAN-интерфейс " + v.id + (v.up ? ", включён." : ", выключен."), v.up ? "ok" : "warn"), o("    link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff", "MAC родительского порта.")];
      for (const ad of v.addr) L.push(o("    inet " + ad + " scope global " + dev, "Адрес сервера в VLAN " + v.id + "."));
      return A().ok(L);
    }
    return orig(t, args, io);
  };

  // ---------- WireGuard ----------
  function parseWg(text) {
    const c = { peer: {} };
    let sec = "";
    for (const raw of String(text).split("\n")) {
      const s = raw.replace(/#.*$/, "").trim();
      if (!s) continue;
      if (/^\[Interface\]$/i.test(s)) sec = "i";
      else if (/^\[Peer\]$/i.test(s)) sec = "p";
      else {
        const m = /^(\w+)\s*=\s*(.+)$/.exec(s);
        if (!m) continue;
        (sec === "p" ? c.peer : c)[m[1]] = m[2].trim();
      }
    }
    return c;
  }
  const BQ = "\u0060";
  const SRV_PUB = "xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=";
  const okPeer = (c) => c.peer.PublicKey === SRV_PUB && /^(vpn\.reaktiv\.ru|203\.0\.113\.10):51820$/.test(c.peer.Endpoint || "");
  EXT.wgOk = (t) => !!(t.wg.up && t.wg.cfg && okPeer(t.wg.cfg));
  EXT.cmds["wg-quick"] = (t, args) => {
    const [act, ifc] = args;
    if (!root(t)) return A().fail([er("wg-quick must be run as root. Please enter the password for sasha to continue:", "Поднимать туннель может только root: sudo wg-quick up wg0")]);
    if (!["up", "down"].includes(act) || !ifc) return A().fail([er("Usage: wg-quick [ up | down | save | strip ] [ CONFIG_FILE | INTERFACE ]", "Формат: sudo wg-quick up wg0")]);
    const nd = A().node(t, "/etc/wireguard/" + ifc + ".conf");
    if (!nd) return A().fail([er("wg-quick: " + BQ + "/etc/wireguard/" + ifc + ".conf' does not exist", "Нет файла конфигурации туннеля.")]);
    if (act === "up") {
      if (t.wg.up) return A().fail([er("wg-quick: " + BQ + ifc + "' already exists", "Туннель уже поднят. Чтобы применить новый конфиг: down, потом up.")]);
      const c = parseWg(nd.c);
      t.wg = { up: true, cfg: c };
      return A().ok([
        o("[#] ip link add " + ifc + " type wireguard", "Создан интерфейс туннеля."),
        o("[#] wg setconf " + ifc + " /dev/fd/63", "В него загружены ключи и пиры из конфига."),
        o("[#] ip -4 address add " + (c.Address || "") + " dev " + ifc, "Адрес этого сервера внутри VPN."),
        o("[#] ip link set mtu 1420 up dev " + ifc, "Интерфейс включён, MTU 1420."),
        o("[#] ip -4 route add " + (c.peer.AllowedIPs || "") + " dev " + ifc, "Маршрут: в эту сеть ходить через туннель. Это и есть AllowedIPs."),
      ]);
    }
    if (!t.wg.up) return A().fail([er("wg-quick: " + BQ + ifc + "' is not a WireGuard interface", "Туннель и так не поднят.")]);
    t.wg = { up: false, cfg: null };
    return A().ok([o("[#] ip link delete dev " + ifc, "Интерфейс туннеля удалён.")]);
  };
  EXT.cmds.wg = (t, args, io) => {
    const sub = args[0] || "show";
    if (sub === "genkey") return A().ok([o("eGx0b2ZmZXJ0ZXN0a2V5Zm9ycmVha3RpdnRyYWluZXI=", "Новый закрытый ключ. Его никому не показывают и не коммитят в git.")]);
    if (sub === "pubkey") {
      if (!io.stdin) return A().fail([er("wg: Unable to read private key from stdin", "Закрытый ключ подают на вход: wg genkey | wg pubkey")]);
      return A().ok([o("Hn3oNw1qJ9zE3wqQGkWm2T2N0n0X3p6Kpq5m3l2rVhE=", "Открытый ключ: его отдают второй стороне в секцию [Peer].")]);
    }
    if (sub !== "show") return A().fail([er("Invalid subcommand: " + BQ + sub + "'", "Подкоманды: show, genkey, pubkey.")]);
    if (!root(t)) return A().fail([er("Unable to access interface: Operation not permitted", "Смотреть состояние туннеля может root: sudo wg show")]);
    if (!t.wg.up) return A().ok([]);
    const c = t.wg.cfg,
      good = okPeer(c);
    return A().ok([
      o("interface: wg0", "Туннель wg0."),
      o("  public key: Hn3oNw1qJ9zE3wqQGkWm2T2N0n0X3p6Kpq5m3l2rVhE=", "Открытый ключ этого сервера."),
      o("  private key: (hidden)", "Закрытый ключ не показывается."),
      o("  listening port: 41894", "На каком UDP-порту клиент ждёт ответов."),
      o("", ""),
      o("peer: " + (c.peer.PublicKey || ""), "Вторая сторона туннеля, узнаётся по открытому ключу."),
      o("  endpoint: " + (c.peer.Endpoint || "").replace("vpn.reaktiv.ru", "203.0.113.10"), "Куда шлём UDP. У сервера порт 51820." + (good ? "" : " Здесь порт другой: пакеты уходят в пустоту."), good ? undefined : "err"),
      o("  allowed ips: " + (c.peer.AllowedIPs || ""), "Какие адреса пускать через этого пира и в туннель."),
      ...(good ? [o("  latest handshake: 9 seconds ago", "Рукопожатие было только что: ключи и адрес верны, туннель работает.", "ok")] : []),
      o("  transfer: " + (good ? "1.48 KiB received, 1.21 KiB sent" : "0 B received, 2.89 KiB sent"), good ? "Трафик идёт в обе стороны." : "Отправляем, но ничего не получаем: сервер не отвечает. Нет строки latest handshake.", good ? "ok" : "err"),
      o("  persistent keepalive: every 25 seconds", "Каждые 25 секунд пустой пакет, чтобы NAT по дороге не забыл соединение."),
    ]);
  };

  // ---------- iptables ----------
  function ruleRow(r) {
    const g = (k) => {
      const i = r.indexOf(k);
      return i >= 0 ? r[i + 1] : undefined;
    };
    const tgt = g("-j") || "";
    const prot = g("-p") || "all";
    let extra = "";
    if (g("--dport")) extra += prot + " dpt:" + g("--dport") + " ";
    if (g("--to-destination")) extra += "to:" + g("--to-destination");
    if (g("--to-source")) extra += "to:" + g("--to-source");
    return tgt.padEnd(11) + prot.padEnd(5) + "--  " + (g("-s") || "0.0.0.0/0").padEnd(21) + (g("-d") || "0.0.0.0/0").padEnd(21) + extra.trim();
  }
  EXT.cmds.iptables = (t, args) => {
    if (!root(t)) return A().fail([er("iptables v1.8.10 (nf_tables): Could not fetch rule set generation id: Permission denied (you must be root)", "Правила файрвола читает и меняет только root. Добавь sudo.")]);
    const a = args.slice();
    let table = "filter";
    const ti = a.indexOf("-t");
    if (ti >= 0) {
      table = a[ti + 1];
      a.splice(ti, 2);
    }
    const T = t.ipt[table];
    if (!T) return A().fail([er("iptables v1.8.10 (nf_tables): table '" + table + "' does not exist", "Таблицы: filter (по умолчанию) и nat.")]);
    const act = a.find((x) => /^-(A|D|L|S|F|I)$/.test(x)) || "";
    const ai = a.indexOf(act);
    const chain = ai >= 0 && a[ai + 1] && !a[ai + 1].startsWith("-") ? a[ai + 1] : null;
    if (act === "-L" || act === "-S") {
      if (chain && !T[chain]) return A().fail([er("iptables: No chain/target/match by that name.", "Такой цепочки в таблице " + table + " нет.")]);
      const chains = chain ? [chain] : Object.keys(T);
      const L = [];
      for (const ch of chains) {
        if (act === "-S") {
          L.push(o("-P " + ch + " ACCEPT", "Политика цепочки " + ch + " по умолчанию: пропускать."));
          for (const r of T[ch]) L.push(o("-A " + ch + " " + r.join(" "), "Правило в цепочке " + ch + " в той форме, как его добавляли."));
          continue;
        }
        L.push(o("Chain " + ch + " (policy ACCEPT)", ch === "POSTROUTING" ? "POSTROUTING: пакет уже выходит из сервера. Здесь делают SNAT и MASQUERADE." : ch === "PREROUTING" ? "PREROUTING: пакет только пришёл. Здесь делают DNAT, проброс порта." : ch === "FORWARD" ? "FORWARD: транзитные пакеты, которые идут сквозь сервер." : "Цепочка " + ch + "."));
        L.push(o("target     prot opt source               destination", "Заголовок: действие, протокол, откуда, куда."));
        for (const r of T[ch]) L.push(o(ruleRow(r), r.includes("MASQUERADE") ? "Подмена адреса источника на адрес выходного интерфейса: так офис ходит в интернет с одного IP." : r.includes("DNAT") ? "Проброс: пришедшее на этот порт отправить на внутренний сервер." : "Правило."));
        L.push(o("", ""));
      }
      return A().ok(L);
    }
    if (act === "-F") {
      for (const ch of chain ? [chain] : Object.keys(T)) T[ch] = [];
      return A().ok([]);
    }
    if (act === "-A" || act === "-D" || act === "-I") {
      if (!chain || !T[chain]) return A().fail([er("iptables: No chain/target/match by that name.", "Укажи цепочку: в nat это PREROUTING или POSTROUTING.")]);
      const rule = a.filter((x, i) => i !== ai && i !== ai + 1);
      if (rule.indexOf("-j") < 0) return A().fail([er("iptables v1.8.10 (nf_tables): no command specified", "Нужно действие: -j MASQUERADE, -j DNAT, -j ACCEPT.")]);
      const tgt = rule[rule.indexOf("-j") + 1];
      if (["MASQUERADE", "DNAT", "SNAT"].includes(tgt) && table !== "nat") return A().fail([er("iptables v1.8.10 (nf_tables): Couldn't load target " + BQ + tgt + "':No such file or directory", "NAT-правила живут в таблице nat: добавь -t nat.")]);
      if ((tgt === "MASQUERADE" || tgt === "SNAT") && chain !== "POSTROUTING") return A().fail([er("iptables v1.8.10 (nf_tables): RULE_APPEND failed (Invalid argument): rule in chain " + chain, tgt + " работает только в цепочке POSTROUTING.")]);
      if (tgt === "DNAT" && !["PREROUTING", "OUTPUT"].includes(chain)) return A().fail([er("iptables v1.8.10 (nf_tables): RULE_APPEND failed (Invalid argument): rule in chain " + chain, "DNAT работает в PREROUTING (или OUTPUT).")]);
      if (act === "-D") {
        const i = T[chain].findIndex((r) => r.join(" ") === rule.join(" "));
        if (i < 0) return A().fail([er("iptables: Bad rule (does a matching rule exist in that chain?).", "Такого правила нет.")]);
        T[chain].splice(i, 1);
      } else if (act === "-I") T[chain].unshift(rule);
      else T[chain].push(rule);
      return A().ok([]);
    }
    return A().fail([er("iptables v1.8.10 (nf_tables): no command specified", "Нужно действие: -L (показать), -A (добавить), -D (удалить).")]);
  };
}
