import assert from "node:assert";
import { buildConsensus } from "../src/index.mjs";
const mk = (id, cc, city, asn, lat, lon) => ({ id, status: "ok", data: { cc, city, asn, lat, lon } });
const c = buildConsensus([mk("a", "GB", "London", 1, 51.5, -0.1), mk("b", "GB", "London", 1, 51.4, -0.2), mk("c", "GB", "Slough", 1, 51.5, -0.6), mk("d", "FR", "Paris", 2, 48.8, 2.3)], new Intl.DisplayNames(["en"], { type: "region" }));
assert.equal(c.country.code, "GB");
assert.equal(c.asn.number, 1);
console.log("ok");
