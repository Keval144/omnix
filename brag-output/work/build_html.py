#!/usr/bin/env python3
"""Assemble brag-output/omnix-brag.html from work/src/* with embedded fonts, logo and icons."""
import base64
import pathlib

WORK = pathlib.Path(__file__).resolve().parent
ROOT = WORK.parent.parent
SRC = WORK / "src"


def b64(path: pathlib.Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


def main() -> None:
    html = (SRC / "index.html").read_text()
    css = (SRC / "style.css").read_text()
    js = (SRC / "app-core.js").read_text() + "\n" + (SRC / "app-seek.js").read_text()

    icons = (WORK / "assets" / "icons.json").read_text()
    html = (
        html.replace("%%STYLE%%", css)
        .replace("%%SCRIPT%%", js)
        .replace("%%MANROPE%%", b64(WORK / "fonts" / "manrope-latin.woff2"))
        .replace("%%JETBRAINS%%", b64(WORK / "fonts" / "jetbrains-mono-latin.woff2"))
        .replace("%%LOGO%%", b64(ROOT / "frontend" / "public" / "logo.png"))
        .replace("%%ICONS%%", icons)
    )
    out = ROOT / "brag-output" / "omnix-brag.html"
    out.write_text(html)
    print(f"wrote {out} ({len(html):,} bytes)")


if __name__ == "__main__":
    main()
