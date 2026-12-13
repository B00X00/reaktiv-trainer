// Учебник: новые разделы и карточки команд.
{
  Object.assign(ic, EXT.docTitles);
  const seenDocs = new Set();
  for (const d of EXT.docs) {
    if (seenDocs.has(d.c)) throw new Error("карточка учебника " + d.c + " добавлена дважды");
    seenDocs.add(d.c);
    if (!d.c || !d.m || !d.s || !d.syn || !Array.isArray(d.fl) || !Array.isArray(d.ex) || !d.look)
      throw new Error("карточка учебника заполнена не полностью: " + JSON.stringify(d.c));
    if (!ic[d.m]) throw new Error("карточка " + d.c + ": нет раздела учебника " + d.m);
    const i = Ip.findIndex((x) => x.c === d.c);
    if (i >= 0) Ip[i] = d;
    else Ip.push(d);
    hn[d.c] = d;
    He[d.c] = [
      d.c + " — " + d.s.toLowerCase() + ".",
      "Формат: " + d.syn,
      ...d.fl.slice(0, 4).map((e) => "  " + e[0] + " — " + e[1]),
      "Подробнее и пример вывода — в «Учебнике».",
    ];
    if (d.valueFlags) Fk[d.c] = d.valueFlags; // ключи, после которых идёт значение: ["-n","-p"]
  }
}
