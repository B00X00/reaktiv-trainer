// Мини-оболочка для уроков sh: не bash и не dash.
// Умеет комментарии, NAME=value, echo с $ИМЯ, обычные команды через EXT.api.run,
// if [ -f путь ]; then ...; fi (и else) и for имя in a b; do ...; done.
{
  const { out: say, err, ok, fail, parse, node, can, writeFile } = EXT.api;

  const BANNED = {
    while: "цикла while нет. Перечисли имена: for имя in a b; do ...; done",
    until: "until нет. Используй for имя in a b; do ...; done",
    case: "case нет. Разветвление здесь только if [ -f путь ]; then ...; fi",
    function: "функции не поддерживаются: команды пиши сверху вниз",
    source: "source не подключает другой файл. Вставь команды в этот же скрипт",
    ".": "точка (source) не подключает другой файл",
    exit: "exit нет. Итог скрипта — текст, который он напечатал, и файлы, которые записал",
    return: "return нет",
    eval: "eval нет",
    exec: "exec нет",
    trap: "trap нет",
    alias: "alias нет",
    local: "local нет. Присваивание NAME=value видно всему скрипту",
    declare: "declare нет. Пиши NAME=value",
    typeset: "typeset нет. Пиши NAME=value",
    readonly: "readonly нет",
    let: "let нет",
    elif: "elif нет. Напиши else и внутри ещё один if [ -f путь ]; then ...; fi",
    coproc: "coproc нет",
    select: "select нет",
  };

  function takeVar(line, i, vars) {
    const n1 = line[i + 1];
    if (n1 === "{") {
      const end = line.indexOf("}", i + 2);
      if (end < 0) return { error: "у ${имя} нет закрывающей }" };
      const name = line.slice(i + 2, end);
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
        return { error: "в ${} нужно простое имя, без :- и других знаков" };
      return {
        val: Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : "",
        next: end + 1,
      };
    }
    if (n1 === "?")
      return { error: "$? не подставляется: точный код выхода мини-оболочка не хранит" };
    if (n1 >= "0" && n1 <= "9") return { error: "параметры $1 и $2 не поддерживаются" };
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i + 1) || "");
    if (!m) return { error: "после $ нужно имя переменной" };
    return {
      val: Object.prototype.hasOwnProperty.call(vars, m[0]) ? String(vars[m[0]]) : "",
      next: i + 1 + m[0].length,
    };
  }

  function splitWords(s, vars, allowGlob) {
    const list = [];
    let i = 0;
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (i >= s.length) break;
      const q = s[i] === "'" || s[i] === '"' ? s[i] : "";
      if (q) i++;
      let cur = "";
      if (q) {
        while (i < s.length && s[i] !== q) {
          if (q === '"' && s[i] === "$") {
            const r = takeVar(s, i, vars);
            if (r.error) return r;
            cur += r.val;
            i = r.next;
            continue;
          }
          cur += s[i++];
        }
        if (i >= s.length || s[i] !== q) return { error: "незакрытая кавычка" };
        i++;
        list.push(cur);
        continue;
      }
      while (i < s.length && !/\s/.test(s[i])) {
        const ch = s[i];
        if (ch === "'" || ch === '"')
          return { error: "склейку кавычек вроде pre\"post\" мини-оболочка не собирает" };
        if (ch === "$") {
          const r = takeVar(s, i, vars);
          if (r.error) return r;
          cur += r.val;
          i = r.next;
          continue;
        }
        if (!allowGlob && (ch === "*" || ch === "?" || ch === "["))
          return { error: "маска в списке for не раскрывается. Перечисли имена: for f in a.log b.log" };
        cur += ch;
        i++;
      }
      list.push(cur);
    }
    return { list };
  }

  function expandCmd(line, vars) {
    let buf = "";
    let q = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === q) {
          buf += ch;
          q = "";
          continue;
        }
        if (q === '"' && ch === "$") {
          const r = takeVar(line, i, vars);
          if (r.error) return r;
          buf += r.val;
          i = r.next - 1;
          continue;
        }
        buf += ch;
        continue;
      }
      if (ch === "'" || ch === '"') {
        q = ch;
        buf += ch;
        continue;
      }
      if (ch === "#") break;
      if (ch === "$") {
        const r = takeVar(line, i, vars);
        if (r.error) return r;
        buf += r.val;
        i = r.next - 1;
        continue;
      }
      buf += ch;
    }
    if (q) return { error: "незакрытая кавычка" };
    return { line: buf.trim() };
  }

  function unquote(s) {
    const t = String(s || "").trim();
    if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'"))))
      return t.slice(1, -1);
    return t;
  }

  function normalize(stats) {
    const out = [];
    for (const s0 of stats) {
      let s = s0;
      let guard = 0;
      while (s && guard++ < 6) {
        const m = /^(then|do|else)\s+(.+)$/.exec(s);
        if (!m) break;
        out.push(m[1]);
        s = m[2].trim();
      }
      if (s) out.push(s);
    }
    return out;
  }

  function toStatements(text) {
    const stats = [];
    const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
    for (const line0 of lines) {
      const line = line0.replace(/\r$/, "");
      let cur = "";
      let q = "";
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
          cur += ch;
          if (ch === q) q = "";
          continue;
        }
        if (ch === "'" || ch === '"') {
          q = ch;
          cur += ch;
          continue;
        }
        if (ch === "#") break;
        if (ch === ";") {
          const t = cur.trim();
          if (t) stats.push(t);
          cur = "";
          continue;
        }
        cur += ch;
      }
      if (q) return { error: "незакрытая кавычка" };
      const t = cur.trim();
      if (t) stats.push(t);
    }
    return { stats: normalize(stats) };
  }

  function parseAssign(stmt, vars) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(stmt);
    if (!m) return null;
    const name = m[1];
    const raw = m[2];
    if (raw.includes("$(") || raw.includes("`"))
      return { error: "подстановка $(...) и обратные кавычки не поддерживаются. Запиши готовое значение" };
    if (raw.startsWith("'")) {
      if (!(raw.endsWith("'") && raw.length >= 2)) return { error: "незакрытая одинарная кавычка в присваивании" };
      return { name, value: raw.slice(1, -1) };
    }
    if (raw.startsWith('"')) {
      if (!(raw.endsWith('"') && raw.length >= 2)) return { error: "незакрытая двойная кавычка в присваивании" };
      const inner = expandCmd(raw.slice(1, -1), vars);
      if (inner.error) return inner;
      return { name, value: inner.line };
    }
    if (/\s/.test(raw)) return { error: "в значении есть пробел. Закрой его кавычками: " + name + '="два слова"' };
    const exp = expandCmd(raw, vars);
    if (exp.error) return exp;
    return { name, value: exp.line };
  }

  function splitRedirect(stmt) {
    let q = "";
    for (let i = 0; i < stmt.length; i++) {
      const ch = stmt[i];
      if (q) {
        if (ch === q) q = "";
        continue;
      }
      if (ch === "'" || ch === '"') {
        q = ch;
        continue;
      }
      if (ch === ">") {
        const append = stmt[i + 1] === ">";
        const path = stmt.slice(i + (append ? 2 : 1)).trim();
        if (path.startsWith("&")) return { error: "перенаправление >& не поддерживается" };
        if (!path) return { error: "после > нужен путь к файлу" };
        if (/>/.test(path)) return { error: "нужно одно перенаправление: > или >>" };
        const tok = /^['"]/.test(path) ? path : path.split(/\s+/)[0];
        if (!/^['"]/.test(path) && path.split(/\s+/).length > 1)
          return { error: "после пути перенаправления лишний текст" };
        return { cmd: stmt.slice(0, i).trim(), path: tok, append };
      }
    }
    return { cmd: stmt.trim(), path: null, append: false };
  }

  function firstBare(cmd) {
    const m = /^\s*(?:'([^']*)'|"([^"]*)"|(\S+))/.exec(cmd || "");
    if (!m) return "";
    return m[1] || m[2] || m[3] || "";
  }

  function execSimple(stmt, vars, t, bucket) {
    if (stmt.includes("$(") || stmt.includes("`"))
      return { error: "подстановка $(...) и обратные кавычки не поддерживаются. Запиши готовое значение" };
    const redir = splitRedirect(stmt);
    if (redir.error) return redir;
    if (!redir.cmd) return { error: "перед > нужна команда" };
    const first = firstBare(redir.cmd);
    if (first === "echo") {
      let body = redir.cmd.replace(/^echo\b/, "").trim();
      if (body === "-n") body = "";
      else if (body.startsWith("-n ")) body = body.slice(3).trim();
      const words = splitWords(body, vars, true);
      if (words.error) return words;
      const text = words.list.join(" ");
      if (redir.path != null) {
        const pe = expandCmd(redir.path, vars);
        if (pe.error) return pe;
        const werr = writeFile(t, unquote(pe.line), text, !!redir.append);
        if (werr) {
          bucket.push(werr);
          return { code: 1 };
        }
        return { code: 0 };
      }
      bucket.push(
        say(
          text,
          "echo печатает этот текст. $ИМЯ подставляется без кавычек и в двойных кавычках; в одинарных остаётся как написано.",
        ),
      );
      return { code: 0 };
    }
    if (first === "[" || first === "test" || first === "[[" || first === "]]")
      return { error: "проверка [ ] работает только так: if [ -f путь ]; then ...; fi" };
    if (Object.prototype.hasOwnProperty.call(BANNED, first)) return { error: BANNED[first] };
    if (first === "{" || first === "}") return { error: "группы { } не поддерживаются" };

    const exp = expandCmd(redir.cmd, vars);
    if (exp.error) return exp;
    let line = exp.line;
    if (redir.path != null) {
      const pe = expandCmd(redir.path, vars);
      if (pe.error) return pe;
      const p = pe.line.trim();
      line = exp.line + (redir.append ? " >> " : " > ") + p;
    }
    let produced;
    try {
      produced = EXT.api.run(t, line);
    } catch (e) {
      return { error: "команду разобрать не удалось. Упрости строку: без $(...) и скобок" };
    }
    if (!Array.isArray(produced)) return { error: "команда не вернула вывод. Проверь имя и аргументы" };
    for (const ln of produced) bucket.push(ln);
    return { code: produced.some((ln) => ln && ln.c === "err") ? 1 : 0 };
  }

  function execIf(stats, i, vars, t, bucket) {
    const m = /^if\s+\[\s+-f\s+(.+)\s+\]$/.exec(stats[i]);
    if (!m)
      return {
        error: "понятна только проверка if [ -f путь ]; then ...; fi. Нет [[ ]], -d, -z и сравнения строк",
        i,
      };
    const exp = expandCmd(m[1].trim(), vars);
    if (exp.error) return { error: exp.error, i };
    const path = unquote(exp.line);
    if (!path) return { error: "у [ -f ] пустой путь", i };
    if (stats[i + 1] !== "then") return { error: "после if [ -f путь ] нужно ; then", i };
    let depth = 0;
    let elseAt = -1;
    let fiAt = -1;
    for (let j = i + 2; j < stats.length; j++) {
      const w = stats[j];
      if (/^if(\s|$)/.test(w)) depth++;
      else if (w === "fi") {
        if (depth === 0) {
          fiAt = j;
          break;
        }
        depth--;
      } else if (w === "else" && depth === 0 && elseAt < 0) elseAt = j;
    }
    if (fiAt < 0) return { error: "if не закрыт: нет fi", i };
    const nd = node(t, path);
    const isFile = !!(nd && !nd.d);
    let code = 0;
    if (isFile) {
      const r = execRange(stats, i + 2, elseAt >= 0 ? elseAt : fiAt, vars, t, bucket);
      if (r.error) return r;
      code = r.code || 0;
    } else if (elseAt >= 0) {
      const r = execRange(stats, elseAt + 1, fiAt, vars, t, bucket);
      if (r.error) return r;
      code = r.code || 0;
    }
    return { next: fiAt + 1, code };
  }

  function execFor(stats, i, vars, t, bucket) {
    const m = /^for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+)$/.exec(stats[i]);
    if (!m) return { error: "нужна форма for имя in слово1 слово2; do ...; done", i };
    if (stats[i + 1] !== "do") return { error: "после списка for нужно ; do", i };
    const words = splitWords(m[2], vars, false);
    if (words.error) return { error: words.error, i };
    let depth = 0;
    let doneAt = -1;
    for (let j = i + 2; j < stats.length; j++) {
      const w = stats[j];
      if (/^for(\s|$)/.test(w)) depth++;
      else if (w === "done") {
        if (depth === 0) {
          doneAt = j;
          break;
        }
        depth--;
      }
    }
    if (doneAt < 0) return { error: "for не закрыт: нет done", i };
    let code = 0;
    for (const w of words.list) {
      vars[m[1]] = w;
      const r = execRange(stats, i + 2, doneAt, vars, t, bucket);
      if (r.error) return r;
      code = r.code || 0;
    }
    return { next: doneAt + 1, code };
  }

  function execRange(stats, i, end, vars, t, bucket) {
    let code = 0;
    while (i < end) {
      const s = stats[i];
      if (s === "then" || s === "do" || s === "else" || s === "fi" || s === "done")
        return { error: "лишнее слово «" + s + "»", i, code };
      if (/^elif(\s|$)/.test(s))
        return { error: "elif нет. Напиши else и внутри ещё один if [ -f путь ]; then ...; fi", i, code };
      if (/^if(\s|$)/.test(s)) {
        const r = execIf(stats, i, vars, t, bucket);
        if (r.error) return r;
        code = r.code || 0;
        i = r.next;
        continue;
      }
      if (/^for(\s|$)/.test(s)) {
        const r = execFor(stats, i, vars, t, bucket);
        if (r.error) return r;
        code = r.code || 0;
        i = r.next;
        continue;
      }
      if (/^set(\s|$)/.test(s)) {
        bucket.push(
          say(
            "set: строка принята, флаги здесь не включаются",
            "В настоящем bash set меняет режим оболочки. Мини-оболочка эту строку не применяет: нет остановки на ошибке, нет запрета пустых имён и нет pipefail.",
            "warn",
          ),
        );
        i++;
        continue;
      }
      if (/^[A-Za-z_][A-Za-z0-9_]*\s+=/.test(s))
        return { error: "в присваивании не ставь пробелы вокруг =. Нужно HOST=web01", i, code };
      let assignSrc = s;
      if (/^export\s+/.test(s)) {
        assignSrc = s.replace(/^export\s+/, "");
        if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(assignSrc))
          return { error: "export без NAME=value не поддерживается. Пиши NAME=value", i, code };
      }
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(assignSrc)) {
        const a = parseAssign(assignSrc, vars);
        if (!a) return { error: "присваивание не разобрано", i, code };
        if (a.error) return { error: a.error, i, code };
        vars[a.name] = a.value;
        i++;
        continue;
      }
      const r = execSimple(s, vars, t, bucket);
      if (r.error) return { error: r.error, i, code };
      code = r.code || 0;
      i++;
    }
    return { next: i, code };
  }

  function interpret(t, text, bin) {
    const parsed = toStatements(text);
    if (parsed.error)
      return fail([
        err(bin + ": " + parsed.error, "Каждая кавычка должна закрыться на той же строке."),
      ]);
    const vars = {
      HOME: "/home/" + t.user,
      USER: t.user,
      PWD: t.cwd || "/home/" + t.user,
    };
    const bucket = [];
    let r;
    try {
      r = execRange(parsed.stats, 0, parsed.stats.length, vars, t, bucket);
    } catch (e) {
      return fail([
        err(
          bin + ": скрипт остановился на непонятной конструкции",
          "Упрости файл: комментарии, NAME=value, команды, if [ -f путь ]; then ...; fi и for имя in a b; do ...; done.",
        ),
      ]);
    }
    if (r.error) {
      const at = parsed.stats[r.i] ? " «" + String(parsed.stats[r.i]).slice(0, 72) + "»" : "";
      return fail([
        err(
          bin + ":" + at + " " + r.error,
          "Мини-оболочка понимает комментарии, пустые строки, NAME=value, echo и другие команды, if [ -f путь ] и for имя in a b.",
        ),
        ...bucket,
      ]);
    }
    if ((r.code || 0) !== 0)
      return fail(
        bucket.length
          ? bucket
          : [err(bin + ": команда внутри скрипта завершилась с ошибкой", "Смотри красную строку: путь, права или имя.")],
        r.code || 1,
      );
    return ok(bucket);
  }

  function loadText(t, path, bin) {
    const nd = node(t, path);
    if (!nd)
      return {
        fail: fail([
          err(bin + ": " + path + ": No such file or directory", "Такого файла нет. Рядом посмотри: ls"),
        ]),
      };
    if (nd.d)
      return {
        fail: fail([err(bin + ": " + path + ": Is a directory", "Это папка. Скрипт — обычный текстовый файл.")]),
      };
    if (!can(t, nd, "r"))
      return {
        fail: fail([err(bin + ": " + path + ": Permission denied", "Нет права читать этот файл.")]),
      };
    return { text: nd.c || "" };
  }

  function runBin(t, args, bin) {
    const { fl, pos } = parse(args || []);
    if (fl.size)
      return fail([
        err(bin + ": ключи вроде -c и -x не поддерживаются", "Запуск такой: " + bin + " путь/к/файлу.sh"),
      ]);
    if (pos.length !== 1)
      return fail([
        err(bin + ": нужен один файл скрипта", "Пример: " + bin + " /home/sasha/hello.sh. Аргументы $1 здесь не передаются."),
      ]);
    const loaded = loadText(t, pos[0], bin);
    if (loaded.fail) return loaded.fail;
    return interpret(t, loaded.text, bin);
  }

  function shellShebang(line) {
    const s = String(line || "").trim();
    return /^#!\s*\/usr\/bin\/env\s+(bash|sh)\b/.test(s) || /^#!\s*\/(usr\/)?bin\/(ba)?sh\b/.test(s);
  }

  EXT.cmds.bash = (t, args) => runBin(t, args, "bash");
  EXT.cmds.sh = (t, args) => runBin(t, args, "sh");

  EXT.fallbacks.push((t, name, args) => {
    if (typeof name !== "string") return null;
    if (!(name.includes("/") || name.endsWith(".sh"))) return null;
    const nd = node(t, name);
    if (!nd || nd.d) return null;
    const first = String(nd.c || "").split(/\r?\n/, 1)[0] || "";
    if (!shellShebang(first) && !name.endsWith(".sh")) return null;
    if (!can(t, nd, "x"))
      return fail([
        err(
          "bash: " + name + ": Permission denied",
          "Нет права на выполнение. Добавь его: chmod u+x " + name + " — либо запусти так: bash " + name,
        ),
      ]);
    if (!can(t, nd, "r"))
      return fail([
        err("bash: " + name + ": Permission denied", "Файл нельзя прочитать, поэтому запустить его нельзя."),
      ]);
    if (args && args.length)
      return fail([
        err("bash: аргументы скрипта ($1, $2) не поддерживаются", "Запусти без хвоста: " + name),
      ]);
    return interpret(t, nd.c || "", "bash");
  });
}
