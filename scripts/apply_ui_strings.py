"""Inject reviewed UI translations into every locale file.

Source of truth: scripts/ui-strings.json — { key: { lang: text } }.
Machine translation proved unreliable for short UI labels, so these strings
are written by hand. Existing keys are overwritten from that table.

    python scripts/apply_ui_strings.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STRINGS = json.loads((ROOT / "scripts" / "ui-strings.json").read_text("utf8"))
LANGS = ["en", "ar", "ur", "bn", "ru", "fr", "ko", "tr", "zh"]


def main():
    for lang in LANGS:
        path = ROOT / "src" / "locales" / f"{lang}.json"
        data = json.loads(path.read_text("utf8"))
        changed = 0
        for key, values in STRINGS.items():
            value = values[lang]
            if data.get(key) != value:
                data[key] = value
                changed += 1
        if changed:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf8")
        print(f"{lang}: {changed} keys", flush=True)


if __name__ == "__main__":
    main()
