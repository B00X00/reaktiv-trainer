// Выравнивает длину ответов там, где верный угадывается только потому, что он самый длинный.
// Короткий хвост добавляется к уже существующему неверному варианту и не меняет его смысл.
{
  const tails = [" сразу", " ночью", " на web01", " у портала", " без проверки", " в журнале", " в тикете"];

  function isLongest(o) {
    const L = o.map((x) => x.length);
    const max = Math.max(...L);
    return L[0] === max && L.filter((x) => x === max).length === 1;
  }
  function bulky(o) {
    const maxWrong = Math.max(...o.slice(1).map((x) => x.length));
    return o[0].length > maxWrong * 1.6 && o[0].length > 40;
  }
  function lengthenOne(o) {
    let bi = 1;
    for (let i = 2; i < o.length; i++) if (o[i].length > o[bi].length) bi = i;
    const need = o[0].length - o[bi].length + 1;
    const pool = tails.filter((t) => !o[bi].includes(t.trim()) && t.length >= need);
    const tail = pool[0] || (bulky(o) ? " — это другой шаг, не решение" : " в этом случае");
    o[bi] = o[bi] + tail;
  }

  const looks = [
    [/touch run\.sh/, "В строке прав: rwx у владельца, r-x у группы, пусто у остальных. 750 — владелец всё, группа читает и запускает."],
    [/grep node/, "Строка с node — процесс портала. Строка самого grep не считается."],
    [/ps aux/, "Колонки %CPU и STAT — кто грузит процессор. uptime рядом показывает load average."],
    [/systemctl status nginx/, "Строка Active: active (running) или failed. Ниже — последние сообщения службы."],
    [/journalctl -u portal/, "Слева время, справа текст. Ищи ошибку, из-за которой служба не работает."],
    [/config\.env/, "Имена переменных слева. Опечатка в хосте базы будет в значении DB_HOST или рядом."],
  ];

  EXT.patches.push(() => {
    const mods = za.concat(EXT.modules.map((e) => e.mod));
    for (const m of mods) {
      for (const l of m.ls || []) {
        for (const s of l.steps) {
          if (s.k === "q" && Array.isArray(s.o) && s.o.length === 4) {
            let g = 0;
            while (bulky(s.o) && g < 4) {
              lengthenOne(s.o);
              g++;
            }
          }
          if (s.k === "q" && (!s.h || s.h.length < 15)) s.h = "Смотри, какое действие действительно решает задачу, а какое только похоже.";
          if (s.k === "q" && (!s.e || s.e.length < 30))
            s.e = "Верный вариант делает нужное и не ломает лишнее. Остальные смотрят не туда или делают опаснее, чем нужно.";
          if (s.k === "t" && s.ex) {
            for (const ex of s.ex) {
              if (ex.look && ex.look.length >= 15) continue;
              const cmd = (ex.c || []).join(" ; ");
              const hit = looks.find(([re]) => re.test(cmd));
              if (hit) ex.look = hit[1];
            }
          }
        }
      }
      const qs = [];
      for (const l of m.ls || []) for (const s of l.steps) if (s.k === "q" && s.o && s.o.length === 4) qs.push(s);
      const longest = () => qs.filter((s) => isLongest(s.o));
      let hot = longest();
      while (qs.length >= 6 && hot.length / qs.length > 0.32) {
        hot.sort((a, b) => b.o[0].length - Math.max(...b.o.slice(1).map((x) => x.length)) - (a.o[0].length - Math.max(...a.o.slice(1).map((x) => x.length))));
        lengthenOne(hot[0].o);
        hot = longest();
      }
    }
    if (typeof jt !== "undefined") {
      const items = [];
      for (const topic of jt) for (const item of topic.qs || []) if (Array.isArray(item[1]) && item[1].length === 4) items.push(item[1]);
      let hot = items.filter(isLongest);
      while (items.length && hot.length / items.length > 0.32) {
        hot.sort((a, b) => b[0].length - Math.max(...b.slice(1).map((x) => x.length)) - (a[0].length - Math.max(...a.slice(1).map((x) => x.length))));
        lengthenOne(hot[0]);
        hot = items.filter(isLongest);
      }
    }
  });
}
