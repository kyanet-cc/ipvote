// Adapted from the source list behind https://ipapi.kyanet.cc (MIT). Optional keyed sources read keys from env vars.
// Source adapters: each maps a provider response to a common shape.
// {cc, country, region, city, asn, org, lat, lon, cidr}
const num = (v) => { if (v == null || v === "") return null; const m = String(v).match(/\d+/); return m ? Number(m[0]) : null; };
const s = (v) => (v == null || v === "" ? null : String(v));
const f = (v) => { const n = Number(v); return Number.isFinite(n) && v !== null && v !== "" ? n : null; };
const cc2 = (v) => { v = s(v); return v && /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : null; };
let _rev;
export function ccFromName(n){ if(!n) return null; if(!_rev){ _rev={}; const dn=new Intl.DisplayNames(["en"],{type:"region"}); for(let a=65;a<91;a++)for(let b=65;b<91;b++){const c=String.fromCharCode(a,b); try{const v=dn.of(c); if(v&&v!==c)_rev[v.toLowerCase()]=c;}catch{}} Object.assign(_rev,{"united states of america":"US","russian federation":"RU","south korea":"KR","republic of korea":"KR","north korea":"KP","czech republic":"CZ","turkey":"TR","türkiye":"TR","vietnam":"VN","viet nam":"VN","hong kong sar china":"HK","taiwan":"TW","macau":"MO","laos":"LA","moldova":"MD","syria":"SY","iran":"IR","tanzania":"TZ","bolivia":"BO","venezuela":"VE","brunei":"BN","palestine":"PS","ivory coast":"CI","côte d'ivoire":"CI","cote d'ivoire":"CI","democratic republic of the congo":"CD","republic of the congo":"CG","cape verde":"CV","swaziland":"SZ","eswatini":"SZ","macedonia":"MK","north macedonia":"MK","myanmar (burma)":"MM","curaçao":"CW","kosovo":"XK","the netherlands":"NL","netherlands":"NL","united kingdom":"GB","uk":"GB","bahamas":"BS","the bahamas":"BS","gambia":"GM","the gambia":"GM"}); } return _rev[String(n).toLowerCase()]||null; }
const asnorg = (v) => { v = s(v); if (!v) return null; return v.replace(/^AS\d+\s*[-–]?\s*/i, "") || null; };

// ---- helpers for DNS based sources
export function reverseName(ip) {
  if (ip.includes(":")) { // expand ipv6
    let [h, t] = ip.split("::"); const hp = h ? h.split(":") : []; const tp = t ? t.split(":") : [];
    const parts = ip.includes("::") ? [...hp, ...Array(8 - hp.length - tp.length).fill("0"), ...tp] : ip.split(":");
    return parts.map((x) => x.padStart(4, "0")).join("").split("").reverse().join(".") + ".origin6.asn.cymru.com";
  }
  return ip.split(".").reverse().join(".") + ".origin.asn.cymru.com";
}
async function doh(name) {
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) });
  const j = await r.json(); return (j.Answer || []).map((a) => a.data.replace(/^"|"$/g, "")).filter(Boolean);
}
export const RUNNERS = [
  { id: "cymru", name: "Team Cymru (DNS)", site: "https://www.team-cymru.com/ip-asn-mapping", limit: "DNS, no key, fair use; ASN + registry country only", kind: "network",
    run: async (ip) => { const a = await doh(reverseName(ip)); if (!a.length) return null; const [asn, cidr, cc] = a[0].split("|").map((x) => x.trim()); const first = String(asn).split(" ")[0]; let org = null; try { const n = await doh(`AS${first}.asn.cymru.com`); org = n[0] ? n[0].split("|")[4]?.trim().replace(/^AS\d+\s*-\s*/, "").replace(/,\s*[A-Z]{2}$/, "") : null; } catch {} return { cc: cc2(cc), asn: num(first), org, cidr, regCountry: true }; } },
  { id: "ripestat", name: "RIPEstat (GeoLite + BGP)", site: "https://stat.ripe.net", limit: "keyless, fair use (~8 concurrent)", kind: "geo",
    run: async (ip) => { const [g, n] = await Promise.all([fetch(`https://stat.ripe.net/data/geoloc/data.json?resource=${ip}`, { signal: AbortSignal.timeout(9000) }).then((r) => r.json()), fetch(`https://stat.ripe.net/data/network-info/data.json?resource=${ip}`, { signal: AbortSignal.timeout(9000) }).then((r) => r.json()).catch(() => null)]); const l = g?.data?.located_resources?.[0]?.locations?.[0]; if (!l) return null; return { cc: cc2(l.country), city: s(l.city), lat: f(l.latitude), lon: f(l.longitude), asn: num(n?.data?.asns?.[0]), cidr: s(n?.data?.prefix) }; } },
  { id: "notoolkit", name: "NoToolkit (BGP table)", site: "https://api.notoolkit.com", limit: "no limit stated, <100 req/s; ASN only", kind: "network",
    run: async (ip) => { const r = await fetch(`https://api.notoolkit.com/v1/ip/${ip}`, { signal: AbortSignal.timeout(9000) }); if (!r.ok) return null; const j = await r.json(); if (!j.asn) return null; return { cc: cc2(j.country), asn: num(j.asn), org: s(j.org_name || j.description), cidr: s(j.prefix), regCountry: true }; } },
];

export const SOURCES = [
  { id: "worldip", name: "worldip.io", url: (ip) => `https://worldip.io/${ip}`, site: "https://worldip.io/developers", limit: "1000/day per IP, keyless (GeoLite2 + IPinfo Lite data)", key: null,
    parse: (j) => ({ cc: cc2(j.country?.code), country: s(j.country?.name), region: s(j.region), city: s(j.city), asn: num(j.asn?.number), org: s(j.org?.name || j.asn?.name), cidr: s(j.cidr) }) },
  { id: "ip99", name: "ip99.com", url: (ip) => `https://ip99.com/v1/ip/${ip}`, site: "https://ip99.com", limit: "keyless, fair use", key: null,
    parse: (j) => ({ cc: cc2(j.geo?.country), region: s(j.geo?.region), city: s(j.geo?.city), asn: num(j.network?.asn), lat: f(j.geo?.lat), lon: f(j.geo?.lon) }) },
  { id: "javier", name: "ipinfo.javiervalencia.net", url: (ip) => `https://ipinfo.javiervalencia.net/${ip}`, site: "https://javiervalencia.net", limit: "keyless, no ASN", key: null,
    parse: (j) => ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "whatsmyipnow", name: "whatsmyip.now", url: (ip) => `https://whatsmyip.now/api/v1/lookup/${ip}`, site: "https://whatsmyip.now/api", limit: "30/min per IP, keyless", key: null,
    parse: (j) => j.error ? null : ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.asn), org: s(j.isp), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "ipconfigis", name: "ipconfig.is", url: (ip) => `https://ipconfig.is/json/${ip}`, site: "https://ipconfig.is/api", limit: "40 req / 20 s, keyless", key: null,
    parse: (j) => ({ cc: cc2(j.country_code), country: s(j.country_name), region: s(j.region), city: s(j.city), asn: num(j.asn_number), org: s(j.org), cidr: s(j.network), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "ipdatainfo", name: "ipdata.info", url: (ip) => `https://ipdata.info/json/${ip}`, site: "https://www.ipdata.info", limit: "50 req/min, keyless", key: null,
    parse: (j) => j.success === false ? null : ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.asn), org: s(j.asn_org), cidr: s(j.network?.route), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "ipwhois", name: "ipwho.is", url: (ip) => `https://ipwho.is/${ip}`, site: "https://ipwho.is", limit: "~10k/mo per IP (unauthenticated)", key: null,
    parse: (j) => j.success === false ? null : ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.connection?.asn), org: s(j.connection?.org || j.connection?.isp), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "ipapiis", name: "ipapi.is", url: (ip) => `https://api.ipapi.is/?q=${ip}`, site: "https://ipapi.is", limit: "1k/day keyless per IP (30/day minimal if blocked)", key: null,
    parse: (j) => j.error || (!j.country && !j.location) ? null : (j.location ? ({ cc: cc2(j.location.country_code), country: s(j.location.country), region: s(j.location.state), city: s(j.location.city), asn: num(j.asn?.asn), org: s(j.asn?.org), lat: f(j.location.latitude), lon: f(j.location.longitude), cidr: s(j.asn?.route) }) : ({ cc: ccFromName(j.country), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.asn), org: asnorg(j.asn) || s(j.company), lat: f(j.lat), lon: f(j.lon) })) },
  { id: "ipguide", name: "ip.guide", url: (ip) => `https://ip.guide/${ip}`, site: "https://ip.guide", limit: "~60 req/min per IP", key: null,
    parse: (j) => j.network ? ({ cc: cc2(j.network?.autonomous_system?.country), country: s(j.location?.country), city: s(j.location?.city), asn: num(j.network?.autonomous_system?.asn), org: s(j.network?.autonomous_system?.organization), lat: f(j.location?.latitude), lon: f(j.location?.longitude), cidr: s(j.network?.cidr), ccIsAsn: true }) : null },
  { id: "ipquery", name: "ipquery.io", url: (ip) => `https://api.ipquery.io/${ip}`, site: "https://ipquery.io", limit: "keyless, fair use", key: null,
    parse: (j) => j.location ? ({ cc: cc2(j.location.country_code), country: s(j.location.country), region: s(j.location.state), city: s(j.location.city), asn: num(j.isp?.asn), org: s(j.isp?.org), lat: f(j.location.latitude), lon: f(j.location.longitude) }) : null },
  { id: "geojs", name: "GeoJS", url: (ip) => `https://get.geojs.io/v1/ip/geo/${ip}.json`, site: "https://www.geojs.io", limit: "keyless, no stated cap", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.asn), org: s(j.organization_name), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "ipsb", name: "ip.sb", url: (ip) => `https://api.ip.sb/geoip/${ip}`, site: "https://ip.sb", limit: "keyless, fair use", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.region), city: s(j.city), asn: num(j.asn), org: s(j.asn_organization || j.organization), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "dbip", name: "DB-IP Free", url: (ip) => `https://api.db-ip.com/v2/free/${ip}`, site: "https://db-ip.com", limit: "~1k/day per IP, no ASN", key: null,
    parse: (j) => j.countryCode ? ({ cc: cc2(j.countryCode), country: s(j.countryName), region: s(j.stateProv), city: s(j.city) }) : null },
  { id: "countryis", name: "country.is", url: (ip) => `https://api.country.is/${ip}?fields=city,subdivision,asn`, site: "https://country.is", limit: "10 req/s per IP, no quota", key: null,
    parse: (j) => j.country ? ({ cc: cc2(j.country), region: s(j.subdivision), city: s(j.city), asn: num(j.asn?.number), org: s(j.asn?.organization) }) : null },
  { id: "ipdatafree", name: "ipdata.free", url: (ip) => `https://ipdata.free/${ip}`, site: "https://ipdata.co/free", limit: "country+ASN unlimited, city 1k/day", key: null,
    parse: (j) => j.country ? ({ cc: cc2(j.country), city: s(j.city), asn: num(j.asn), org: s(j.org), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "ipaddressyou", name: "ipaddress.you", url: (ip) => `https://ipaddress.you/api/ip/${ip}`, site: "https://ipaddress.you", limit: "keyless, no logging", key: null,
    parse: (j) => j.geo_city ? ({ cc: cc2(j.geo_city.country?.iso_code), country: s(j.geo_city.country?.names?.en), region: s(j.geo_city.subdivisions?.[0]?.names?.en), city: s(j.geo_city.city?.names?.en), asn: num(j.geo_asn?.autonomous_system_number), org: s(j.geo_asn?.autonomous_system_organization), lat: f(j.geo_city.location?.latitude), lon: f(j.geo_city.location?.longitude), cidr: s(j.geo_asn?.network) }) : null },
  { id: "showmyip", name: "showmyip.dev", url: (ip) => `https://www.showmyip.dev/api/${ip}`, site: "https://www.showmyip.dev", limit: "keyless", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country_name), region: s(j.region_name), city: s(j.city), asn: num(j.asn?.id), org: s(j.asn?.company), lat: f(j.latitude), lon: f(j.longitude), cidr: s(j.network) }) : null },
  { id: "ipconfigio", name: "ipconfig.io", url: (ip) => `https://ipconfig.io/json?ip=${ip}`, site: "https://ipconfig.io", limit: "keyless", key: null,
    parse: (j) => j.country_iso ? ({ cc: cc2(j.country_iso), country: s(j.country), region: s(j.region_name), city: s(j.city), asn: num(j.asn), org: s(j.asn_org), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "atlas", name: "Atlas (ipinfo.app)", url: (ip) => `https://atlas.ipinfo.app/api/v2/ip/${ip}`, site: "https://atlas.ipinfo.app", limit: "keyless", key: null,
    parse: (j) => (cc2(j.country_code) || cc2(j.location?.country_code)) ? ({ cc: cc2(j.country_code) || cc2(j.location?.country_code), country: s(j.country || j.location?.country), region: s(j.location?.region), city: s(j.location?.city), asn: num(j.as_number) || null, org: j.as_number && j.as_number !== "0" ? asnorg(j.as_description) : null, lat: f(j.location?.latitude), lon: f(j.location?.longitude), cidr: s(j.cidr) }) : null },
  { id: "dnsrobot", name: "DNS Robot", url: (ip) => `https://dnsrobot.net/api/v2/ip?ip=${ip}`, site: "https://dnsrobot.net", limit: "30/hour per IP", key: null,
    parse: (j) => j.location ? ({ cc: cc2(j.location.country), country: s(j.location.countryName), region: s(j.location.region), city: s(j.location.city), asn: num(j.network?.asn), org: s(j.network?.organization), lat: f(j.location.latitude), lon: f(j.location.longitude), cidr: s(j.network?.prefix) }) : null },
  { id: "ipleak", name: "ipleak.net", url: (ip) => `https://ipleak.net/json/${ip}`, site: "https://ipleak.net", limit: "keyless", key: null,
    parse: (j) => j.country_code || j.registered_country_code ? ({ cc: cc2(j.country_code || j.registered_country_code), country: s(j.country_name || j.registered_country_name), region: s(j.region_name), city: s(j.city_name), asn: num(j.as_number), org: s(j.isp_name), lat: f(j.latitude), lon: f(j.longitude), cidr: s(j.as_network) }) : null },
  { id: "ip2location", name: "IP2Location.io", url: (ip, env) => `https://api.ip2location.io/?ip=${ip}${env?.IP2LOCATION_KEY ? "&key=" + env.IP2LOCATION_KEY : ""}`, site: "https://www.ip2location.io", limit: "1k/day keyless per IP; 50k/mo with free key", key: "IP2LOCATION_KEY", optionalKey: true,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country_name), region: s(j.region_name), city: s(j.city_name), asn: num(j.asn), org: s(j.as), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "iplocate", name: "IPLocate", url: (ip, env) => `https://iplocate.io/api/lookup/${ip}${env?.IPLOCATE_KEY ? "?apikey=" + env.IPLOCATE_KEY : ""}`, site: "https://iplocate.io", limit: "50/day keyless per IP; 1k/day with free key", key: "IPLOCATE_KEY", optionalKey: true,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country), region: s(j.subdivision), city: s(j.city), asn: num(j.asn?.asn), org: s(j.asn?.name), lat: f(j.latitude), lon: f(j.longitude), cidr: s(j.asn?.route) }) : null },
  { id: "freeipapi", name: "FreeIPAPI", url: (ip) => `https://freeipapi.com/api/json/${ip}`, site: "https://freeipapi.com", limit: "60/min per IP", key: null,
    parse: (j) => j.countryCode ? ({ cc: cc2(j.countryCode), country: s(j.countryName), region: s(j.regionName), city: s(j.cityName), asn: num(j.asn), org: s(j.asnOrganization), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "geoiplookup", name: "GeoIPLookup.io", url: (ip) => `https://json.geoiplookup.io/${ip}`, site: "https://geoiplookup.io", limit: "~10k/day per IP", key: null,
    parse: (j) => j.success === false || !j.country_code ? null : ({ cc: cc2(j.country_code), country: s(j.country_name), region: s(j.region), city: s(j.city), asn: num(j.asn_number), org: s(j.asn_org), lat: f(j.latitude), lon: f(j.longitude) }) },
  { id: "ipapicom", name: "ip-api.com", url: (ip) => `http://ip-api.com/json/${ip}?fields=status,country,countryCode,regionName,city,lat,lon,as,asname,org,isp,query`, site: "https://ip-api.com", limit: "45/min per IP, HTTP only, non-commercial", key: null,
    parse: (j) => j.status !== "success" ? null : ({ cc: cc2(j.countryCode), country: s(j.country), region: s(j.regionName), city: s(j.city), asn: num(j.as), org: s(j.asname ? j.org || j.isp : j.isp), lat: f(j.lat), lon: f(j.lon) }) },
  { id: "ipbase", name: "ipbase (v1 free)", url: (ip) => `https://api.ipbase.com/v1/json/${ip}`, site: "https://ipbase.com", limit: "keyless legacy endpoint, no ASN", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country_name), region: s(j.region_name), city: s(j.city), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "ipinfocom", name: "ip-info.com", url: (ip) => `https://ip-info.com/json?ip=${ip}`, site: "https://ip-info.com", limit: "keyless", key: null,
    parse: (j) => j.country ? ({ cc: cc2(j.country), country: s(j.country_name), region: s(j.region), city: s(j.city), asn: num(j.asn), org: s(j.as_name), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "scuffed", name: "ip.scuffed.si", url: (ip) => `https://ip.scuffed.si/lookup?ip=${ip}`, site: "https://scuffed.si", limit: "keyless, no quota claimed", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), region: s(j.region), city: s(j.city), asn: num(j.asn?.asn), org: s(j.asn?.organization), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "proxyspace", name: "ProxySpace Geo", url: (ip) => `https://geo.proxyspace.pro/ip/${ip}`, site: "https://proxyspace.pro/ip-geolocation-api/", limit: "keyless, few req/s", key: null,
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country), city: s(j.city), asn: num(j.asn_number), org: s(j.asn_organization), lat: f(j.latitude), lon: f(j.longitude) }) : null },
  { id: "ipgeolocation", name: "ipgeolocation.io", url: (ip, env) => `https://api.ipgeolocation.io/v2/ipgeo?apiKey=${env.IPGEOLOCATION_KEY}&ip=${ip}`, site: "https://ipgeolocation.io", limit: "1k credits/day, free key, no card; no ASN on free plan", key: "IPGEOLOCATION_KEY",
    parse: (j) => j.location?.country_code2 ? ({ cc: cc2(j.location.country_code2), country: s(j.location.country_name), region: s(j.location.state_prov), city: s(j.location.city), lat: f(j.location.latitude), lon: f(j.location.longitude), asn: num(j.asn?.as_number), org: s(j.asn?.organization) }) : null },
  { id: "ipinfolite", name: "IPinfo Lite", url: (ip, env) => `https://api.ipinfo.io/lite/${ip}?token=${env.IPINFO_TOKEN}`, site: "https://ipinfo.io/lite", limit: "unlimited, free token, country + ASN only", key: "IPINFO_TOKEN", kind: "network",
    parse: (j) => j.country_code ? ({ cc: cc2(j.country_code), country: s(j.country), asn: num(j.asn), org: s(j.as_name) }) : null },
  { id: "iplocationnet", name: "iplocation.net", url: (ip) => `https://api.iplocation.net/?ip=${ip}`, site: "https://iplocation.net", limit: "keyless, country only", key: null,
    parse: (j) => j.country_code2 ? ({ cc: cc2(j.country_code2), country: s(j.country_name), org: s(j.isp) }) : null },
];
