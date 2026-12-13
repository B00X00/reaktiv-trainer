// Инциденты модуля kf: отставший консьюмер и отсутствующий топик.
{
  const z = () => EXT.api.z();

  EXT.incidents.push({
    id: "kf-i1",
    t: "Заказы копятся: консьюмер отстал",
    lvl: "guided",
    ticket: [
      "🔴 Склад видит заказы с задержкой около пятнадцати минут. Сайт оплату принимает.",
      "Портал пишет события в топик orders. Группа читателя — portal-orders.",
    ],
    plan: [
      "Убедись, что брокер жив: systemctl status kafka и список топиков.",
      "Пока брокер отвечает, смотри лаг: kafka-consumer-groups.sh --describe --group portal-orders.",
      "Если в CONSUMER-ID прочерк, запусти portal-consumer.",
      "Ещё раз опиши группу: лаг должен стать 0. В жизни он спадает постепенно, здесь очередь короткая.",
    ],
    setup: (t) => {
      t.flags.kf.topics.orders.end = [15240, 14100, 15050];
      t.flags.kf.groups["portal-orders"].off = [7000, 6900, 7100];
      const s = t.svc["portal-consumer"];
      s.act = false;
      s.failed = true;
      s.log.push("portal-consumer.service: Main process exited, code=exited, status=1/FAILURE");
    },
    check: (t) => {
      const topic = t.flags.kf.topics.orders;
      const g = t.flags.kf.groups["portal-orders"];
      const caught = !!topic && g.off.length === topic.end.length && g.off.every((v, i) => v === topic.end[i]);
      return t.svc.kafka.act && t.svc["portal-consumer"].act && caught && z().saw(t, /\b8240\b/);
    },
    hints: [
      "Сайт жив, значит смотри не nginx. Сначала брокер, потом колонка LAG.",
      "Прочерк вместо CONSUMER-ID — процесс portal-consumer не в группе. Его и запускай.",
      "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group portal-orders ; sudo systemctl start portal-consumer",
    ],
    sol: [
      "systemctl status kafka",
      "kafka-topics.sh --bootstrap-server localhost:9092 --list",
      "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group portal-orders",
      "sudo systemctl start portal-consumer",
      "kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group portal-orders",
    ],
    bad: ["sudo systemctl restart kafka", "kafka-topics.sh --bootstrap-server localhost:9092 --list"],
    cause:
      "Брокер был запущен, топик orders на месте. Консьюмер portal-consumer был остановлен, смещения застыли, а портал продолжал дописывать лог: на партиции 0 лаг был 8240. Рестарт брокера это не лечит.",
    pro: [
      "Сначала список топиков: раз он открылся, брокер отвечает, и это не «Kafka лежит».",
      "Дальше describe группы. Прочерк в CONSUMER-ID и большой LAG — нет читателя, события копятся в топике.",
      "Запуск portal-consumer возвращает его в группу. В тренажёре короткая очередь дочитывается сразу; на бою лаг смотрят повторно через минуту и журнал консьюмера.",
    ],
  });

  EXT.incidents.push({
    id: "kf-i2",
    t: "Продьюсер падает: топика orders нет",
    lvl: "guided",
    ticket: [
      "🔴 Портал не стартует после выкладки. Оплата на сайте недоступна.",
      "В журнале portal ошибка отправки в Kafka. Брокер при этом должен быть на web01.",
    ],
    plan: [
      "Проверь, что kafka active и клиент до него достучался.",
      "В journalctl -u portal найди текст ошибки продьюсера.",
      "Сверься со списком топиков: orders должен быть, у Реактива автосоздание топиков выключено.",
      "Создай orders с 3 партициями и replication factor 1, затем подними portal.",
    ],
    setup: (t) => {
      delete t.flags.kf.topics.orders;
      t.flags.kf.producerOk = false;
      t.svc.portal.act = false;
      t.svc.portal.failed = true;
      t.svc.portal.log.push("ERROR producer: Failed to send to topic orders: UNKNOWN_TOPIC_OR_PARTITION");
      t.svc.portal.log.push("portal.service: Main process exited, code=exited, status=1/FAILURE");
    },
    check: (t) => {
      const topic = t.flags.kf.topics.orders;
      return !!(
        topic &&
        topic.partitions === 3 &&
        topic.rf === 1 &&
        t.svc.portal.act &&
        t.svc.kafka.act &&
        z().saw(t, /UNKNOWN_TOPIC_OR_PARTITION/)
      );
    },
    hints: [
      "Если kafka active, а портал падает на старте, открой его журнал и список топиков.",
      "UNKNOWN_TOPIC_OR_PARTITION здесь значит, что orders не создан. Лаг консьюмера при этом ни при чём.",
      "kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders --partitions 3 --replication-factor 1 && sudo systemctl start portal",
    ],
    sol: [
      "systemctl status kafka",
      "journalctl -u portal -n 20",
      "kafka-topics.sh --bootstrap-server localhost:9092 --list",
      "kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders --partitions 3 --replication-factor 1",
      "sudo systemctl start portal",
      "systemctl is-active portal",
    ],
    bad: [
      "sudo systemctl start portal",
      "sudo systemctl restart kafka",
      "kafka-topics.sh --bootstrap-server localhost:9092 --create --topic orders --partitions 1 --replication-factor 1",
    ],
    cause:
      "Брокер работал. Топик orders отсутствовал, а у брокера Реактива выключено автосоздание топиков. Портал при старте публикует событие заказа и завершается с UNKNOWN_TOPIC_OR_PARTITION.",
    pro: [
      "Живой брокер и падающий продьюсер — повод открыть журнал портала и kafka-topics.sh --list, а не колонку LAG.",
      "Топик создают явно: 3 партиции, replication factor 1, потому что брокер на web01 один.",
      "Поднимать portal есть смысл после создания топика. Пока orders нет, сервис снова упадёт на отправке.",
    ],
  });
}
