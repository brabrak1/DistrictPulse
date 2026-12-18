from pathlib import Path

from districtpulse.leginfo import Bill, caml_lines, parse_versions
from districtpulse.project_places import Gazetteer, Place, districts_for
from districtpulse.projects_state import (
    clean_text,
    extract,
    is_project,
    latest_lines,
    leaves,
    recipient_of,
)


def bill(tmp_path: Path, name: str, date: str, body: str) -> Bill:
    p = tmp_path / f"{name}.xml"
    p.write_text(f"<caml:MeasureDoc>{body}</caml:MeasureDoc>", encoding="utf-8")
    return Bill(2025, name, date, "Budget Act of 2026.", p)


MAIN = """
<p>SECTION 1.00. This act shall be known and may be cited as the “Budget Act of 2026.”</p>
<p>3790-101-0001—For local assistance, Department of Parks and Recreation</p>
<p>Provisions:</p>
<p>1. The funds appropriated in Schedule (1) shall be available for the following:</p>
<p>(a)</p><p>$3,000,000 to the City of Perris for renovations at Patriot Park.</p>
<p>(b) $1,000,000 to the City of Pico Rivera for the baseball facilities at Pico Park.</p>
<p>(a) $500,000 for the Weingart East Los Angeles YMCA Center revitalization.</p>
<p>0250-101-0932—For local assistance, Judicial Branch</p>
<p>(c) $39,200,000 shall be available for payment of the postjudgment award in Smith v. State.</p>
"""

JUNIOR = """
<p>SEC. 4.</p>
<p>Item 3790-101-0001 of Section 2.00 of the Budget Act of 2026 is amended to read:</p>
<p>3790-101-0001—For local assistance, Department of Parks and Recreation</p>
<p>(a) $3,500,000 to the City of Perris for renovations at Patriot Park.</p>
<p>SEC. 5.</p>
<p>Section 19.56 is added to the Budget Act of 2026, to read:</p>
<p>(b)PARKS AND OPEN SPACE</p>
<p>(1)To be allocated by the Department of Parks and Recreation as follows:</p>
<p>(A)$15,000,000 to the City of Anaheim for the repair and expansion of Boysen Park.</p>
<p>(B)$2,000,000 to the Lemoore Volunteer Fire Department for equipment.</p>
"""


def test_caml_lines_joins_lonely_labels():
    lines = caml_lines("<p>(a)</p><p>$3,000,000 to the City of Perris.</p><p>Next</p>")
    assert lines == ["(a) $3,000,000 to the City of Perris.", "Next"]


def test_parse_versions_reads_backticked_rows():
    row = "\t".join(
        ["`20250AB113CHP`", "`202520260AB113`", "96", "2026-09-18 00:00:00", "`Chaptered`", "NULL",
         "`Budget Act of 2026.`", "`Majority`", "NULL", "NULL", "NULL", "NULL", "NULL", "NULL",
         "BILL_VERSION_TBL_6705.lob", "`Y`"]
    )
    (v,) = parse_versions(row)
    assert v["status"] == "Chaptered" and v["title"] == "Budget Act of 2026." and v["date"] == "2026-09-18"
    assert v["lob"] == "BILL_VERSION_TBL_6705.lob" and v["bill_id"] == "202520260AB113"


def test_extract_main_act_keeps_repeated_labels_apart(tmp_path):
    b = bill(tmp_path, "AB109", "2026-06-27", MAIN)
    lines, touched, _ = extract(b, caml_lines(b.path.read_text()))
    parks = [l for l in lines if l.container == "Item 3790-101-0001"]
    assert [(l.label, l.amount, l.seq) for l in parks] == [("a", 3_000_000, 1), ("b", 1_000_000, 2), ("a", 500_000, 3)]
    assert parks[0].department == "Department of Parks and Recreation"
    assert (2026, "Item 0250-101-0932") in touched


def test_later_bill_replaces_the_whole_item(tmp_path):
    main = bill(tmp_path, "AB109", "2026-06-27", MAIN)
    junior = bill(tmp_path, "AB113", "2026-09-18", JUNIOR)
    lines = latest_lines([junior, main])  # order of the list doesn't matter
    parks = [l for l in lines if l.container == "Item 3790-101-0001"]
    assert [(l.amount, l.bill.bill) for l in parks] == [(3_500_000, "AB113")]
    sec = [l for l in lines if l.container == "Sec. 19.56"]
    assert [l.label for l in sec] == ["A", "B"]
    assert sec[0].context.startswith("(1)To be allocated by the Department of Parks and Recreation")


def test_projects_vs_budget_rules(tmp_path):
    main = bill(tmp_path, "AB109", "2026-06-27", MAIN)
    junior = bill(tmp_path, "AB113", "2026-09-18", JUNIOR)
    kept = [l for l in latest_lines([main, junior]) if is_project(l)]
    texts = [l.text for l in kept]
    assert any("Boysen Park" in t for t in texts)  # priority section: always a project
    assert any("Lemoore Volunteer Fire Department" in t for t in texts)
    assert not any("postjudgment" in t for t in texts)


def test_leaves_drop_list_headings(tmp_path):
    b = bill(tmp_path, "AB179", "2022-09-06", """
<p>Section 19.56 is added to the Budget Act of 2022, to read:</p>
<p>(1) $5,000,000 is for the following projects:</p>
<p>(A) $3,000,000 to the City of Fresno.</p>
<p>(B) $2,000,000 to the City of Clovis.</p>
<p>(2) $1,000,000 to the City of Selma.</p>
""")
    lines, _, _ = extract(b, caml_lines(b.path.read_text()))
    assert [l.amount for l in leaves(lines)] == [3_000_000, 2_000_000, 1_000_000]


def test_recipient_of():
    assert recipient_of("to the City of Perris for renovations at Patriot Park.") == "City of Perris"
    assert recipient_of("is available to Kiss the Ground to promote regenerative agriculture.") == "Kiss the Ground"
    assert recipient_of("shall be allocated and passed through to the Alliance for Community Empowerment.") == (
        "Alliance for Community Empowerment"
    )
    assert recipient_of(
        "shall be available on a one-time basis to the Office of Public School Construction for allocation to "
        "the Santiago Education Foundation for upgrades."
    ) == "Santiago Education Foundation"


def test_clean_text_drops_boilerplate():
    from districtpulse.projects_state import Line

    ln = Line(2026, "Item 9210-103-0001", "11", 50_000,
              "shall be available to the City of San Bernardino for the Pioneer Cemetery. The Department of "
              "Finance shall allocate these funds.", "", "", None, 1, "prov")
    assert clean_text(ln) == "$50,000 to the City of San Bernardino for the Pioneer Cemetery."


def gaz() -> Gazetteer:
    def d(*ids):
        return {"sd": [[i, 1.0] for i in ids if i.startswith("sd")], "ad": [[i, 1.0] for i in ids if i.startswith("ad")]}

    places = {
        "perris": [{"name": "Perris", "kind": "city", "districts": d("sd-31", "ad-58")}],
        "losangeles": [{"name": "Los Angeles", "kind": "city", "districts": {"ad": [["ad-52", 0.1], ["ad-54", 0.1]]}}],
        "eastlosangeles": [{"name": "East Los Angeles", "kind": "CDP", "districts": d("ad-56")}],
        "sanfrancisco": [{"name": "San Francisco", "kind": "city", "districts": d("ad-17", "ad-19")}],
        "sacramento": [{"name": "Sacramento", "kind": "city", "districts": d("ad-7")}],
        "bell": [{"name": "Bell", "kind": "city", "districts": d("ad-64")}],
        "lincoln": [{"name": "Lincoln", "kind": "city", "districts": d("ad-5")}],
        "guerneville": [{"name": "Guerneville", "kind": "CDP", "districts": d("ad-2")}],
    }
    counties = {
        "losangeles": Place("Los Angeles County", "county", {"ad": [["ad-52", 0.04]]}),
        "sonoma": Place("Sonoma County", "county", {"ad": [["ad-12", 0.5]]}),
    }
    return Gazetteer(places, counties)


def test_places_city_beats_county():
    g = gaz()
    assert [p.name for p in g.find("to the City of Perris for renovations at Patriot Park.")] == ["Perris"]
    assert [p.name for p in g.find("to the County of Los Angeles in the City of Bell")] == ["Bell"]
    assert [p.name for p in g.find("to the county of Sonoma for a bikeway.")] == ["Sonoma County"]
    assert [p.name for p in g.find("is available to Mono County and Sonoma County.")] == ["Sonoma County"]
    assert [p.name for p in g.find("for a grant to the City and County of San Francisco for the center.")] == [
        "San Francisco"
    ]


def test_places_fallback_names():
    g = gaz()
    assert [p.name for p in g.find("to Visit Sacramento for creative economy opportunities.")] == ["Sacramento"]
    # Longest name wins: East Los Angeles, not Los Angeles.
    assert [p.name for p in g.find("for the Weingart East Los Angeles YMCA Center.")] == ["East Los Angeles"]
    # Ambiguous names only count after "City of".
    assert g.find("for the Lincoln Heights Senior Center.") == []
    assert g.find("for a grant to the California Museum.") == []
    # A city name followed by a landform is a region.
    assert g.find("for San Francisco Bay Trail gap closure") == []
    # One-word CDPs count only with the state after them.
    assert g.find("for the Guerneville library") == []
    assert [p.name for p in g.find("West County Health Centers, Inc., Guerneville, CA for facilities")] == ["Guerneville"]


def test_districts_for_merges_places():
    g = gaz()
    got = districts_for(g.find("to the City of Los Angeles and the City of Bell"))
    assert got["ad"] == [["ad-64", 1.0], ["ad-52", 0.1], ["ad-54", 0.1]]


def hood_gaz() -> Gazetteer:
    g = gaz()
    hoods = {
        "Los Angeles": {
            "hoods": {
                "Boyle Heights": {"districts": {"ad": [["ad-54", 1.0]]}},
                "San Pedro": {"districts": {"ad": [["ad-70", 1.0]]}},
                "Chinatown": {"districts": {"ad": [["ad-54", 1.0]]}},
            },
            "names": {
                "boyleheights": {"name": "Boyle Heights", "parts": ["Boyle Heights"]},
                "sanpedro": {"name": "San Pedro", "parts": ["San Pedro"]},
                "chinatown": {"name": "Chinatown", "parts": ["Chinatown"]},
            },
        },
        "San Francisco": {
            "hoods": {"Chinatown": {"districts": {"ad": [["ad-17", 1.0]]}}},
            "names": {"chinatown": {"name": "Chinatown", "parts": ["Chinatown"]}},
        },
    }
    return Gazetteer(
        {k: [{"name": v[0].name, "kind": v[0].kind, "districts": v[0].districts}] for k, v in
         {k: [p] for k, p in g.places.items()}.items()},
        g.counties,
        hoods,
    )


def test_neighborhood_beats_its_city():
    g = hood_gaz()
    got = g.find("to the Port of Los Angeles for the Community Aquatic Center in San Pedro.")
    assert [p.name for p in got] == ["San Pedro, Los Angeles"]
    assert districts_for(got)["ad"] == [["ad-70", 1.0]]
    # Chinatown is in both cities: fine when the city is named...
    assert [p.name for p in g.find("to the City of Los Angeles for Chinatown lighting.")] == ["Chinatown, Los Angeles"]
    # ...but not on its own.
    assert g.find("for the Chinatown Community Center.") == []
    # A multi-word neighborhood places a project even without the city.
    assert [p.name for p in g.find("for Boyle Heights emergency response.")] == ["Boyle Heights, Los Angeles"]


def test_department_of_item_headers():
    from districtpulse.projects_state import department_of

    assert department_of("For local assistance, Department of Parks and Recreation") == (
        "Department of Parks and Recreation"
    )
    assert department_of("For support of Department of Housing and Community Development, Program 10") == (
        "Department of Housing and Community Development"
    )
    assert department_of("For transfer by the Controller to the Trial Court Trust Fund") == ""
