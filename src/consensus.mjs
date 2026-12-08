// Consensus over normalized source answers. No claims about data lineage: sources that return the
// same coordinates are counted as one voice for city/region voting.
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const rad = (d) => (d * Math.PI) / 180;
export function km(a, b) {
  const R = 6371, dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function tally(items) { // items: [{key, weight, label, id}]
  const m = new Map();
  for (const it of items) {
    const e = m.get(it.key) || { key: it.key, weight: 0, ids: [], labels: new Map() };
    e.weight += it.weight; e.ids.push(it.id); e.labels.set(it.label, (e.labels.get(it.label) || 0) + 1); m.set(it.key, e);
  }
  const arr = [...m.values()].sort((a, b) => b.weight - a.weight || b.ids.length - a.ids.length);
  for (const e of arr) e.label = [...e.labels.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
  return arr;
}
const level = (share, voters) => (voters >= 3 && share >= 0.85 ? "high" : voters >= 2 && share >= 0.6 ? "medium" : "low");

export function buildConsensus(results, regionNames, W = {}) {
  const ok = results.filter((r) => r.status === "ok" && r.data);
  const geo = ok.filter((r) => r.data.cc && !r.data.regCountry);
  const reg = ok.filter((r) => r.data.cc && r.data.regCountry);
  const out = { country: null, city: null, region: null, asn: null, coordinates: null, registered_country: null, notes: [] };

  // country: one vote per answering geo source, registry sources count half
  const cVotes = [...geo.map((r) => ({ key: r.data.cc, weight: W[r.id]?.country ?? 1, label: r.data.country || r.data.cc, id: r.id })), ...reg.map((r) => ({ key: r.data.cc, weight: 0.5, label: r.data.cc, id: r.id }))];
  const ct = tally(cVotes);
  if (ct.length) {
    const w = ct[0], total = cVotes.reduce((a, b) => a + b.weight, 0);
    const nameVotes = geo.filter((r) => r.data.cc === w.key && r.data.country).map((r) => r.data.country);
    let name = nameVotes.sort((a, b) => nameVotes.filter((x) => x === b).length - nameVotes.filter((x) => x === a).length)[0];
    if (!name) { try { name = regionNames?.of(w.key) || w.key; } catch { name = w.key; } }
    out.country = { code: w.key, name, votes: w.ids.length, of: cVotes.length, agreement: +(w.weight / total).toFixed(3), confidence: level(w.weight / total, w.ids.length), sources: w.ids,
      dissent: Object.fromEntries(ct.slice(1).map((e) => [e.key, e.ids])) };
    if (ct.length > 1 && ct[1].weight / total > 0.25) out.notes.push("Sources disagree on the country. Anycast or CDN addresses often do this.");
  }
  const cc = out.country?.code;
  const regSrc = reg.filter((r) => r.data.cc);
  if (regSrc.length) {
    const t = tally(regSrc.map((r) => ({ key: r.data.cc, weight: 1, label: r.data.cc, id: r.id })))[0];
    out.registered_country = { code: t.key, sources: t.ids, matches_geo: cc ? t.key === cc : null };
    if (cc && t.key !== cc) out.notes.push(`Registry country (${t.key}) differs from where sources place the IP (${cc}).`);
  }
  const inCountry = geo.filter((r) => r.data.cc === cc);

  // voices: collapse sources that report identical coordinates
  const seen = new Map(), voices = [];
  for (const r of inCountry) {
    const k = r.data.lat != null && r.data.lon != null ? `${r.data.lat.toFixed(3)},${r.data.lon.toFixed(3)}` : `solo:${r.id}`;
    if (!seen.has(k)) { seen.set(k, { ids: [], d: r.data }); voices.push(seen.get(k)); }
    seen.get(k).ids.push(r.id);
  }
  const cityItems = [];
  for (const v of voices) if (v.d.city) cityItems.push({ key: norm(v.d.city), weight: Math.max(...v.ids.map((i) => W[i]?.city ?? 1)), label: v.d.city, id: v.ids[0], all: v.ids });
  // sources without coords but with a city also vote, unless same city already counted from a coord-voice of that source
  for (const r of inCountry) if (r.data.city && !voices.some((v) => v.ids.includes(r.id))) cityItems.push({ key: norm(r.data.city), weight: W[r.id]?.city ?? 1, label: r.data.city, id: r.id, all: [r.id] });
  const cty = tally(cityItems);
  if (cty.length) {
    const w = cty[0], total = cityItems.reduce((a, b) => a + b.weight, 0);
    const ids = cityItems.filter((i) => i.key === w.key).flatMap((i) => i.all);
    out.city = { name: w.label, votes: w.ids.length, of: cityItems.length, agreement: +(w.weight / total).toFixed(3), confidence: level(w.weight / total, w.ids.length), sources: ids,
      alternatives: Object.fromEntries(cty.slice(1, 5).map((e) => [e.label, e.ids])), independent_voices: voices.length };
  }
  const regItems = voices.filter((v) => v.d.region).map((v) => ({ key: norm(v.d.region), weight: 1, label: v.d.region, id: v.ids[0] }));
  const rt = tally(regItems);
  if (rt.length) out.region = { name: rt[0].label, votes: rt[0].ids.length, of: regItems.length };

  // coordinates: median of voices near winning city, else of all voices in country
  const pts = voices.filter((v) => v.d.lat != null && v.d.lon != null);
  if (pts.length) {
    const cityPts = out.city ? pts.filter((v) => norm(v.d.city) === norm(out.city.name)) : [];
    const use = cityPts.length >= 2 ? cityPts : pts;
    const lat = median(use.map((v) => v.d.lat)), lon = median(use.map((v) => v.d.lon));
    const d = use.map((v) => km([lat, lon], [v.d.lat, v.d.lon])).sort((a, b) => a - b);
    out.coordinates = { lat: +lat.toFixed(4), lon: +lon.toFixed(4), spread_km: Math.round(d[Math.max(0, Math.ceil(d.length * 0.8) - 1)]), points: use.length, basis: use === cityPts ? "winning city" : "country" };
  }

  // ASN: BGP-derived sources (Team Cymru, NoToolkit, RIPEstat) count double
  const bgp = new Set(["cymru", "notoolkit", "ripestat"]);
  const aItems = ok.filter((r) => r.data.asn).map((r) => ({ key: String(r.data.asn), weight: bgp.has(r.id) ? 2 : 1, label: String(r.data.asn), id: r.id }));
  const at = tally(aItems);
  if (at.length) {
    const w = at[0], total = aItems.reduce((a, b) => a + b.weight, 0);
    const orgs = ok.filter((r) => String(r.data.asn) === w.key && r.data.org).map((r) => r.data.org.replace(/^AS\d+\s*[-–]?\s*/i, ""));
    const ot = tally(orgs.map((o, i) => ({ key: norm(o), weight: 1, label: o, id: String(i) })));
    out.asn = { number: Number(w.key), org: ot[0]?.label || null, votes: w.ids.length, of: aItems.length, agreement: +(w.weight / total).toFixed(3), confidence: level(w.weight / total, w.ids.length), sources: w.ids,
      dissent: Object.fromEntries(at.slice(1).map((e) => [`AS${e.key}`, e.ids])) };
  }
  const cidrs = ok.filter((r) => r.data.cidr && /^[0-9a-f:.]+\/\d+$/i.test(r.data.cidr)).map((r) => ({ key: r.data.cidr, weight: r.id === "cymru" ? 2 : 1, label: r.data.cidr, id: r.id }));
  if (cidrs.length) out.network = tally(cidrs)[0].label;
  out.sources_answered = ok.length; out.sources_asked = results.length;
  if (!ok.length) out.notes.push("No source answered.");
  return out;
}
