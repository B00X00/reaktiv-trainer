// Карточки учебника модуля «os». Примеры dnf и SELinux запускаются на мире РЕД ОС.
{
  EXT.docTitles.os = "Российские ОС и пакеты";

  const redos = (t) => EXT.osw.setWorld(t, "redos");

  EXT.docs.push({
    c: "dnf",
    m: "os",
    s: "ставит и ищет rpm-пакеты на РЕД ОС",
    syn: "sudo dnf install -y пакет",
    fl: [
      ["-y", "не спрашивать подтверждение, иначе транзакция отменится"],
      ["install", "поставить пакет и его зависимости"],
      ["repolist", "показать включённые репозитории из /etc/yum.repos.d"],
      ["check-update", "какие установленные пакеты старше, чем в зеркале"],
    ],
    sub: {
      install: "поставить пакет",
      remove: "снять пакет",
      list: "список установленных и доступных",
      info: "версия, репозиторий и описание",
      search: "поиск по имени и описанию",
      repolist: "включённые репозитории",
      "check-update": "есть ли обновления",
      upgrade: "поставить уже вышедшие обновления",
      history: "прошлые транзакции",
    },
    ex: ["dnf repolist", "sudo dnf install -y htop"],
    setup: redos,
    look: "repolist показывает id из .repo (redos-base). В install строка Complete! значит, что пакет встал; без -y будет Operation aborted.",
  });

  EXT.docs.push({
    c: "getenforce",
    m: "os",
    s: "показывает, запрещает ли SELinux по-настоящему",
    syn: "getenforce",
    fl: [],
    ex: ["getenforce"],
    setup: redos,
    look: "Одно слово: Enforcing — отказ реальный, Permissive — только запись в аудит, Disabled — SELinux выключен.",
  });

  EXT.docs.push({
    c: "setenforce",
    m: "os",
    s: "переключает SELinux до перезагрузки, файл конфигурации не трогает",
    syn: "sudo setenforce 1|0",
    fl: [
      ["1", "Enforcing: запреты снова настоящие"],
      ["0", "Permissive: доступ дают, отказ пишут в аудит"],
    ],
    ex: ["sudo setenforce 0", "getenforce"],
    setup: redos,
    look: "После 0 getenforce печатает Permissive. Строка SELINUX= в /etc/selinux/config остаётся enforcing, после reboot режим вернётся.",
  });

  EXT.docs.push({
    c: "restorecon",
    m: "os",
    s: "возвращает файлам метки SELinux из политики",
    syn: "sudo restorecon -Rv путь",
    fl: [
      ["-R", "пройти каталог вместе с содержимым"],
      ["-v", "показать старую и новую метку"],
    ],
    ex: ["sudo restorecon -Rv /var/www/portal"],
    setup: (t) => {
      EXT.osw.setWorld(t, "redos");
      EXT.osw.mislabel(t, "/var/www/portal");
    },
    look: "Relabeled … from …user_home_t… to …httpd_sys_content_t…. Без -R поправится только сам каталог, файлы внутри останутся с чужой меткой.",
  });
}
