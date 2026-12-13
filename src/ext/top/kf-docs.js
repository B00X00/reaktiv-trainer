// Карточки команд модуля kf.
{
  EXT.docTitles.kf = "Kafka: очередь сообщений";

  EXT.docs.push({
    c: "kafka-topics.sh",
    m: "kf",
    s: "показывает топики брокера и создаёт новый топик",
    syn: "kafka-topics.sh --bootstrap-server localhost:9092 --list",
    fl: [
      ["--bootstrap-server", "адрес брокера host:port, на web01 это localhost:9092"],
      ["--list", "имена топиков, по одному на строку"],
      ["--describe", "партиции, лидер, реплики и ISR"],
      ["--topic", "имя топика для --describe или --create"],
      ["--create", "создать топик"],
      ["--partitions", "сколько партиций у нового топика"],
      ["--replication-factor", "сколько копий; на одном брокере только 1"],
      ["--if-not-exists", "не падать, если топик уже создан"],
    ],
    valueFlags: ["--bootstrap-server", "--topic", "--partitions", "--replication-factor"],
    ex: [
      "kafka-topics.sh --bootstrap-server localhost:9092 --list",
      "kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic orders",
    ],
    look: "В --list имя orders. В --describe PartitionCount — число партиций, ReplicationFactor — число копий, а Replicas: 1 — id брокера, не счётчик.",
  });

  EXT.docs.push({
    c: "kafka-consumer-groups.sh",
    m: "kf",
    s: "показывает группы консьюмеров и лаг по партициям",
    syn: "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group portal-orders",
    fl: [
      ["--bootstrap-server", "адрес брокера host:port"],
      ["--list", "имена групп"],
      ["--describe", "смещения и лаг по партициям"],
      ["--group", "какую группу описать, у портала это portal-orders"],
      ["--state", "Empty или Stable и число участников, без колонки LAG"],
    ],
    valueFlags: ["--bootstrap-server", "--group"],
    ex: [
      "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list",
      "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group portal-orders",
    ],
    look: "LAG = LOG-END-OFFSET минус CURRENT-OFFSET. Ноль — группа дочитала партицию. Прочерк в CONSUMER-ID значит, что живого участника нет.",
  });
}
