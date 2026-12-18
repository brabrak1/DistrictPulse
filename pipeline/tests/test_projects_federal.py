from districtpulse.projects_federal import (
    Term,
    best_request,
    clean,
    fold,
    header_map,
    members_named,
    orient,
    split_address,
)


def term(last, district, start="2023-01-03", end="2025-01-03", first="", bioguide=None):
    return Term(bioguide or last.upper(), last, first, f"{first} {last}".strip(), district, start, end)


def test_fold_repairs_pdf_accents():
    assert fold("Barraga´n") == "barragan"
    assert fold("Sánchez") == "sanchez"


def test_clean_joins_broken_words():
    assert clean("Commu-\nnity  Center\n") == "Community Center"
    assert clean("Emer- gency Operations") == "Emergency Operations"


def test_header_map_two_row_requestors():
    m = [
        ["Agency", "Project", "Amount", "Requestor(s)", None, "Origination"],
        [None, None, None, "House", "Senate", None],
        ["FEMA", "Pump Station", "1,145,144", "Lieu", "", "H"],
    ]
    cols, n = header_map(m)
    assert n == 2
    assert cols[3] == "house" and cols[4] == "senate" and cols[2] == "amount"


def test_header_map_energy_additional_amount():
    m = [["Agency", "Project", "Budget Request", "Additional Amount", "Total Amount", "Requestor(s)", "Origination"]]
    cols, _ = header_map(m)
    assert cols[3] == "amount_additional" and cols[4] == "amount_total" and cols[2] == "amount_budget"


def test_orient_transposes_rotated_tables():
    m = [["Agency", "DOE"], ["Account", "Energy"], ["Project", "Microgrid"], ["Amount", "100"], ["Origination", "H"]]
    out, header = orient(m)
    assert header and out[0][:2] == ["Agency", "Account"]


def test_members_named_by_date_and_state():
    terms = [
        term("Lee", "CA-12", first="Barbara"),
        term("Kim", "CA-40", first="Young"),
        term("Lieu", "CA-36", start="2025-01-03", end="2027-01-03"),
    ]
    assert [t.district for t in members_named("Lee (NV)", terms, "2024-03-09")] == []
    assert [t.district for t in members_named("Kim (CA), Lee", terms, "2024-03-09")] == ["CA-12", "CA-40"]
    # Not yet serving on the enactment date.
    assert members_named("Lieu", terms, "2024-03-09") == []


def test_members_named_shared_last_name_uses_first_name():
    terms = [
        term("Garcia", "CA-27", first="Mike", bioguide="A"),
        term("Garcia", "CA-42", first="Robert", bioguide="B"),
    ]
    assert [t.bioguide for t in members_named("Robert Garcia", terms, "2024-03-09")] == ["B"]
    assert len(members_named("Garcia", terms, "2024-03-09")) == 2


def test_split_address():
    assert split_address("500 W. Temple St., Suite 750, Los Angeles, CA 90012") == ("500 W. Temple St.", "Los Angeles", "90012")
    assert split_address("1 Civic Plaza, Irvine, California, 92606") == ("1 Civic Plaza", "Irvine", "92606")
    assert split_address("Countywide") is None


def test_best_request_matches_words_and_amount():
    pool = [
        {"recipient": "City of Rialto", "project": "Body-Worn Camera Upgrade", "amount": 700000, "address": "a"},
        {"recipient": "City of Redlands", "project": "Emergency Operations Center Improvement", "amount": 850000, "address": "b"},
    ]
    assert best_request(pool, "City of Redlands", "Redlands EOC Emergency Operations Improvement", 850000)["address"] == "b"
    assert best_request(pool, "Some Nonprofit", "Food Bank Expansion", 1) is None
