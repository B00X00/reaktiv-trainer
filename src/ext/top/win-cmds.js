// Модуль «win» (Windows Server и AD): учебные команды PowerShell/cmd контроллера домена DC01
// и Kerberos-утилиты Linux-сервера в домене (kinit, klist, chronyc, realm).
// В тренажёре их вводят в том же терминале: считаем, что команды Windows идут в PowerShell на DC01.
{
  const A = () => EXT.api;
  const o = (s, e, c) => A().out(s, e, c);
  const er = (s, e) => A().err(s, e);
  const BASE = "DC=reaktiv,DC=local";

  EXT.stateInit.push((t) => {
    t.ad = {
      users: {
        ivanov: { gn: "Пётр", sn: "Иванов", ou: "OU=Бухгалтерия,OU=Reaktiv," + BASE, en: true, lock: false },
        petrova: { gn: "Анна", sn: "Петрова", ou: "OU=Бухгалтерия,OU=Reaktiv," + BASE, en: true, lock: false },
        sasha: { gn: "Саша", sn: "Админов", ou: "OU=IT,OU=Reaktiv," + BASE, en: true, lock: false },
        smirnov: { gn: "Олег", sn: "Смирнов", ou: "OU=Уволенные,OU=Reaktiv," + BASE, en: false, lock: false },
      },
      groups: { "Buh-R": ["ivanov"], "Buh-RW": ["petrova"], "IT-Admins": ["sasha"], "Domain Admins": ["Administrator"] },
      gpRefreshed: false,
      acl: {
        "D:\\Shares\\Buh": ["BUILTIN\\Administrators:(OI)(CI)(F)", "NT AUTHORITY\\SYSTEM:(OI)(CI)(F)", "REAKTIV\\Buh-R:(OI)(CI)(RX)"],
      },
    };
    t.krb = { skew: false, tgt: false };
  });

  const nameOf = (u) => u.sn + " " + u.gn;
  const dn = (sam, u) => "CN=" + nameOf(u) + "," + u.ou;
  const pad = (k) => k.padEnd(17) + " : ";
  function getOpt(args, name) {
    const i = args.findIndex((a) => a.toLowerCase() === name.toLowerCase());
    return i >= 0 ? args[i + 1] : undefined;
  }
  function idArg(args) {
    const v = getOpt(args, "-Identity");
    if (v) return v;
    const p = args.find((a, i) => !a.startsWith("-") && (i === 0 || !args[i - 1].startsWith("-")));
    return p;
  }
  function notFound(cmd, id) {
    return A().fail([
      er(cmd + " : Cannot find an object with identity: '" + id + "' under: '" + BASE + "'.", "Такого объекта в домене нет. Проверь логин (SamAccountName), а не ФИО."),
    ]);
  }
  function userLines(sam, u, props) {
    const star = props && !/lockedout|memberof/i.test(props);
    const all = props && (star || /lockedout/i.test(props));
    const mem = props && (star || /memberof/i.test(props));
    const L = [o(pad("DistinguishedName") + dn(sam, u), "Полный путь объекта в каталоге: имя (CN) и цепочка OU, где он лежит.")];
    L.push(o(pad("Enabled") + (u.en ? "True" : "False"), u.en ? "Учётка включена." : "Учётка отключена: войти нельзя, пароль не поможет.", u.en ? undefined : "warn"));
    L.push(o(pad("GivenName") + u.gn, "Имя."));
    if (all) L.push(o(pad("LockedOut") + (u.lock ? "True" : "False"), u.lock ? "Учётка заблокирована после неверных паролей. Снять: Unlock-ADAccount." : "Блокировки нет.", u.lock ? "err" : "ok"));
    if (mem) {
      const g = Object.keys(EXT_T.ad.groups).filter((k) => EXT_T.ad.groups[k].includes(sam));
      L.push(o(pad("MemberOf") + "{" + g.map((k) => "CN=" + k + ",OU=Groups,OU=Reaktiv," + BASE).join(", ") + "}", "Группы, в которых состоит пользователь (кроме основной Domain Users)."));
    }
    L.push(o(pad("Name") + nameOf(u), "Отображаемое имя."));
    L.push(o(pad("ObjectClass") + "user", "Тип объекта: пользователь."));
    L.push(o(pad("SamAccountName") + sam, "Логин для входа в виде REAKTIV\\" + sam + "."));
    L.push(o(pad("Surname") + u.sn, "Фамилия."));
    L.push(o(pad("UserPrincipalName") + sam + "@reaktiv.local", "Логин в виде почты, им тоже можно войти."));
    return L;
  }
  let EXT_T = null;

  function getADUser(t, args) {
    EXT_T = t;
    const id = idArg(args);
    if (!id) return A().fail([er("Get-ADUser : Cannot validate argument on parameter 'Identity'.", "Укажи логин: Get-ADUser -Identity ivanov")]);
    const u = t.ad.users[id.toLowerCase()];
    if (!u) return notFound("Get-ADUser", id);
    return A().ok(userLines(id.toLowerCase(), u, getOpt(args, "-Properties")));
  }
  function searchAD(t, args) {
    EXT_T = t;
    const want = args.map((a) => a.toLowerCase());
    let list = Object.entries(t.ad.users);
    if (want.includes("-lockedout")) list = list.filter(([, u]) => u.lock);
    else if (want.includes("-accountdisabled")) list = list.filter(([, u]) => !u.en);
    else return A().fail([er("Search-ADAccount : Parameter set cannot be resolved using the specified named parameters.", "Нужен фильтр: -LockedOut или -AccountDisabled.")]);
    const L = [];
    for (const [sam, u] of list) {
      L.push(o(pad("DistinguishedName") + dn(sam, u), "Где лежит учётка."));
      L.push(o(pad("Enabled") + (u.en ? "True" : "False"), u.en ? "Включена." : "Отключена."));
      L.push(o(pad("LockedOut") + (u.lock ? "True" : "False"), u.lock ? "Заблокирована." : "Не заблокирована.", u.lock ? "err" : undefined));
      L.push(o(pad("Name") + nameOf(u), "Имя."));
      L.push(o(pad("SamAccountName") + sam, "Логин."));
      L.push(o("", ""));
    }
    return A().ok(L);
  }
  function unlock(t, args) {
    const id = idArg(args);
    const u = id && t.ad.users[id.toLowerCase()];
    if (!u) return notFound("Unlock-ADAccount", id || "");
    u.lock = false;
    return A().ok([]);
  }
  function addMember(t, args) {
    const g = getOpt(args, "-Identity") || args[0];
    const m = getOpt(args, "-Members");
    const gk = Object.keys(t.ad.groups).find((k) => k.toLowerCase() === String(g || "").toLowerCase());
    if (!gk) return notFound("Add-ADGroupMember", g || "");
    if (!m) return A().fail([er("Add-ADGroupMember : Cannot validate argument on parameter 'Members'.", "Укажи, кого добавить: -Members ivanov")]);
    for (const x of m.split(",").map((s) => s.trim().toLowerCase())) {
      if (!t.ad.users[x]) return notFound("Add-ADGroupMember", x);
      if (!t.ad.groups[gk].includes(x)) t.ad.groups[gk].push(x);
    }
    return A().ok([]);
  }
  function getMembers(t, args) {
    const g = idArg(args);
    const gk = Object.keys(t.ad.groups).find((k) => k.toLowerCase() === String(g || "").toLowerCase());
    if (!gk) return notFound("Get-ADGroupMember", g || "");
    const L = [];
    for (const sam of t.ad.groups[gk]) {
      const u = t.ad.users[sam];
      L.push(o(pad("distinguishedName") + (u ? dn(sam, u) : "CN=" + sam + ",CN=Users," + BASE), "Путь участника в каталоге."));
      L.push(o(pad("name") + (u ? nameOf(u) : sam), "Имя участника."));
      L.push(o(pad("objectClass") + "user", "Это пользователь (в группу можно вложить и группу)."));
      L.push(o(pad("SamAccountName") + sam, "Логин участника."));
      L.push(o("", ""));
    }
    if (!L.length) L.push(o("", "В группе никого нет."));
    return A().ok(L);
  }
  for (const [n, f] of [["Get-ADUser", getADUser], ["Search-ADAccount", searchAD], ["Unlock-ADAccount", unlock], ["Add-ADGroupMember", addMember], ["Get-ADGroupMember", getMembers]]) {
    EXT.cmds[n] = f;
  }

  EXT.cmds.gpupdate = (t, args) => {
    t.ad.gpRefreshed = true;
    return A().ok([
      o("Updating policy...", "Компьютер запросил у контроллера домена свежие групповые политики."),
      o("", ""),
      o("Computer Policy update has completed successfully.", "Политики компьютера применены.", "ok"),
      o("User Policy update has completed successfully.", "Политики пользователя применены. Некоторые (например, установка программ) включатся только после перезахода.", "ok"),
    ]);
  };
  EXT.cmds.gpresult = (t, args) => {
    if (!args.some((a) => /^\/r$/i.test(a)))
      return A().fail([er("ERROR: Invalid argument/option - '" + (args[0] || "") + "'.", "Короткий отчёт: gpresult /r. Полный в файл: gpresult /h report.html")]);
    const L = [
      o("USER SETTINGS", "Раздел о политиках пользователя."),
      o("-------------", ""),
      o("    CN=Петрова Анна,OU=Бухгалтерия,OU=Reaktiv," + BASE, "Для какого пользователя отчёт и в какой OU он лежит: от OU зависит, какие GPO на него действуют."),
      o("    Last time Group Policy was applied: " + (t.ad.gpRefreshed ? "12/15/2026 at 10:42:07 AM" : "12/15/2026 at 8:05:12 AM"), t.ad.gpRefreshed ? "Политики только что обновились." : "Последнее обновление утром, до того как новую GPO привязали к OU."),
      o("    Group Policy was applied from:      DC01.reaktiv.local", "С какого контроллера домена пришли политики."),
      o("", ""),
      o("    Applied Group Policy Objects", "Какие GPO реально применились к пользователю."),
      o("    -----------------------------", ""),
      o("        Default Domain Policy", "Политика по умолчанию для всего домена."),
    ];
    if (t.ad.gpRefreshed) L.push(o("        Map-Drive-Buh", "Новая GPO подключения диска применилась.", "ok"));
    L.push(o("", ""));
    L.push(o("    The user is a part of the following security groups", "Группы пользователя: по ним работает фильтрация GPO и права на папки."));
    L.push(o("    ---------------------------------------------------", ""));
    L.push(o("        Domain Users", "Все пользователи домена."));
    L.push(o("        Buh-RW", "Группа бухгалтерии с правом записи."));
    return A().ok(L);
  };
  EXT.cmds.nltest = (t, args) => {
    const a = args.find((x) => /^\/dsgetdc:/i.test(x));
    if (!a) return A().fail([er("ERROR_INVALID_PARAMETER", "В тренажёре: nltest /dsgetdc:reaktiv.local")]);
    if (!/reaktiv\.local$/i.test(a)) return A().fail([er("Getting DC name failed: Status = 1355 0x54b ERROR_NO_SUCH_DOMAIN", "Такого домена не нашли: опечатка или DNS указывает не на контроллер домена.")]);
    return A().ok([
      o("           DC: \\\\DC01.reaktiv.local", "Контроллер домена, который ответил первым."),
      o("      Address: \\\\10.20.0.5", "Его IP-адрес."),
      o("     Dom Guid: 3f1c2a8e-5b7d-4c11-9e2a-7d0c6b9f1a42", "Уникальный идентификатор домена."),
      o("     Dom Name: reaktiv.local", "Имя домена."),
      o("  Forest Name: reaktiv.local", "Имя леса: верхний уровень, в нём может быть несколько доменов."),
      o(" Dc Site Name: Novosibirsk", "Сайт AD: группа контроллеров в одном офисе."),
      o("        Flags: PDC GC DS LDAP KDC TIMESERV WRITABLE DNS_DC DNS_DOMAIN DNS_FOREST CLOSE_SITE FULL_SECRET WS DS_8 DS_9 DS_10", "Роли этого DC: PDC (главный по паролям и времени), GC (глобальный каталог), KDC (выдаёт билеты Kerberos), TIMESERV (источник времени)."),
      o("The command completed successfully", "Связь с контроллером домена есть.", "ok"),
    ]);
  };
  function aclPath(args) {
    return args.find((a) => !a.startsWith("/") && /^[A-Za-z]:\\/.test(a));
  }
  EXT.cmds.icacls = (t, args) => {
    const p = aclPath(args);
    const key = p && Object.keys(t.ad.acl).find((k) => k.toLowerCase() === p.toLowerCase());
    if (!key) return A().fail([er((p || "") + ": The system cannot find the file specified.", "Такой папки нет. Пример: icacls D:\\Shares\\Buh"), o("Successfully processed 0 files; Failed processing 1 files", "Ни один файл не обработан.")]);
    const gi = args.findIndex((a) => /^\/grant(:r)?$/i.test(a));
    const ri = args.findIndex((a) => /^\/remove(:g)?$/i.test(a));
    if (gi >= 0) {
      const ace = args[gi + 1] || "";
      const m = /^([^:]+):((?:\((?:OI|CI|IO|NP)\))*)(\(?[A-Z,]+\)?)$/.exec(ace);
      if (!m) return A().fail([er("Invalid parameter \"" + ace + "\"", "Формат: \"REAKTIV\\Группа:(OI)(CI)M\". M — изменение, RX — чтение, F — полный.")]);
      const who = /\\/.test(m[1]) ? m[1] : "REAKTIV\\" + m[1];
      const grp = who.split("\\")[1];
      if (!t.ad.groups[grp] && !t.ad.users[grp.toLowerCase()]) return A().fail([er(who + ": No mapping between account names and security IDs was done.", "Такой группы или пользователя нет в домене: проверь имя.")]);
      const right = m[3].replace(/[()]/g, "");
      const list = t.ad.acl[key].filter((x) => !x.toLowerCase().startsWith(who.toLowerCase() + ":"));
      list.push(who + ":" + m[2] + "(" + right + ")");
      t.ad.acl[key] = list;
      return A().ok([o("processed file: " + key, "Права на папку изменены."), o("Successfully processed 1 files; Failed processing 0 files", "Готово, ошибок нет.", "ok")]);
    }
    if (ri >= 0) {
      const who = args[ri + 1] || "";
      const w = /\\/.test(who) ? who : "REAKTIV\\" + who;
      t.ad.acl[key] = t.ad.acl[key].filter((x) => !x.toLowerCase().startsWith(w.toLowerCase() + ":"));
      return A().ok([o("processed file: " + key, "Запись о правах удалена."), o("Successfully processed 1 files; Failed processing 0 files", "Готово.", "ok")]);
    }
    const L = t.ad.acl[key].map((ace, i) => {
      const r = /\((F|M|RX|R|W)\)$/.exec(ace);
      const what = { F: "полный доступ", M: "изменение (чтение, запись, удаление)", RX: "чтение и запуск", R: "только чтение", W: "запись" }[r ? r[1] : ""] || "особые права";
      return o((i ? " ".repeat(key.length + 1) : key + " ") + ace, ace.split(":")[0] + ": " + what + ". (OI)(CI) — права наследуют файлы и вложенные папки.");
    });
    L.push(o("", ""));
    L.push(o("Successfully processed 1 files; Failed processing 0 files", "Прочитано без ошибок."));
    return A().ok(L);
  };

  // ---------- Linux в домене: время и Kerberos ----------
  EXT.cmds.chronyc = (t, args) => {
    const sub = args[0];
    if (sub === "tracking")
      return A().ok([
        o("Reference ID    : 0A140005 (dc01.reaktiv.local)", "С кем сверяем время: с контроллером домена dc01."),
        o("Stratum         : 4", "Уровень удалённости от эталонных часов."),
        o("System time     : " + (t.krb.skew ? "412.318204 seconds fast of NTP time" : "0.000021190 seconds slow of NTP time"), t.krb.skew ? "Часы спешат почти на 7 минут. Kerberos допускает не больше 5 минут, билеты выдаваться не будут." : "Часы почти точные.", t.krb.skew ? "err" : "ok"),
        o("Leap status     : " + (t.krb.skew ? "Not synchronised" : "Normal"), t.krb.skew ? "Время не синхронизировано." : "Синхронизация в порядке."),
      ]);
    if (sub === "sources")
      return A().ok([
        o("MS Name/IP address         Stratum Poll Reach LastRx Last sample", "Заголовок: источники времени."),
        o("===============================================================================", ""),
        o("^* dc01.reaktiv.local            3   6   377    21   " + (t.krb.skew ? "-412s[ -412s] +/-  2ms" : "-21us[ -40us] +/-  2ms"), "Звёздочка: этот источник выбран. Последний столбец — расхождение с ним."),
      ]);
    if (sub === "makestep") {
      if (t.user !== "root") return A().fail([er("501 Not authorised", "Шагнуть часами может только root: sudo chronyc makestep")]);
      t.krb.skew = false;
      return A().ok([o("200 OK", "Часы сразу выставлены по источнику, без плавной подстройки.", "ok")]);
    }
    return A().fail([er("Unrecognized command", "Команды: tracking, sources, makestep.")]);
  };
  EXT.cmds.kinit = (t, args) => {
    const p = args.find((a) => !a.startsWith("-")) || "sasha@REAKTIV.LOCAL";
    if (!/@REAKTIV\.LOCAL$/.test(p)) return A().fail([er("kinit: Cannot find KDC for realm \"" + (p.split("@")[1] || "") + "\" while getting initial credentials", "Realm пишут БОЛЬШИМИ буквами: sasha@REAKTIV.LOCAL")]);
    const L = [o("Password for " + p + ": ", "kinit спрашивает пароль доменной учётки (в тренажёре считаем, что ты его ввёл).")];
    if (t.krb.skew) {
      L.push(er("kinit: Clock skew too great while getting initial credentials", "Часы сервера и контроллера домена расходятся больше чем на 5 минут. Kerberos отказывает: синхронизируй время."));
      return { out: L, code: 1 };
    }
    t.krb.tgt = true;
    t.krb.who = p;
    return A().ok(L);
  };
  EXT.cmds.klist = (t, args) => {
    if (!t.krb.tgt) return A().fail([er("klist: No credentials cache found (filename: /tmp/krb5cc_1000)", "Билетов нет: ты ещё не получил TGT через kinit (или он истёк).")]);
    return A().ok([
      o("Ticket cache: FILE:/tmp/krb5cc_1000", "Где лежат билеты текущего пользователя."),
      o("Default principal: " + (t.krb.who || "sasha@REAKTIV.LOCAL"), "Чьи это билеты: пользователь@REALM."),
      o("", ""),
      o("Valid starting       Expires              Service principal", "Заголовок: с какого момента билет действует, до какого и для какой службы."),
      o("12/15/2026 10:44:02  12/15/2026 20:44:02  krbtgt/REAKTIV.LOCAL@REAKTIV.LOCAL", "Это TGT — главный билет. По нему KDC выдаёт билеты к службам без повторного пароля. Живёт 10 часов.", "ok"),
      o("\trenew until 12/22/2026 10:44:00", "До какого времени билет можно продлевать без пароля."),
    ]);
  };
  EXT.cmds.realm = (t, args) => {
    if (args[0] !== "list") return A().fail([er("realm: Unknown command", "В тренажёре: realm list")]);
    return A().ok([
      o("reaktiv.local", "Домен, в который введён этот Linux-сервер."),
      o("  type: kerberos", "Вход по Kerberos."),
      o("  realm-name: REAKTIV.LOCAL", "Имя Kerberos-realm: тот же домен большими буквами."),
      o("  domain-name: reaktiv.local", "DNS-имя домена."),
      o("  configured: kerberos-member", "Сервер — член домена."),
      o("  server-software: active-directory", "На той стороне Active Directory."),
      o("  client-software: sssd", "Связь держит служба sssd: она пускает доменных пользователей по SSH."),
      o("  login-formats: %U@reaktiv.local", "Как писать логин: ivanov@reaktiv.local."),
      o("  permitted-groups: IT-Admins", "Входить на сервер разрешено только группе IT-Admins."),
    ]);
  };
}
