"""Projects tab: state budget projects and federal Community Project Funding.

Writes web/data/projects.json, read by the site at build time (not served to
browsers). See projects_state.py and projects_federal.py for the sources.
"""

from __future__ import annotations

import json
from datetime import date

from .paths import REPO
from .project_places import Gazetteer
from .projects_federal import federal_block
from .projects_state import FIRST_ACT, collect, records

OUT = REPO / "web" / "data" / "projects.json"


def build() -> dict:
    gazetteer = Gazetteer.load()
    lines = collect()
    state = records(lines, gazetteer)
    last_bill = max(r["billDate"] for r in state)
    out: dict = {
        "generated": date.today().isoformat(),
        "state": {
            "source": "California Legislative Counsel, chaptered budget bills (downloads.leginfo.legislature.ca.gov)",
            "firstYear": FIRST_ACT,
            "lastYear": max(r["year"] for r in state),
            "asOf": last_bill,
            "projects": state,
        },
    }
    out["federal"] = federal_block(gazetteer)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    return out


if __name__ == "__main__":
    out = build()
    s = out["state"]["projects"]
    print(f"state: {len(s)} projects, {out['state']['firstYear']}-{out['state']['lastYear']}, as of {out['state']['asOf']}")
    print("  with a place:", sum(r["level"] == "place" for r in s), "county only:", sum(r["level"] == "county" for r in s),
          "no place:", sum(r["level"] is None for r in s))
    f = out["federal"]["projects"]
    print(f"federal: {len(f)} projects, FY{out['federal']['years'][0]}-{out['federal']['years'][-1]}")
    print("  at an address:", sum(r["level"] == "point" for r in f), "place:", sum(r["level"] == "place" for r in f),
          "county:", sum(r["level"] == "county" for r in f), "nowhere:", sum(r["level"] is None for r in f))
    print(f"{OUT.stat().st_size / 1e6:.1f} MB")
