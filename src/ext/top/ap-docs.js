// Карточки новых команд Apache.
{
  EXT.docTitles.ap = "Apache рядом с Nginx";

  EXT.docs.push({
    c: "apache2ctl",
    m: "ap",
    s: "проверяет конфиг Apache и показывает, какие сайты включены",
    syn: "apache2ctl [-t|configtest|-S|-v|status]",
    fl: [
      ["-t", "проверка синтаксиса, при успехе строка Syntax OK"],
      ["configtest", "то же самое, что -t"],
      ["-S", "список виртуальных хостов из sites-enabled"],
      ["-v", "версия Apache"],
      ["status", "запущена ли служба apache2"],
    ],
    ex: ["apache2ctl -v", "apache2ctl -t", "apache2ctl -S"],
    look: "Версия Apache/2.4.58, затем Syntax OK. В -S пока только web01 из 000-default.conf: portal.conf ещё не включён.",
  });

  EXT.docs.push({
    c: "a2ensite",
    m: "ap",
    s: "включает сайт из sites-available ссылкой в sites-enabled",
    syn: "a2ensite [-q] имя",
    fl: [
      ["-q", "не печатать подсказку про systemctl reload"],
      ["имя", "файл в sites-available, суффикс .conf можно не писать"],
    ],
    ex: ["apache2ctl -S", "sudo a2ensite portal", "apache2ctl -S"],
    look: "До команды в -S один хост web01. Потом Enabling site portal. После — ещё portal.reaktiv.ru из sites-enabled/portal.conf.",
  });
}
