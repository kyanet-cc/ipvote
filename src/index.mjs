import { SOURCES, RUNNERS } from "./sources.mjs";
import { buildConsensus } from "./consensus.mjs";
import { WEIGHTS } from "./accuracy.mjs";

export { SOURCES, RUNNERS, buildConsensus };

const UA = "ipvote (+https://github.com/kyanet-cc/ipvote)";

/** Ask every usable source about one IP and return { ip, sources, consensus }. */
export async function lookup(ip, { env = process.env, timeout = 6000, only = [], exclude = [], weighted = true } = {}) {
  const all = [...SOURCES, ...RUNNERS].filter((s) => (!only.length || only.includes(s.id)) && !exclude.includes(s.id));
  const run = async (src) => {
    const t0 = Date.now();
    const base = { id: src.id, name: src.name, kind: src.kind || "geo", site: src.site };
    if (src.key && !env[src.key] && !src.optionalKey) return { ...base, status: "skipped", reason: `set ${src.key} to use`, ms: 0 };
    try {
      let data;
      if (src.run) data = await src.run(ip, env);
      else {
        const r = await fetch(src.url(ip, env), { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(timeout) });
        if (r.status === 429 || r.status === 403) return { ...base, status: "rate_limited", reason: `HTTP ${r.status}`, ms: Date.now() - t0 };
        if (!r.ok) return { ...base, status: "error", reason: `HTTP ${r.status}`, ms: Date.now() - t0 };
        data = src.parse(await r.json());
      }
      return data && (data.cc || data.asn) ? { ...base, status: "ok", data, ms: Date.now() - t0 } : { ...base, status: "no_data", ms: Date.now() - t0 };
    } catch (e) {
      return { ...base, status: "error", reason: String(e.message || e).slice(0, 80), ms: Date.now() - t0 };
    }
  };
  const sources = await Promise.all(all.map(run));
  return { ip, sources, consensus: buildConsensus(sources, new Intl.DisplayNames(["en"], { type: "region" }), weighted ? WEIGHTS : {}) };
}
