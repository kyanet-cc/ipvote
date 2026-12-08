#!/usr/bin/env node
import { lookup, SOURCES, RUNNERS } from "../src/index.mjs";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return null; return args.splice(i, 2)[1]; };
const has = (n) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
if (has("-h") || has("--help") || !args.length) {
  console.log(`ipvote <ip> [--json] [--table] [--plain] [--only a,b] [--exclude a,b] [--timeout ms]
ipvote --list

Asks about 30 free IP data sources at once and prints a voted consensus
for country, city and ASN. Optional keys (env): IPGEOLOCATION_KEY, IPINFO_TOKEN,
IPLOCATE_KEY, IP2LOCATION_KEY.`);
  process.exit(0);
}
if (has("--list")) { for (const s of [...SOURCES, ...RUNNERS]) console.log(`${s.id.padEnd(14)} ${s.name.padEnd(22)} ${s.limit}`); process.exit(0); }
const json = has("--json"), table = has("--table"), plain = has("--plain");
const only = (flag("--only") || "").split(",").filter(Boolean), exclude = (flag("--exclude") || "").split(",").filter(Boolean);
const timeout = Number(flag("--timeout")) || 6000;
const ip = args[0];
const r = await lookup(ip, { only, exclude, timeout, weighted: !plain });
if (json) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
const c = r.consensus, pct = (x) => (x ? `${x.votes}/${x.of} ${x.confidence}` : "");
const answered = r.sources.filter((s) => s.status === "ok").length;
console.log(`${ip}  (${answered}/${r.sources.length} sources answered)`);
console.log(`country  ${c.country?.code ?? "?"}  ${c.country?.name ?? ""}  [${pct(c.country)}]`);
console.log(`city     ${c.city?.name ?? "?"}  [${pct(c.city)}]`);
console.log(`asn      ${c.asn ? `AS${c.asn.number} ${c.asn.org ?? ""}` : "?"}  [${pct(c.asn)}]`);
if (c.coordinates) console.log(`coords   ${c.coordinates.lat}, ${c.coordinates.lon}  (+/- ${c.coordinates.spread_km} km)`);
if (table) {
  console.log("");
  for (const s of r.sources) {
    const d = s.data;
    console.log(`${s.name.padEnd(22)} ${s.status.padEnd(12)} ${d ? `${d.cc ?? "--"} ${(d.city ?? "").padEnd(18)} ${d.asn ? "AS" + d.asn : ""}` : (s.reason ?? "")}`);
  }
}
