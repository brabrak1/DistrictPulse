"""Find the California places a project's wording names, and their districts.

Budget bills rarely give addresses. They name a recipient ("City of Perris",
"County of Sonoma", "Salinas Regional Sports Authority"), sometimes a place
("in the City of Dixon"). We look for, in order:

1. "City and County of San Francisco", "City of X", "Town of X"
2. "County of X", "X County"
3. any California city or town name in the text (e.g. "Visit Sacramento"),
   skipping names that are also common words or Los Angeles neighborhoods

A project is then listed in every district that holds part of that place,
with the share of the place's residents who live in the district.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass

import geopandas as gpd

from .boundaries import CHAMBERS
from .crosswalk import load_weights
from .download import fetch
from .lookup import MIN_SHARE, PLACES_OUT, normalize

COUNTIES_SHAPES = "https://www2.census.gov/geo/tiger/TIGER2026/COUNTY/tl_2026_us_county.zip"

# City names that are also ordinary words, or that name a neighborhood of a
# bigger city more often than the city itself. Only matched after "City of".
AMBIGUOUS = {
    normalize(n)
    for n in (
        "Industry", "Commerce", "Orange", "Paradise", "Needles", "Bell", "Lincoln", "Jackson", "Taft", "Colfax",
        "Avalon", "Ross", "Fairfax", "Brentwood", "Westwood", "Atwater", "Del Rey", "Cypress", "Eureka", "Victor",
        "Biggs", "Corning", "Galt", "Live Oak", "Sand City", "Trinidad", "Williams", "Willows", "Winters",
        "Woodland", "Union City", "Plymouth", "Ione", "Portola", "Etna", "Blythe", "Patterson", "Riverbank",
        "Marina", "Seaside", "San Joaquin", "Coronado", "Hughson", "Artesia", "Hollister",
        # Cities named like their county, a valley or a university campus.
        "Sonoma", "Napa", "Merced", "Madera", "Tulare", "Shasta", "Nevada City", "Colusa", "Yuba City",
        "Sutter Creek", "Mendocino", "Trinity", "Tehama", "Amador", "Calaveras", "Mariposa", "Imperial",
        "Kings", "Monterey", "Ventura", "Lakeport", "Santa Barbara", "Northridge", "Dominguez Hills",
    )
}


# A city name followed by one of these names a region or landmark, not the city.
FEATURE_WORDS = {
    "valley", "river", "basin", "bay", "mountains", "mountain", "gardens", "delta", "harbor",
    "watershed", "creek", "estuary", "slough", "lagoon", "wash", "foothills",
}


@dataclass(frozen=True)
class Place:
    name: str
    kind: str  # city | town | CDP | county
    districts: dict  # chamber -> [[district id, share], ...]


def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’\-]*", text)


# Neighborhood names distinctive enough to place a project even when the bill
# doesn't name the city (multi-word names count too, unless listed in AMBIGUOUS_HOODS).
DISTINCT_HOODS = {
    normalize(n)
    for n in (
        "Pacoima", "Sylmar", "Tujunga", "Watts", "Wilmington", "Koreatown", "Reseda", "Tarzana", "Encino",
        "Venice", "Chatsworth", "Sunland", "Arleta", "Winnetka", "Hollywood", "Crenshaw", "Tenderloin", "Bayview",
        "Excelsior", "Japantown", "SoMa", "Westlake", "Northridge", "Westchester",
    )
}
AMBIGUOUS_HOODS = {normalize(n) for n in ("Chinatown", "North Beach", "Lincoln Heights", "Mission Hills",
                                          "Del Rey", "Hancock Park", "Glen Park", "Twin Peaks", "Sun Valley",
                                          "Pacific Heights", "Nob Hill", "Russian Hill", "Bel Air", "Elysian Park",
                                          "Exposition Park", "Golden Gate Park", "McLaren Park", "Studio City",
                                          "Century City", "Park La Brea", "University Park", "Harbor City")}
HOOD_CITIES = ("Los Angeles", "San Francisco")


class Gazetteer:
    def __init__(self, places: dict, counties: dict, neighborhoods: dict | None = None):
        # normalized name -> Place (cities and towns preferred over CDPs of the same name)
        self.places: dict[str, Place] = {}
        for key, options in places.items():
            best = sorted(options, key=lambda o: o["kind"] not in ("city", "town"))[0]
            self.places[key] = Place(best["name"], best["kind"], best["districts"])
        # Census names Ventura "San Buenaventura (Ventura)"; the city's own name is the first part.
        if "sanbuenaventuraventura" in self.places:
            self.places.setdefault("sanbuenaventura", self.places["sanbuenaventuraventura"])
        self.counties: dict[str, Place] = counties
        # city -> normalized name -> [Place, ...] (an alias can cover several neighborhoods)
        self.hoods: dict[str, dict[str, list[Place]]] = {}
        for city, t in (neighborhoods or {}).items():
            self.hoods[city] = {
                key: [Place(f"{part}, {city}", "neighborhood", t["hoods"][part]["districts"]) for part in v["parts"]]
                for key, v in t["names"].items()
            }

    @classmethod
    def load(cls) -> "Gazetteer":
        places = json.loads(PLACES_OUT.read_text())["places"]
        names = gpd.read_file(fetch(COUNTIES_SHAPES, "tl_2026_us_county.zip"), ignore_geometry=True)
        names = names[names["STATEFP"] == "06"]
        by_fips = {}
        for ch in CHAMBERS:
            w = load_weights("county", ch.key)
            w = w[w["weight"] >= MIN_SHARE].sort_values("weight", ascending=False)
            for src, g in w.groupby("source"):
                by_fips.setdefault(src, {})[ch.key] = [[t, round(x, 3)] for t, x in zip(g["target"], g["weight"])]
        counties = {
            normalize(r.NAME): Place(f"{r.NAME} County", "county", by_fips.get(r.GEOID, {}))
            for r in names.itertuples()
        }
        from .neighborhoods import load as load_neighborhoods

        return cls(places, counties, load_neighborhoods())

    def _longest_prefix(self, words: list[str], table: dict[str, Place]) -> Place | None:
        for n in range(min(5, len(words)), 0, -1):
            key = normalize(" ".join(words[:n]))
            if key in table:
                return table[key]
        return None

    def _longest_suffix(self, words: list[str], table: dict[str, Place]) -> Place | None:
        for n in range(min(4, len(words)), 0, -1):
            key = normalize(" ".join(words[-n:]))
            if key in table:
                return table[key]
        return None

    def neighborhoods_in(self, text: str, city: str | None) -> list[Place]:
        """Neighborhoods of ``city`` the text names; with no city, only distinctive names."""
        cities = [city] if city else list(self.hoods)
        words = _words(text)
        found: list[Place] = []
        i = 0
        while i < len(words):
            step = 1
            for n in range(min(4, len(words) - i), 0, -1):
                chunk = words[i : i + n]
                if not chunk[0][:1].isupper():
                    break
                key = normalize(" ".join(chunk))
                hits = [(c, self.hoods.get(c, {}).get(key)) for c in cities]
                hits = [(c, h) for c, h in hits if h]
                if not hits:
                    continue
                if city is None and (len(hits) > 1 or key in AMBIGUOUS_HOODS or (n == 1 and key not in DISTINCT_HOODS)):
                    continue
                for p in hits[0][1]:
                    if p not in found:
                        found.append(p)
                step = n
                break
            i += step
        return found

    def find(self, text: str) -> list[Place]:
        """Places the text names, most specific first; [] if none."""
        found = self._find_places(text)
        # In Los Angeles and San Francisco, a named neighborhood beats the whole city.
        for p in list(found):
            if p.kind in ("city", "town") and p.name in HOOD_CITIES:
                hoods = self.neighborhoods_in(text, p.name)
                if hoods:
                    i = found.index(p)
                    found[i : i + 1] = hoods
        if not found:
            found = self.neighborhoods_in(text, None)
        return found[:4]

    def _find_places(self, text: str) -> list[Place]:
        text = text.replace("’s ", " ").replace("'s ", " ")
        found: list[Place] = []

        def add(p: Place | None) -> None:
            if p and p not in found:
                found.append(p)

        if re.search(r"City and County of San Francisco", text):
            add(self.places.get("sanfrancisco"))
        for m in re.finditer(r"\b(?:City|Town|city|town) of ((?:[A-Z][\w.'’\-]*\s?){1,5})", text):
            add(self._longest_prefix(_words(m.group(1)), self.places))
        cities = list(found)
        for m in re.finditer(r"\b(?:County|county) of ((?:[A-Z][\w.'’\-]*\s?){1,4})", text):
            add(self._longest_prefix(_words(m.group(1)), self.counties))
        for m in re.finditer(r"((?:[A-Z][\w.'’\-]*\s){1,4})County\b", text):
            add(self._longest_suffix(_words(m.group(1)), self.counties))
        # "Guerneville, CA": a place name followed by the state is a place, even a one-word CDP.
        for m in re.finditer(r"((?:[A-Z][\w.'’\-]*\s?){1,4}),\s*(?:CA|California)\b", text):
            p = self._longest_suffix(_words(m.group(1)), self.places)
            if p and p not in found:
                found.append(p)
                cities.append(p)
        if found:
            # A named city is more specific than its county.
            return cities or found
        # Fallback: a city or town name anywhere in the text, longest first.
        words = _words(text)
        i = 0
        while i < len(words):
            step = 1
            if not words[i][:1].isupper():
                i += 1
                continue
            for n in range(min(5, len(words) - i), 0, -1):
                chunk = words[i : i + n]
                if not all(c[:1].isupper() or c.lower() in ("de", "del", "la", "las", "los", "el") for c in chunk):
                    continue
                key = normalize(" ".join(chunk))
                p = self.places.get(key)
                if not p or key in AMBIGUOUS or len(key) < 5:
                    continue
                if p.kind == "CDP" and n == 1:
                    continue  # one-word CDP names are too often something else
                if i + n < len(words) and words[i + n].lower() in FEATURE_WORDS:
                    continue  # "San Fernando Valley", "Los Angeles River": a region, not the city
                add(p)
                step = n  # don't match "Los Angeles" again inside "East Los Angeles"
                break
            i += step
        return found[:3]


def districts_for(places: list[Place]) -> dict:
    """chamber -> [[district id, share of the place in it], ...] over all places named."""
    out: dict[str, dict[str, float]] = {}
    for p in places:
        for ch, rows in p.districts.items():
            for d, share in rows:
                cur = out.setdefault(ch, {})
                cur[d] = max(cur.get(d, 0), share)
    return {ch: sorted(([d, s] for d, s in v.items()), key=lambda r: -r[1]) for ch, v in out.items()}
