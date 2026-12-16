"""Shared filesystem locations for the pipeline."""

from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CONFIG = REPO / "config"
RAW = REPO / "data" / "raw"          # downloaded source files (git-ignored)
BUILD = REPO / "data" / "build"      # intermediate outputs (git-ignored)
WEB_DATA = REPO / "web" / "public" / "data"  # files served by the site
