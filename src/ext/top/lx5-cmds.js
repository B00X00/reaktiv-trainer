// lx5: awk, tr, tee, xargs, rsync, stat, diff, gzip, gunzip и ветка find -mtime.
const { out, err, ok, fail, parse, readLines, writeFile, node, can, abs, file } = EXT.api;

const DAY = 86400000;
const EPOCH = 1765353600000;
const GZ = "GZ1\n";

function nowMs(t) {
  return EPOCH + (t.clock || 0) * 1000;
}
function ageDays(t, nd) {
  const mt = nd && nd.mt != null ? nd.mt : nowMs(t);
  return Math.floor((nowMs(t) - mt) / DAY);
}
function shq(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}
function parentOf(t, path) {
  const a = abs(t, path);
  const i = a.lastIndexOf("/");
  return { abs: a, dirPath: i <= 0 ? "/" : a.slice(0, i), name: a.slice(i + 1), dir: node(t, i <= 0 ? "/" : a.slice(0, i)) };
}
function rawBytes(text) {
  return new TextEncoder().encode(text).length;
}
function fmtTime(ms) {
  const d = new Date((ms == null ? EPOCH : ms) + 5 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return (
    d.getUTCFullYear() +
    "-" +
    p(d.getUTCMonth() + 1) +
    "-" +
    p(d.getUTCDate()) +
    " " +
    p(d.getUTCHours()) +
    ":" +
    p(d.getUTCMinutes()) +
    ":" +
    p(d.getUTCSeconds()) +
    ".000000000 +0500"
  );
}
function modeStr(nd) {
  const e = (s) => (s & 4 ? "r" : "-") + (s & 2 ? "w" : "-") + (s & 1 ? "x" : "-");
  let n = (nd.d ? "d" : "-") + e(nd.mode >> 6) + e(nd.mode >> 3) + e(nd.mode);
  if (nd.mode & 512) n = n.slice(0, 9) + "t";
  return n;
}
function modeOct(nd) {
  return (nd.mode & 511).toString(8);
}
function gidOf(grp) {
  return { root: 0, adm: 4, sudo: 27, "www-data": 33, postgres: 118, portal: 998, docker: 999, sasha: 1000, deploy: 1001 }[grp] ?? 1000;
}
function uidOf(t, own) {
  return t.users[own]?.uid ?? 65534;
}
function nlink(nd) {
  if (!nd.d) return 1;
  let n = 2;
  for (const k of Object.keys(nd.ch || {})) if (nd.ch[k].d) n++;
  return n;
}
function inodeOf(path) {
  let h = 0;
  for (let i = 0; i < path.length; i++) h = (h * 33 + path.charCodeAt(i)) >>> 0;
  return 100000 + (h % 800000);
}
function fileSize(nd) {
  if (!nd) return 0;
  if (nd.d) return 4096;
  if (nd.sz) return nd.sz;
  return rawBytes(nd.c || "");
}
function linesOf(t, path, cmd) {
  const r = readLines(t, path, cmd);
  return Array.isArray(r) ? r : null;
}

function expandSet(spec) {
  let s = spec
    .replace(/\[:lower:\]/g, "a-z")
    .replace(/\[:upper:\]/g, "A-Z")
    .replace(/\[:digit:\]/g, "0-9")
    .replace(/\[:space:\]/g, " \t\n");
  let outS = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && i + 1 < s.length) {
      const n = s[++i];
      outS += n === "n" ? "\n" : n === "t" ? "\t" : n === "\\" ? "\\" : n;
      continue;
    }
    if (i + 2 < s.length && s[i + 1] === "-" && s[i] !== "-" && s[i + 2] !== "-") {
      const a = s.charCodeAt(i);
      const b = s.charCodeAt(i + 2);
      const step = a <= b ? 1 : -1;
      for (let c = a; ; c += step) {
        outS += String.fromCharCode(c);
        if (c === b) break;
      }
      i += 2;
      continue;
    }
    outS += s[i];
  }
  return outS;
}

EXT.cmds.tr = (t, args, io) => {
  let del = false;
  let squeeze = false;
  const pos = [];
  for (const a of args) {
    if (a === "-d" || a === "--delete") del = true;
    else if (a === "-s" || a === "--squeeze-repeats") squeeze = true;
    else if (a === "-ds" || a === "-sd") {
      del = true;
      squeeze = true;
    } else if (a.startsWith("-")) return fail([err("tr: invalid option -- '" + a.replace(/^-/, "") + "'", "Здесь работают -d (удалить набор) и -s (сжать повторы).")]);
    else pos.push(a);
  }
  if (!pos.length) return fail([err("tr: missing operand", "Нужны два набора: tr 'a-z' 'A-Z'. Данные приходят через |.")]);
  if (!del && !squeeze && pos.length < 2)
    return fail([err("tr: missing operand after '" + pos[0] + "'", "Второй набор — во что менять. Для удаления достаточно tr -d 'набор'.")]);
  if (pos.length > (del || squeeze ? 2 : 2) && pos.length > 2)
    return fail([err("tr: extra operand '" + pos[2] + "'", "tr не открывает файл. Пропусти текст через | : cat файл | tr ...")]);
  if (pos.length > 2) return fail([err("tr: extra operand '" + pos[2] + "'", "tr читает только стандартный ввод, имя файла после наборов — лишний аргумент.")]);
  const src = io && io.stdin ? io.stdin.join("\n") : "";
  const set1 = expandSet(pos[0]);
  const set2 = expandSet(pos[1] || "");
  const map = new Map();
  if (!del) {
    for (let i = 0; i < set1.length; i++) {
      const to = set2[Math.min(i, Math.max(0, set2.length - 1))] || "";
      if (set2.length) map.set(set1[i], to);
    }
  }
  const drop = new Set(del ? set1 : []);
  let built = "";
  let prev = "";
  for (const ch of src) {
    if (drop.has(ch)) continue;
    const outCh = map.has(ch) ? map.get(ch) : ch;
    if (squeeze && outCh === prev && (del ? drop.has(ch) : set1.includes(outCh) || set1.includes(ch))) continue;
    built += outCh;
    prev = outCh;
  }
  if (!(io && io.stdin))
    return fail([err("tr: missing operand", "tr ждёт текст в стандартном вводе: echo текст | tr 'a-z' 'A-Z'.")]);
  const lines = built.split("\n");
  return ok(lines.map((l) => out(l, l ? "Символы строки прошли через tr: замена, удаление или сжатие повторов." : "Пустая строка после преобразования.")));
};

EXT.cmds.tee = (t, args, io) => {
  const { fl, pos } = parse(args);
  if (args.some((a) => a.startsWith("-") && a !== "-a" && a !== "--append")) {
    const bad = args.find((a) => a.startsWith("-") && a !== "-a" && a !== "--append");
    return fail([err("tee: invalid option -- '" + bad.replace(/^-+/, "") + "'", "В тренажёре у tee есть ключ -a: дописать в конец, не затирая файл.")]);
  }
  const lines = io && io.stdin ? io.stdin : [];
  const text = lines.join("\n");
  const append = fl.has("-a") || fl.has("--append");
  for (const p of pos) {
    const e = writeFile(t, p, text, append);
    if (e) {
      const denied = /Permission/.test(e.t);
      const isDir = /directory/.test(e.t);
      const why = denied ? "Permission denied" : isDir ? "Is a directory" : "No such file or directory";
      return fail([
        err(
          "tee: " + p + ": " + why,
          denied
            ? "В эту папку или файл нет права на запись. Пиши в /home/sasha или /tmp."
            : isDir
              ? "tee пишет в файл, а по этому пути лежит папка."
              : "Родительской папки нет. Сначала mkdir.",
        ),
      ]);
    }
  }
  if (!pos.length && !(io && io.stdin))
    return fail([err("tee: missing file", "Укажи файл: команда | tee путь. Без файла tee просто повторяет ввод на экран.")]);
  return ok(
    lines.map((l) =>
      out(
        l,
        pos.length
          ? "Эта строка показана на экране и " + (append ? "дописана" : "записана") + " в " + pos.join(", ") + "."
          : "tee без имён файлов просто повторил строку на экран.",
      ),
    ),
  );
};

function awkSplit(line, fs) {
  if (fs == null || fs === " " || fs === "\t") {
    if (!String(line).trim()) return [];
    return String(line).trim().split(/\s+/);
  }
  return String(line).split(fs);
}
function awkNum(v) {
  if (typeof v === "number") return v;
  if (typeof v !== "string" || !/^-?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v);
}
function awkTok(tok, fields, line, vars) {
  if (tok === "$0") return line;
  const f = /^\$(\d+)$/.exec(tok);
  if (f) return fields[+f[1] - 1] ?? "";
  if (tok === "NF") return String(fields.length);
  if (tok === "NR") return String(vars.NR);
  if (tok.length >= 2 && tok.startsWith('"') && tok.endsWith('"')) return tok.slice(1, -1);
  if (awkNum(tok) !== null) return tok;
  if (Object.prototype.hasOwnProperty.call(vars, tok)) return String(vars[tok]);
  return "";
}
function awkPattern(pattern, fields, line, vars) {
  if (!pattern) return true;
  const p = pattern.trim();
  if (p.length >= 2 && p.startsWith("/") && p.endsWith("/")) return new RegExp(p.slice(1, -1)).test(line);
  const m = /^(\$[0-9]+|NR|NF|\$0)\s*(==|!=|!~|~|>=|<=|>|<)\s*(.+)$/.exec(p);
  if (!m) throw new Error("pattern");
  const left = awkTok(m[1], fields, line, vars);
  const op = m[2];
  let right = m[3].trim();
  if ((op === "~" || op === "!~") && right.startsWith("/") && right.endsWith("/")) {
    const okRe = new RegExp(right.slice(1, -1)).test(left);
    return op === "~" ? okRe : !okRe;
  }
  if (right.length >= 2 && ((right.startsWith('"') && right.endsWith('"')) || (right.startsWith("'") && right.endsWith("'"))))
    right = right.slice(1, -1);
  const ln = awkNum(left);
  const rn = awkNum(right);
  const L = ln !== null && rn !== null ? ln : left;
  const R = ln !== null && rn !== null ? rn : right;
  if (op === "==") return L === R;
  if (op === "!=") return L !== R;
  if (op === ">") return L > R;
  if (op === "<") return L < R;
  if (op === ">=") return L >= R;
  if (op === "<=") return L <= R;
  return false;
}
function awkSplitArgs(rest) {
  const args = [];
  let cur = "";
  let q = "";
  for (const ch of rest) {
    if (q) {
      cur += ch;
      if (ch === q) q = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
      continue;
    }
    if (ch === ",") {
      if (cur.trim()) args.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}
function awkAction(action, fields, line, vars, emit) {
  if (!action || !action.trim()) return;
  for (const raw of action.split(";")) {
    const st = raw.trim();
    if (!st) continue;
    if (st === "print" || st.startsWith("print ") || st.startsWith("print\t")) {
      const rest = st === "print" ? "" : st.replace(/^print\s+/, "");
      if (!rest) emit(line);
      else emit(awkSplitArgs(rest).map((a) => awkTok(a, fields, line, vars)).join(" "));
      continue;
    }
    const inc = /^([A-Za-z_][A-Za-z0-9_]*)\s*\+\+$/.exec(st);
    if (inc) {
      vars[inc[1]] = (Number(vars[inc[1]]) || 0) + 1;
      continue;
    }
    const add = /^([A-Za-z_][A-Za-z0-9_]*)\s*\+=\s*(.+)$/.exec(st);
    if (add) {
      const n = awkNum(awkTok(add[2].trim(), fields, line, vars));
      vars[add[1]] = (Number(vars[add[1]]) || 0) + (n || 0);
      continue;
    }
    const set = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(st);
    if (set) {
      const n = awkNum(awkTok(set[2].trim(), fields, line, vars));
      vars[set[1]] = n !== null ? n : awkTok(set[2].trim(), fields, line, vars);
      continue;
    }
    throw new Error(st);
  }
}
function parseAwk(prog) {
  let s = prog.trim();
  let begin = null;
  let end = null;
  const b = /^BEGIN\s*\{([^}]*)\}\s*/.exec(s);
  if (b) {
    begin = b[1];
    s = s.slice(b[0].length);
  }
  const e = /\s*END\s*\{([^}]*)\}\s*$/.exec(s);
  if (e) {
    end = e[1];
    s = s.slice(0, e.index);
  }
  s = s.trim();
  if (!s) return { begin, end, pattern: null, action: "" };
  if (s.startsWith("{")) {
    if (!s.endsWith("}")) throw new Error("brace");
    return { begin, end, pattern: null, action: s.slice(1, -1) };
  }
  const i = s.indexOf("{");
  if (i < 0) return { begin, end, pattern: s, action: "print" };
  if (!s.endsWith("}")) throw new Error("brace");
  return { begin, end, pattern: s.slice(0, i).trim(), action: s.slice(i + 1, -1) };
}

EXT.cmds.awk = (t, args, io) => {
  let fs = null;
  let prog = null;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-F" || a === "--field-separator") {
      fs = args[++i];
      if (fs == null) return fail([err("awk: option requires an argument -- 'F'", "После -F укажи разделитель: -F: или -F',' .")]);
      continue;
    }
    if (a.startsWith("-F") && a.length > 2) {
      fs = a.slice(2);
      continue;
    }
    if (a.startsWith("--field-separator=")) {
      fs = a.slice(18);
      continue;
    }
    if (a === "--") {
      files.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith("-"))
      return fail([err("awk: unrecognized option '" + a + "'", "Нужны программа в кавычках и, если надо, ключ -F. Пример: awk -F: '{print $1}' /etc/passwd")]);
    if (prog == null) prog = a;
    else files.push(a);
  }
  if (!prog) return fail([err("Usage: awk [OPTION]... 'program' [FILE]...", "Программа в одинарных кавычках, потом файл или данные через |.")]);
  let ast;
  try {
    ast = parseAwk(prog);
  } catch {
    return fail([
      err("awk: line 1: syntax error", "Шаблон тренажёра: BEGIN {…} условие {print $1} END {print n}. Условие: $9==500 или /ERROR/."),
    ]);
  }
  const chunks = [];
  if (files.length) {
    for (const f of files) {
      const got = readLines(t, f, "awk");
      if (!Array.isArray(got)) chunks.push(got);
      else got.forEach((l) => chunks.push(l));
    }
    if (chunks.some((c) => c && c.c === "err")) return fail(chunks.filter((c) => c && c.c === "err"));
  } else if (io && io.stdin) chunks.push(...io.stdin);
  else return fail([err("awk: fatal: no input files", "Укажи файл после программы или передай строки через | .")]);
  const vars = { NR: 0 };
  const emitted = [];
  const emit = (text) => emitted.push(text);
  try {
    if (ast.begin) awkAction(ast.begin, [], "", vars, emit);
    for (const line of chunks) {
      vars.NR++;
      const fields = awkSplit(line, fs);
      vars.NF = fields.length;
      if (awkPattern(ast.pattern, fields, line, vars)) awkAction(ast.action, fields, line, vars, emit);
    }
    if (ast.end) awkAction(ast.end, [], "", vars, emit);
  } catch {
    return fail([err("awk: line 1: syntax error", "В действии доступны print, n++ и n += $1. Печать полей: print $1, $7.")]);
  }
  return ok(
    emitted.map((l) =>
      out(
        String(l),
        "awk напечатал это по программе " + prog.replace(/\s+/g, " ").slice(0, 80) + ".",
      ),
    ),
  );
};

EXT.cmds.xargs = (t, args, io) => {
  let nmax = Infinity;
  let repl = null;
  let noempty = false;
  const cmd = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-n") {
      nmax = +args[++i];
      if (!nmax) return fail([err("xargs: invalid number for -n", "После -n нужно целое число аргументов на один запуск.")]);
      continue;
    }
    if (/^-n\d+$/.test(a)) {
      nmax = +a.slice(2);
      continue;
    }
    if (a === "-I" || a === "-i") {
      repl = args[++i] || "{}";
      nmax = 1;
      continue;
    }
    if (a === "-r" || a === "--no-run-if-empty") {
      noempty = true;
      continue;
    }
    if (a === "-t" || a === "--verbose") continue;
    if (a.startsWith("-"))
      return fail([err("xargs: unknown option " + a, "Доступны -n (сколько аргументов за раз), -I {} и -r (не запускать на пустом вводе).")]);
    cmd.push(a);
  }
  const bin = cmd.length ? cmd[0] : "echo";
  const base = cmd.length ? cmd.slice(1) : [];
  const stdin = io && io.stdin ? io.stdin : [];
  const items = repl ? stdin.filter((s) => s !== "") : stdin.join("\n").split(/\s+/).filter(Boolean);
  if (!items.length && noempty) return ok([]);
  const groups = [];
  if (!items.length) groups.push([]);
  else if (repl) items.forEach((it) => groups.push([it]));
  else for (let i = 0; i < items.length; i += nmax) groups.push(items.slice(i, i + nmax));
  const all = [];
  for (const g of groups) {
    let argv = base.slice();
    if (repl) argv = argv.map((p) => p.split(repl).join(g[0] || ""));
    else argv = argv.concat(g);
    const line = [bin, ...argv].map(shq).join(" ");
    all.push(...EXT.api.run(t, line));
  }
  return ok(all);
};

function rsyncOne(t, srcArg, destArg, fl, listing) {
  const remote = /^([^/\s]+):(.+)$/;
  const srcRemote = remote.test(srcArg) && !srcArg.startsWith("/");
  const destRemote = remote.test(destArg) && !destArg.startsWith("/");
  const known = new Set(["web01", "web02", "app01", "db01", "bastion", "localhost", "10.20.1.15", "10.20.1.16", "10.20.2.10", "10.20.3.7", "10.20.0.10", "127.0.0.1"]);
  if (srcRemote || destRemote) {
    const spec = (srcRemote ? srcArg : destArg).split(":");
    const host = spec[0].includes("@") ? spec[0].split("@")[1] : spec[0];
    if (!known.has(host)) {
      return {
        errLines: [
          err("ssh: Could not resolve hostname " + host + ": Temporary failure in name resolution", "Имени нет ни в DNS, ни в /etc/hosts. Соседи Реактива: web02, app01, db01, bastion."),
          err("rsync: connection unexpectedly closed (0 bytes received so far) [sender]", "Без SSH-сессии rsync не начинает передачу."),
          err("rsync error: unexplained error (code 255) at io.c(232) [sender=3.2.7]", "Код 255 значит, что оборвался транспорт, обычно ssh."),
        ],
      };
    }
    const srcNd = srcRemote ? null : node(t, srcArg);
    if (!srcRemote && !srcNd)
      return { errLines: [err("rsync: [sender] link_stat \"" + srcArg + "\" failed: No such file or directory (2)", "Локального источника нет. Проверь путь через ls.")] };
    const label = srcRemote ? srcArg : srcArg.replace(/\/$/, "").split("/").pop();
    t.flags.lx5ship = { host, src: srcArg, dest: destArg };
    listing.push(label || srcArg);
    return { bytes: srcNd ? fileSize(srcNd) : 80 };
  }
  const srcNd = node(t, srcArg);
  if (!srcNd)
    return { errLines: [err("rsync: [sender] link_stat \"" + srcArg + "\" failed: No such file or directory (2)", "Такого источника нет — rsync нечего копировать.")] };
  const recursive = fl.has("-a") || fl.has("-r") || fl.has("-R");
  if (srcNd.d && !recursive)
    return { errLines: [err("skipping directory " + srcArg.replace(/\/$/, ""), "Папку rsync копирует только с -a или -r. Без ключа он её пропускает.")] };
  const dry = fl.has("-n") || fl.has("--dry-run");
  const slash = srcArg.endsWith("/");
  const destNd = node(t, destArg);
  const leaf = srcArg.replace(/\/$/, "").split("/").pop();
  if (srcNd.d && slash) {
    if (!dry) {
      if (!destNd) {
        const made = EXT.api.run(t, "mkdir -p " + shq(destArg));
        const bad = made.filter((l) => l.c === "err");
        if (bad.length) return { errLines: bad };
      } else if (!destNd.d)
        return { errLines: [err("rsync: [Receiver] mkdir \"" + destArg + "\" failed: Not a directory", "Приёмник оказался файлом, папку внутрь него не положить.")] };
      for (const name of Object.keys(srcNd.ch).sort()) {
        const from = abs(t, srcArg).replace(/\/$/, "") + "/" + name;
        const to = abs(t, destArg).replace(/\/$/, "") + "/" + name;
        const copied = EXT.api.run(t, "cp -a " + shq(from) + " " + shq(to));
        const bad = copied.filter((l) => l.c === "err");
        if (bad.length) return { errLines: [err("rsync: " + name + ": " + bad[0].t.replace(/^cp:\s*/, ""), bad[0].x || "Копирование этого файла не удалось.")] };
        listing.push(name + (srcNd.ch[name].d ? "/" : ""));
      }
    } else {
      for (const name of Object.keys(srcNd.ch).sort()) listing.push(name + (srcNd.ch[name].d ? "/" : ""));
    }
    return { bytes: fileSize(srcNd) };
  }
  let target = destArg;
  if (destNd && destNd.d) target = destArg.replace(/\/$/, "") + "/" + leaf;
  if (!dry) {
    const copied = EXT.api.run(t, "cp -a " + shq(srcArg.replace(/\/$/, "")) + " " + shq(target));
    const bad = copied.filter((l) => l.c === "err");
    if (bad.length)
      return {
        errLines: [
          err(
            bad[0].t.replace(/^cp:/, "rsync:"),
            bad[0].x || "Приёмник недоступен для записи.",
          ),
        ],
      };
  }
  listing.push((destNd && destNd.d ? leaf : target.split("/").pop()) + (srcNd.d ? "/" : ""));
  return { bytes: fileSize(srcNd) };
}

EXT.cmds.rsync = (t, args, io) => {
  const { fl, pos } = parse(args.filter((a) => a !== "--delete"));
  const deleteExtra = args.includes("--delete");
  if (pos.length < 2)
    return fail([err("rsync: need at least a source and a destination", "Формат: rsync -a источник/ приёмник/. Хвост / у папки решает, копировать ли содержимое.")]);
  const dest = pos[pos.length - 1];
  const srcs = pos.slice(0, -1);
  const listing = [];
  let bytes = 0;
  const errors = [];
  for (const s of srcs) {
    const r = rsyncOne(t, s, dest, fl, listing);
    if (r.errLines) errors.push(...r.errLines);
    else bytes += r.bytes || 0;
  }
  if (deleteExtra && !errors.length && !fl.has("-n") && !fl.has("--dry-run")) {
    const srcArg = srcs[0];
    const srcNd = node(t, srcArg);
    const destNd = node(t, dest);
    if (srcNd && srcNd.d && destNd && destNd.d && srcArg.endsWith("/")) {
      for (const name of Object.keys(destNd.ch)) {
        if (!srcNd.ch[name]) {
          EXT.api.run(t, "rm -r " + shq(abs(t, dest).replace(/\/$/, "") + "/" + name));
          listing.push("deleting " + name);
        }
      }
    }
  }
  if (errors.length && !listing.length) return { out: errors, code: 23 };
  const verbose = fl.has("-v") || fl.has("-n") || fl.has("--dry-run") || args.includes("--progress");
  if (!verbose) return errors.length ? { out: errors, code: 23 } : ok([]);
  const sent = Math.max(48, Math.round(bytes * 0.35) + 90);
  const recv = 35;
  const speed = ((sent + recv) / 1).toFixed(2);
  const speedup = (bytes / Math.max(1, sent + recv)).toFixed(2);
  const lines = [
    out("sending incremental file list", "rsync сравнивает источник и приёмник и собирает список того, что реально поедет."),
    ...listing.map((n) => out(n, n.startsWith("deleting ") ? "Этого имени нет в источнике, --delete убирает его в приёмнике." : "Этот путь попал в передачу: его не было в приёмнике или он отличается.")),
    out("", "Пустая строка отделяет список файлов от сводки объёма."),
    out(
      "sent " + sent + " bytes  received " + recv + " bytes  " + speed + " bytes/sec",
      "Сколько байт ушло и сколько служебного ответа пришло обратно. Это не размер файлов один в один.",
    ),
    out(
      "total size is " + bytes + "  speedup is " + speedup,
      "total size — объём файлов, speedup — во сколько раз он больше реально переданных байт. На первой копии выигрыш маленький.",
    ),
  ];
  return errors.length ? { out: [...errors, ...lines], code: 23 } : ok(lines);
};

function statFormat(fmt, nd, path) {
  const map = {
    a: modeOct(nd),
    A: modeStr(nd),
    n: path,
    s: String(fileSize(nd)),
    U: nd.own,
    G: nd.grp,
    F: nd.d ? "directory" : "regular file",
    y: fmtTime(nd.mt),
    i: String(inodeOf(path)),
    h: String(nlink(nd)),
    u: String(uidOf({ users: {} }, nd.own)),
  };
  let s = "";
  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] === "%" && fmt[i + 1] === "%") {
      s += "%";
      i++;
      continue;
    }
    if (fmt[i] === "%" && map[fmt[i + 1]] != null) {
      s += map[fmt[i + 1]];
      i++;
      continue;
    }
    s += fmt[i];
  }
  return s;
}

EXT.cmds.stat = (t, args) => {
  let fmt = null;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-c" || a === "--format" || a === "--printf") {
      fmt = args[++i];
      if (fmt == null) return fail([err("stat: option requires an argument -- 'c'", "После -c нужен формат, например '%a %U %n'.")]);
      continue;
    }
    if (a.startsWith("--format=") || a.startsWith("--printf=")) {
      fmt = a.slice(a.indexOf("=") + 1);
      continue;
    }
    if (a === "-L" || a === "--dereference" || a === "-t" || a === "--terse") continue;
    if (a.startsWith("-")) return fail([err("stat: invalid option -- '" + a.replace(/^-/, "") + "'", "Чаще всего нужен stat файл или stat -c '%a %n' файл.")]);
    files.push(a);
  }
  if (!files.length) return fail([err("stat: missing operand", "Укажи файл или папку: stat /etc/hostname")]);
  const lines = [];
  let bad = false;
  for (const p of files) {
    const nd = node(t, p);
    if (!nd) {
      bad = true;
      lines.push(err("stat: cannot statx '" + p + "': No such file or directory", "Такого пути нет. На Ubuntu 24.04 stat так и пишет: cannot statx."));
      continue;
    }
    const full = abs(t, p);
    if (fmt != null) {
      lines.push(out(statFormat(fmt, nd, full), "Строка собрана по формату " + fmt + ": права, владелец, размер или имя — как просили спецификаторы."));
      continue;
    }
    const sz = fileSize(nd);
    const blocks = Math.max(8, Math.ceil(sz / 512));
    lines.push(out("  File: " + full, "Полный путь, который stat открыл на web01."));
    lines.push(
      out(
        "  Size: " + sz + "\tBlocks: " + blocks + "\tIO Block: 4096   " + (nd.d ? "directory" : "regular file"),
        nd.d
          ? "У папки Size обычно 4096 байт — это место под список имён, не сумма файлов внутри."
          : "Size — байты содержимого. Blocks — сколько блоков по 512 байт файл занимает на диске.",
      ),
    );
    lines.push(
      out(
        "Device: 801h/2049d\tInode: " + inodeOf(full) + "\tLinks: " + nlink(nd),
        "Inode — номер записи в файловой системе. Links — сколько имён ведёт на этот объект; у папки их 2 плюс число вложенных папок.",
      ),
    );
    lines.push(
      out(
        "Access: (0" + modeOct(nd) + "/" + modeStr(nd) + ")  Uid: (" + String(uidOf(t, nd.own)).padStart(5) + "/" + nd.own.padStart(8) + ")   Gid: (" + String(gidOf(nd.grp)).padStart(5) + "/" + nd.grp.padStart(8) + ")",
        "Слева права восьмеричным числом и буквами, справа числовой uid/gid и имена владельца и группы.",
      ),
    );
    const ts = fmtTime(nd.mt);
    lines.push(out("Access: " + ts, "Время последнего чтения. В тренажёре оно совпадает со временем изменения."));
    lines.push(out("Modify: " + ts, "Время изменения содержимого. find -mtime смотрит именно его. Пояс +0500 — Пермь, без летнего времени."));
    lines.push(out("Change: " + ts, "Время изменения метаданных: права, владелец, ссылки. Это не то же самое, что Modify."));
    lines.push(out(" Birth: " + ts, "Время создания. ext4 его умеет, но многие программы по-прежнему ориентируются на Modify."));
  }
  return bad ? { out: lines, code: 1 } : ok(lines);
};

function lcsOps(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push(["eq", a[i]]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push(["del", a[i++]]);
    else ops.push(["add", b[j++]]);
  }
  while (i < n) ops.push(["del", a[i++]]);
  while (j < m) ops.push(["add", b[j++]]);
  return ops;
}
function diffRange(start, len) {
  if (len <= 0) return start - 1 + ",0";
  if (len === 1) return String(start);
  return start + "," + (start + len - 1);
}

EXT.cmds.diff = (t, args) => {
  const { fl, pos } = parse(args);
  const brief = fl.has("-q") || fl.has("--brief");
  const unified = fl.has("-u") || fl.has("--unified") || fl.has("-U");
  if (pos.length < 2)
    return fail([err("diff: missing operand after '" + (pos[0] || "diff") + "'", "Нужны два файла: diff -u старый новый.")]);
  if (pos.length > 2) return fail([err("diff: extra operand '" + pos[2] + "'", "Сравнивай два пути за раз.")]);
  const na = node(t, pos[0]);
  const nb = node(t, pos[1]);
  if (!na) return fail([err("diff: " + pos[0] + ": No such file or directory", "Первого файла нет.")], 2);
  if (!nb) return fail([err("diff: " + pos[1] + ": No such file or directory", "Второго файла нет.")], 2);
  if (na.d || nb.d)
    return fail([err("diff: " + (na.d ? pos[0] : pos[1]) + ": Is a directory", "Это папка. В тренажёре diff сравнивает файлы; для дерева удобнее rsync -n.")], 2);
  const A = linesOf(t, pos[0], "diff");
  const B = linesOf(t, pos[1], "diff");
  if (!A) return fail([err("diff: " + pos[0] + ": Permission denied", "Нет права прочитать первый файл.")], 2);
  if (!B) return fail([err("diff: " + pos[1] + ": Permission denied", "Нет права прочитать второй файл.")], 2);
  if (A.join("\n") === B.join("\n")) return ok([]);
  const pa = abs(t, pos[0]);
  const pb = abs(t, pos[1]);
  if (brief)
    return fail([out("Files " + pa + " and " + pb + " differ", "Краткий режим -q только сообщает, что содержимое разное, без самих строк.")], 1);
  const ops = lcsOps(A, B);
  if (unified) {
    const body = [];
    let ai = 0;
    let bi = 0;
    const hunks = [];
    let cur = null;
    const flush = () => {
      if (cur) hunks.push(cur);
      cur = null;
    };
    for (const [op, line] of ops) {
      if (op === "eq") {
        if (cur && cur.after >= 3) flush();
        if (cur) {
          cur.lines.push(" " + line);
          cur.after++;
          cur.a2 = ai + 1;
          cur.b2 = bi + 1;
        }
        ai++;
        bi++;
        continue;
      }
      if (!cur) {
        const back = Math.min(3, ai);
        cur = { a1: ai - back + 1, b1: bi - back + 1, a2: ai, b2: bi, lines: [], after: 0 };
        for (let k = ai - back; k < ai; k++) cur.lines.push(" " + A[k]);
      }
      if (op === "del") {
        cur.lines.push("-" + line);
        cur.a2 = ++ai;
        cur.after = 0;
      } else {
        cur.lines.push("+" + line);
        cur.b2 = ++bi;
        cur.after = 0;
      }
    }
    flush();
    body.push(out("--- " + pa + "\t" + fmtTime(na.mt), "Минус — первый файл, обычно старая версия. Дальше время его Modify."));
    body.push(out("+++ " + pb + "\t" + fmtTime(nb.mt), "Плюс — второй файл, с которым сравниваем. Время — когда его меняли."));
    for (const h of hunks) {
      const ac = Math.max(0, h.a2 - h.a1 + 1);
      const bc = Math.max(0, h.b2 - h.b1 + 1);
      body.push(out("@@ -" + h.a1 + "," + ac + " +" + h.b1 + "," + bc + " @@", "Координаты куска: с какой строки и сколько строк взять в старом и новом файле."));
      for (const l of h.lines) {
        const kind = l[0];
        body.push(
          out(
            l,
            kind === "-"
              ? "Этой строки нет во втором файле: она была только в первом."
              : kind === "+"
                ? "Этой строки не было в первом файле: она появилась во втором."
                : "Строка одинаковая в обоих файлах, её показывают для ориентира.",
          ),
        );
      }
    }
    return fail(body, 1);
  }
  const lines = [];
  let ia = 1;
  let ib = 1;
  let cur = null;
  const flush = () => {
    if (!cur) return;
    const letter = !cur.dels.length ? "a" : !cur.adds.length ? "d" : "c";
    lines.push(out(diffRange(cur.a1, cur.dels.length) + letter + diffRange(cur.b1, cur.adds.length), "Номера строк: слева первый файл, справа второй. Буква c — замена, a — добавление, d — удаление."));
    for (const l of cur.dels) lines.push(out("< " + l, "Строка только из первого файла."));
    if (cur.dels.length && cur.adds.length) lines.push(out("---", "Разделитель старых и новых строк в обычном формате diff."));
    for (const l of cur.adds) lines.push(out("> " + l, "Строка только из второго файла."));
    cur = null;
  };
  for (const [op, line] of ops) {
    if (op === "eq") {
      flush();
      ia++;
      ib++;
      continue;
    }
    if (!cur) cur = { dels: [], adds: [], a1: ia, b1: ib };
    if (op === "del") {
      cur.dels.push(line);
      ia++;
    } else {
      cur.adds.push(line);
      ib++;
    }
  }
  flush();
  return fail(lines, 1);
};

function gzRatio(raw, comp) {
  if (!raw) return "0.0";
  return ((1 - comp / raw) * 100).toFixed(1);
}
function packText(text) {
  return GZ + text;
}
function unpackText(text) {
  return text.startsWith(GZ) ? text.slice(GZ.length) : null;
}
function gzDestName(name) {
  if (name.endsWith(".gz") || name.endsWith(".tgz") || name.endsWith(".taz")) return null;
  return name + ".gz";
}
function gunzipName(name) {
  if (name.endsWith(".tgz")) return name.slice(0, -4) + ".tar";
  if (name.endsWith(".taz")) return name.slice(0, -4) + ".tar";
  if (name.endsWith(".gz")) return name.slice(0, -3);
  return null;
}

function gzipFiles(t, args, io, asGunzip) {
  let stdout = false;
  let keep = false;
  let verbose = false;
  let force = false;
  let test = false;
  let list = false;
  let decompress = asGunzip;
  const pos = [];
  for (const a of args) {
    if (a === "-c" || a === "--stdout" || a === "--to-stdout") stdout = true;
    else if (a === "-k" || a === "--keep") keep = true;
    else if (a === "-v" || a === "--verbose") verbose = true;
    else if (a === "-f" || a === "--force") force = true;
    else if (a === "-d" || a === "--decompress" || a === "--uncompress") decompress = true;
    else if (a === "-t" || a === "--test") test = true;
    else if (a === "-l" || a === "--list") list = true;
    else if (/^-[0-9]$/.test(a)) continue;
    else if (a.startsWith("-")) return fail([err("gzip: invalid option -- '" + a.replace(/^-/, "") + "'", "Нужные ключи: -c, -k, -v, -d, -t, -l, -f.")]);
    else pos.push(a);
  }
  if (!pos.length) {
    if (!(io && io.stdin)) return fail([err("gzip: compressed data not written to a terminal", "Без имени файла gzip читает поток: команда | gzip. На экран без -c он пишет только если вывод перенаправлен.")]);
    const text = io.stdin.join("\n");
    const packed = decompress ? unpackText(text.startsWith(GZ) ? text : GZ + text) : packText(text);
    const body = decompress ? packed || "" : packed;
    const raw = rawBytes(decompress ? body : text);
    const comp = 20 + Math.round(raw * 0.35);
    const lines = body.split("\n").map((l, idx) => out(l, idx === 0 && !decompress ? "Служебная метка тренажёра: так gzip помечает сжатый поток, чтобы gunzip смог вернуть текст." : "Строка из " + (decompress ? "распакованного" : "сжатого") + " потока."));
    if (verbose) {
      lines.unshift(out("(stdin):  " + gzRatio(raw, comp) + "%", "Процент — насколько сжатый размер меньше исходного. На крошечном тексте он бывает отрицательным."));
    }
    return ok(lines);
  }
  const lines = [];
  let code = 0;
  for (const p of pos) {
    const nd = node(t, p);
    if (!nd) {
      code = 1;
      lines.push(err("gzip: " + p + ": No such file or directory", "Файла нет."));
      continue;
    }
    if (nd.d) {
      code = 1;
      lines.push(err("gzip: " + p + ": is a directory -- ignored", "gzip сжимает один файл. Папку сначала собирают tar, потом сжимают архив."));
      continue;
    }
    if (!can(t, nd, "r")) {
      code = 1;
      lines.push(err("gzip: " + p + ": Permission denied", "Нет права прочитать файл."));
      continue;
    }
    const loc = parentOf(t, p);
    if (list || test || (decompress && !stdout)) {
      const plain = unpackText(nd.c || "");
      if (plain == null && (list || test || decompress)) {
        code = 1;
        lines.push(err("gzip: " + p + ": not in gzip format", "Файл не помечен как сжатый gzip. Его создают командой gzip, а не просто переименовывают."));
        continue;
      }
      if (test) {
        if (verbose) lines.push(out(p + ":\tOK", "Целостность метки gzip в порядке, файл не изменён."));
        continue;
      }
      if (list) {
        const raw = rawBytes(plain);
        const comp = nd.sz || 20 + Math.round(raw * 0.35);
        const base = gunzipName(loc.name) || loc.name;
        lines.push(out("         compressed        uncompressed  ratio uncompressed_name", "Шапка gzip -l: сжатый размер, исходный размер, процент экономии, имя без .gz."));
        lines.push(out(String(comp).padStart(20) + String(raw).padStart(20) + gzRatio(raw, comp).padStart(6) + "% " + base, "На сколько байт архив легче исходного текста " + base + "."));
        continue;
      }
    }
    if (decompress) {
      const plain = unpackText(nd.c || "");
      if (plain == null) {
        code = 1;
        lines.push(err("gzip: " + p + ": not in gzip format", "gunzip отказывается распаковывать то, что сжимал не gzip."));
        continue;
      }
      const outName = gunzipName(loc.name);
      if (!outName && !stdout) {
        code = 1;
        lines.push(err("gzip: " + p + ": unknown suffix -- ignored", "Ожидается окончание .gz или .tgz."));
        continue;
      }
      if (stdout) {
        plain.split("\n").forEach((l) => lines.push(out(l, "Распакованная строка ушла на экран, исходный .gz на месте: так работает gunzip -c.")));
        continue;
      }
      const dest = loc.dirPath + "/" + outName;
      if (node(t, dest) && !force) {
        code = 1;
        lines.push(err("gzip: " + dest + " already exists; not overwritten", "Рядом уже есть распакованный файл. Добавь -f, если его можно заменить."));
        continue;
      }
      if (!can(t, loc.dir, "w")) {
        code = 1;
        lines.push(err("gzip: " + dest + ": Permission denied", "В папке нет права создать распакованный файл."));
        continue;
      }
      const restored = file(plain, nd.own, nd.mode, nd.grp);
      restored.mt = nd.mt;
      loc.dir.ch[outName] = restored;
      if (!keep) delete loc.dir.ch[loc.name];
      const raw = rawBytes(plain);
      const comp = nd.sz || 20 + Math.round(raw * 0.35);
      if (verbose)
        lines.push(out(p + ":\t " + gzRatio(raw, comp) + "% -- replaced with " + outName, "Сжатый файл заменён обычным. Процент — какая доля размера пропала при сжатии."));
      continue;
    }
    if (loc.name.endsWith(".gz") || loc.name.endsWith(".tgz")) {
      lines.push(err("gzip: " + p + ": already has .gz suffix -- unchanged", "Повторно сжимать .gz не нужно. Распаковать: gunzip."));
      code = 1;
      continue;
    }
    const packed = packText(nd.c || "");
    const raw = rawBytes(nd.c || "");
    const comp = 20 + Math.round(raw * 0.35);
    if (stdout) {
      packed.split("\n").forEach((l, idx) =>
        lines.push(out(l, idx === 0 ? "Метка GZ1: по ней gunzip узнаёт поток тренажёра. Исходный файл не удалён, потому что стоит -c." : "Дальше идёт исходный текст, упакованный в этот поток.")),
      );
      if (verbose) lines.unshift(out(p + ":\t " + gzRatio(raw, comp) + "%", "Оценка экономии. С -c файл на диске не заменяется."));
      continue;
    }
    const gzName = gzDestName(loc.name);
    const dest = loc.dirPath + "/" + gzName;
    if (node(t, dest) && !force) {
      code = 1;
      lines.push(err("gzip: " + dest + " already exists; not overwritten", "Архив с таким именем уже есть. -f заменяет его."));
      continue;
    }
    if (!can(t, loc.dir, "w") || !can(t, nd, "w")) {
      code = 1;
      lines.push(err("gzip: " + p + ": Permission denied", "Нужно право изменить файл и создать рядом .gz."));
      continue;
    }
    const packedNd = file(packed, nd.own, nd.mode, nd.grp);
    packedNd.mt = nd.mt;
    packedNd.sz = comp;
    loc.dir.ch[gzName] = packedNd;
    if (!keep) delete loc.dir.ch[loc.name];
    if (verbose)
      lines.push(
        out(
          loc.name + ":\t " + gzRatio(raw, comp) + "% -- replaced with " + gzName,
          "Исходник убран, рядом лежит сжатая копия. " + gzRatio(raw, comp) + "% — доля, на которую файл стал легче.",
        ),
      );
  }
  return code ? { out: lines, code } : ok(lines);
}

EXT.cmds.gzip = (t, args, io) => gzipFiles(t, args, io, false);
EXT.cmds.gunzip = (t, args, io) => gzipFiles(t, args, io, true);

EXT.overrides.find = (orig) => (t, args, io) => {
  const spec = (() => {
    for (let i = 0; i < args.length; i++) if (args[i] === "-mtime") return args[i + 1];
    return null;
  })();
  if (spec == null) return orig(t, args, io);
  if (!/^([+-]?)(\d+)$/.test(spec))
    return fail([err("find: invalid argument `" + spec + "' to `-mtime'", "Нужно число суток, можно со знаком: +7 старше, -7 моложе, 7 ровно.")]);
  const start = args[0] && !args[0].startsWith("-") ? args[0] : ".";
  const name = (() => {
    for (let i = 0; i < args.length - 1; i++) if (args[i] === "-name" || args[i] === "-iname") return { pat: args[i + 1], ci: args[i] === "-iname" };
    return null;
  })();
  if (args.includes("-name") && !name) return fail([err("find: missing argument to `-name'", "После -name нужен шаблон в кавычках, например '*.log'.")]);
  const typ = (() => {
    for (let i = 0; i < args.length - 1; i++) if (args[i] === "-type") return args[i + 1];
    return null;
  })();
  const del = args.includes("-delete");
  const nameRe = name
    ? new RegExp("^" + name.pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", name.ci ? "i" : "")
    : null;
  const root = node(t, start);
  if (!root) return fail([err("find: '" + start + "': No such file or directory", "Начальной папки нет.")]);
  const lines = [];
  const mtimeOk = (age) => {
    const m = /^([+-]?)(\d+)$/.exec(spec);
    const n = +m[2];
    if (m[1] === "+") return age > n;
    if (m[1] === "-") return age < n;
    return age === n;
  };
  const walk = (display, nd, base, parent) => {
    const age = ageDays(t, nd);
    const typeOk = !typ || (typ === "d" ? nd.d : typ === "f" ? !nd.d : true);
    const baseOk = !nameRe || nameRe.test(base);
    const hit = typeOk && baseOk && mtimeOk(age);
    if (nd.d) {
      if (!can(t, nd, "r") || !can(t, nd, "x")) {
        lines.push(err("find: '" + display + "': Permission denied", "Нет права заглянуть в эту папку, find её пропускает."));
        return;
      }
      for (const ch of Object.keys(nd.ch).sort()) walk((display === "/" ? "" : display) + "/" + ch, nd.ch[ch], ch, nd);
    }
    if (!hit) return;
    if (del) {
      if (!parent || !can(t, parent, "w")) {
        lines.push(err("find: cannot delete '" + display + "': Permission denied", "Нет права удалить этот объект из родительской папки."));
        return;
      }
      delete parent.ch[base];
      return;
    }
    const why =
      (nd.d ? "Папка " : "Файл ") +
      display +
      ": полных суток с изменения — " +
      age +
      ", условие -mtime " +
      spec +
      " выполнено.";
    lines.push(out(display, why));
  };
  walk(start, root, start.split("/").pop() || start, null);
  return { out: lines, code: lines.some((l) => l.c === "err") ? 1 : 0 };
};
