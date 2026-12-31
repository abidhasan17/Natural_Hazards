"""Where things are. Downloads and renders go to raw/fjord, which is not in git."""

from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
WORK = ROOT / "raw" / "fjord"  # downloads, maps, tree models, renders
OUT = ROOT / "assets" / "fjord"  # what the page loads (in git)
RENDERS = WORK / "renders"
RENDERS.mkdir(parents=True, exist_ok=True)
