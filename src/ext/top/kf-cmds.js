// Kafka на web01: короткий kafka-topics.sh и kafka-consumer-groups.sh.
// Не полный дистрибутив Apache Kafka — только то, что нужно смене портала.
{
  const { out, err, ok, fail, parse } = EXT.api;

  const BROKERS = new Set(["localhost:9092", "127.0.0.1:9092", "web01:9092", "10.20.1.15:9092"]);

  EXT.stateInit.push((t) => {
    t.svc.kafka = {
      n: "kafka",
      d: "Apache Kafka broker",
      act: true,
      en: true,
      port: [9092],
      proc: "java -Xmx1G kafka.Kafka",
      user: "kafka",
      log: ["Kafka Server started (kafka.server.KafkaServer)"],
    };
    t.svc["portal-consumer"] = {
      n: "portal-consumer",
      d: "Portal worker reading topic orders",
      act: true,
      en: true,
      port: [],
      proc: "node /opt/portal/consumer.js",
      user: "portal",
      log: ["joined group portal-orders", "consuming topic orders"],
    };
    t.flags.kf = {
      producerOk: true,
      topics: {
        orders: { partitions: 3, rf: 1, end: [1520, 1480, 1610] },
      },
      groups: {
        "portal-orders": { topic: "orders", off: [1520, 1480, 1610] },
      },
    };
  });

  function readArgs(args, known, takes) {
    const flags = new Set();
    const vals = {};
    const pos = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (!a.startsWith("-")) {
        pos.push(a);
        continue;
      }
      let name = a;
      let inline = null;
      if (a.startsWith("--")) {
        const eq = a.indexOf("=");
        if (eq > 0) {
          name = a.slice(0, eq);
          inline = a.slice(eq + 1);
        }
      }
      if (!known.has(name)) return { bad: "unknown", name };
      flags.add(name);
      if (takes.has(name)) {
        const v = inline != null ? inline : args[i + 1];
        if (inline == null) {
          if (v == null || String(v).startsWith("-")) return { bad: "missing", name };
          i++;
        }
        vals[name] = v;
      } else if (inline != null) return { bad: "unknown", name };
    }
    return { flags, vals, pos };
  }

  function argFail(script, parsed) {
    if (parsed.bad === "unknown")
      return fail([
        err(
          script + ": unrecognized option '" + parsed.name + "'",
          "Такого ключа у этой команды в тренажёре нет. Смотри карточку в учебнике.",
        ),
      ]);
    return fail([
      err(
        script + ': Missing required argument "' + parsed.name + '"',
        "После " + parsed.name + " нужно значение, например хост:порт или имя топика.",
      ),
    ]);
  }

  function down(kind, why) {
    return fail([
      err(
        "Error while executing " + kind + " : Timed out waiting for a node assignment.",
        why,
      ),
    ]);
  }

  function tBroker(t) {
    return !!(t && t.svc.kafka && t.svc.kafka.act);
  }

  function gate(t, kind, bs) {
    if (!BROKERS.has(bs))
      return down(kind, "Клиент не дождался брокера " + bs + ". Здесь он на localhost:9092.");
    if (!tBroker(t))
      return down(kind, "Сервис kafka не active: порт 9092 никто не слушает. Это недоступный брокер, а не лаг консьюмера.");
    return null;
  }

  function positiveInt(s) {
    return /^[1-9]\d*$/.test(s || "") ? Number(s) : 0;
  }

  function padRow(cols, widths) {
    return cols.map((c, i) => String(c).padEnd(widths[i], " ")).join(" ").trimEnd();
  }

  const TOPIC_KNOWN = new Set([
    "--bootstrap-server",
    "--list",
    "--describe",
    "--create",
    "--topic",
    "--partitions",
    "--replication-factor",
    "--if-not-exists",
  ]);
  const TOPIC_TAKES = new Set(["--bootstrap-server", "--topic", "--partitions", "--replication-factor"]);

  EXT.cmds["kafka-topics.sh"] = (t, args) => {
    const parsed = readArgs(args, TOPIC_KNOWN, TOPIC_TAKES);
    if (parsed.bad) return argFail("kafka-topics.sh", parsed);
    if (parsed.pos.length)
      return fail([
        err(
          "kafka-topics.sh: unexpected argument '" + parsed.pos[0] + "'",
          "Лишний аргумент. Адрес брокера пишется так: --bootstrap-server localhost:9092.",
        ),
      ]);
    const bs = parsed.vals["--bootstrap-server"];
    if (!bs)
      return fail([
        err(
          'Missing required argument "[bootstrap-server]"',
          "Нужен адрес брокера: --bootstrap-server localhost:9092.",
        ),
      ]);
    const fl = parsed.flags;
    const actions = ["--list", "--describe", "--create"].filter((n) => fl.has(n));
    if (actions.length !== 1)
      return fail([
        err(
          "kafka-topics.sh: specify exactly one of --list, --describe, --create",
          "Одно действие за запуск: показать список, описать топик или создать его.",
        ),
      ]);
    if (fl.has("--if-not-exists") && !fl.has("--create"))
      return fail([
        err(
          "kafka-topics.sh: --if-not-exists is only valid with --create",
          "Этот ключ имеет смысл только вместе с созданием топика.",
        ),
      ]);
    const blocked = gate(t, "topic command", bs);
    if (blocked) return blocked;
    const kf = t.flags.kf;
    const topics = kf.topics;

    if (fl.has("--list")) {
      const names = Object.keys(topics).sort();
      if (!names.length) return ok([]);
      return ok(names.map((n) => out(n, "Топик «" + n + "» есть на брокере.")));
    }

    if (fl.has("--describe")) {
      const name = parsed.vals["--topic"];
      const names = name ? [name] : Object.keys(topics).sort();
      if (!names.length) return ok([]);
      const lines = [];
      for (const n of names) {
        const topic = topics[n];
        if (!topic)
          return fail([
            err(
              "Error while executing topic command : Topic '" + n + "' does not exist.",
              "Топика " + n + " на брокере нет. Имена смотри через --list.",
            ),
          ]);
        lines.push(
          out(
            "Topic: " + n + "\tPartitionCount: " + topic.partitions + "\tReplicationFactor: " + topic.rf + "\tConfigs:",
            "Топик " + n + ": партиций " + topic.partitions + ", коэффициент репликации " + topic.rf + ". Configs пустой — отдельных настроек топика нет.",
          ),
        );
        for (let i = 0; i < topic.partitions; i++) {
          lines.push(
            out(
              "\tTopic: " + n + "\tPartition: " + i + "\tLeader: 1\tReplicas: 1\tIsr: 1",
              "Партиция " + i + ": лидер и единственная реплика — брокер id 1. Число в Replicas — это id брокера, не количество копий.",
            ),
          );
        }
      }
      return ok(lines);
    }

    const name = parsed.vals["--topic"];
    const partRaw = parsed.vals["--partitions"];
    const rfRaw = parsed.vals["--replication-factor"];
    if (!name)
      return fail([
        err('Missing required argument "[topic]"', "Укажи имя: --topic orders."),
      ]);
    if (!partRaw)
      return fail([
        err('Missing required argument "[partitions]"', "Укажи число партиций: --partitions 3."),
      ]);
    if (!rfRaw)
      return fail([
        err(
          'Missing required argument "[replication-factor]"',
          "Укажи число копий: --replication-factor 1. На одном брокере больше 1 поставить нельзя.",
        ),
      ]);
    const parts = positiveInt(partRaw);
    const rf = positiveInt(rfRaw);
    if (!parts)
      return fail([
        err(
          "kafka-topics.sh: --partitions expects a positive integer, got '" + partRaw + "'",
          "Число партиций — целое больше нуля.",
        ),
      ]);
    if (!rf)
      return fail([
        err(
          "kafka-topics.sh: --replication-factor expects a positive integer, got '" + rfRaw + "'",
          "Коэффициент репликации — целое больше нуля.",
        ),
      ]);
    if (rf > 1)
      return fail([
        err(
          "Error while executing topic command : Replication factor: " + rf + " larger than available brokers: 1.",
          "Копий больше, чем живых брокеров. На web01 брокер один, поэтому replication factor только 1.",
        ),
      ]);
    if (topics[name]) {
      if (fl.has("--if-not-exists"))
        return ok([
          out(
            "Topic '" + name + "' already exists.",
            "Ключ --if-not-exists: повтор не считается ошибкой, топик не пересоздаётся. Настоящий скрипт при этом часто молчит.",
          ),
        ]);
      return fail([
        err(
          "Error while executing topic command : Topic '" + name + "' already exists.",
          "Топик уже есть. Создание второй раз без --if-not-exists завершается ошибкой.",
        ),
      ]);
    }
    topics[name] = { partitions: parts, rf, end: Array(parts).fill(0) };
    const group = kf.groups["portal-orders"];
    if (group && group.topic === name) group.off = Array(parts).fill(0);
    if (name === "orders" && t.svc.portal && t.svc.portal.act) {
      kf.producerOk = true;
      t.svc.portal.log.push("producer: sent order event to topic orders");
    }
    return ok([
      out("Created topic " + name + ".", "Брокер создал топик " + name + " с " + parts + " партициями и replication factor " + rf + ".", "ok"),
    ]);
  };

  const GROUP_KNOWN = new Set(["--bootstrap-server", "--list", "--describe", "--group", "--state"]);
  const GROUP_TAKES = new Set(["--bootstrap-server", "--group"]);
  const GWIDTH = [16, 10, 12, 16, 16, 6, 20, 14, 17];

  function memberOn(t) {
    return !!(t.svc["portal-consumer"] && t.svc["portal-consumer"].act);
  }

  EXT.cmds["kafka-consumer-groups.sh"] = (t, args) => {
    const parsed = readArgs(args, GROUP_KNOWN, GROUP_TAKES);
    if (parsed.bad) return argFail("kafka-consumer-groups.sh", parsed);
    if (parsed.pos.length)
      return fail([
        err(
          "kafka-consumer-groups.sh: unexpected argument '" + parsed.pos[0] + "'",
          "Лишний аргумент. Группа задаётся так: --group portal-orders.",
        ),
      ]);
    const bs = parsed.vals["--bootstrap-server"];
    if (!bs)
      return fail([
        err(
          'Missing required argument "[bootstrap-server]"',
          "Нужен адрес брокера: --bootstrap-server localhost:9092.",
        ),
      ]);
    const fl = parsed.flags;
    if (fl.has("--list") && (fl.has("--describe") || fl.has("--state")))
      return fail([
        err(
          "kafka-consumer-groups.sh: --list cannot be combined with --describe",
          "Либо список групп, либо описание одной группы.",
        ),
      ]);
    if (!fl.has("--list") && !fl.has("--describe") && !fl.has("--state"))
      return fail([
        err(
          "kafka-consumer-groups.sh: specify --list or --describe --group NAME",
          "Список групп: --list. Лаг одной группы: --describe --group portal-orders.",
        ),
      ]);
    const blocked = gate(t, "consumer group command", bs);
    if (blocked) return blocked;
    const groups = t.flags.kf.groups;

    if (fl.has("--list")) {
      const names = Object.keys(groups).sort();
      if (!names.length) return ok([]);
      return ok(names.map((n) => out(n, "Группа консьюмеров «" + n + "» известна брокеру, даже если прямо сейчас в ней никто не читает.")));
    }

    const name = parsed.vals["--group"];
    if (!name)
      return fail([
        err(
          'Missing required argument "[group]"',
          "Укажи группу: --group portal-orders. Имена есть в --list.",
        ),
      ]);
    const g = groups[name];
    if (!g)
      return fail([
        err(
          "Error: Consumer group '" + name + "' does not exist.",
          "Такой группы брокер не знает. Список: --list.",
        ),
      ]);
    const alive = memberOn(t);
    if (fl.has("--state")) {
      const widths = [16, 18, 22, 10, 9];
      return ok([
        out(
          padRow(["GROUP", "COORDINATOR (ID)", "ASSIGNMENT-STRATEGY", "STATE", "#MEMBERS"], widths),
          "Состояние группы: кто координатор, как делятся партиции, Empty или Stable, сколько участников.",
        ),
        out(
          padRow(
            [name, "web01:9092 (1)", "range", alive ? "Stable" : "Empty", alive ? "1" : "0"],
            widths,
          ),
          alive
            ? "Группа Stable: один участник на связи, стратегия range делит партиции диапазонами."
            : "Группа Empty: смещения сохранены, но живого консьюмера нет. Лаг при этом может расти.",
          alive ? "ok" : "warn",
        ),
      ]);
    }

    const topic = t.flags.kf.topics[g.topic];
    if (!topic)
      return fail([
        err(
          "Error: Topic " + g.topic + " for group '" + name + "' does not exist.",
          "Группа ссылается на топик " + g.topic + ", но топика на брокере нет. Проверь kafka-topics.sh --list.",
        ),
      ]);
    const header = ["GROUP", "TOPIC", "PARTITION", "CURRENT-OFFSET", "LOG-END-OFFSET", "LAG", "CONSUMER-ID", "HOST", "CLIENT-ID"];
    const lines = [
      out(
        padRow(header, GWIDTH),
        "Шапка: группа, топик, партиция, сохранённое смещение, конец лога, лаг, кто читает, откуда, client.id.",
      ),
    ];
    for (let i = 0; i < topic.partitions; i++) {
      const cur = g.off[i] || 0;
      const end = topic.end[i] || 0;
      const lag = end - cur;
      const cid = alive ? "portal-consumer-1" : "-";
      const host = alive ? "/10.20.1.15" : "-";
      const client = alive ? "portal-consumer" : "-";
      lines.push(
        out(
          padRow([name, g.topic, i, cur, end, lag, cid, host, client], GWIDTH),
          lag > 0
            ? "Партиция " + i + ": обработано до " + cur + ", в логе уже " + end + ", лаг " + lag + ". " + (alive ? "Консьюмер на связи, но не догнал конец." : "Прочерк в CONSUMER-ID: участника в группе нет.")
            : "Партиция " + i + ": смещение совпало с концом лога, лаг 0. " + (alive ? "Читает portal-consumer-1." : "Догонять нечего, но живого читателя сейчас нет."),
          lag > 0 ? "warn" : "ok",
        ),
      );
    }
    return ok(lines);
  };

  // Старт портала без топика orders падает: так устроен этот портал.
  // Старт portal-consumer догоняет короткую очередь тренажёра (в жизни лаг спадает не мгновенно).
  EXT.overrides.systemctl = (orig) => (t, args, io) => {
    const { fl, pos } = parse(args);
    const verb = pos[0] || "";
    const unit = String(pos[1] || "").replace(/\.service$/, "");
    const starting = verb === "start" || verb === "restart" || (verb === "enable" && fl.has("--now"));
    if (starting && unit === "portal" && t.user === "root" && !t.flags.kf?.topics?.orders) {
      const svc = t.svc.portal;
      if (svc) {
        svc.act = false;
        svc.failed = true;
        svc.log.push("ERROR producer: Failed to send to topic orders: UNKNOWN_TOPIC_OR_PARTITION");
        svc.log.push("portal.service: Main process exited, code=exited, status=1/FAILURE");
      }
      return fail([
        err(
          "Job for portal.service failed because the control process exited with error code.",
          "Портал при старте публикует событие в топик orders и завершается, если топика нет.",
        ),
        out(
          'See "systemctl status portal.service" and "journalctl -xeu portal.service" for details.',
          "Дальше смотри журнал юнита portal: там будет UNKNOWN_TOPIC_OR_PARTITION.",
          "tip",
        ),
      ]);
    }
    const res = orig(t, args, io);
    if (starting && unit === "portal-consumer" && t.svc["portal-consumer"]?.act && t.flags.kf) {
      const g = t.flags.kf.groups["portal-orders"];
      const topic = g && t.flags.kf.topics[g.topic];
      if (g && topic) g.off = topic.end.slice();
    }
    if (starting && unit === "portal" && t.svc.portal?.act && t.flags.kf?.topics?.orders) {
      t.flags.kf.producerOk = true;
      t.svc.portal.log.push("producer: sent order event to topic orders");
    }
    return res;
  };
}
