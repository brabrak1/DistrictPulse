"""Cached downloads of source files."""

from __future__ import annotations

import shutil
from pathlib import Path

import requests

from .paths import RAW

USER_AGENT = "DistrictPulse-pipeline/0.1"


def fetch(url: str, dest_name: str | None = None, *, refresh: bool = False) -> Path:
    """Download ``url`` into data/raw and return the local path.

    Files are cached: an existing file is reused unless ``refresh`` is set.
    """
    RAW.mkdir(parents=True, exist_ok=True)
    dest = RAW / (dest_name or url.rsplit("/", 1)[-1])
    if dest.exists() and not refresh:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with requests.get(url, stream=True, timeout=120, headers={"User-Agent": USER_AGENT}) as r:
        r.raise_for_status()
        r.raw.decode_content = True  # undo gzip transfer encoding
        with open(tmp, "wb") as f:
            shutil.copyfileobj(r.raw, f, length=1 << 20)
    tmp.replace(dest)
    return dest
