process.env.EXPORTS = "lc,za";
const { loadApp } = await import("./dump.mjs");
const X = loadApp();
const t = X.lc();
const lines = [];
(function walk(n, p) {
  for (const [k, c] of Object.entries(n.ch).sort()) {
    const path = (p === "/" ? "" : p) + "/" + k;
    lines.push(`${c.d ? "d" : "-"} ${(c.mode & 0o777).toString(8)} ${c.own}:${c.grp} ${path}${c.d ? "/" : ""}`);
    if (c.d) walk(c, path);
  }
})(t.fs, "/");
console.log(lines.join("\n"));
console.log("\nKEYS", Object.keys(t));
for (const k of Object.keys(t)) if (k !== "fs") console.log(k, JSON.stringify(t[k]).slice(0, 700));
