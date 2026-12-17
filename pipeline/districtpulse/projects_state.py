"""State budget projects ("earmarks") named in California's Budget Acts.

Source: the chaptered budget bills for the Budget Acts of 2017 onward, read
from the Legislature's bulk files (see leginfo.py). Projects appear two ways:

* Legislative-priority sections of the Budget Act (Sec. 19.56, 19.561-19.569,
  19.57, 19.58), added 2021-2023: every lowest-level line is a project.
* Provisions of budget items, e.g. Item 3790-101-0001 Provision 1(j):
  "$3,000,000 to the City of Perris for renovations at Patriot Park."
  Items also hold ordinary budget rules, so only lines that name a local
  recipient or a place are kept.

Later budget bills restate whole sections and items ("... is amended to
read:"). Each section or item is taken from the last chaptered bill that
restated it, so amounts are as last amended. Reversions made through other
items (NNNN-49x) are not subtracted.

No official source says which legislator asked for each state project, so
none is attributed.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field

from .leginfo import Bill, budget_bills, caml_lines

FIRST_ACT = 2017  # ten budget years: the Budget Acts of 2017 through 2026

CLAUSE = re.compile(
    r"^(?:Item (?P<item>\d{4}-\d{3}-\d{4}) (?:of|is added to) Section 2\.00 of the Budget Act of (?P<y1>\d{4})"
    r"|Section (?P<sec>\d+\.\d+) (?:is added to|of) the Budget Act of (?P<y2>\d{4}))"
)
REPEAL = re.compile(r"^Section (\d+\.\d+) of the Budget Act of (\d{4})\b.*\bis repealed")
BILL_SECTION = re.compile(r"^SEC(?:TION|\.) \d+\.$")
ACT_SECTION = re.compile(r"^SEC(?:TION|\.) (\d+\.\d+)\.?$")
ITEM_HEADER = re.compile(r"^(\d{4}-\d{3}-\d{4})—(.*)$")
CITED_AS = re.compile(r"may be cited as the “Budget Act of (\d{4})")
LIST_LINE = re.compile(
    r"^\((?P<lab>[0-9]{1,3}|[a-z]{1,4}|[A-Z]{1,2})\)\s*(?:\((?P<lab2>[0-9]{1,3})\))?\s*"
    r"\$?(?P<amt>\d{1,3}(?:,\d{3})+)\s+(?P<rest>.+)$"
)
PROVISION_LINE = re.compile(
    r"^(?P<lab>\d+(?:\.\d+)?)\.\s+(?:Of|From) the (?:amount|funds) appropriated in (?:this item|Schedule \(\d+\))"
    r"[^$]{0,80}?\$(?P<amt>[\d,]+)(?P<rest>.+)$"
)

# Legislative-priority sections. 19.54 and 19.55 are large program packages.
PRIORITY_SECTION = re.compile(r"^19\.(56\d?|57|58)$")

ROMAN = {"i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv",
         "xvi", "xvii", "xviii", "xix", "xx"}
DEPTH = {"prov": 0, "lower": 1, "num": 2, "upper": 3, "roman": 4}


@dataclass
class Line:
    act: int
    container: str  # "Sec. 19.56" or "Item 3790-101-0001"
    label: str
    amount: int
    text: str
    context: str  # the heading this line sits under, e.g. "To be allocated by ..."
    department: str  # from the item header, e.g. "Department of Parks and Recreation"
    bill: Bill
    seq: int  # position within its container in this bill
    kind: str = "list"  # list | prov
    depth: str = field(default="")


DEPARTMENT = re.compile(r"^For (?:support of|local assistance,|capital outlay,)\s*(?:the )?([^,.(]+)")


def department_of(header_rest: str) -> str:
    """"For local assistance, Department of Parks and Recreation, ..." -> the department ("" if unclear)."""
    m = DEPARTMENT.match(header_rest.strip())
    return m.group(1).strip() if m else ""


def extract(bill: Bill, lines: list[str]) -> tuple[list[Line], set[tuple[int, str]], set[tuple[int, str]]]:
    """Money lines in one bill, plus the (act, container)s it restates and repeals."""
    main_act = None
    for ln in lines[:400]:
        m = CITED_AS.search(ln)
        if m:
            main_act = int(m.group(1))
            break
    act = main_act
    container = None
    context = department = ""
    found: list[Line] = []
    touched: set[tuple[int, str]] = set()
    repealed: set[tuple[int, str]] = set()
    counter: dict[str, int] = defaultdict(int)
    for ln in lines:
        r = REPEAL.match(ln)
        if r:
            repealed.add((int(r.group(2)), "Sec. " + r.group(1)))
            continue
        c = CLAUSE.match(ln)
        if c:
            act = int(c.group("y1") or c.group("y2"))
            container = f"Item {c.group('item')}" if c.group("item") else f"Sec. {c.group('sec')}"
            touched.add((act, container))
            context = department = ""
            continue
        if main_act is None and BILL_SECTION.match(ln):
            container = None
            continue
        a = ACT_SECTION.match(ln)
        if a and main_act is not None:
            act, container, context, department = main_act, "Sec. " + a.group(1), "", ""
            touched.add((act, container))
            continue
        h = ITEM_HEADER.match(ln)
        if h and act:
            container = "Item " + h.group(1)
            department = department_of(h.group(2))
            context = ""
            touched.add((act, container))
            continue
        if not container or not act:
            continue
        m = LIST_LINE.match(ln)
        kind = "list"
        if not m:
            m, kind = PROVISION_LINE.match(ln), "prov"
        if m:
            rest = m.group("rest").strip()
            counter[container] += 1
            found.append(Line(act, container, m.group("lab"), int(m.group("amt").replace(",", "")), rest,
                              context, department, bill, counter[container], kind))
            if rest.endswith(":"):
                context = ln[:200]
        elif len(ln) < 400:
            context = ln[:200]
    return found, touched, repealed


def depth_of(line: Line, prev: str | None) -> str:
    label = line.label
    if line.kind == "prov":
        return "prov"
    if label.isdigit():
        return "num"
    if label.isupper():
        return "upper"
    if label in ROMAN and (prev in ("upper", "roman") or (label == "i" and prev != "lower")):
        return "roman"
    return "lower"


def leaves(lines: list[Line]) -> list[Line]:
    """Drop lines that only introduce a list ("... as follows:"), keeping the items under them."""
    prev = None
    for ln in lines:
        ln.depth = depth_of(ln, prev)
        prev = ln.depth
    out = []
    for i, ln in enumerate(lines):
        t = ln.text.rstrip()
        parent = t.endswith(":") or bool(re.search(r"(as follows|following (purposes|projects|entities))[:.]?$", t))
        if not parent and i + 1 < len(lines) and DEPTH[lines[i + 1].depth] > DEPTH[ln.depth]:
            parent = True
        if not parent:
            out.append(ln)
    return out


def latest_lines(bills: list[Bill]) -> list[Line]:
    """For each (act, container), the lines from the last bill that restated it."""
    by_container: dict[tuple[int, str], list[Line]] = {}
    when: dict[tuple[int, str], tuple] = {}
    gone: set[tuple[int, str]] = set()
    for bill in sorted(bills, key=lambda b: (b.chaptered, b.session, b.bill)):
        lines, touched, repealed = extract(bill, caml_lines(bill.path.read_text(encoding="utf-8")))
        grouped: dict[tuple[int, str], list[Line]] = defaultdict(list)
        for ln in lines:
            grouped[(ln.act, ln.container)].append(ln)
        for key in touched:
            stamp = (bill.chaptered, bill.session, bill.bill)
            if key not in when or stamp >= when[key]:
                when[key] = stamp
                by_container[key] = grouped.get(key, [])
                gone.discard(key)
        gone |= repealed
    out: list[Line] = []
    for key, lines in by_container.items():
        if key in gone or key[0] < FIRST_ACT:
            continue
        out.extend(leaves(lines))
    return out


# --- Which lines are local projects ---------------------------------------

PLACE_WORDS = re.compile(r"\b(?:City and County of|City of|Town of|County of|city of|county of)\s+[A-Z]")
COUNTY_SUFFIX = re.compile(r"\b[A-Z][a-z]+(?: [A-Z][a-z]+)* County\b")
STATE_BODY = re.compile(
    r"^(?:the )?(?:State\b|Department|Office of|Board of|Commission|Agency|Judicial Council|University of California"
    r"|UC |CSU |California State University|California Community Colleges|Community Colleges|Controller|Governor"
    r"|Legislature|Secretary|Superintendent|Chancellor|Regents|Trustees|California Department|Natural Resources"
    r"|Wildlife Conservation Board|Ocean Protection Council|Strategic Growth Council|Delta Stewardship"
    r"|Military Department|Student Aid Commission|Coastal Conservancy|State Coastal|California (?:Arts Council"
    r"|Conservation Corps|Highway Patrol|Energy|Environmental|Coastal Commission|Transportation|Workforce|Health"
    r"|Housing Finance|Volunteers|Science Center|Tahoe|Victim))"
    r"|.*\b(?:Conservancy|Council)$"
)
# Words that mark a statewide program or budget mechanics rather than a recipient.
NOT_A_NAME = re.compile(
    r"\b(?:Programs?|Initiative|Grants?|Fund|Act|Plans?|Positions?|Division|Section|Chapter|Article|Item|Schedule"
    r"|Budget|Account|System|Pilot|Task Force|Workgroup|Study|Statewide|Medi-Cal|CalWORKs|CalFresh|Title [IVX]+"
    r"|Corps|and other activities|Engaged California|Modernization|Voucher|Incentives?|Cal/OSHA|Proposition \d+"
    r"|County Law Libraries|Technical Assistance)\b",
    re.I,
)
# Statewide programs listed among the legislative priorities (mostly 2022 Sec. 19.58).
STATEWIDE = re.compile(
    r"\b(?:grant program|grants? programs?|programs?\b|grants\b|statewide|implementation of Chapter"
    r"|to protect communities|competitive|Dream for All|Voucher)",
    re.I,
)
NOT_A_PROJECT = re.compile(
    r"\b(?:postjudgment|judgment|settlement|claims? against the state|administrative costs?|for administration"
    r"|state operations|competitive(?:ly)? (?:grant|basis|process)|statewide|each county|counties that"
    r"|cities and counties|cities, counties|any city|eligible (?:cities|counties|entities|applicants)"
    r"|appropriated for Project \d|State Prison|Veterans.? Home|positions? (?:are|is) (?:provided|available)"
    r"|unexpended balance|reappropriated|for encumbrance or expenditure until|grants? program|grants in urban)\b",
    re.I,
)
_LEAD = (
    r"(?:(?:is|shall be)(?: made| hereby)?(?: available| provided| allocated| used| appropriated| awarded| expended)?"
    r"(?: and passed through)? )?(?:on a one-time basis )?"
    r"(?:for (?:a |one-time )?grants? |for (?:an )?allocation |as a grant )?"
)
# A name runs until "for/to/in/at ..." followed by a lowercase word (so
# "Alliance for Community Empowerment" stays whole) or punctuation.
_NAME = (
    r"(?:the )?(?P<name>[A-Z0-9][^,;:(]{2,120}?)"
    r"(?=(?: (?:for|to|in|at|that|which|with|on) (?![A-Z0-9]))|[,;:(]|\.(?:\s|$)|$)"
)
RECIPIENT = re.compile(r"^" + _LEAD + r"(?:to|for) " + _NAME)
PASS_THROUGH = re.compile(r"\b(?:allocation|grants?|pass(?:ed)?[- ]through|allocated|provided) to " + _NAME)


def recipient_of(text: str) -> str | None:
    """The body that receives the money, e.g. "City of Perris" or "Kiss the Ground".

    When the first body named is a state agency that passes the money on
    ("... to the Office of Public School Construction for allocation to the
    Santiago Education Foundation"), the final recipient is returned.
    """
    text = text.strip()
    m = RECIPIENT.match(text)
    name = m.group("name").strip() if m else None
    if name and STATE_BODY.match(name):
        later = PASS_THROUGH.search(text, m.end())
        name = later.group("name").strip() if later else name
    return name


def named(name: str | None) -> bool:
    """A specific, non-state recipient: two or more capitalized words, not a program."""
    if not name or STATE_BODY.match(name) or NOT_A_NAME.search(name):
        return False
    return len(re.findall(r"\b[A-Z0-9][\w&’'.\-]*", name)) >= 2


def is_project(ln: Line, place_found: bool = False) -> bool:
    """A named local project, not a budget rule or statewide program.

    ``place_found``: the place matcher found a California place in the line
    (used for the legislative-priority sections only).
    """
    priority = bool(PRIORITY_SECTION.match(ln.container.removeprefix("Sec. ")))
    if not priority and not ln.container.startswith("Item"):
        return False
    t = ln.text
    if NOT_A_PROJECT.search(t):
        return False
    # A place found elsewhere in the line counts only in the priority sections:
    # budget items mention cities in passing ("UC Riverside", "Southern California").
    if PLACE_WORDS.search(t) or (priority and place_found):
        return True
    if named(recipient_of(t)):
        return True
    # Legislative-priority lines are projects unless they describe a statewide program.
    return priority and not STATEWIDE.search(t)


def clean_text(ln: Line) -> str:
    """The bill's own words for the line, starting with the amount."""
    t = re.sub(r"\s+", " ", ln.text).strip()
    t = re.sub(r"^(?:is|shall be) (?:made )?(?:available|provided|allocated|used|appropriated|awarded)\s+", "", t)
    t = re.sub(r"\s*The (?:Director of the )?Department of Finance\b.*$", "", t)  # trailing admin boilerplate
    return f"${ln.amount:,} {t}".rstrip()


def collect(sessions: list[int] | None = None) -> list[Line]:
    """Money lines from every chaptered budget bill since FIRST_ACT's session.

    ``records`` keeps the ones that are projects."""
    sessions = sessions or list(range(FIRST_ACT, 2100, 2))
    bills: list[Bill] = []
    for s in sessions:
        got = budget_bills(s)
        if not got and s > FIRST_ACT:
            break  # no later sessions published yet
        bills.extend(got)
    return latest_lines(bills)


AGENCY_CONTEXT = re.compile(r"(?:allocated|administered) by the (.+?)(?: as follows)?[:.]?$")


def agency_of(ln: Line) -> str:
    """The state body that pays the money out."""
    m = AGENCY_CONTEXT.search(ln.context)
    if m:
        return m.group(1).strip()
    return ln.department


def bill_name(bill: Bill) -> str:
    return re.sub(r"^([A-Z]+)(\d+)$", r"\1 \2", bill.bill)


def records(lines: list[Line], gazetteer) -> list[dict]:
    from .project_places import districts_for

    out = []
    for ln in lines:
        places = gazetteer.find(ln.text)
        if not is_project(ln, bool(places)):
            continue
        level = None if not places else ("county" if places[0].kind == "county" else "place")
        districts = districts_for(places)
        out.append(
            {
                "id": f"s{ln.act}-{ln.container.split()[-1]}-{ln.seq}",
                "year": ln.act,
                "amount": ln.amount,
                "text": clean_text(ln),
                "recipient": recipient_of(ln.text),
                "agency": agency_of(ln) or None,
                "act": f"Budget Act of {ln.act}",
                "where": ln.container.replace("Sec.", "Section"),
                "bill": bill_name(ln.bill),
                "billDate": ln.bill.chaptered,
                "url": ln.bill.url,
                "places": [{"name": p.name, "kind": p.kind} for p in places],
                "level": level,
                "districts": {ch: districts.get(ch, []) for ch in ("sd", "ad")},
            }
        )
    out.sort(key=lambda r: (-r["year"], -r["amount"]))
    return out
