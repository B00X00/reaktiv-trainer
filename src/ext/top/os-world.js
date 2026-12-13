// Модуль «os» — общие данные «мира»: дистрибутивы (Ubuntu / Astra Linux / РЕД ОС / Альт), каталоги пакетов,
// состояние SELinux/AppArmor и функции переключения мира для setup уроков и карточек.
// Всё доступно другим os-* файлам через EXT.osw.
{
  // ---------- содержимое /etc/os-release для разных ОС ----------
  const OSR = {
    ubuntu: `PRETTY_NAME="Ubuntu 24.04.1 LTS"
NAME="Ubuntu"
VERSION_ID="24.04"
VERSION="24.04.1 LTS (Noble Numbat)"
VERSION_CODENAME=noble
ID=ubuntu
ID_LIKE=debian
HOME_URL="https://www.ubuntu.com/"
SUPPORT_URL="https://help.ubuntu.com/"
BUG_REPORT_URL="https://bugs.launchpad.net/ubuntu/"
UBUNTU_CODENAME=noble`,
    astra: `PRETTY_NAME="Astra Linux"
NAME="Astra Linux"
ID=astra
ID_LIKE=debian
HOME_URL="https://astralinux.ru/"
VERSION_ID="1.7_x86-64"
VERSION="1.7_x86-64"
VERSION_CODENAME=orel`,
    redos: `NAME="RED OS"
VERSION="8"
ID="redos"
ID_LIKE="fedora"
VERSION_ID="8"
PRETTY_NAME="RED OS 8"
ANSI_COLOR="0;31"
CPE_NAME="cpe:/o:red-soft:redos:8"
HOME_URL="https://redos.red-soft.ru/"`,
    alt: `NAME="ALT"
VERSION="10.2"
ID=altlinux
VERSION_ID=10.2
PRETTY_NAME="ALT Server 10.2"
ANSI_COLOR="1;33"
CPE_NAME="cpe:/o:alt:server:10"
HOME_URL="https://basealt.ru/"
BUG_REPORT_URL="https://bugs.altlinux.org/"`,
  };

  // ---------- описание миров ----------
  const W = {
    ubuntu: { fam: "deb", host: "web01", pretty: "Ubuntu 24.04.1 LTS", kernel: "6.8.0-49-generic", cn: "noble", dist: "Ubuntu", mid: "3f1b9c2e7a4d4e0b8c61a5d97e20f4b3" },
    astra: { fam: "deb", host: "astra01", pretty: "Astra Linux", kernel: "5.15.0-70-generic", cn: "orel", dist: "AstraLinux", mid: "9a7c4e1d2b6f48a3b05d1c8e3f7a2d64" },
    redos: { fam: "rpm", host: "redos01", pretty: "RED OS 8", kernel: "6.1.52-1.red80.x86_64", cn: "n/a", dist: "RED OS", mid: "c41e8b7a05d94f2a9e3b6d1f7c20a85e" },
    alt: { fam: "rpm", host: "alt01", pretty: "ALT Server 10.2", kernel: "5.10.195-std-def-alt1", cn: "n/a", dist: "ALT", mid: "5d2f9a6c1b7e4083a4c9e0d3b81f6a27" },
  };
  for (const k of Object.keys(W)) W[k].osr = OSR[k];

  // ---------- каталог deb-пакетов (Ubuntu / Astra Linux) ----------
  // v — версия по ОС, s — краткое описание (как в dpkg), sz — Installed-Size (КБ), f — файлы пакета, base — всегда установлен
  const DEB = {
    bash: { s: "GNU Bourne Again SHell", sec: "shells", base: 1, sz: 1864, v: { ubuntu: "5.2.21-2ubuntu4", astra: "5.0-4" }, f: ["/usr/bin/bash", "/usr/share/man/man1/bash.1.gz"] },
    coreutils: { s: "GNU core utilities", sec: "utils", base: 1, sz: 7302, v: { ubuntu: "9.4-3ubuntu6", astra: "8.30-3" }, f: ["/usr/bin/ls", "/usr/bin/cat", "/usr/bin/chmod", "/usr/bin/cp"] },
    "openssh-server": { s: "secure shell (SSH) server, for secure access from remote machines", sec: "net", base: 1, sz: 2038, v: { ubuntu: "1:9.6p1-3ubuntu13.5", astra: "1:7.9p1-10+deb10u4" }, f: ["/usr/sbin/sshd", "/etc/ssh/sshd_config"] },
    systemd: { s: "system and service manager", sec: "admin", base: 1, sz: 15360, v: { ubuntu: "255.4-1ubuntu8.4", astra: "241-7~deb10u10" }, f: ["/usr/bin/systemctl", "/usr/bin/journalctl", "/usr/lib/systemd/systemd"] },
    openssl: { s: "Secure Sockets Layer toolkit - cryptographic utility", sec: "utils", base: 1, sz: 1408, v: { ubuntu: "3.0.13-0ubuntu3.4", astra: "1.1.1n-0+deb10u6" }, f: ["/usr/bin/openssl", "/etc/ssl/openssl.cnf"] },
    sudo: { s: "Provide limited super user privileges to specific users", sec: "admin", base: 1, sz: 3416, v: { ubuntu: "1.9.15p5-3ubuntu5", astra: "1.8.27-1+deb10u6" }, f: ["/usr/bin/sudo", "/etc/sudoers", "/etc/sudoers.d"] },
    nginx: { s: "small, powerful, scalable web/proxy server", sec: "httpd", sz: 1250, v: { ubuntu: "1.24.0-2ubuntu7.1", astra: "1.14.2-2+deb10u5" }, f: ["/usr/sbin/nginx", "/etc/nginx/nginx.conf", "/etc/nginx/sites-available/default", "/lib/systemd/system/nginx.service", "/var/log/nginx"] },
    curl: { s: "command line tool for transferring data with URL syntax", sec: "web", sz: 524, v: { ubuntu: "8.5.0-2ubuntu10.4", astra: "7.64.0-4+deb10u9" }, f: ["/usr/bin/curl", "/usr/share/man/man1/curl.1.gz"] },
    git: { s: "fast, scalable, distributed revision control system", sec: "vcs", sz: 38912, v: { ubuntu: "1:2.43.0-1ubuntu7.1", astra: "1:2.20.1-2+deb10u8" }, f: ["/usr/bin/git", "/usr/share/doc/git/README"] },
    postgresql: { s: "object-relational SQL database (supported version)", sec: "database", sz: 62, v: { ubuntu: "16+257build1.1", astra: "11+200+deb10u5" }, f: ["/usr/share/doc/postgresql/changelog.gz"] },
    htop: { s: "interactive processes viewer", sec: "utils", sz: 427, v: { ubuntu: "3.3.0-4build1", astra: "2.2.0-1+b1" }, f: ["/usr/bin/htop", "/usr/share/man/man1/htop.1.gz"] },
    tree: { s: "displays directory tree, in color", sec: "utils", sz: 115, v: { ubuntu: "2.1.1-2ubuntu3", astra: "1.8.0-1" }, f: ["/usr/bin/tree", "/usr/share/man/man1/tree.1.gz"] },
    jq: { s: "lightweight and flexible command-line JSON processor", sec: "utils", sz: 100, v: { ubuntu: "1.7.1-3build1", astra: "1.5+dfsg-2+b1" }, f: ["/usr/bin/jq", "/usr/share/man/man1/jq.1.gz"] },
    mc: { s: "Midnight Commander - a powerful file manager", sec: "utils", sz: 1979, v: { ubuntu: "3:4.8.30-1", astra: "3:4.8.22-1" }, f: ["/usr/bin/mc", "/usr/share/man/man1/mc.1.gz"] },
    ncdu: { s: "ncurses disk usage viewer", sec: "utils", sz: 123, v: { ubuntu: "1.19-0.1", astra: "1.13-1" }, f: ["/usr/bin/ncdu", "/usr/share/man/man1/ncdu.1.gz"] },
  };

  // ---------- каталог rpm-пакетов (РЕД ОС / Альт) ----------
  // v — «версия-релиз» по ОС (если ключа ОС нет — в этой ОС пакета нет), s — Summary, sz — размер установленного (КБ),
  // dl — размер скачивания (КБ), f — файлы, dep — зависимости, lic — лицензия, url
  const RPM = {
    bash: { s: "The GNU Bourne Again shell", base: 1, sz: 7168, dl: 1850, lic: "GPLv3+", url: "https://www.gnu.org/software/bash", v: { redos: "5.1.8-1.red80", alt: "5.2.15-alt1" }, f: ["/usr/bin/bash", "/etc/skel/.bashrc"] },
    coreutils: { s: "A set of basic GNU tools commonly used in shell scripts", base: 1, sz: 7340, dl: 1300, lic: "GPLv3+", url: "https://www.gnu.org/software/coreutils/", v: { redos: "8.32-1.red80", alt: "9.3-alt1" }, f: ["/usr/bin/ls", "/usr/bin/cat", "/usr/bin/chmod", "/usr/bin/cp"] },
    "openssh-server": { s: "An open source SSH server daemon", base: 1, sz: 1100, dl: 480, lic: "BSD", url: "https://www.openssh.com/portable.html", v: { redos: "8.8p1-1.red80", alt: "9.3p1-alt1" }, f: ["/usr/sbin/sshd", "/etc/ssh/sshd_config", "/usr/lib/systemd/system/sshd.service"] },
    systemd: { s: "System and Service Manager", base: 1, sz: 21500, dl: 4200, lic: "LGPLv2+ and MIT and GPLv2+", url: "https://www.freedesktop.org/wiki/Software/systemd", v: { redos: "250-1.red80", alt: "254-alt1" }, f: ["/usr/bin/systemctl", "/usr/bin/journalctl", "/usr/lib/systemd/systemd"] },
    openssl: { s: "Utility from the OpenSSL cryptography library", base: 1, sz: 1520, dl: 700, lic: "ASL 2.0", url: "http://www.openssl.org/", v: { redos: "3.0.7-1.red80", alt: "3.0.12-alt1" }, f: ["/usr/bin/openssl", "/etc/pki/tls/openssl.cnf"] },
    sudo: { s: "Allows restricted root access for specified users", base: 1, sz: 2900, dl: 1000, lic: "ISC", url: "https://www.sudo.ws/", v: { redos: "1.9.5-1.red80", alt: "1.9.14-alt1" }, f: ["/usr/bin/sudo", "/etc/sudoers", "/etc/sudoers.d"] },
    policycoreutils: { s: "SELinux policy core utilities", base: 1, redosOnly: 1, sz: 5400, dl: 700, lic: "GPLv2", url: "https://github.com/SELinuxProject/selinux", v: { redos: "3.5-1.red80" }, f: ["/usr/sbin/restorecon", "/usr/sbin/setenforce", "/usr/sbin/sestatus", "/usr/sbin/setsebool", "/usr/sbin/getsebool", "/etc/selinux/config"] },
    "selinux-policy-targeted": { s: "SELinux targeted base policy", base: 1, redosOnly: 1, sz: 45000, dl: 9000, lic: "GPLv2+", url: "https://github.com/fedora-selinux/selinux-policy", v: { redos: "38.1-1.red80" }, f: ["/etc/selinux/targeted/contexts/files/file_contexts"] },
    audit: { s: "User space tools for kernel auditing", base: 1, redosOnly: 1, sz: 1100, dl: 270, lic: "GPLv2+", url: "https://github.com/linux-audit/audit-userspace", v: { redos: "3.1.1-1.red80" }, f: ["/usr/sbin/auditd", "/usr/sbin/ausearch", "/etc/audit/auditd.conf", "/var/log/audit"] },
    nginx: { s: "A high performance web server and reverse proxy server", sz: 1850, dl: 590, lic: "BSD", url: "https://nginx.org", v: { redos: "1.24.0-1.red80", alt: "1.24.0-alt1" }, f: ["/usr/sbin/nginx", "/etc/nginx/nginx.conf", "/etc/nginx/conf.d", "/usr/lib/systemd/system/nginx.service", "/usr/share/nginx/html/index.html", "/var/log/nginx"] },
    curl: { s: "A utility for getting files from remote servers (FTP, HTTP, and others)", sz: 750, dl: 300, lic: "MIT", url: "https://curl.se/", v: { redos: "8.2.1-1.red80", alt: "8.4.0-alt1" }, f: ["/usr/bin/curl", "/usr/share/man/man1/curl.1.gz"] },
    git: { s: "Fast Version Control System", sz: 12800, dl: 4200, lic: "GPLv2", url: "https://git-scm.com/", v: { redos: "2.41.0-1.red80", alt: "2.42.0-alt1" }, f: ["/usr/bin/git", "/usr/share/doc/git/README"] },
    "postgresql-server": { s: "The programs needed to create and run a PostgreSQL server", sz: 22500, dl: 6100, lic: "PostgreSQL", url: "https://www.postgresql.org/", v: { redos: "15.5-1.red80" }, f: ["/usr/bin/postgres", "/usr/bin/postgresql-setup", "/usr/lib/systemd/system/postgresql.service"] },
    htop: { s: "Interactive process viewer", sz: 440, dl: 130, lic: "GPLv2", url: "https://htop.dev/", v: { redos: "3.2.2-1.red80", alt: "3.2.2-alt1" }, f: ["/usr/bin/htop", "/usr/share/man/man1/htop.1.gz"] },
    tree: { s: "File system tree viewer", sz: 110, dl: 55, lic: "GPLv2+", url: "http://mama.indstate.edu/users/ice/tree/", v: { redos: "1.8.0-1.red80", alt: "2.1.0-alt1" }, f: ["/usr/bin/tree", "/usr/share/man/man1/tree.1.gz"] },
    jq: { s: "Command-line JSON processor", sz: 365, dl: 152, lic: "MIT", url: "https://jqlang.github.io/jq/", dep: ["oniguruma"], v: { redos: "1.6-3.red80", alt: "1.7-alt1" }, f: ["/usr/bin/jq", "/usr/share/man/man1/jq.1.gz"] },
    oniguruma: { s: "Regular expressions library", sz: 320, dl: 190, lic: "BSD", url: "https://github.com/kkos/oniguruma", v: { redos: "6.9.8-1.red80", alt: "6.9.8-alt1" }, f: ["/usr/lib64/libonig.so.5"], lib: 1 },
    mc: { s: "User-friendly text console file manager and visual shell", sz: 6500, dl: 1900, lic: "GPLv3+", url: "http://midnight-commander.org/", v: { redos: "4.8.29-1.red80", alt: "4.8.30-alt1" }, f: ["/usr/bin/mc", "/usr/share/man/man1/mc.1.gz"] },
    ncdu: { s: "Text-based disk usage viewer", sz: 90, dl: 50, lic: "MIT", url: "https://dev.yorhel.nl/ncdu", v: { redos: "1.18-1.red80", alt: "1.19-alt1" }, f: ["/usr/bin/ncdu", "/usr/share/man/man1/ncdu.1.gz"] },
    "bind-utils": { s: "Utilities for querying DNS name servers", sz: 1500, dl: 430, lic: "MPLv2.0", url: "https://www.isc.org/bind/", v: { redos: "9.16.23-1.red80" }, f: ["/usr/bin/dig", "/usr/bin/nslookup"] },
  };

  // ---------- вспомогательные функции работы с файловой системой симулятора ----------
  const api = () => EXT.api;
  const node = (t, p) => api().node(t, p);
  function mkdirs(t, p, own = "root", mode = 493) {
    let cur = "";
    for (const s of p.split("/").filter(Boolean)) {
      cur += "/" + s;
      if (!node(t, cur)) {
        const i = cur.lastIndexOf("/");
        node(t, cur.slice(0, i) || "/").ch[s] = api().dir({}, own, mode);
      }
    }
  }
  function put(t, p, content, own = "root", mode = 420, grp) {
    const i = p.lastIndexOf("/");
    mkdirs(t, p.slice(0, i) || "/");
    node(t, p.slice(0, i) || "/").ch[p.slice(i + 1)] = api().file(content, own, mode, grp);
  }

  // ---------- разбор .repo-файлов и достижимость репозиториев (для dnf) ----------
  function parseRepos(t) {
    const d = node(t, "/etc/yum.repos.d");
    const res = [];
    if (!d || !d.ch) return res;
    for (const f of Object.keys(d.ch).sort()) {
      if (!f.endsWith(".repo") || d.ch[f].d) continue;
      let cur = null;
      for (const raw of String(d.ch[f].c || "").split("\n")) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const m = /^\[(.+)\]$/.exec(line);
        if (m) {
          cur = { id: m[1], name: m[1], baseurl: "", enabled: true, gpgcheck: true, file: f };
          res.push(cur);
          continue;
        }
        const kv = /^([A-Za-z_]+)\s*=\s*(.*)$/.exec(line);
        if (!cur || !kv) continue;
        const k = kv[1].toLowerCase();
        if (k === "name") cur.name = kv[2];
        else if (k === "baseurl") cur.baseurl = kv[2].split(/\s+/)[0];
        else if (k === "enabled") cur.enabled = kv[2] !== "0";
        else if (k === "gpgcheck") cur.gpgcheck = kv[2] !== "0";
      }
    }
    return res;
  }
  function hostOf(url) {
    return url.replace(/^[a-z]+:\/\//i, "").split(/[\/:]/)[0];
  }
  function reachable(t, url) {
    if (/^(file|cdrom):/i.test(url)) return true;
    if (!t.osw.closed) return true;
    const h = hostOf(url);
    return /\.reaktiv\.local$/.test(h) || /^10\./.test(h) || h === "localhost" || h === "127.0.0.1";
  }

  // ---------- SELinux: контексты по умолчанию ----------
  const TYPE_RULES = [
    [/^\/var\/www(\/|$)/, "httpd_sys_content_t"],
    [/^\/var\/log\/nginx(\/|$)/, "httpd_log_t"],
    [/^\/var\/log\/audit(\/|$)/, "auditd_log_t"],
    [/^\/var\/log(\/|$)/, "var_log_t"],
    [/^\/etc\/nginx(\/|$)/, "httpd_config_t"],
    [/^\/etc(\/|$)/, "etc_t"],
    [/^\/home(\/|$)/, "user_home_t"],
    [/^\/root(\/|$)/, "admin_home_t"],
    [/^\/tmp(\/|$)/, "tmp_t"],
    [/^\/srv(\/|$)/, "var_t"],
    [/^\/var(\/|$)/, "var_t"],
    [/^\/(usr|opt|bin)(\/|$)/, "usr_t"],
  ];
  const defType = (p) => {
    for (const [re, ty] of TYPE_RULES) if (re.test(p)) return ty;
    return "default_t";
  };
  const defUser = (p) => (/^\/(home|root)(\/|$)/.test(p) ? "unconfined_u" : "system_u");
  const defCtx = (p) => defUser(p) + ":object_r:" + defType(p) + ":s0";
  const curCtx = (t, p) => (t.selinux.ctx && t.selinux.ctx[p]) || defCtx(p);
  function walk(t, p, rec) {
    const n = node(t, p);
    if (!n) return [];
    const res = [[p, n]];
    if (rec && n.d && n.ch) for (const k of Object.keys(n.ch).sort()) res.push(...walk(t, (p === "/" ? "" : p) + "/" + k, true));
    return res;
  }

  // ---------- аудит: запись AVC-событий ----------
  // ev: {perm, comm, name, path, port, scon, tcon, tclass, exe}
  function addAvc(t, ev) {
    const s = t.selinux;
    const id = 1204 + s.avc.length;
    const ts = 1796881752 + s.avc.length * 7;
    const e = Object.assign({ id, ts, comm: "nginx", exe: "/usr/sbin/nginx", scon: "system_u:system_r:httpd_t:s0" }, ev);
    s.avc.push(e);
    const log = node(t, "/var/log/audit/audit.log");
    if (log) log.c = (log.c ? log.c + "\n" : "") + avcRaw(e).join("\n");
  }
  function avcRaw(e) {
    const stamp = "audit(" + e.ts + ".412:" + e.id + ")";
    const sysnum = e.tclass === "tcp_socket" ? "syscall=42" : "syscall=257";
    const lines = [
      "type=SYSCALL msg=" + stamp + ": arch=c000003e " + sysnum + " success=no exit=-13 a0=ffffff9c a1=5602a3c0e2f0 a2=800 a3=0 items=0 ppid=1002 pid=1004 auid=4294967295 uid=989 gid=984 euid=989 suid=989 fsuid=989 egid=984 sgid=984 fsgid=984 tty=(none) ses=4294967295 comm=\"" + e.comm + "\" exe=\"" + e.exe + "\" subj=" + e.scon + " key=(null)",
    ];
    const what = e.tclass === "tcp_socket" ? "dest=" + e.port : 'name="' + e.name + '" dev="dm-0" ino=' + (8473 + e.id);
    lines.push("type=AVC msg=" + stamp + ": avc:  denied  { " + e.perm + " } for  pid=1004 comm=\"" + e.comm + "\" " + what + " scontext=" + e.scon + " tcontext=" + e.tcon + " tclass=" + e.tclass + " permissive=" + (e.perm0 ? 1 : 0));
    return lines;
  }

  // ---------- переключение мира ----------
  function repoFile(url) {
    return `[redos-base]
name=RED OS - Base
baseurl=${url}/os/
gpgcheck=1
enabled=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-redos

[redos-updates]
name=RED OS - Updates
baseurl=${url}/updates/
gpgcheck=1
enabled=1
gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-redos`;
  }
  const worldPk = {
    ubuntu: null,
    astra: { nginx: true, curl: true, git: true, postgresql: true, htop: false, tree: false, jq: false, mc: false, ncdu: false },
    redos: { nginx: true, curl: true, git: true, "postgresql-server": true, htop: false, tree: false, jq: false, oniguruma: false, mc: false, ncdu: false, "bind-utils": false },
    alt: { nginx: true, curl: true, git: true, htop: false, tree: false, jq: false, mc: false, ncdu: false },
  };

  // setWorld(t, "ubuntu" | "astra" | "redos" | "alt", opts) — превращает сервер в другой дистрибутив
  function setWorld(t, name, opts = {}) {
    const w = W[name];
    if (!w) throw new Error("os: неизвестный мир " + name);
    t.os = name;
    t.host = w.host;
    put(t, "/etc/hostname", w.host);
    put(t, "/etc/os-release", w.osr);
    const hosts = node(t, "/etc/hosts");
    if (hosts) hosts.c = hosts.c.replace(/^10\.20\.1\.15 .*$/m, "10.20.1.15 " + w.host);
    if (worldPk[name]) t.pk = Object.assign({}, worldPk[name]);
    if (name === "astra") {
      put(t, "/etc/astra_version", "1.7.5");
      put(
        t,
        "/etc/apt/sources.list",
        `# Основной репозиторий (требует доступа в интернет)
# deb https://dl.astralinux.ru/astra/stable/1.7_x86-64/repository-main/ 1.7_x86-64 main contrib non-free
# Закрытый контур Реактива: локальное зеркало
deb http://mirror.reaktiv.local/astra/1.7_x86-64/repository-main/ 1.7_x86-64 main contrib non-free`,
      );
      put(t, "/etc/apt/sources.list.d/astra-update.list", "deb http://mirror.reaktiv.local/astra/1.7_x86-64/repository-update/ 1.7_x86-64 main contrib non-free");
    }
    if (name === "alt") {
      put(
        t,
        "/etc/apt/sources.list.d/alt.list",
        `rpm [p10] http://ftp.altlinux.org/pub/distributions/ALTLinux p10/branch/x86_64 classic
rpm [p10] http://ftp.altlinux.org/pub/distributions/ALTLinux p10/branch/noarch classic`,
      );
    }
    if (name === "redos") {
      const url = opts.closed ? "https://repo1.red-soft.ru/redos/8.0/x86_64" : "http://mirror.reaktiv.local/redos/8/x86_64";
      put(t, "/etc/yum.repos.d/redos.repo", repoFile(url));
      put(t, "/etc/selinux/config", `# This file controls the state of SELinux on the system.\nSELINUX=enforcing\nSELINUXTYPE=targeted`);
      put(t, "/var/log/audit/audit.log", "", "root", 384);
      put(
        t,
        "/var/log/secure",
        "Dec 10 08:40:22 redos01 sshd[3302]: Accepted publickey for sasha from 10.20.0.10 port 51122 ssh2\nDec 10 08:41:03 redos01 sshd[3350]: Failed password for root from 203.0.113.9 port 40112 ssh2",
        "root",
        384,
      );
      t.selinux = { mode: "enforcing", ctx: {}, avc: [], bools: selinuxBools() };
      t.osw.upd = { curl: "8.2.1-2.red80" };
      t.osw.hist = [
        { id: 1, cmd: "install -y nginx curl git postgresql-server", date: "2026-11-02 10:14", act: "Install", n: 4, pk: ["nginx", "curl", "git", "postgresql-server"] },
        { id: 2, cmd: "upgrade -y", date: "2026-11-30 09:02", act: "Upgrade", n: 6, pk: [] },
      ];
    }
    return t;
  }
  function selinuxBools() {
    const b = {};
    const defs = {
      httpd_can_network_connect: 0,
      httpd_can_network_connect_db: 0,
      httpd_can_network_relay: 0,
      httpd_can_sendmail: 0,
      httpd_enable_homedirs: 0,
      httpd_read_user_content: 0,
      httpd_unified: 0,
      httpd_use_nfs: 0,
      ssh_sysadm_login: 0,
      nis_enabled: 0,
    };
    for (const k of Object.keys(defs)) b[k] = { cur: !!defs[k], pers: !!defs[k] };
    return b;
  }
  // «закрытый контур»: интернета нет, доступны только зеркала *.reaktiv.local
  function setClosed(t, on = true) {
    t.osw.closed = on;
  }
  // портал, перенесённый «из домашней папки»: метки на /var/www/portal неверные (user_home_t)
  function mislabel(t, path) {
    for (const [p] of walk(t, path, true)) t.selinux.ctx[p] = "unconfined_u:object_r:user_home_t:s0";
  }
  function ctxOk(t, path) {
    return walk(t, path, true).every(([p]) => /:(httpd_sys_content_t|httpd_sys_rw_content_t):/.test(curCtx(t, p)));
  }

  EXT.osw = { W, OSR, DEB, RPM, node, put, mkdirs, parseRepos, hostOf, reachable, defType, defCtx, curCtx, walk, addAvc, avcRaw, setWorld, setClosed, mislabel, ctxOk, selinuxBools };

  // ---------- состояние по умолчанию ----------
  EXT.stateInit.push((t) => {
    t.os = "ubuntu";
    t.osw = { closed: false, hold: {}, hist: [], ver: {}, upd: {}, rpmInst: {} };
    t.selinux = { mode: "enforcing", ctx: {}, avc: [], bools: selinuxBools() };
    t.aa = { profiles: { "/usr/bin/man": "enforce", "/usr/sbin/chronyd": "enforce", "/usr/sbin/tcpdump": "enforce", "docker-default": "enforce", "/usr/sbin/nginx": "complain" } };
    // полноценный /etc/os-release Ubuntu (исходная версия содержала только три строки)
    const f = node(t, "/etc/os-release");
    if (f) f.c = OSR.ubuntu;
  });
}
