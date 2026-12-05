"""Offline, build-time translation of long-form app content.

Uses Argos Translate (MIT/CC0) — no API key, no text leaves the machine.
Only English fields are translated; Arabic, transliteration and references stay intact.

    python scripts/translate_content.py

Requires: pip install argostranslate
"""
import json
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


def protect(text: str, lang: str):
    """Replace placeholders/URLs/terms with tokens the translator cannot mangle."""
    tokens = {}

    def token(value: str) -> str:
        key = f"NOORTOKEN{len(tokens)}END"
        tokens[key] = value
        return key

    text = re.sub(r"\{\{[^}]+\}\}", lambda m: token(m.group(0)), text)
    text = re.sub(r"https?://\S+", lambda m: token(m.group(0)), text)
    for term, replacement in GLOSSARY[lang].items():
        text = re.sub(r"\b" + re.escape(term) + r"\b", lambda m, r=replacement: token(r), text, flags=re.I)
    return text, tokens


def translate(text: str, lang: str, engine) -> str:
    key = f"{lang}:{text}"
    if key in cache:
        return cache[key]
    protected, tokens = protect(text, lang)
    result = engine.translate(protected, "en", lang)
    for k, v in tokens.items():
        result = result.replace(k, v)
    cache[key] = result
    return result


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

    for file, fields in FIELDS.items():
        records = json.loads((SOURCE / file).read_text("utf8"))
        for lang in LANGS:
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
