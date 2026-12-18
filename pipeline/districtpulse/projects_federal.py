"""Federal Community Project Funding (House earmarks) in California, FY2022 onward.

Sources (see config/federal_cpf.yaml and docs/sources.md):

* Enacted projects: the disclosure tables of each year's appropriations laws,
  PDFs on the Senate Appropriations Committee's "Funded Projects" pages. Each
  row names the House and Senate members who requested it. Parsed with
  PyMuPDF's table finder. Tables without a text layer are typed in by hand
  (config/federal_cpf_manual.csv).
* Addresses: the House Appropriations Committee's member-request spreadsheets
  (FY2022 and FY2024 onward; FY2023's has no addresses), matched to the
  enacted row by member, recipient and project words, and amount.
* Members: unitedstates/congress-legislators (CC0), to name the member and the
  district they held when the law passed.

Members were elected under older maps, so a project is placed in today's U.S.
House districts by where it is: its address (Census Geocoder), else a place
named in its text, never by the requesting member's district number.
"""

from __future__ import annotations

import csv
import io
import json
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import geopandas as gpd
import openpyxl
import requests
import yaml

from .boundaries import CHAMBERS, EQUAL_AREA
from .crosswalk import assign_points, district_polygons
from .download import USER_AGENT, fetch
from .paths import BUILD, CONFIG, RAW

CONGRESS_FILES = {
    "current": "https://unitedstates.github.io/congress-legislators/legislators-current.json",
    "historical": "https://unitedstates.github.io/congress-legislators/legislators-historical.json",
}
GEOCODER_BATCH = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch"
GEOCODE_CACHE = RAW / "cpf" / "geocoded.csv"
TABLE_CACHE = BUILD / "cpf_tables"  # parsed rows per table PDF; delete to re-parse
PARSER_VERSION = 3

STATE_NAMES = {"California": "CA"}  # only California rows are kept


def fold(s: str) -> str:
    """Lowercase ASCII, with PDF accent artifacts like "Barraga´n" repaired."""
    s = re.sub(r"\s*[\u00b4`]\s*", "", s or "")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def clean(s) -> str:
    if s is None:
        return ""
    s = str(s).replace("\u00ad", "")
    s = re.sub(r"(\w)-\n(\w)", r"\1\2", s)  # words broken across lines
    s = re.sub(r"\s*\n\s*", " ", s)
    s = re.sub(r"(?<=[a-z])- (?=[a-z])", "", s)
    return re.sub(r"\s+", " ", s).strip()


# --- Enacted tables ---------------------------------------------------------


def header_name(h: str) -> str:
    h = clean(h).lower()
    if not h:
        return ""
    if h.startswith("agency"):
        return "agency"
    if h.startswith("account"):
        return "account"
    if "origination" in h:
        return "origination"
    if ("requestor" in h or "requester" in h) and "amount" in h:
        return "amount_requestors"
    if h.startswith(("requestor", "requester")):
        return "requestors"
    if h in ("house", "senate"):
        return h
    if "additional amount" in h:
        return "amount_additional"
    if "total amount" in h:
        return "amount_total"
    if "budget request" in h:
        return "amount_budget"
    if "amount" in h:
        return "amount"
    if h == "state":
        return "state"
    if h.startswith("location"):
        return "location"
    if "recipient" in h and "project" in h:
        return "project_recipient"
    if h.startswith("recipient"):
        return "recipient"
    if h.startswith("project"):
        return "project"
    return ""


HEADER_WORDS = ("Agency", "Origination", "Account", "Amount", "Project", "State", "Recipient")


def orient(m: list[list]) -> tuple[list[list], bool]:
    """Rows as records (rotated pages come out transposed); and whether row 0 is a header."""
    row0 = [clean(c) for c in m[0]]
    col0 = [clean(r[0]) for r in m]

    def score(v):
        return sum(1 for c in v if c in HEADER_WORDS or c.startswith(("Requestor", "Amount")))

    if score(col0) >= 3 and score(col0) > score(row0):
        return [list(x) for x in zip(*m)], True
    if score(row0) >= 2:
        return m, True
    if len(m[0]) > len(m) and any(c in ("H", "S", "H/S") for c in col0[:1] + row0[:3]):
        return [list(x) for x in zip(*m)], False
    return m, False


def header_map(m: list[list]) -> tuple[dict[int, str], int]:
    r0 = [header_name(c) for c in m[0]]
    r1 = [header_name(c) for c in m[1]] if len(m) > 1 else []
    two = bool(r1) and any(x in ("house", "senate") for x in r1)
    cols = {}
    for i, h in enumerate(r0):
        sub = r1[i] if two and i < len(r1) else ""
        if sub in ("house", "senate"):
            cols[i] = sub
        elif h == "requestors":
            cols[i] = "house" if two else "requestors"
        elif h:
            cols[i] = h
    return cols, 2 if two else 1


def digits(s: str) -> int:
    d = re.sub(r"[^\d]", "", s or "")
    return int(d) if d else 0


def parse_table(path: Path, *, thousands: bool = False) -> list[dict]:
    """Rows of one enacted disclosure-table PDF."""
    import pymupdf

    out = []
    doc = pymupdf.open(path)
    last = None
    for page in doc:
        for t in page.find_tables().tables:
            m = t.extract()
            if not m:
                continue
            m, has_header = orient(m)
            if has_header:
                cols, n = header_map(m)
                last = cols
                rows = m[n:]
            elif last:
                cols, rows = last, m
            else:
                continue
            for r in rows:
                rec: dict[str, str] = {}
                for i, c in enumerate(r):
                    k = cols.get(i)
                    if k:
                        rec[k] = (rec.get(k, "") + " " + clean(c)).strip()
                if "amount_requestors" in rec:
                    mm = re.match(r"\$?\s*([\d,]+)\s*(.*)", rec["amount_requestors"])
                    if mm:
                        rec["amount"], rec["requestors"] = mm.group(1), mm.group(2)
                origin = rec.get("origination", "").upper().replace(" ", "")
                if "requestors" in rec:  # one column for both chambers
                    if origin == "S":
                        rec["senate"] = rec["requestors"]
                    else:
                        rec["house"] = rec["requestors"]
                # Energy and Water lists the President's request too; the earmark is the addition.
                amount = digits(rec.get("amount_additional", "")) or digits(rec.get("amount") or rec.get("amount_total", ""))
                if not amount:
                    continue
                if thousands:
                    amount *= 1000
                project = rec.get("project") or rec.get("project_recipient") or ""
                recipient = rec.get("recipient", "")
                location = rec.get("location", "")
                state = STATE_NAMES.get(rec.get("state", ""), rec.get("state", "")).upper().strip()
                if not state and re.fullmatch(r"[A-Z]{2}", location):
                    state = location
                if not state:
                    tail = r",\s*([A-Z]{2})\s*(?:,|;|for\b|$)"
                    mm = re.search(r",\s*([A-Z]{2})\b", location) or re.search(tail, project) or re.search(tail, recipient)
                    state = mm.group(1) if mm else ""
                if recipient == state:
                    recipient = ""
                out.append(
                    {
                        "agency": rec.get("agency", ""),
                        "account": rec.get("account", ""),
                        "project": project,
                        "recipient": recipient,
                        "location": "" if re.fullmatch(r"[A-Z]{2}", location) else location,
                        "state": state,
                        "amount": amount,
                        "house": rec.get("house", ""),
                        "senate": rec.get("senate", ""),
                        "origination": origin,
                        "page": page.number + 1,
                    }
                )
    return out


def cached_table(path: Path, *, thousands: bool) -> list[dict]:
    cache = TABLE_CACHE / f"{path.parent.name}_{path.stem}.json"
    key = {"version": PARSER_VERSION, "size": path.stat().st_size, "thousands": thousands}
    if cache.exists():
        saved = json.loads(cache.read_text())
        if saved["key"] == key:
            return saved["rows"]
    rows = parse_table(path, thousands=thousands)
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps({"key": key, "rows": rows}))
    return rows


# --- Members ----------------------------------------------------------------


@dataclass(frozen=True)
class Term:
    bioguide: str
    last: str
    first: str
    name: str
    district: str  # e.g. "CA-13"
    start: str
    end: str


def california_terms() -> list[Term]:
    terms = []
    for key, url in CONGRESS_FILES.items():
        people = json.loads(fetch(url, f"congress/legislators-{key}.json").read_text())
        for p in people:
            n = p["name"]
            for t in p["terms"]:
                if t["type"] == "rep" and t["state"] == "CA" and t["end"] >= "2021-01-03":
                    terms.append(
                        Term(p["id"]["bioguide"], n["last"], n.get("first", ""),
                             n.get("official_full") or f"{n.get('first', '')} {n['last']}",
                             f"CA-{int(t['district']):02d}", t["start"], t["end"])
                    )
    return terms


def members_named(house: str, terms: list[Term], on: str) -> list[Term]:
    """California members serving on date ``on`` whose last names appear in a requestor string."""
    s = fold(house)
    serving = [t for t in terms if t.start <= on < t.end]
    by_last: dict[str, list[Term]] = defaultdict(list)
    for t in serving:
        by_last[fold(t.last)].append(t)
    found: list[Term] = []
    for last, ts in by_last.items():
        hits = list(re.finditer(r"(?<![a-z])" + re.escape(last) + r"(?![a-z])", s))
        if not hits:
            continue
        # "Lee (NV)" is another state's member; "Kim (CA)" or a bare "Kim" counts.
        if all(re.match(r"\s*\((?!ca\))[a-z]{2}\)", s[h.end():]) for h in hits):
            continue
        if len(ts) > 1:  # two California members share a last name
            ts = [t for t in ts if fold(t.first) and fold(t.first) in s] or ts
        found.extend(t for t in ts if t not in found)
    return found


# --- Requests (addresses) -----------------------------------------------------


def read_requests(path: Path) -> list[dict]:
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0]
    it = ws.iter_rows(values_only=True)
    header = [str(h or "").strip().lower() for h in next(it)]

    def get(row, *names):
        for n in names:
            for i, h in enumerate(header):
                if h.startswith(n) and i < len(row) and row[i] is not None:
                    return str(row[i]).strip()
        return ""

    out = []
    for row in it:
        last = get(row, "member last")
        first = get(row, "member first")
        if not last and get(row, "member"):
            last, _, first = get(row, "member").partition(",")
        district = get(row, "district").upper()
        address = get(row, "recipient address")
        if district and not district.startswith("CA"):
            continue
        if not district and not re.search(r",\s*(CA|California)\b", address):
            continue
        out.append(
            {
                "last": fold(last.strip()),
                "recipient": get(row, "recipient") if "recipient" in header else "",
                "project": get(row, "project", "program/language", "request"),
                "address": address,
                "amount": digits(get(row, "amount").split(".")[0]),
                "url": get(row, "member website", "member url"),
            }
        )
    return out


STOP = {"the", "and", "for", "inc", "city", "county", "of", "project", "program", "center"}


def tokens(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", fold(s)) if len(w) > 2 and w not in STOP}


def best_request(pool: list[dict], recipient: str, project: str, amount: int) -> dict | None:
    q = tokens(recipient + " " + project)
    best, best_score = None, 0.0
    for r in pool:
        score = len(q & tokens(r["recipient"] + " " + r["project"])) / (len(q) or 1)
        if r["amount"] and r["amount"] == amount:
            score += 0.25
        if score > best_score:
            best, best_score = r, score
    return best if best_score >= 0.34 else None


# --- Geocoding ----------------------------------------------------------------


def split_address(address: str) -> tuple[str, str, str] | None:
    """"500 W. Temple St., Suite 750, Los Angeles, CA 90012" -> (street, city, zip)."""
    parts = [p.strip() for p in re.split(r"\s*,\s*", address) if p.strip()]
    zip_code = ""
    for i, p in enumerate(parts):
        m = re.search(r"\b(9\d{4})\b", p)
        if m:
            zip_code = m.group(1)
    parts = [re.sub(r"\b(CA|California|Ca)\b\.?|\b9\d{4}(-\d{4})?\b", "", p).strip() for p in parts]
    parts = [p for p in parts if p and not re.match(r"^(suite|ste\.?|unit|room|rm\.?|floor|#)\b", p, re.I)
             and not re.match(r"^\d+(st|nd|rd|th) floor$", p, re.I)]
    if len(parts) < 2 or not re.match(r"^\d", parts[0]):
        return None
    return parts[0], parts[-1], zip_code


GEOCODE_CHUNK = 250


def _save_geocodes(cache: dict[str, tuple[float, float] | None]) -> None:
    GEOCODE_CACHE.parent.mkdir(parents=True, exist_ok=True)
    tmp = GEOCODE_CACHE.with_suffix(".part")
    with tmp.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["address", "lon", "lat"])
        for a, p in sorted(cache.items()):
            w.writerow([a, *(p if p else ("", ""))])
    tmp.replace(GEOCODE_CACHE)


def _geocode_chunk(sent: dict[str, str], body: str) -> dict[str, tuple[float, float] | None]:
    for attempt in range(3):
        try:
            r = requests.post(
                GEOCODER_BATCH,
                files={"addressFile": ("addresses.csv", body, "text/csv")},
                data={"benchmark": "Public_AR_Current"},
                headers={"User-Agent": USER_AGENT},
                timeout=300,
            )
            r.raise_for_status()
            break
        except requests.RequestException:
            if attempt == 2:
                raise
    out: dict[str, tuple[float, float] | None] = {a: None for a in sent.values()}
    for row in csv.reader(io.StringIO(r.text)):
        if row and row[0] in sent and len(row) > 5 and row[2] == "Match" and row[5]:
            lon, lat = (float(x) for x in row[5].split(","))
            out[sent[row[0]]] = (lon, lat)
    return out


def geocode(addresses: list[str]) -> dict[str, tuple[float, float] | None]:
    """Census batch geocoder, cached after every chunk. Returns address -> (lon, lat) or None."""
    cache: dict[str, tuple[float, float] | None] = {}
    if GEOCODE_CACHE.exists():
        for r in csv.DictReader(GEOCODE_CACHE.open()):
            cache[r["address"]] = (float(r["lon"]), float(r["lat"])) if r["lon"] else None
    todo = [a for a in dict.fromkeys(addresses) if a not in cache]
    for a in todo:
        if not split_address(a):
            cache[a] = None
    todo = [a for a in todo if a not in cache]
    for start in range(0, len(todo), GEOCODE_CHUNK):
        chunk = todo[start : start + GEOCODE_CHUNK]
        buf = io.StringIO()
        w = csv.writer(buf)
        sent = {}
        for i, a in enumerate(chunk):
            street, city, zip_code = split_address(a)
            w.writerow([i, street, city, "CA", zip_code])
            sent[str(i)] = a
        cache.update(_geocode_chunk(sent, buf.getvalue()))
        _save_geocodes(cache)
        print(f"  geocoded {min(start + GEOCODE_CHUNK, len(todo))}/{len(todo)}", flush=True)
    return {a: cache.get(a) for a in addresses}


def districts_at(points: dict[str, tuple[float, float]]) -> dict[str, dict[str, str]]:
    """key -> {chamber: district id} for each (lon, lat)."""
    if not points:
        return {}
    keys = list(points)
    gdf = gpd.GeoDataFrame(
        {"key": keys},
        geometry=gpd.points_from_xy([points[k][0] for k in keys], [points[k][1] for k in keys]),
        crs="EPSG:4269",
    ).to_crs(EQUAL_AREA)
    out: dict[str, dict[str, str]] = {k: {} for k in keys}
    for ch in CHAMBERS:
        ids = assign_points(gdf, district_polygons(ch.key))
        for k, d in zip(keys, ids):
            if isinstance(d, str):
                out[k][ch.key] = d
    return out


# --- Assembly -----------------------------------------------------------------


@dataclass
class Project:
    fy: int
    bill: str
    agency: str
    account: str
    project: str
    recipient: str
    location: str
    amount: int
    house: str
    senate: str
    origination: str
    url: str
    members: list[Term] = field(default_factory=list)
    address: str = ""
    member_url: str = ""


def load_config() -> dict:
    return yaml.safe_load((CONFIG / "federal_cpf.yaml").read_text())


def enacted_rows(cfg: dict) -> list[Project]:
    rows: list[Project] = []
    for fy, y in cfg["years"].items():
        for name in y.get("tables") or []:
            url = cfg["senate_base"] + name.replace(" ", "%20")
            path = fetch(url, f"cpf/fy{fy}/{name.replace(' ', '_')}")
            for r in cached_table(path, thousands=name in (y.get("thousands") or [])):
                if r["state"] != "CA":
                    continue
                rows.append(Project(int(fy), bill_of(name), r["agency"], r["account"], r["project"], r["recipient"],
                                    r["location"], r["amount"], r["house"], r["senate"], r["origination"], url))
    for r in csv.DictReader(line for line in (CONFIG / "federal_cpf_manual.csv").open() if not line.startswith("#")):
        rows.append(Project(int(r["fiscal_year"]), r["bill"], r["agency"], r["account"], r["project"], r["recipient"],
                            r["location"], int(r["amount"]), r["house"], r["senate"], r["origination"], r["source_url"]))
    return rows


BILLS = {
    "AG": "Agriculture", "CJS": "Commerce, Justice, Science", "DEFENSE": "Defense", "EW": "Energy and Water",
    "EWD": "Energy and Water", "FSGG": "Financial Services", "HOMELAND": "Homeland Security", "HS": "Homeland Security",
    "INT": "Interior and Environment", "INTERIOR": "Interior and Environment", "LHHS": "Labor, Health and Education",
    "MILCON": "Military Construction and VA", "MCVA": "Military Construction and VA", "THUD": "Transportation and Housing",
}


def bill_of(name: str) -> str:
    key = re.split(r"[_\-]", re.sub(r"^fy\d\d_", "", name.lower()))[0].upper()
    return {"AG": "AG", "HOMELAND": "HOMELAND"}.get(key, key)


def house_projects(rows: list[Project], cfg: dict, terms: list[Term]) -> tuple[list[Project], list[str]]:
    """Rows with at least one California House requester, members attached."""
    out, unmatched = [], []
    for p in rows:
        if p.origination == "S" or not p.house.strip():
            continue
        # Senators never match: only House terms serving on the enactment date are searched.
        p.members = members_named(p.house, terms, str(cfg["years"][p.fy]["enacted"]))
        if p.members:
            out.append(p)
        else:
            unmatched.append(f"FY{p.fy} {p.house}: {p.project[:60]}")
    return out, unmatched


def attach_addresses(projects: list[Project], cfg: dict) -> None:
    pools: dict[tuple[int, str], list[dict]] = defaultdict(list)
    for fy, y in cfg["years"].items():
        if not y.get("requests"):
            continue
        url = y["requests"] if y["requests"].startswith("http") else cfg["house_base"] + y["requests"]
        path = fetch(url, f"cpf/requests/fy{fy}_requests.xlsx")
        for r in read_requests(path):
            pools[(int(fy), r["last"])].append(r)
    for p in projects:
        for m in p.members:
            req = best_request(pools.get((p.fy, fold(m.last)), []), p.recipient, p.project, p.amount)
            if req:
                p.address = p.address or req["address"]
                p.member_url = p.member_url or req["url"]


def headquarters(projects: list[Project], addresses: dict[int, str], points: dict) -> set[str]:
    """Addresses that are an office, not a site: the same building (to about 10 m) is
    given for 3 or more projects requested by members of 2 or more districts, like
    Los Angeles City Hall for parks and fire stations across the city."""
    spot = lambda a: (round(points[a][0], 4), round(points[a][1], 4))  # noqa: E731
    projects_at: dict[tuple, int] = defaultdict(int)
    districts_at_spot: dict[tuple, set] = defaultdict(set)
    for p in projects:
        a = addresses[id(p)]
        if a in points:
            projects_at[spot(a)] += 1
            districts_at_spot[spot(a)].add(tuple(sorted(m.district for m in p.members)))
    busy = {k for k, n in projects_at.items() if n >= 3 and len(districts_at_spot[k]) >= 2}
    return {a for a in points if spot(a) in busy}


def records(projects: list[Project], gazetteer) -> list[dict]:
    from .project_places import districts_for

    # Addresses: the enacted table's location if it looks like a street address, else the request's.
    def street(p: Project) -> str:
        for a in (p.location, p.address):
            if a and re.match(r"^\d", a) and split_address(a):
                return a
        return ""

    addresses = {id(p): street(p) for p in projects}
    points = {k: v for k, v in geocode([a for a in addresses.values() if a]).items() if v}
    located = districts_at(points)
    hq = headquarters(projects, addresses, points)
    out = []
    for i, p in enumerate(projects):
        addr = addresses[id(p)]
        if addr in hq:
            # A city hall or agency office, not the project site: go by the words.
            found = (
                gazetteer.find(p.project)
                or gazetteer.find(" ".join(x for x in (p.recipient, p.project) if x))
                or gazetteer.find(addr)  # at least the office's city
            )
            addr = ""
        else:
            found = None
        text = " ".join(x for x in (p.recipient, p.project, p.location, p.address) if x)
        if addr and addr in located and located[addr].get("ca"):
            level = "point"
            districts = {ch: [[d, 1.0]] for ch, d in located[addr].items()}
            places = [{"name": addr, "kind": "address"}]
        else:
            found = found if found is not None else gazetteer.find(text)
            level = None if not found else ("county" if found[0].kind == "county" else "place")
            districts = districts_for(found)
            places = [{"name": f.name, "kind": f.kind} for f in found]
        out.append(
            {
                "id": f"f{p.fy}-{i}",
                "fy": p.fy,
                "amount": p.amount,
                "project": p.project,
                "recipient": p.recipient or None,
                "agency": p.agency or None,
                "account": p.account or None,
                "bill": BILLS.get(p.bill, p.bill),
                "law": str(cfg_law(p.fy)),
                "url": p.url,
                "members": [{"name": m.name, "bioguide": m.bioguide, "district": m.district} for m in p.members],
                "senators": p.senate or None,
                "memberUrl": p.member_url or None,
                "places": places,
                "level": level,
                "districts": {ch: districts.get(ch, []) for ch in ("ca", "sd", "ad")},
            }
        )
    out.sort(key=lambda r: (-r["fy"], -r["amount"]))
    return out


_CFG: dict | None = None


def cfg_law(fy: int) -> str:
    return (_CFG or load_config())["years"][fy]["law"]


def federal_block(gazetteer) -> dict:
    global _CFG
    cfg = _CFG = load_config()
    terms = california_terms()
    projects, unmatched = house_projects(enacted_rows(cfg), cfg, terms)
    attach_addresses(projects, cfg)
    recs = records(projects, gazetteer)
    years = sorted({r["fy"] for r in recs})
    return {
        "source": "Senate and House Appropriations Committees, Community Project Funding disclosure tables",
        "years": years,
        "notes": [
            {"fy": int(fy), "text": y.get("none") or y["note"]}
            for fy, y in cfg["years"].items()
            if y.get("none") or y.get("note")
        ],
        "laws": {int(fy): y["law"] for fy, y in cfg["years"].items()},
        "asOf": max(str(y["enacted"]) for y in cfg["years"].values()),
        "unmatched": unmatched,
        "projects": recs,
    }
