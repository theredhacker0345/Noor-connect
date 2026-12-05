# Content Translation Pipeline

The app's interface strings are handled by i18next (`src/locales/*.json`). Long-form
content (duas, quiz questions, 99 Names meanings, Noor Cycle knowledge, Seerah/Qisas
titles) is static data and historically stayed in English. This pipeline generates
translated copies **at build time** so the shipped app remains fully offline.

## Tool

[Argos Translate](https://github.com/argosopentech/argos-translate) — offline neural
translation (MIT / CC0), no API key, no text sent to a third party. It has direct
`en →` models for all eight non-English app locales: ar, ur, bn, ru, fr, ko, tr, zh.

## Run

```bash
python -m pip install argostranslate
python scripts/translate_content.py
```

The script:
1. Runs `scripts/export-content.js` to export the English fields of the high-value
   content into `scripts/content-source/*.json` (Arabic text, transliterations and
   references are never translated).
2. Installs the required Argos language models (first run downloads them).
3. Writes `public/content/<lang>/<file>.json` for each locale, caching every string
   in `scripts/content-cache.json` so re-runs only translate new text.

## Runtime

`src/hooks/useLocalizedContent.ts` fetches `public/content/<language>/<file>.json`,
merges it into the English data by stable `id`/`number`, and falls back to English
while loading or when a translation is missing. Consumers: Duas, Names of Allah,
Islamic Quiz, Noor Cycle knowledge, Seerah and Qisas title lists.

## Limits

- Machine translation is approximate. Religious terms are protected with a glossary
  (Allah, Quran, Hadith, Salah, Zakat, etc.), but **human review is required** before
  treating any translation as religiously authoritative.
- Long-form *story bodies* (Seerah/Qisas full text, hadith translations, e-books) are
  not yet translated — only titles and short fields in this first pass.
- Each locale adds text to the APK; keep an eye on APK size.
