// Генератор карты «вопрос → где этому учили» для блока «Не получилось? Вернись к уроку».
// Запуск: node tools/gen-rv-map.mjs   (пишет src/ext/top/rv-map.js; проверка без записи: --check)
// Карта строится по тексту курса: для каждого вопроса, ввода команды и задачи в уроках, для вопросов «Повторения»
// и для подсказок «Сложного режима» ищется самый редкий термин (команда, подкоманда, ключ) и шаг теории,
// где он впервые объяснён. Вручную правится только список HIDDEN ниже.
import fs from "node:fs";
process.env.EXPORTS = "za,jt,$b,Ge,tn";
const { loadApp } = await import("./dump.mjs");
const X = loadApp();
const BT = String.fromCharCode(96);

// Вопросы «Повторения», про которые в курсе нет ни слова (проверено вручную по аудиту): не показываются, пока нет урока.
export const HIDDEN = [
  "nt8", "nt-n7", "nt-n11", // firewall-cmd (firewalld в курсе нет)
  "lx12", "lx-n4", // visudo
  "dk8", "dk-n9", // docker exec
  "dk11", "dk-n6", "dk-n12", // docker compose pull
  "dk-n2", // docker system df
  "ng7", "ng-n11", "ng-n12", // certbot --nginx
  "ng-n3", // openssl s_client
  "pg-n6", // pg_basebackup
];
// Ручные поправки уровня «какой урок нужно пройти»: в тексте вопроса термин есть, а учат его позже.
const NEED_OVERRIDE = { "k8-n4": "k82-2", "k8-n5": "k82-2" };

const EXTRA = "firewall-cmd iptables nft nftables docker-compose kubectl helm wget scp sftp nc nmap tcpdump mount umount fdisk mkfs pvs vgs lvs lvm dmesg timedatectl chronyc visudo passwd chage adduser userdel groupadd su env export source alias nohup watch zip unzip bzip2 xz pgrep pkill killall nice renice iostat sar iotop lsmod modprobe sysctl update-alternatives dpkg rpm snap pip npm jq yq base64 sha256sum md5sum basename dirname readlink realpath mktemp seq sleep printf exit expr bc cal timeout shutdown reboot poweroff halt systemd-analyze loginctl hostnamectl resolvectl nslookup whois arp route ifconfig nmcli ethtool iwconfig mtr getent chgrp setfacl getfacl lsattr chattr umask logrotate logger rsyslogd service chkconfig update-rc.d kubeadm minikube kind etcdctl vault terraform packer prometheus alertmanager grafana-cli promtool amtool node_exporter pg_ctl pg_dumpall createdb dropdb createuser pg_basebackup initdb vacuumdb redis-cli mysql mysqldump mongo sqlite3 gitlab-runner gitlab-ctl semanage sestatus setsebool audit2allow ausearch aureport getsebool astra-safepolicy pdpl-user apt-cache apt-mark aptitude dpkg-reconfigure ip6tables ipset conntrack ss socat telnet ftp rsync sshd ssh-copy-id ssh-agent ssh-add sshpass cpio dd mkswap swapon swapoff free vmstat mpstat pidstat uptime whoami finger lscpu lspci lsusb lshw dmidecode blkid findmnt df du ncdu parted gdisk fsck e2fsck tune2fs resize2fs xfs_repair lsof fuser strace ltrace gdb perf crontab anacron systemd-run busctl cat tac comm csplit od hexdump xxd strings iconv dos2unix tee".split(/\s+/);
const KNOWN = new Set([...Object.keys(X.tn), ...EXTRA]);
const SUBS = new Set("docker kubectl git systemctl apt apt-get ip glab certbot ufw firewall-cmd helm openssl crontab dnf yum dpkg rpm journalctl ansible-galaxy ansible-vault".split(" "));
const SUBVOCAB = {
  systemctl: "status start stop restart reload enable disable is-active is-enabled daemon-reload mask unmask list-units cat show edit".split(" "),
  docker: "ps images run logs stop rm rmi start restart exec build pull push inspect volume network compose stats top cp tag login".split(" "),
  kubectl: "get describe logs apply delete scale rollout set exec edit top config create expose port-forward".split(" "),
  git: "status add commit push pull log diff branch checkout switch merge revert reset clone fetch stash rebase tag show remote".split(" "),
  apt: "update upgrade install remove purge list show search autoremove".split(" "),
  ip: "addr route link".split(" "),
  ufw: "enable disable status allow deny delete default reset".split(" "),
  certbot: "certificates renew certonly".split(" "),
  glab: "mr ci".split(" "),
};
const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const cmdAlt = [...KNOWN].sort((a, b) => b.length - a.length).map(esc).join("|");
const reCmd = new RegExp("(?<![\\w./~$-])(?<!rollout )(" + cmdAlt + ")(?![\\w/-]|\\.[a-z])", "g");
// слова, которые в обычной фразе не команда: считаем командой только в начале строки, после sudo или pipe, либо в обратных кавычках
const AMBIG = new Set("history source free last top file time service watch env kind route strings cal exit halt sleep nice perf alias export bc seq dd od who w id".split(" "));
function ambOk(text, idx) {
  const ls = text.lastIndexOf("\n", idx - 1) + 1;
  const before = text.slice(ls, idx);
  return /^\s*(sudo\s+(-\w+\s+)?)?$/.test(before) || before.endsWith(BT) || /[|&;]\s*(sudo\s+)?$/.test(before) || /\$\s$/.test(before);
}

// Термины текста: команда, «команда подкоманда», «команда -ключ», «команда --ключ».
export function termsOf(text) {
  const out = new Set();
  let m;
  reCmd.lastIndex = 0;
  while ((m = reCmd.exec(text))) {
    const head = m[1];
    if (AMBIG.has(head) && !ambOk(text, m.index)) continue;
    out.add(head);
    const rest = text.slice(m.index + head.length);
    const seg = rest.split(/[|;&\n]|\s[—–]\s|[.,:]\s|[.,:]$/)[0].replace(new RegExp("[" + BT + "»«()]", "g"), " ");
    const toks = seg.trim().split(/\s+/).filter(Boolean);
    let i = 0;
    let base = head;
    if (SUBS.has(head) && toks[0] && /^[a-z][a-z-]*$/.test(toks[0]) && !KNOWN.has(toks[0])) {
      out.add(head + " " + toks[0]);
      base = head + " " + toks[0];
      i = 1;
    }
    for (; i < toks.length; i++) {
      const t = toks[i];
      let f = /^-([A-Za-z]+)(?:=.*)?$/.exec(t);
      if (f) {
        if (["find", "tcpdump", "nmap", "xargs", "awk"].includes(head) && f[1].length > 1) out.add(base + " -" + f[1]);
        else for (const ch of f[1]) out.add(base + " -" + ch);
        if (toks[i + 1] && !/^-/.test(toks[i + 1])) i++;
        continue;
      }
      f = /^(--[a-z][a-z-]*)(?:=.*)?$/.exec(t);
      if (f) {
        out.add(base + " " + f[1]);
        continue;
      }
      if (toks[i + 1] && /^-/.test(toks[i + 1])) continue;
      break;
    }
  }
  return out;
}

// ---- уроки по порядку (боковые «Методы» не считаются местом, где «впервые учили») ----
const lessons = [];
let nn = 0;
for (const m of X.za) for (const l of m.ls || []) lessons.push({ n: ++nn, id: l.id, t: l.t, mod: m.id, side: !!m.side, l });
const byId = Object.fromEntries(lessons.map((x) => [x.id, x]));

function stepParts(s) {
  const code = [...(s.ex || []).flatMap((e) => e.c || [])];
  for (const p of s.p || []) for (const m of p.matchAll(new RegExp(BT + "([^" + BT + "]+)" + BT, "g"))) code.push(m[1]);
  for (const t of s.terms || []) code.push(t[0]);
  const all = [s.h, ...(s.p || []), ...(s.terms || []).map((t) => t.join(" ")), ...code, ...(s.ex || []).map((e) => e.look || "")].join("\n");
  return { all, code: code.join("\n") };
}
function expand(txt) {
  const tt = termsOf(txt);
  const heads = [...tt].filter((x) => !x.includes(" "));
  const fl = [...txt.matchAll(/(?<![\w-])(-[A-Za-z]|--[a-z][a-z-]+)(?![\w-])/g)].map((m) => m[1]);
  for (const h of heads) for (const f of fl) tt.add(h + " " + f);
  for (const h of heads) {
    const V = SUBVOCAB[h];
    if (!V) continue;
    for (const sub of V) {
      const re = new RegExp("(?<![\\w-])" + sub.replace(/-/g, "\\-") + "(?![\\w-])");
      if (re.test(txt)) {
        tt.add(h + " " + sub);
        for (const f of fl) tt.add(h + " " + sub + " " + f);
      }
    }
  }
  return tt;
}
const demo = new Map(); // термин -> первое место, где он показан в коде/примере
const named = new Map(); // термин -> первое место, где он упомянут в теории
const df = new Map(); // в скольких теоретических шагах встречается термин
const theory = []; // все шаги теории (не боковые): {n, id, i, pos, all}
for (const L of lessons) {
  if (L.side) continue;
  L.l.steps.forEach((s, i) => {
    if (s.k !== "t") return;
    const pos = L.n + i / 1000;
    const { all, code } = stepParts(s);
    const a = expand(all);
    const dset = expand(code);
    theory.push({ n: L.n, id: L.id, mod: L.mod, i, pos, all, h: s.h, terms: a, demo: dset });
    for (const t of a) {
      if (!named.has(t)) named.set(t, { pos, n: L.n, id: L.id, i });
      df.set(t, (df.get(t) || 0) + 1);
    }
    for (const t of dset) if (!demo.has(t)) demo.set(t, { pos, n: L.n, id: L.id, i });
  });
}
const alts = (t) => {
  const a = [t];
  const p = t.split(" ");
  if (p.length === 3) a.push(p[0] + " " + p[2]);
  return a;
};
// где термин объясняют: первый шаг, где он в заголовке или в глоссарии, либо встречается несколько раз; иначе первый показ
function teachStep(t, mods) {
  const head = t.split(" ")[0];
  const reHead = new RegExp("(?<![\\w-])" + head.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&") + "(?![\\w-])", "gi");
  const hits = theory.filter((c) => (!mods || mods.includes(c.mod)) && alts(t).some((a) => c.demo.has(a)));
  for (const c of hits) {
    const inH = reHead.test(c.h || "");
    reHead.lastIndex = 0;
    const occ = (c.all.match(reHead) || []).length;
    if (inH || occ >= 3) return c;
  }
  let best = null;
  for (const c of hits) {
    const occ = (c.all.match(reHead) || []).length;
    if (!best || occ > best.occ) best = { c, occ };
  }
  return best ? best.c : null;
}
function intro(t, mods) {
  let d = alts(t).map((a) => demo.get(a)).filter(Boolean).sort((a, b) => a.pos - b.pos)[0];
  let nm = alts(t).map((a) => named.get(a)).filter(Boolean).sort((a, b) => a.pos - b.pos)[0];
  if (mods) {
    d = theory.find((c) => mods.includes(c.mod) && alts(t).some((a) => c.demo.has(a)));
    nm = theory.find((c) => mods.includes(c.mod) && alts(t).some((a) => c.terms.has(a)));
  }
  const ts = d ? teachStep(t, mods) : null;
  return { d, nm, teach: ts || d || nm, any: [d, nm].filter(Boolean).sort((a, b) => a.pos - b.pos)[0] };
}
const NT = theory.length;
function weight(t) {
  const spec = t.split(" ").length;
  const dfv = Math.max(1, alts(t).reduce((m, a) => Math.max(m, df.get(a) || 0), 0));
  return (1 + 0.25 * (spec - 1)) * Math.log(1 + NT / dfv);
}

// ---- пословное совпадение (запасной вариант, когда команд нет) ----
const stop = new Set("это что как для при если или так его она они там тут все вся над под без про чем нет тебя себя будет быть есть уже ещё еще после перед чтобы когда потому почему какая какой какие какое которая который которые только можно нужно сразу надо тоже даже очень между через этот этой этих того тому".split(" "));
const stem = (w) => w.slice(0, 5);
function words(text) {
  return (text.toLowerCase().match(/[a-zа-яё][a-zа-яё_-]{3,}/g) || []).filter((w) => !stop.has(w)).map(stem);
}
const wdf = new Map();
for (const s of theory) for (const w of new Set(words(s.all))) wdf.set(w, (wdf.get(w) || 0) + 1);
function overlap(text, cands) {
  const q = new Set(words(text));
  let best = null;
  for (const c of cands) {
    const cw = new Set(words(c.all));
    let sc = 0;
    for (const w of q) if (cw.has(w)) sc += Math.log(1 + NT / (wdf.get(w) || 1));
    if (!best || sc > best.sc) best = { c, sc };
  }
  return best;
}

// ---- цель для шага урока ----
function stepText(s) {
  if (s.k === "q") return (s.q || "") + "\n" + (s.o ? s.o[0] : "");
  if (s.k === "c") return (s.q || "") + "\n" + (s.a ? s.a[0] : "");
  return (s.goal || "") + "\n" + (s.sol || []).join("\n");
}
function pickTerm(text, mods) {
  const ts = [...termsOf(text)].map((t) => ({ t, ...intro(t, mods) })).filter((x) => x.teach);
  const exp = [...expand(text)].filter((t) => !termsOf(text).has(t));
  void exp;
  ts.sort((a, b) => weight(b.t) - weight(a.t) || b.teach.pos - a.teach.pos);
  return ts[0] || null;
}
function pickTerms(text) {
  const ts = [...termsOf(text)].map((t) => ({ t, ...intro(t) })).filter((x) => x.teach);
  ts.sort((a, b) => weight(b.t) - weight(a.t) || b.teach.pos - a.teach.pos);
  return ts;
}
// шаги теории этого урока, где термин назван/показан: лучший — ближайший перед шагом i, иначе первый
function inLesson(L, i, t) {
  const hit = theory.filter((c) => c.id === L.id && alts(t).some((a) => c.terms.has(a)));
  if (!hit.length) return null;
  const demoHit = hit.filter((c) => c.demo.size && alts(t).some((a) => c.demo.has(a)));
  const pool = demoHit.length ? demoHit : hit;
  return pool.filter((c) => c.i < i).pop() || pool[0];
}
function targetForStep(L, i, s) {
  const text = stepText(s);
  const list = pickTerms(text);
  const p = list[0] || null;
  const sameLesson = theory.filter((c) => c.id === L.id);
  if (p && weight(p.t) >= 1.2) {
    for (const x of list) {
      if (weight(x.t) < 0.6 * weight(p.t)) break;
      const h = inLesson(L, i, x.t);
      if (h) return { to: h, via: "term-here:" + x.t };
    }
    return { to: p.teach, via: "term:" + p.t };
  }
  const ov = overlap(text + "\n" + (s.e || ""), sameLesson.length ? sameLesson : theory);
  if (ov && ov.sc > 1.5) return { to: ov.c, via: "words" };
  const before = sameLesson.filter((c) => c.i < i).pop() || sameLesson[0];
  if (before) return { to: before, via: "near" };
  if (p) return { to: p.teach, via: "term-weak:" + p.t };
  return null;
}
const enc = (x) => x.id + ":" + x.i;

const out = { step: {}, quest: {}, hide: HIDDEN.slice(), hard: {} };
const stats = { term: 0, "term-here": 0, words: 0, near: 0, "term-weak": 0, none: 0 };
const hOf = (x) => (theory.find((c) => c.id === x.id && c.i === x.i) || {}).h;
const dbg = [];
for (const L of lessons) {
  L.l.steps.forEach((s, i) => {
    if (s.k === "t") return;
    let r = targetForStep(L, i, s);
    // ссылка не ведёт вперёд: если объяснение лежит в более позднем уроке, берём шаг из этого же урока
    if (r && r.to.id !== L.id && (L.side || r.to.n > L.n)) {
      if (L.side) {
        // боковые уроки «Как решать»: все ссылки внутри урока, чтобы не отправлять в ещё не пройденное
        const ti = L.l.steps.findIndex((x) => x.k === "t");
        r = ti >= 0 ? { to: { id: L.id, i: ti, n: L.n }, via: "near:side" } : null;
      } else {
      const same = theory.filter((c) => c.id === L.id);
      const ov = same.length ? overlap(stepText(s) + "\n" + (s.e || ""), same) : null;
      const before = same.filter((c) => c.i < i).pop() || same[0];
      const to = ov && ov.sc > 0 ? ov.c : before;
      r = to ? { to, via: "near:later" } : null;
      }
    }
    if (!r) {
      stats.none++;
      return;
    }
    stats[r.via.split(":")[0]]++;
    const same = r.to.id === L.id;
    out.step[L.id + ":" + i] = enc(r.to);
    dbg.push({ key: L.id + ":" + i, n: L.n, k: s.k, text: stepText(s).replace(/\n/g, " | ").slice(0, 110), via: r.via, to: r.to.n + "/" + r.to.id + "[" + r.to.i + "] " + hOf(r.to), same });
  });
}

// ---- вопросы «Повторения» ----
function questItems() {
  const items = [];
  for (const t of X.jt) {
    t.qs.forEach((a, l) => items.push({ id: t.id + l, topic: t.id, req: a[0] + "\n" + a[1][0] + "\n" + (a[2] || "") }));
    (X["$b"][t.id] || []).forEach((a, l) => {
      let req = "";
      if (a.k === "shot" || a.k === "log") req = (a.s.l || []).join("\n") + "\n" + (a.s.title || "") + "\n" + a.q + "\n" + a.o[0];
      else if (a.k === "bug") req = a.name + "\n" + a.l.join("\n") + "\n" + a.q + "\n" + a.fix;
      else if (a.k === "story") req = a.did + "\n" + a.q + "\n" + (a.o ? a.o[0] : a.a ? a.a[0] : "");
      else if (a.k === "cmd") req = a.q + "\n" + a.a[0];
      else if (a.k === "chips") req = a.q + "\n" + a.a.join(" ");
      else if (a.k === "order") req = a.q + "\n" + a.a.join("\n");
      items.push({ id: t.id + "-n" + l, topic: t.id, req });
    });
  }
  return items;
}
const TOPIC_MODS = {
  lx: ["lx1", "lx2", "lx3", "lx4", "lx5", "lx6", "sh", "os", "sec"],
  nt: ["nt", "net2", "sec", "os"],
  dk: ["dk", "dk2"],
  ng: ["ng", "ng2", "ap"],
  ci: ["ci", "gl"],
  mn: ["mn"],
  pg: ["pg", "pg2"],
  an: ["an", "an2"],
  k8: ["k8", "k82"],
};
const qdbg = [];
for (const it of questItems()) {
  const ts = [...termsOf(it.req)].map((t) => ({ t, ...intro(t) }));
  const got = ts.filter((x) => x.any);
  let needLesson = got.length ? got.reduce((m, x) => (x.any.pos > m.pos ? x.any : m), { pos: 0, id: "" }) : null;
  const mods = TOPIC_MODS[it.topic];
  let p = pickTerm(it.req, mods);
  if (!p || weight(p.t) < 1.2) p = pickTerm(it.req) || p;
  let to = p && weight(p.t) >= 1.2 ? p.teach : null;
  let via = to ? "term:" + p.t : "";
  if (!to) {
    const ov = overlap(it.req, theory.filter((c) => mods.includes(c.mod)));
    if (ov && ov.sc > 1.5) {
      to = ov.c;
      via = "words";
    }
  }
  let gate = needLesson && needLesson.id ? needLesson.id : "";
  if (via === "words" && to && (!gate || byId[to.id].n > byId[gate].n)) gate = to.id;
  if (NEED_OVERRIDE[it.id]) gate = NEED_OVERRIDE[it.id];
  // ссылка не должна вести на урок, которого ученик ещё не проходил: берём самое раннее место объяснения,
  // а если его нет в пройденных уроках, вопрос открывается только после урока-цели
  if (to && gate && byId[to.id].n > byId[gate].n) {
    const a = p && p.any;
    if (a && byId[a.id].n <= byId[gate].n) {
      to = a;
      via += "+early";
    } else gate = to.id;
  }
  if (to) out.quest[it.id] = enc(to) + "|" + gate;
  else if (gate) out.quest[it.id] = "|" + gate;
  qdbg.push({ id: it.id, gate, to: to ? to.n + "/" + enc(to) : "-", via, hidden: HIDDEN.includes(it.id), q: it.req.split("\n")[0].slice(0, 80) });
}

// ---- «Сложный режим»: подсказка по ключу шага ----
const SPECIAL = {
  _vpn: "wg-quick up reaktiv",
  _bastion: "ssh bastion",
  _host: "ssh web01",
};
function targetOfText(text) {
  const p = pickTerm(text);
  if (p && weight(p.t) >= 1.2) return { to: p.teach, via: "term:" + p.t };
  const ov = overlap(text, theory);
  if (ov && ov.sc > 1.5) return { to: ov.c, via: "words" };
  return null;
}
const hdbg = [];
for (const sc of X.Ge) {
  const m = {};
  for (const [key, txt] of sc.hints) {
    const r = targetOfText(txt);
    if (r) {
      m[key] = enc(r.to);
      hdbg.push({ shift: sc.id, key, via: r.via, to: r.to.n + "/" + enc(r.to) + " " + hOf(r.to) });
    }
  }
  out.hard[sc.id] = m;
}
// VPN и bastion объясняются только в боковом уроке «Как решать сложный режим» (hm-1, шаг 4)
for (const k of Object.keys(SPECIAL)) out.hard[k] = k === "_host" ? "lx3-2:0" : "hm-1:4";

const body =
  "// Автогенерация: node tools/gen-rv-map.mjs. Руками не править.\n" +
  "// Карта «где этому учили» для блока «Не получилось? Вернись к уроку»: step (шаг урока), quest (вопрос Повторения, [цель]|[урок-условие]), hide, hard.\n" +
  "EXT.rvMap = " + JSON.stringify(out) + ";\n";
if (process.argv.includes("--check")) {
  const cur = fs.existsSync(new URL("../src/ext/top/rv-map.js", import.meta.url)) ? fs.readFileSync(new URL("../src/ext/top/rv-map.js", import.meta.url), "utf8") : "";
  if (cur !== body) {
    console.error("rv-map.js устарел: запусти node tools/gen-rv-map.mjs");
    process.exit(1);
  }
  console.log("rv-map.js актуален");
} else if (process.argv.includes("--debug")) {
  fs.writeFileSync("/tmp/rv-dbg.json", JSON.stringify({ stats, dbg, qdbg, hdbg }, null, 1));
  console.log(stats, "steps", Object.keys(out.step).length, "quest", Object.keys(out.quest).length);
} else {
  fs.writeFileSync(new URL("../src/ext/top/rv-map.js", import.meta.url), body);
  console.log("записано", (body.length / 1024).toFixed(0) + " KB", stats, "steps", Object.keys(out.step).length, "quest", Object.keys(out.quest).length);
}
