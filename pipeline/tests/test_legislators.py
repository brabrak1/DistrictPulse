from datetime import date

from districtpulse import legislators as L

SENATE_HTML = """
<div class="page-members__member" data-district="26" data-party="Democrat">
  <div class="member__portrait"><img data-src="/sites/default/files/sd26.jpg"></div>
  <h3 class="member__name">Sara Hernandez</h3>
  <a class="member__link" title="Homepage of Senator Hernandez" href="https://sd26.senate.ca.gov/">Website</a>
  <div class="member__office --capitol"><p class="member__address">1021 O Street, Suite 7530, Sacramento, CA 95814; (916) 651-4026</p></div>
  <div class="member__office --district"><p class="member__address">1808 West Sunset Boulevard, Los Angeles, CA 90026; (213) 483-9300</p></div>
</div>
"""

ROSTER_HTML = """
<ul>
  <li class="members-list__member" data-name="Caloza, Jessica M." data-party="Democrat" data-district="52"></li>
  <li class="members-list__member" data-name="Vacant" data-party="Vacant" data-district="32"></li>
</ul>
"""


def test_first_last():
    assert L.first_last("Caloza, Jessica M.") == "Jessica M. Caloza"
    assert L.first_last("Sara Hernandez") == "Sara Hernandez"


def test_split_office():
    o = L.split_office("1021 O Street, Suite 7530, Sacramento, CA 95814; (916) 651-4026")
    assert o == {"address": "1021 O Street, Suite 7530, Sacramento, CA 95814", "phone": "(916) 651-4026"}


def test_parse_senate():
    m = L.parse_senate(SENATE_HTML)["sd-26"]
    assert m["name"] == "Sara Hernandez"
    assert m["party"] == "Democrat"
    assert m["photo"] == "https://www.senate.ca.gov/sites/default/files/sd26.jpg"
    assert m["website"] == "https://sd26.senate.ca.gov/"
    assert [o["kind"] for o in m["offices"]] == ["capitol", "district"]
    assert m["offices"][1]["phone"] == "(213) 483-9300"


def test_parse_assembly_roster_marks_vacancies():
    r = L.parse_assembly_roster(ROSTER_HTML)
    assert r["ad-52"]["name"] == "Jessica M. Caloza"
    assert r["ad-32"]["vacant"] is True
    assert r["ad-32"]["name"] is None


def test_member_elect_status_before_and_after_swearing_in():
    m = {"status": "elect", "takesOffice": "2027-01-03", "currentlyRepresents": "CA-41"}
    L.settle_status(m, date(2026, 12, 16))
    assert m["status"] == "elect"
    assert m["statusText"] == "Elected November 2026. Takes office Jan. 3, 2027."
    L.settle_status(m, date(2027, 1, 3))
    assert m["status"] == "serving"
    assert m["statusText"] is None
    assert "currentlyRepresents" not in m


def test_serving_members_have_no_status_text():
    m = {"status": "serving"}
    L.settle_status(m, date(2026, 12, 16))
    assert m == {"status": "serving", "statusText": None}
