import fs from "node:fs";
import { assemble } from "./tools/assemble.mjs";

const head = fs.readFileSync("src/head.html", "utf8");
const app = assemble();
if (/<\/script/i.test(app)) throw new Error("</script в исходнике");
const out = head + "<script>" + app + "\n</script>\n</body>\n</html>\n";
fs.writeFileSync(process.argv[2] || "index.html", out);
console.log("built", (out.length / 1024).toFixed(0) + " KB");
