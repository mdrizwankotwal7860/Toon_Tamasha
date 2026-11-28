"""Static integrity tests verifying HTML, CSS, ES6 module imports, and DOM ID wiring."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def _extract_ids(html_text: str) -> set[str]:
    return set(re.findall(r'\bid="([^"]+)"', html_text))


def _extract_get_element_by_ids(js_text: str) -> set[str]:
    return set(re.findall(r'getElementById\(\s*["\']([^"\']+)["\']\s*\)', js_text))


def test_html_asset_links_exist():
    for html_path in FRONTEND.glob("*.html"):
        text = html_path.read_text(encoding="utf-8")
        refs = re.findall(r'(?:src|href)="(/(?:css|js|assets)/[^"]+)"', text)
        assert refs, f"No local asset references found in {html_path.name}"
        for ref in refs:
            target = FRONTEND / ref.lstrip("/")
            assert target.exists(), f"{html_path.name} references missing file: {ref}"


def test_js_relative_imports_resolve():
    js_dir = FRONTEND / "js"
    for js_path in js_dir.glob("*.js"):
        text = js_path.read_text(encoding="utf-8")
        imports = re.findall(r'from\s+["\'](\./[^"\']+)["\']', text)
        for imp in imports:
            target = (js_path.parent / imp).resolve()
            assert target.exists(), f"{js_path.name} imports missing module: {imp}"


def test_dom_ids_match_html_pages():
    page_scripts = {
        "index.html": ["home.js", "upload.js", "cartoon-preview.js", "app.js"],
        "dance.html": ["dance-controller.js", "export-controller.js", "app.js"],
        "sing.html": ["sing-controller.js", "export-controller.js", "app.js"],
        "punch.html": ["punch-controller.js", "export-controller.js", "app.js"],
        "cricket.html": ["cricket-controller.js", "scoreboard.js", "export-controller.js", "app.js"],
        "superhero.html": ["superhero-controller.js", "export-controller.js", "app.js"],
        "slap.html": ["slap-controller.js", "export-controller.js", "app.js"],
    }
    for html_name, scripts in page_scripts.items():
        html_ids = _extract_ids((FRONTEND / html_name).read_text(encoding="utf-8"))
        for script_name in scripts:
            js_text = (FRONTEND / "js" / script_name).read_text(encoding="utf-8")
            referenced_ids = _extract_get_element_by_ids(js_text)
            missing = referenced_ids - html_ids
            assert not missing, f"{script_name} references IDs missing in {html_name}: {sorted(missing)}"
