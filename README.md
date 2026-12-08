# ipvote

Free IP geolocation APIs disagree. `ipvote` asks about 35 of them at once and tells you what most of them say about the country, city and ASN of an address.

```
$ npx github:kyanet-cc/ipvote 81.2.69.142
81.2.69.142  (30/33 sources answered)
country  GB  United Kingdom  [30/30 high]
city     Bracknell  [5/10 low]
asn      AS20712 Andrews & Arnold Ltd  [27/27 high]
coords   51.4136, -0.755  (+/- 2 km)
```

Add `--table` to see every source's answer side by side.

## Install

Needs Node 18 or newer. No dependencies.

```
git clone https://github.com/kyanet-cc/ipvote && cd ipvote
node bin/ipvote.mjs 1.1.1.1
```

## Usage

```
ipvote <ip> [--json] [--table] [--only a,b] [--exclude a,b] [--timeout ms]
ipvote --list
```

As a library:

```js
import { lookup } from "./src/index.mjs";
const { consensus, sources } = await lookup("8.8.8.8");
console.log(consensus.country.code, consensus.asn.number);
```

## How the vote works

Votes are weighted by how well each source did against 70 RIPE Atlas anchors (see `src/accuracy.mjs`). Use `--plain` for one source one vote.

- **Country**: one vote per geolocation source. Registry sources (Team Cymru, NoToolkit) count half. Confidence is `high` with 3+ voters and 85% agreement, `medium` at 60%, else `low`.
- **City**: only sources that agree with the winning country vote. Sources that return identical coordinates count as one voice, since they almost certainly share a database.
- **ASN**: BGP based sources count double.
- **Coordinates**: median of the voices near the winning city, with the spread in km.
- City level answers are much less reliable than country and ASN. A `low` city confidence is normal, especially for CDN and anycast addresses.

## Sources

Run `ipvote --list` for the full list with each provider's published limits. Most need no key. Optional keys unlock more: `IPGEOLOCATION_KEY`, `IPINFO_TOKEN`, `IPLOCATE_KEY`, `IP2LOCATION_KEY` (all have free tiers).

These are other people's free services. Please be gentle: use `--only` for scripts, cache results, and do not loop over big lists. Some providers (ip-api.com) forbid commercial use on their free tier.

## Hosted version

There is a web page and JSON API with the same sources at [ipapi.kyanet.cc](https://ipapi.kyanet.cc).

## License

MIT
