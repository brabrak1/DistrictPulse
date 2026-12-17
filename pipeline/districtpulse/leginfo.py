"""Chaptered California budget bills from the Legislature's bulk downloads.

The leginfo.legislature.ca.gov bill pages sit behind a browser check, so the
pipeline reads the Legislative Counsel's official bulk files instead:
https://downloads.leginfo.legislature.ca.gov/pubinfo_{session}.zip (one per
two-year session, about 1 GB). The server accepts HTTP range requests, so only
the bill-version table and the bills we need are read out of each zip.

Each bill's text is the same CAML XML that leginfo displays.
"""

from __future__ import annotations

import html
import io
import re
import zipfile
from dataclasses import dataclass
from pathlib import Path

import requests

from .download import USER_AGENT
from .paths import RAW

PUBINFO = "https://downloads.leginfo.legislature.ca.gov/pubinfo_{session}.zip"
BILL_URL = "https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id={session}{session_end}0{bill}"
CACHE = RAW / "leginfo"


class _RangeFile(io.RawIOBase):
    """A read-only, seekable view of a remote file, fetched in ranges."""

    def __init__(self, url: str):
        self.url, self.pos = url, 0
        r = requests.head(url, timeout=60, headers={"User-Agent": USER_AGENT})
        r.raise_for_status()
        self.size = int(r.headers["Content-Length"])

    def seekable(self) -> bool:
        return True

    def readable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.pos

    def seek(self, off: int, whence: int = 0) -> int:
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def readinto(self, b) -> int:
        if self.pos >= self.size:
            return 0
        end = min(self.pos + len(b), self.size) - 1
        r = requests.get(
            self.url, timeout=120, headers={"User-Agent": USER_AGENT, "Range": f"bytes={self.pos}-{end}"}
        )
        r.raise_for_status()
        data = r.content
        b[: len(data)] = data
        self.pos += len(data)
        return len(data)


@dataclass(frozen=True)
class Bill:
    session: int  # first year of the two-year session, e.g. 2025
    bill: str  # e.g. "AB113"
    chaptered: str  # date the bill was chaptered, YYYY-MM-DD
    title: str
    path: Path  # cached XML

    @property
    def url(self) -> str:
        return BILL_URL.format(session=self.session, session_end=self.session + 1, bill=self.bill)


def _field(v: str) -> str | None:
    v = v.strip()
    return None if v == "NULL" else v.strip("`")


def parse_versions(text: str) -> list[dict]:
    """Rows of BILL_VERSION_TBL.dat (tab-separated, values in backticks)."""
    rows = []
    for line in text.splitlines():
        f = line.split("\t")
        if len(f) < 15:
            continue
        rows.append(
            {
                "version_id": _field(f[0]),
                "bill_id": _field(f[1]),
                "date": (_field(f[3]) or "")[:10],
                "status": _field(f[4]),
                "title": _field(f[6]) or "",
                "lob": _field(f[14]),
            }
        )
    return rows


BUDGET_TITLE = re.compile(r"^Budget Act of (\d{4})\b")


def budget_bills(session: int, *, refresh: bool = False) -> list[Bill]:
    """Every chaptered bill in a session whose title starts "Budget Act of".

    Returns [] if the session's file doesn't exist yet.
    """
    folder = CACHE / str(session)
    index = folder / "budget_bills.tsv"
    if index.exists() and not refresh:
        bills = []
        for line in index.read_text().splitlines():
            bill, date, title = line.split("\t")
            bills.append(Bill(session, bill, date, title, folder / f"{bill}.xml"))
        return bills
    url = PUBINFO.format(session=session)
    if requests.head(url, timeout=60, headers={"User-Agent": USER_AGENT}).status_code == 404:
        return []
    z = zipfile.ZipFile(io.BufferedReader(_RangeFile(url), buffer_size=1 << 20))
    names = {Path(n).name: n for n in z.namelist()}
    versions = parse_versions(z.read(names["BILL_VERSION_TBL.dat"]).decode("utf-8", "replace"))
    folder.mkdir(parents=True, exist_ok=True)
    bills = []
    prefix = f"{session}{session + 1}0"
    for v in versions:
        if v["status"] != "Chaptered" or not BUDGET_TITLE.match(v["title"]) or not v["lob"]:
            continue
        bill = v["bill_id"].removeprefix(prefix)
        path = folder / f"{bill}.xml"
        path.write_bytes(z.read(names[v["lob"]]))
        bills.append(Bill(session, bill, v["date"], v["title"], path))
    bills.sort(key=lambda b: (b.chaptered, b.bill))
    index.write_text("".join(f"{b.bill}\t{b.chaptered}\t{b.title}\n" for b in bills))
    return bills


def caml_lines(xml: str) -> list[str]:
    """Bill XML -> one line per paragraph or table row, markup removed."""
    s = re.sub(r"<caml:Description.*?</caml:Description>", "", xml, flags=re.S)
    s = re.sub(r"<caml:DigestText.*?</caml:DigestText>", "", s, flags=re.S)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"</(p|tr|caml:Num|caml:ActionLine|caml:Fragment|h[1-6]|li|div)>", "\n", s)
    s = re.sub(r"<(p|tr|caml:BillSection|caml:Num)\b[^>]*>", "\n", s)
    s = s.replace("</td>", " ")
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s).replace(" ", " ").replace(" ", " ").replace(" ", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\( ?([a-z]{1,3}) ?\)", r"(\1)", s)
    out: list[str] = []
    pending = ""
    for line in (l.strip() for l in s.split("\n")):
        if not line:
            continue
        # A label alone on its line, like "(a)" or "1.", belongs to the next line.
        if re.fullmatch(r"\([0-9A-Za-z]{1,4}\)|\d+(\.\d+)?\.", line):
            pending += line + " "
            continue
        out.append(pending + line)
        pending = ""
    return out
