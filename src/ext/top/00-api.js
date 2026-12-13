// Общий API для расширений. Здесь только ленивые обёртки над внутренними (минифицированными) функциями
// приложения, поэтому файл безопасно выполнять в самом начале бандла.
// Подробное описание — в src/ext/README.md
EXT.api = {
  // ---- вывод команд ----
  out: (text, explain, cls) => v(text, explain, cls), // обычная строка вывода; explain — подсказка по клику
  err: (text, explain) => T(text, explain), // строка ошибки (красная)
  ok: (lines) => M(lines), // успешный результат команды (код 0)
  fail: (lines, code) => (code ? { out: lines, code } : A(lines)), // неуспешный (код 1 или свой)
  // ---- файловая система сервера ----
  node: (t, path) => F(t, path), // узел или null; узел файла: {d:false,c:"текст",own,grp,mode}, папки: {d:true,ch:{}}
  abs: (t, path) => Xt(t, path), // абсолютный путь с учётом cwd и ~
  can: (t, nd, mode) => Kt(t, nd, mode), // mode: "r" | "w" | "x" — есть ли у текущего пользователя право
  file: (content, own, mode, grp) => ft(content, own, mode, grp), // конструктор узла-файла
  dir: (children, own, mode, grp) => st(children, own, mode, grp), // конструктор узла-папки
  putFile: (t, path, content, own = "sasha", mode = 420) => Zl(t, path, content, own, mode), // создать/заменить файл в состоянии (для setup)
  putDir: (t, path, own = "sasha", mode = 493) => fS(t, path, own, mode), // создать папку (родитель должен существовать)
  bigFile: (t, path, bytes, own = "root", content = "...") => hs(t, path, bytes, own, content), // «большой» файл с размером
  readLines: (t, path, cmdName) => Yp(t, path, cmdName), // массив строк файла ИЛИ строка-ошибка (объект с .c==="err")
  writeFile: (t, path, text, append) => eo(t, path, text, !!append), // запись; вернёт строку-ошибку или null
  // ---- разбор аргументов ----
  parse: (args) => Yt(args), // { fl:Set("-a","--all"), pos:[позиционные], val:{"--key":"value"} }
  opt: (args, ...names) => Ct(args, ...names), // значение ключа: opt(args,"-n","--lines")
  withoutOpts: (args, names) => gs(args, names), // позиционные без ключей, у которых есть значение
  tokens: (line) => Mk(line), // разбить строку на слова с учётом кавычек
  size: (n) => Yl(n), // 1536 -> "1.5K"
  // ---- запуск команд ----
  run: (t, line) => Fp(t, line), // выполнить строку целиком (&&, ||, ;, |, >)
  newState: () => lc(), // свежее состояние сервера
  explainLine: (line) => bn(line), // русское объяснение строки команды
  // ---- проверки ----
  z: () => z, // z.isDir/isFile/text/mode/own/grp/saw/ran/up/en/http/pct/ct (+ добавки из EXT.checks)
  // ---- уроки: конструкторы шагов ----
};

// Защита от случайных конфликтов между файлами разных авторов: повторная регистрация — ошибка.
{
  const guard = (name) =>
    new Proxy(
      {},
      {
        set(o, k, val) {
          if (k in o) throw new Error("EXT." + name + "." + String(k) + " зарегистрирован дважды");
          o[k] = val;
          return true;
        },
      },
    );
  EXT.cmds = guard("cmds");
  EXT.overrides = guard("overrides");
  EXT.checks = guard("checks");
  EXT.docTitles = guard("docTitles");
}

// Конструкторы шагов урока: делают формат единообразным и ловят опечатки.
EXT.dsl = {
  // Теория. p — абзацы (можно `команда` в обратных кавычках — станет кликабельной). terms — [[термин, определение]].
  // ex — примеры: [{c:["pwd","ls -l"], setup:(t)=>{}, look:"на что смотреть"}] (look обязателен!)
  theory(h, p, opts = {}) {
    return { k: "t", h, p, ...(opts.terms ? { terms: opts.terms } : {}), ...(opts.ex ? { ex: opts.ex } : {}) };
  },
  // Вопрос: правильный ответ — первым в списке o (порядок перемешивается сам). Неправильных ровно 3.
  q(question, correct, ...rest) {
    let wrongs, h, e, extra;
    if (Array.isArray(rest[0])) {
      [wrongs, h, e, extra] = rest;
    } else {
      const strs = [];
      let i = 0;
      while (i < rest.length && typeof rest[i] === "string") strs.push(rest[i++]);
      extra = rest[i] && typeof rest[i] === "object" ? rest[i] : {};
      if (strs.length >= 5) {
        wrongs = strs.slice(0, 3);
        h = strs[3];
        e = strs[4];
      } else if (strs.length === 3 || strs.length === 4) {
        wrongs = strs.slice(0, 3);
        h = strs[3] || "Сравни, какое действие совпадает с вопросом, а какое только звучит похоже.";
        e =
          "Верный ответ — «" +
          correct +
          "». Варианты «" +
          wrongs.join("», «") +
          "» описывают другое действие и эту задачу не закрывают.";
      } else throw new Error("вопрос собран неверно: " + question);
    }
    return { k: "q", q: question, o: [correct, ...wrongs], h, e, ...(extra || {}) };
  },
  // Ввод команды: a — допустимые варианты записи (первый — «эталон»).
  c(q, a, e, h) {
    return { k: "c", q, a, e, ...(h ? { h } : {}) };
  },
  // Задача в терминале (проверяется итоговое состояние).
  x(o) {
    return { k: "x", ...o };
  },
};
