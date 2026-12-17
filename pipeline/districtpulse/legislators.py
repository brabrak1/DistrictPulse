"""Who represents each district: State Senate, Assembly and U.S. House.

State members come from the Legislature's own rosters (senate.ca.gov and
assembly.ca.gov), which list members the day they're sworn in; OpenStates, the
usual open source, lags after elections. Photos are linked from the
Legislature's sites, not copied.

U.S. House: members serving under the 2026 map (adopted by Proposition 50)
take office on January 3, 2027. Until the public congress-legislators file
lists California members of the 120th Congress, the members-elect come from
``config/house_members_elect.csv`` (certified November 2026 results).
Portraits are from the unitedstates/images project (public domain), for
members with a Bioguide ID.

Corrections for single seats go in ``config/legislator_overrides.yaml``.

Run: ``uv run python -m districtpulse.legislators``
"""

from __future__ import annotations

import csv
import json
import re
import time
from datetime import date
from pathlib import Path

import requests
import yaml
from bs4 import BeautifulSoup

from .download import USER_AGENT, fetch
from .paths import CONFIG, WEB_DATA

SENATE_ROSTER = "https://www.senate.ca.gov/senators"
ASSEMBLY_ROSTER = "https://www.assembly.ca.gov/assemblymembers"
ASSEMBLY_MEMBER = "https://www.assembly.ca.gov/assemblymembers/{nn}"
CONGRESS_CURRENT = "https://unitedstates.github.io/congress-legislators/legislators-current.json"
PORTRAIT = "https://unitedstates.github.io/images/congress/225x275/{bioguide}.jpg"
# The House Clerk's copy, for members the unitedstates project hasn't added yet.
CLERK_PORTRAIT = "https://clerk.house.gov/images/members/{bioguide}.jpg"
HOUSE_ELECT = CONFIG / "house_members_elect.csv"
OVERRIDES = CONFIG / "legislator_overrides.yaml"
NEW_CONGRESS_START = date(2027, 1, 3)
PARTY = {"D": "Democrat", "R": "Republican", "I": "Independent", "Democrat": "Democrat", "Republican": "Republican"}


def _get(url: str) -> str:
    r = requests.get(url, timeout=60, headers={"User-Agent": USER_AGENT})
    r.raise_for_status()
    return r.text


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def first_last(name: str) -> str:
    """'Kluwe, Chris' -> 'Chris Kluwe'; 'Smith, John, Jr.' -> 'John Smith Jr.'"""
    parts = [p.strip() for p in name.split(",")]
    if len(parts) < 2:
        return name.strip()
    return " ".join([parts[1], parts[0], *parts[2:]])


def split_office(text: str) -> dict:
    """'1021 O Street, Suite 6620, Sacramento, CA 95814; (916) 651-4030'."""
    text = _clean(text)
    if ";" in text:
        address, phone = text.rsplit(";", 1)
        return {"address": address.strip(), "phone": phone.strip()}
    return {"address": text, "phone": None}


def parse_senate(html: str) -> dict[str, dict]:
    soup = BeautifulSoup(html, "html.parser")
    out = {}
    for m in soup.select("div.page-members__member"):
        district = int(m["data-district"])
        img = m.select_one(".member__portrait img")
        src = img.get("data-src") or img.get("src") if img else None
        site = m.select_one('a.member__link[title^="Homepage"]')
        offices = []
        for kind in ("capitol", "district"):
            for p in m.select(f".member__office.--{kind} p.member__address"):
                o = split_office(p.get_text(" "))
                o["address"] = re.sub(r"^Capitol Office,\s*", "", o["address"])
                offices.append({"kind": kind, **o})
        out[f"sd-{district}"] = {
            "name": _clean(m.select_one("h3.member__name").get_text()),
            "party": PARTY.get(m["data-party"], m["data-party"]),
            "photo": f"https://www.senate.ca.gov{src}" if src and src.startswith("/") else src,
            "website": site["href"] if site else None,
            "offices": offices,
        }
    return out


def parse_assembly_roster(html: str) -> dict[str, dict]:
    soup = BeautifulSoup(html, "html.parser")
    out = {}
    for m in soup.select("li.members-list__member"):
        district = int(m["data-district"])
        img = m.select_one("img")
        vacant = m["data-party"] == "Vacant"
        out[f"ad-{district}"] = {
            "name": None if vacant else first_last(m["data-name"]),
            "party": None if vacant else PARTY.get(m["data-party"], m["data-party"]),
            "photo": None if vacant or not img else img.get("src"),
            "website": None,
            "offices": [],
            "vacant": vacant,
        }
    return out


def parse_assembly_member(html: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")
    offices = []
    for kind in ("capitol", "district"):
        for card in soup.select(f"section.member-page__section.--office-{kind} .member-page__section-card"):
            addr = card.select_one(".member-page__card-address")
            phone = card.select_one(".member-page__card-phone")
            address = ""
            if addr:
                street = _clean("".join(t for t in addr.find_all(string=True, recursive=False)))
                place = _clean(" ".join(sp.get_text() for sp in addr.find_all("span")))
                address = re.sub(r"\s+,", ",", f"{street}, {place}" if street and place else street or place)
            if address.startswith("P.O. Box"):
                continue  # mailing address, not an office
            offices.append({"kind": kind, "address": address, "phone": _clean(phone.get_text()) if phone else None})
    site = soup.select_one("a.member-page__link.--website")
    return {"website": site["href"] if site else None, "offices": offices}


def state_members() -> dict[str, dict]:
    members = parse_senate(_get(SENATE_ROSTER))
    assembly = parse_assembly_roster(_get(ASSEMBLY_ROSTER))
    for key, m in assembly.items():
        if m["vacant"]:
            continue
        nn = f"{int(key.split('-')[1]):02d}"
        try:
            m.update(parse_assembly_member(_get(ASSEMBLY_MEMBER.format(nn=nn))))
        except requests.RequestException:
            pass  # keep the roster entry without offices
        time.sleep(0.2)
    members.update(assembly)
    for m in members.values():
        m["status"] = "vacant" if m.pop("vacant", False) else "serving"
    return members


def house_members(today: date | None = None) -> tuple[dict[str, dict], str]:
    """(members by district id, which source was used)."""
    today = today or date.today()
    current = json.loads(Path(fetch(CONGRESS_CURRENT, "congress/legislators-current.json", refresh=True)).read_text())
    by_bioguide = {p["id"]["bioguide"]: p for p in current}

    def from_current(p: dict, term: dict) -> dict:
        return {
            "name": p["name"].get("official_full") or f"{p['name']['first']} {p['name']['last']}",
            "party": term.get("party"),
            "photo": PORTRAIT.format(bioguide=p["id"]["bioguide"]),
            "website": term.get("url"),
            "offices": [{"kind": "capitol", "address": term["address"], "phone": term.get("phone")}]
            if term.get("address")
            else [],
            "bioguide": p["id"]["bioguide"],
        }

    seated = {}
    for p in current:
        term = p["terms"][-1]
        if term["type"] == "rep" and term["state"] == "CA" and term["start"] >= NEW_CONGRESS_START.isoformat():
            seated[f"ca-{term['district']}"] = {**from_current(p, term), "status": "serving"}
    if today >= NEW_CONGRESS_START and len(seated) >= 40:
        return seated, "congress-legislators"

    out = {}
    with open(HOUSE_ELECT, newline="") as f:
        for row in csv.DictReader(line for line in f if not line.startswith("#")):
            key = f"ca-{int(row['district'])}"
            bioguide = (row.get("bioguide") or "").strip() or None
            p = by_bioguide.get(bioguide) if bioguide else None
            entry = {
                "name": row["name"].strip(),
                "party": PARTY.get(row["party"].strip(), row["party"].strip()),
                # Portraits only for sitting members (a former member's would be years old).
                "photo": PORTRAIT.format(bioguide=bioguide) if p else None,
                "website": p["terms"][-1].get("url") if p else None,
                "offices": [],
                "bioguide": bioguide,
                "status": "elect",
                "takesOffice": NEW_CONGRESS_START.isoformat(),
            }
            # Returning members: which district they hold now, under the old map.
            if p and p["terms"][-1]["state"] == "CA" and p["terms"][-1]["type"] == "rep":
                if p["terms"][-1]["district"] != int(row["district"]):
                    entry["currentlyRepresents"] = f"CA-{p['terms'][-1]['district']}"
            out[key] = entry
    return out, "members-elect"


def apply_overrides(members: dict[str, dict]) -> list[str]:
    if not OVERRIDES.exists():
        return []
    changes = yaml.safe_load(OVERRIDES.read_text()) or {}
    for key, fields in changes.items():
        members[key] = {**members.get(key, {}), **fields}
    return sorted(changes)


def settle_status(m: dict, today: date | None = None) -> None:
    """Set statusText; a member-elect whose start date has passed is now serving
    (the sources can take days to catch up after the swearing-in)."""
    m["statusText"] = None
    if m.get("status") != "elect":
        return
    start = date.fromisoformat(m["takesOffice"]) if m.get("takesOffice") else None
    if start and (today or date.today()) >= start:
        m["status"] = "serving"
        m.pop("currentlyRepresents", None)
        return
    m["statusText"] = (
        f"Elected November 2026. Takes office {start:%b}. {start.day}, {start.year}."
        if start
        else "Elected November 2026."
    )


def photo_ok(url: str | None) -> bool:
    if not url:
        return False
    try:
        r = requests.head(url, timeout=20, allow_redirects=True, headers={"User-Agent": USER_AGENT})
        return r.ok and r.headers.get("content-type", "").startswith("image/")
    except requests.RequestException:
        return False


def build() -> dict:
    members = state_members()
    house, house_source = house_members()
    members.update(house)
    overridden = apply_overrides(members)
    for m in members.values():
        settle_status(m)
    # Drop photo links that don't load, so the site shows initials instead.
    for m in members.values():
        if m.get("photo") and not photo_ok(m["photo"]):
            fallback = CLERK_PORTRAIT.format(bioguide=m["bioguide"]) if m.get("bioguide") else None
            m["photo"] = fallback if photo_ok(fallback) else None
    out = {
        "generated": date.today().isoformat(),
        "sources": {
            "sd": "California State Senate, senate.ca.gov/senators",
            "ad": "California State Assembly, assembly.ca.gov/assemblymembers",
            "ca": "Certified November 2026 results (members-elect); portraits from the unitedstates/images project"
            if house_source == "members-elect"
            else "congress-legislators (unitedstates project); portraits from the unitedstates/images project",
        },
        "houseSource": house_source,
        "overridden": overridden,
        "members": dict(sorted(members.items())),
    }
    (WEB_DATA / "legislators.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    return out


if __name__ == "__main__":
    out = build()
    m = out["members"]
    by = {c: sum(k.startswith(c + "-") for k in m) for c in ("sd", "ad", "ca")}
    print(by, "house:", out["houseSource"], "overrides:", out["overridden"])
    print("vacant:", [k for k, v in m.items() if v.get("status") == "vacant"])
    print("no photo:", [k for k, v in m.items() if not v.get("photo")])
    for k in ("sd-26", "ad-52", "ad-72", "sd-40", "ca-34", "ca-11"):
        if k in m:
            v = m[k]
            print(k, v.get("name"), v.get("party"), v.get("status"), v.get("website"), v.get("offices", [])[:2])
