"""Offline, build-time translation of long-form app content.

Uses Argos Translate (MIT/CC0) — no API key, no text leaves the machine.
Only English fields are translated; Arabic, transliteration and references stay intact.

    python scripts/translate_content.py

Requires: pip install argostranslate
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "scripts/content-source"
OUT = ROOT / "public/content"
CACHE_PATH = ROOT / "scripts/content-cache.json"
LANGS = ["ar", "ur", "bn", "ru", "fr", "ko", "tr", "zh"]

# Only translate these fields of each content file.
FIELDS = {
    "duas.json": ["translation"],
    "quiz.json": ["question", "options", "explanation"],
    "knowledge.json": ["question", "answer"],
    "names.json": ["meaning", "description"],
    "seerah-meta.json": ["title", "description"],
    "qisas-meta.json": ["title", "description"],
}

GLOSSARY = {
    "ar": {"Allah": "الله", "Quran": "القرآن", "Hadith": "الحديث", "Salah": "الصلاة", "Zakat": "الزكاة", "Muhammad": "محمد", "Prophet": "النبي", "angel": "الملاك", "mosque": "المسجد"},
    "ur": {"Allah": "اللہ", "Quran": "قرآن", "Hadith": "حدیث", "Salah": "نماز", "Zakat": "زکات", "Muhammad": "محمد", "Prophet": "نبی", "angel": "فرشتہ", "mosque": "مسجد"},
    "bn": {"Allah": "আল্লাহ", "Quran": "কুরআন", "Hadith": "হাদিস", "Salah": "সালাত", "Zakat": "জাকাত", "Muhammad": "মুহাম্মদ", "Prophet": "নবী", "angel": "ফিরিশতা", "mosque": "মসজিদ"},
    "ru": {"Allah": "Аллах", "Quran": "Коран", "Hadith": "хадис", "Salah": "намаз", "Zakat": "закят", "Muhammad": "Мухаммад", "Prophet": "пророк", "angel": "ангел", "mosque": "мечеть"},
    "fr": {"Allah": "Allah", "Quran": "Coran", "Hadith": "hadith", "Salah": "prière", "Zakat": "zakat", "Muhammad": "Muhammad", "Prophet": "prophète", "angel": "ange", "mosque": "mosquée"},
    "ko": {"Allah": "알라", "Quran": "쿠란", "Hadith": "하디스", "Salah": "살라트", "Zakat": "자카트", "Muhammad": "무함마드", "Prophet": "예언자", "angel": "천사", "mosque": "사원"},
    "tr": {"Allah": "Allah", "Quran": "Kur'an", "Hadith": "hadis", "Salah": "namaz", "Zakat": "zekât", "Muhammad": "Muhammed", "Prophet": "peygamber", "angel": "melek", "mosque": "cami"},
    "zh": {"Allah": "安拉", "Quran": "古兰经", "Hadith": "圣训", "Salah": "礼拜", "Zakat": "天课", "Muhammad": "穆罕默德", "Prophet": "先知", "angel": "天使", "mosque": "清真寺"},
}

cache = json.loads(CACHE_PATH.read_text("utf8")) if CACHE_PATH.exists() else {}


def segments(text: str, lang: str):
    """Split text into translatable prose and literal spans (placeholders,
    URLs and glossary terms). Literal spans never enter the MT engine."""
    glossary = GLOSSARY[lang]
    term_lookup = {term.lower(): term for term in glossary}
    patterns = [r"\{\{[^}]+\}\}", r"https?://\S+"]
    patterns += [r"\b" + re.escape(term) + r"(?:'s)?\b" for term in glossary]
    spans = []
    for pattern in patterns:
        for m in re.finditer(pattern, text, flags=re.I):
            raw = m.group(0)
            canonical = term_lookup.get(raw.lower().rstrip("'s"))
            literal = glossary[canonical] if canonical else raw
            if lang == "zh" and canonical:
                literal = literal + ("的" if raw.lower().endswith("'s") else "")
            spans.append((m.start(), m.end(), literal))
    spans.sort()
    merged = []
    for span in spans:
        if merged and span[0] < merged[-1][1]:
            continue
        merged.append(span)
    parts = []
    pos = 0
    for start, end, literal in merged:
        if start > pos:
            parts.append((True, text[pos:start]))
        parts.append((False, literal))
        pos = end
    if pos < len(text):
        parts.append((True, text[pos:]))
    return parts


def translate(text: str, lang: str, engine) -> str:
    # v3 cache key invalidates output without preserved spacing.
    key = f"v5:{lang}:{text}"
    if key in cache:
        return cache[key]
    result = []
    for translatable, chunk in segments(text, lang):
        if not chunk.strip():
            piece = chunk
        elif translatable:
            leading = chunk[:len(chunk) - len(chunk.lstrip())]
            trailing = chunk[len(chunk.rstrip()):]
            core = chunk.strip()
            piece = leading + (engine.translate(core, "en", lang) if core else "") + trailing
        else:
            piece = chunk
        # Scripts that use word spacing need a space when a protected term
        # meets translated prose without one in the source string.
        if lang != "zh" and result:
            previous = result[-1]
            if re.search(r"\w$", previous) and re.match(r"\w", piece):
                result.append(" ")
        result.append(piece)
    output = "".join(result)
    if lang == "zh":
        output = output.replace("'s", "")
        output = re.sub(r"(?<=[\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])", "", output)
    cache[key] = output
    return output


def main():
    subprocess.run(["node", str(ROOT / "scripts/export-content.js")], check=True)
    import argostranslate.package
    import argostranslate.translate

    argostranslate.package.update_package_index()
    available = argostranslate.package.get_available_packages()
    installed = {(p.from_code, p.to_code) for p in argostranslate.package.get_installed_packages()}
    for lang in LANGS:
        if ("en", lang) not in installed:
            pkg = next((p for p in available if p.from_code == "en" and p.to_code == lang), None)
            if not pkg:
                raise SystemExit(f"No Argos model en->{lang}")
            print(f"Installing en->{lang} model...", flush=True)
            argostranslate.package.install_from_path(pkg.download())

    only_langs = [x for x in os.environ.get("CONTENT_LANGS", "").split(",") if x]
    only_files = [x for x in os.environ.get("CONTENT_FILES", "").split(",") if x]
    for file, fields in FIELDS.items():
        if only_files and file not in only_files:
            continue
        records = json.loads((SOURCE / file).read_text("utf8"))
        for lang in (only_langs or LANGS):
            out = []
            for record in records:
                item = {"id": record.get("id", record.get("number"))}
                for field in fields:
                    value = record.get(field)
                    if isinstance(value, list):
                        item[field] = [translate(v, lang, argostranslate.translate) if isinstance(v, str) and v.strip() else v for v in value]
                    elif isinstance(value, str) and value.strip():
                        item[field] = translate(value, lang, argostranslate.translate)
                out.append(item)
            dest = OUT / lang / file
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", "utf8")
            print(f"{lang}/{file}: {len(out)} records", flush=True)
            CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False), "utf8")


if __name__ == "__main__":
    main()
