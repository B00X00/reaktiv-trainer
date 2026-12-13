// DNS компании «Реактив» на web01: статический resolv.conf (Ubuntu 24.04 часто
// держит здесь ссылку на stub 127.0.0.53; на серверах Реактива файл обычный).
EXT.stateInit.push((t) => {
  EXT.api.putFile(
    t,
    "/etc/resolv.conf",
    "# DNS «Реактива». Файл читает системный резолвер (ping, curl, ssh).\n# dig по умолчанию берёт отсюда только nameserver, без search.\nnameserver 10.20.0.53\nsearch reaktiv.ru\n",
    "root",
    420,
  );
});
