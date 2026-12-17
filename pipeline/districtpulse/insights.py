"""Rule-based written analysis for each district ("What's happening in this
district").

The rules live in ``config/insight_rules.json`` so they can be edited without
touching code. This module gathers each district's numbers ("facts") from the
built data files, checks every rule against them, fills in the messages and
keeps the top few, largest score first.

Run after the data it reads: ``uv run python -m districtpulse.insights``
"""

from __future__ import annotations

import json
import operator
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from .paths import CONFIG, WEB_DATA

RULES_PATH = CONFIG / "insight_rules.json"
OPS = {">=": operator.ge, ">": operator.gt, "<=": operator.le, "<": operator.lt, "==": operator.eq, "!=": operator.ne}
CHAMBER_PLURAL = {"sd": "Senate districts", "ad": "Assembly districts", "ca": "U.S. House districts"}
MONTHS = ["Jan.", "Feb.", "March", "April", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."]


def month_label(ym: str) -> str:
    y, m = ym.split("-")[:2]
    return f"{MONTHS[int(m) - 1]} {y}"


def day_label(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{MONTHS[d.month - 1]} {d.day}, {d.year}"


def _load(name: str) -> dict | None:
    path = WEB_DATA / name
    return json.loads(path.read_text()) if path.exists() else None


# ---------------------------------------------------------------- facts


def unemployment_facts(entry: dict, state: dict) -> dict:
    change = entry.get("change")
    return {
        "rate_pct": entry["value"] * 100,
        "state_pct": state["value"] * 100,
        "gap_pts": (entry["value"] - state["value"]) * 100,
        "change_pts": change * 100 if change is not None else None,
        "drop_pts": -change * 100 if change is not None else None,
        "month_label": month_label(entry["month"]),
        "change_to_label": month_label(entry.get("changeTo") or entry["month"]),
        "change_label": f"{month_label(entry['changeFrom'])} to {month_label(entry['changeTo'])}"
        if entry.get("changeFrom")
        else month_label(entry["month"]),
    }


def rent_facts(entry: dict, peers: list[float]) -> dict | None:
    change = entry.get("change")
    if entry.get("value") is None or change is None:
        return None
    others = [c for c in peers if c is not None]
    return {
        "value": entry["value"],
        "change_pct": change * 100,
        # Share of same-chamber districts whose rent rose less.
        "faster_than_pct": 100 * sum(c < change for c in others) / max(len(others), 1),
        "month_label": month_label(entry["month"]),
    }


def requests311_facts(entry: dict, cities: dict) -> dict | None:
    total = entry.get("requests14") or 0
    if not total:
        return None
    city = cities.get(entry["primaryCity"], {})
    as_of = max(cities[c]["asOf"] for c, _ in entry["cities"] if c in cities)
    top = [r for r in entry["byCategory"] if r[0] != "Other" and r[1] > 0][:3]
    facts: dict[str, Any] = {
        "requests14": total,
        "top_count": len(top),
        "as_of_label": day_label(as_of),
        "categories": [
            {
                "category": c,
                "count": cur,
                "prev": prev,
                "change_pct": (cur / prev - 1) * 100 if prev else None,
            }
            for c, cur, prev in entry["byCategory"]
        ],
    }
    for i, (c, cur, _) in enumerate(top, start=1):
        facts[f"cat{i}"] = c.lower()
        facts[f"pct{i}"] = 100 * cur / total
    city_cat = {c: days for c, days, _ in city.get("responseByCategory", [])}
    facts["by_category"] = [
        {
            "category": c,
            "days": days,
            "city_days": city_cat[c],
            "ratio": days / city_cat[c] if city_cat[c] else None,
            "city": city.get("name", ""),
        }
        for c, days, _ in entry.get("responseByCategory", [])
        if c in city_cat
    ]
    return facts


def insurance_facts(entry: dict, meta: dict) -> dict | None:
    if entry.get("rate") is None or not entry.get("rateBase"):
        return None
    return {
        "rate_pct": entry["rate"] * 100,
        "base_rate_pct": entry["rateBase"] * 100,
        # Relative change in the non-renewal rate since the first year.
        "change_pct": (entry["rate"] / entry["rateBase"] - 1) * 100,
        "base_year": meta["base"],
        "year": meta["latest"],
    }


def housing_facts(entry: dict, meta: dict) -> dict | None:
    if entry.get("pace") is None:
        return None
    pace = entry["pace"] * 100
    return {
        "pace_pct": pace,
        "shortfall": max(100 - pace, 0),
        "low_income_pace_pct": entry["lowIncomePace"] * 100 if entry.get("lowIncomePace") is not None else None,
        "year": meta["throughYear"],
        "state_pace_pct": meta["state"]["pace"] * 100,
    }


def district_facts(district: str, data: dict) -> dict:
    """Everything the rules can test for one district, as plain dicts."""
    chamber = district.split("-")[0]
    facts: dict[str, Any] = {"chamber_plural": CHAMBER_PLURAL.get(chamber, "districts")}
    if (u := data["unemployment"]) and district in u["districts"]:
        facts["unemployment"] = unemployment_facts(u["districts"][district], u["state"])
    if (r := data["rents"]) and district in r["districts"]:
        peers = [v.get("change") for k, v in r["districts"].items() if k.startswith(chamber + "-") and v.get("value") is not None]
        facts["rent"] = rent_facts(r["districts"][district], peers)
    if (t := data["requests311"]) and district in t["districts"]:
        facts["requests311"] = requests311_facts(t["districts"][district], t["cities"])
    if (ins := data.get("insurance")) and district in ins.get("districts", {}):
        facts["insurance"] = insurance_facts(ins["districts"][district], ins)
    if (h := data.get("housing")) and district in h.get("districts", {}):
        facts["housing"] = housing_facts(h["districts"][district], h)
    return {k: v for k, v in facts.items() if v is not None}


# ---------------------------------------------------------------- rules


def _ns(value: Any) -> Any:
    """Dicts as attribute namespaces, so messages can say {rent.change_pct}."""
    if isinstance(value, dict):
        return SimpleNamespace(**{k: _ns(v) for k, v in value.items()})
    if isinstance(value, list):
        return [_ns(v) for v in value]
    return value


def lookup(facts: dict, path: str) -> Any:
    cur: Any = facts
    for part in path.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return None
        cur = cur[part]
    return cur


def holds(facts: dict, conditions: list) -> bool:
    for path, op, value in conditions:
        got = lookup(facts, path)
        if got is None:
            return False
        try:
            if not OPS[op](got, value):
                return False
        except TypeError:
            return False
    return True


def apply_rules(facts: dict, config: dict) -> list[dict]:
    """Messages for one district: always-shown rules plus the highest-scoring
    others, at most max_messages in all."""
    scored, always = [], []
    for rule in config["rules"]:
        contexts = (
            [{**facts, "item": item} for item in (lookup(facts, rule["for_each"]) or [])]
            if rule.get("for_each")
            else [facts]
        )
        hits = []
        for ctx in contexts:
            if not holds(ctx, rule.get("when", [])):
                continue
            ns = {k: _ns(v) for k, v in ctx.items()}
            message = {
                "rule": rule["id"],
                "text": rule["message"].format(**ns),
                "source": rule.get("source", "").format(**ns),
            }
            score = lookup(ctx, rule["score"]) if rule.get("score") else 0
            hits.append((float(score or 0) * rule.get("weight", 1), message))
        hits.sort(key=lambda h: -h[0])
        hits = hits[: rule.get("max", 1)]
        for score, message in hits:
            if rule.get("always"):
                always.append(message)
            else:
                scored.append((score, message))
    scored.sort(key=lambda h: -h[0])
    room = max(config.get("max_messages", 5) - len(always), 0)
    return [m for _, m in scored[:room]] + always


def build() -> dict:
    config = json.loads(RULES_PATH.read_text())
    data = {
        "unemployment": _load("unemployment.json"),
        "rents": _load("rents.json"),
        "requests311": _load("311.json"),
        "insurance": _load("insurance.json"),
        "housing": _load("housing.json"),
    }
    ids: set[str] = set()
    for d in data.values():
        if d:
            ids |= set(d.get("districts", {}))
    districts = {}
    for district in sorted(ids):
        messages = apply_rules(district_facts(district, data), config)
        if messages:
            districts[district] = messages
    out = {"generated": date.today().isoformat(), "districts": districts}
    (WEB_DATA / "insights.json").write_text(json.dumps(out, separators=(",", ":")))
    return out


if __name__ == "__main__":
    out = build()
    counts: dict[str, int] = {}
    for msgs in out["districts"].values():
        for m in msgs:
            counts[m["rule"]] = counts.get(m["rule"], 0) + 1
    print(f"{len(out['districts'])} districts with messages; by rule: {counts}")
    for k in ("ad-52", "sd-11", "ad-18", "ad-25", "ca-34", "ad-1"):
        print(f"\n{k}:")
        for m in out["districts"].get(k, []):
            print(f"  - {m['text']}  [{m['source']}]")
