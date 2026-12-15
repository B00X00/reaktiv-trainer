// Модуль «rh» (RHEL-семейство): firewall-cmd (firewalld) и sysctl.
// Мир RHEL-подобного сервера для setup: EXT.rh.world(t) — РЕД ОС 8 с включённым firewalld.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);

  const zone = (services, extra = {}) => ({ services, ports: [], sources: [], interfaces: [], rich: [], target: "default", masq: false, ...extra });
  function zones() {
    return {
      public: zone(["cockpit", "dhcpv6-client", "ssh"], { interfaces: ["eth0"] }),
      internal: zone(["cockpit", "dhcpv6-client", "mdns", "samba-client", "ssh"]),
      trusted: zone([], { target: "ACCEPT" }),
      drop: zone([], { target: "DROP" }),
      dmz: zone(["ssh"]),
    };
  }
  const SYSCTL = {
    "net.ipv4.ip_forward": "0",
    "net.ipv4.tcp_syncookies": "1",
    "net.ipv4.conf.all.rp_filter": "2",
    "net.ipv4.ip_local_port_range": "32768\t60999",
    "net.ipv4.tcp_fin_timeout": "60",
    "net.core.somaxconn": "4096",
    "vm.swappiness": "60",
    "vm.max_map_count": "65530",
    "vm.overcommit_memory": "0",
    "fs.file-max": "9223372036854775807",
    "kernel.pid_max": "4194304",
    "kernel.panic": "0",
  };
  const EXPL = {
    "net.ipv4.ip_forward": "1 — сервер пересылает чужие пакеты между сетями (нужно шлюзу, VPN, Docker и Kubernetes). 0 — не пересылает.",
    "net.ipv4.tcp_syncookies": "Защита от SYN-флуда: при переполнении очереди соединений ядро отвечает «куками».",
    "net.ipv4.conf.all.rp_filter": "Проверка обратного пути: отбрасывать пакеты с «чужим» адресом источника. 2 — мягкий режим.",
    "net.ipv4.ip_local_port_range": "Диапазон портов для исходящих соединений.",
    "net.ipv4.tcp_fin_timeout": "Сколько секунд держать полузакрытое соединение.",
    "net.core.somaxconn": "Максимальная длина очереди ещё не принятых соединений у слушающего сокета.",
    "vm.swappiness": "Насколько охотно ядро уходит в swap: 0..200, по умолчанию 60.",
    "vm.max_map_count": "Сколько областей памяти может быть у процесса. Elasticsearch требует не меньше 262144.",
    "vm.overcommit_memory": "Как ядро обещает память программам: 0 — эвристика, 1 — всегда да, 2 — строго.",
    "fs.file-max": "Предел открытых файлов на всю систему.",
    "kernel.pid_max": "Максимальный номер процесса.",
    "kernel.panic": "Через сколько секунд перезагрузиться после kernel panic (0 — не перезагружаться).",
  };

  EXT.stateInit.push((t) => {
    t.sc = Object.assign({}, SYSCTL);
    t.fwd = null;
  });
  function sysctlFiles(t) {
    if (!A().node(t, "/etc/sysctl.d")) A().putDir(t, "/etc/sysctl.d", "root");
    A().putFile(t, "/etc/sysctl.conf", "# /etc/sysctl.conf - настройки ядра\n# Свои значения лучше класть в /etc/sysctl.d/*.conf\n#net.ipv4.ip_forward=1", "root", 420);
    A().putFile(t, "/etc/sysctl.d/10-network-security.conf", "# Включено в Ubuntu по умолчанию\nnet.ipv4.conf.default.rp_filter=2\nnet.ipv4.conf.all.rp_filter=2", "root", 420);
    return t;
  }

  EXT.rh = {
    sysctlFiles,
    world(t) {
      sysctlFiles(t);
      EXT.osw.setWorld(t, "redos");
      t.fwd = { running: true, def: "public", rt: zones(), perm: zones() };
      t.svc.firewalld = { n: "firewalld", d: "firewalld - dynamic firewall daemon", act: true, en: true, port: [], proc: "/usr/bin/python3 -s /usr/sbin/firewalld --nofork --nopid", log: ["Starting firewalld - dynamic firewall daemon...", "Started firewalld - dynamic firewall daemon."] };
      return t;
    },
  };

  // ---------- sysctl ----------
  function parseConf(text) {
    const r = [];
    for (const raw of String(text || "").split("\n")) {
      const s = raw.trim();
      if (!s || s.startsWith("#") || s.startsWith(";")) continue;
      const m = /^([\w.\-]+)\s*=\s*(.*)$/.exec(s);
      if (m) r.push([m[1], m[2].trim()]);
    }
    return r;
  }
  function applyKV(t, k, v, L) {
    if (!(k in t.sc) && !/^net\.ipv4\.conf\.default\./.test(k)) {
      L.push(er("sysctl: cannot stat /proc/sys/" + k.replace(/\./g, "/") + ": No such file or directory", "Такого параметра ядра нет: проверь опечатку."));
      return false;
    }
    t.sc[k] = v;
    L.push(o(k + " = " + v, EXPL[k] || "Значение применено."));
    return true;
  }
  EXT.cmds.sysctl = (t, args) => {
    const fl = args.filter((a) => a.startsWith("-"));
    const pos = args.filter((a) => !a.startsWith("-"));
    const L = [];
    if (fl.includes("-a") || fl.includes("--all")) {
      for (const k of Object.keys(t.sc).sort()) L.push(o(k + " = " + t.sc[k], EXPL[k] || "Параметр ядра."));
      return A().ok(L);
    }
    if (fl.includes("--system")) {
      if (t.user !== "root") return A().fail([er("sysctl: permission denied on key \"net.ipv4.conf.all.rp_filter\"", "Применять настройки ядра может только root: sudo sysctl --system")]);
      const dir = A().node(t, "/etc/sysctl.d");
      const files = dir && dir.ch ? Object.keys(dir.ch).filter((f) => f.endsWith(".conf")).sort().map((f) => "/etc/sysctl.d/" + f) : [];
      for (const f of [...files, "/etc/sysctl.conf"]) {
        L.push(o("* Applying " + f + " ...", "Читаю файл " + f + ". Файлы применяются по алфавиту, последний выигрывает."));
        for (const [k, v] of parseConf((A().node(t, f) || {}).c)) applyKV(t, k, v, L);
      }
      return A().ok(L);
    }
    if (fl.includes("-p")) {
      if (t.user !== "root") return A().fail([er("sysctl: permission denied on key", "Применять настройки ядра может только root: sudo sysctl -p файл")]);
      const f = pos[0] || "/etc/sysctl.conf";
      const nd = A().node(t, f);
      if (!nd || nd.d) return A().fail([er("sysctl: cannot open \"" + f + "\": No such file or directory", "Такого файла нет.")]);
      for (const [k, v] of parseConf(nd.c)) applyKV(t, k, v, L);
      return A().ok(L);
    }
    if (fl.includes("-w") || pos.some((p) => p.includes("="))) {
      const kv = pos.find((p) => p.includes("="));
      if (!kv) return A().fail([er("sysctl: -w requires key=value", "Формат: sudo sysctl -w net.ipv4.ip_forward=1")]);
      const [k, v] = [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)];
      if (t.user !== "root") return A().fail([er('sysctl: permission denied on key "' + k + '"', "Менять параметры ядра может только root. Добавь sudo.")]);
      const ok = applyKV(t, k, v, L);
      return ok ? A().ok(L) : A().fail(L);
    }
    if (!pos.length) return A().fail([er("sysctl: no variables specified", "Укажи параметр: sysctl net.ipv4.ip_forward. Все: sysctl -a")]);
    let bad = false;
    for (const k of pos) {
      if (!(k in t.sc)) {
        L.push(er("sysctl: cannot stat /proc/sys/" + k.replace(/\./g, "/") + ": No such file or directory", "Такого параметра нет: проверь опечатку."));
        bad = true;
      } else L.push(o(fl.includes("-n") ? t.sc[k] : k + " = " + t.sc[k], EXPL[k] || "Текущее значение параметра ядра."));
    }
    return bad ? A().fail(L) : A().ok(L);
  };

  // ---------- firewall-cmd ----------
  const SERVICES = ["ssh", "http", "https", "postgresql", "mysql", "dns", "dhcp", "dhcpv6-client", "cockpit", "mdns", "samba", "samba-client", "ntp", "kerberos", "ldap", "ldaps", "openvpn", "wireguard", "smtp", "imaps", "redis", "squid", "elasticsearch", "kibana", "jenkins", "prometheus", "grafana"];
  function listAll(t, zn, z, active) {
    const s = (k, v, e) => o("  " + k + ": " + v, e);
    return [
      o(zn + (active ? " (active)" : ""), active ? "Зона " + zn + " активна: к ней привязан интерфейс или источник." : "Зона " + zn + ": сейчас к ней ничего не привязано."),
      s("target", z.target, z.target === "default" ? "Всё, что не разрешено ниже, отклоняется." : z.target === "ACCEPT" ? "Пропускать всё. Опасно для внешнего интерфейса." : "Молча отбрасывать всё."),
      s("icmp-block-inversion", "no", "Служебная настройка ICMP, обычно не трогают."),
      s("interfaces", z.interfaces.join(" "), "Сетевые карты в этой зоне: их трафик проверяется правилами зоны."),
      s("sources", z.sources.join(" "), z.sources.length ? "Адреса-источники в этой зоне: пакеты от них идут по правилам этой зоны, а не по зоне интерфейса." : "Источники не привязаны."),
      s("services", z.services.join(" "), "Разрешённые сервисы. Сервис — это имя набора портов, например http = 80/tcp."),
      s("ports", z.ports.join(" "), z.ports.length ? "Порты, открытые числом." : "Открытых числом портов нет."),
      s("protocols", "", "Разрешённые протоколы целиком (редко)."),
      s("forward", "yes", "Пересылка между интерфейсами этой зоны."),
      s("masquerade", z.masq ? "yes" : "no", "NAT для исходящих: подмена адреса источника."),
      s("forward-ports", "", "Пробросы портов (DNAT)."),
      s("source-ports", "", "Разрешённые порты источника (редко)."),
      s("icmp-blocks", "", "Заблокированные типы ICMP."),
      s("rich rules", "", z.rich.length ? "Расширенные правила ниже." : "Расширенных правил нет."),
      ...z.rich.map((r) => o("\t" + r, "Расширенное правило: условие по источнику, порту и действие.")),
    ];
  }
  EXT.cmds["firewall-cmd"] = (t, args) => {
    if (!t.fwd) return { out: [er("FirewallD is not running", "Служба firewalld не запущена. На Ubuntu вместо неё обычно ufw, firewalld стоит на RHEL, РЕД ОС, Rocky, Alma.")], code: 252 };
    const opts = {};
    const flags = new Set();
    for (const a of args) {
      const m = /^(--[\w-]+)=(.*)$/.exec(a);
      if (m) (opts[m[1]] = opts[m[1]] || []).push(m[2]);
      else flags.add(a);
    }
    const perm = flags.has("--permanent");
    const zn = (opts["--zone"] || [t.fwd.def])[0];
    const store = perm ? t.fwd.perm : t.fwd.rt;
    if (flags.has("--state")) return t.fwd.running ? A().ok([o("running", "Служба firewalld работает.", "ok")]) : { out: [o("not running", "firewalld остановлен: правила не действуют.", "err")], code: 252 };
    if (flags.has("--get-default-zone")) return A().ok([o(t.fwd.def, "Зона по умолчанию: в неё попадают интерфейсы без явной зоны.")]);
    if (flags.has("--get-zones")) return A().ok([o(Object.keys(store).sort().join(" "), "Все зоны. Зона — набор правил для одного уровня доверия.")]);
    if (flags.has("--get-services")) return A().ok([o(SERVICES.slice().sort().join(" "), "Известные сервисы (часть списка). Файлы сервисов лежат в /usr/lib/firewalld/services/.")]);
    if (flags.has("--get-active-zones")) {
      const L = [];
      for (const [n, z] of Object.entries(t.fwd.rt)) {
        if (!z.interfaces.length && !z.sources.length) continue;
        L.push(o(n, "Активная зона."));
        if (z.interfaces.length) L.push(o("  interfaces: " + z.interfaces.join(" "), "Её интерфейсы."));
        if (z.sources.length) L.push(o("  sources: " + z.sources.join(" "), "Её источники: пакеты с этих адресов идут по правилам этой зоны."));
      }
      return A().ok(L);
    }
    const z = store[zn];
    if (!z) return A().fail([er("Error: INVALID_ZONE: " + zn, "Такой зоны нет. Список: firewall-cmd --get-zones")]);
    if (flags.has("--list-all")) return A().ok(listAll(t, zn, z, !!(t.fwd.rt[zn].interfaces.length || t.fwd.rt[zn].sources.length)));
    if (flags.has("--list-services")) return A().ok([o(z.services.join(" "), "Разрешённые в зоне " + zn + " сервисы" + (perm ? " (в постоянной конфигурации)." : " (в текущих правилах)."))]);
    if (flags.has("--list-ports")) return A().ok([o(z.ports.join(" "), "Открытые числом порты в зоне " + zn + ".")]);
    if (opts["--query-service"]) {
      const yes = z.services.includes(opts["--query-service"][0]);
      return { out: [o(yes ? "yes" : "no", yes ? "Сервис разрешён." : "Сервис не разрешён.")], code: yes ? 0 : 1 };
    }
    const mut = ["--add-service", "--remove-service", "--add-port", "--remove-port", "--add-source", "--remove-source", "--add-rich-rule", "--remove-rich-rule"].filter((k) => opts[k]);
    const auth = () => A().fail([er("Authorization failed.", "Менять правила может только root: добавь sudo."), o("    Make sure polkit agent is running or run the application as superuser.", "Подсказка самой утилиты: запусти через sudo.")]);
    if (flags.has("--reload")) {
      if (t.user !== "root") return auth();
      t.fwd.rt = JSON.parse(JSON.stringify(t.fwd.perm));
      return A().ok([o("success", "Текущие правила заменены постоянными. Всё, что добавляли без --permanent, пропало.", "ok")]);
    }
    if (flags.has("--runtime-to-permanent")) {
      if (t.user !== "root") return auth();
      t.fwd.perm = JSON.parse(JSON.stringify(t.fwd.rt));
      return A().ok([o("success", "Текущие правила записаны в постоянную конфигурацию.", "ok")]);
    }
    if (mut.length) {
      if (t.user !== "root") return auth();
      const L = [];
      for (const k of mut)
        for (const v of opts[k]) {
          const add = k.startsWith("--add");
          const field = k.endsWith("service") ? "services" : k.endsWith("port") ? "ports" : k.endsWith("source") ? "sources" : "rich";
          if (field === "services" && !SERVICES.includes(v)) return A().fail([er("Error: INVALID_SERVICE: '" + v + "' not among existing services", "Такого сервиса firewalld не знает. Список: firewall-cmd --get-services. Или открой порт: --add-port=8080/tcp")]);
          if (field === "ports" && !/^\d{1,5}(-\d{1,5})?\/(tcp|udp)$/.test(v)) return A().fail([er("Error: INVALID_PORT: " + v, "Порт пишут с протоколом: 8080/tcp")]);
          if (field === "sources" && !/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(v)) return A().fail([er("Error: INVALID_ADDR: " + v, "Источник — адрес или сеть: 10.20.1.0/24")]);
          if (field === "rich" && !/^rule\s+family="ipv4"/.test(v)) return A().fail([er("Error: INVALID_RULE: " + v, 'Формат: rule family="ipv4" source address="10.20.0.40" port port="9100" protocol="tcp" accept')]);
          const arr = z[field];
          if (add) {
            if (arr.includes(v)) L.push(o("Warning: ALREADY_ENABLED: " + v, "Это уже разрешено, ничего не изменилось.", "warn"));
            else arr.push(v);
            if (field === "sources") for (const [n2, z2] of Object.entries(store)) if (n2 !== zn) z2.sources = z2.sources.filter((s) => s !== v);
          } else {
            if (!arr.includes(v)) L.push(o("Warning: NOT_ENABLED: " + v, "Этого и не было, удалять нечего.", "warn"));
            else z[field] = arr.filter((x) => x !== v);
          }
        }
      L.push(o("success", perm ? "Записано в постоянную конфигурацию. В текущих правилах появится после firewall-cmd --reload." : "Применено сразу, но только до перезагрузки или --reload. Для постоянства нужен --permanent.", "ok"));
      return A().ok(L);
    }
    return A().fail([er("usage: see firewall-cmd man page", "Частые ключи: --list-all, --add-service=http, --permanent, --reload, --zone=internal.")]);
  };
}
