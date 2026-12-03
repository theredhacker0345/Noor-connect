# Candidate Hadith Collections to Add

Research for expanding the offline Hadith library beyond the 21 collections already bundled.
Only **Sunni** works are listed; Shia, Ibadi, Sufi-focused and fabricated-hadith collections are excluded.
Priority is given to works relied upon by Ahl al-Hadith / Salafi scholarship.

Sources: [Wikipedia: List of hadith books](https://en.wikipedia.org/wiki/List_of_hadith_books), [Sunnah.com](https://sunnah.com/).

## Already included (21)

Sahih al-Bukhari, Sahih Muslim, Sunan Abu Dawud, Sunan al-Tirmidhi, Sunan al-Nasa'i,
Sunan Ibn Majah, Muwatta Malik, Musnad Ahmad, Sunan al-Darimi, Mishkat al-Masabih,
Bulugh al-Maram, Riyad as-Salihin, Al-Adab al-Mufrad, Ash-Shama'il al-Muhammadiyah,
40 Hadith Nawawi, Hisn al-Muslim, Sahih Ibn Hibban, Sahih Ibn Khuzaymah,
Silsilah Sahihah, Sunan ad-Daraqutni, Sunan Sa'id ibn Mansur.

## Tier 1 — added (4 of 5; Mustadrak al-Hakim still outstanding)

Added here: Sahih Ibn Hibban, Sahih Ibn Khuzaymah, Silsilat al-Ahadith as-Sahihah and
Sunan ad-Daraqutni, plus Sunan Sa'id ibn Mansur as the replacement for Mustadrak.
Mustadrak al-Hakim remains unadded: no machine-readable open source was available. Original shortlist below.

| Collection | Compiler | Approx. reports | Why it fits |
|---|---|---:|---|
| **Sahih Ibn Hibban** (`al-Musnad al-Sahih 'ala al-Taqasim wa al-Anwa'`) | Ibn Hibban (d. 354 AH) | ~7,500 | Only narrations the compiler judged sahih; heavily used by later Salafi scholars. [sunnah.com/ibnhibban](https://sunnah.com/ibnhibban) |
| **Sahih Ibn Khuzaymah** | Ibn Khuzaymah (d. 311 AH) | ~3,000 surviving | Strictest sahih criterion among the early collectors. [sunnah.com/ibnkhuzayma](https://sunnah.com/ibnkhuzayma) |
| **Al-Mustadrak 'ala al-Sahihayn** | al-Hakim al-Nishapuri (d. 405 AH) | ~9,000 | Supplements the two Sahihs; include al-Dhahabi's grading notes where available. [sunnah.com/hakim](https://sunnah.com/hakim) |
| **Silsilat al-Ahadith as-Sahihah** | Muhammad Nasiruddin al-Albani | several thousand | Explicitly Salafi authentication work; ideal fit for the app's "grade" display. Check translation licensing. |
| **Sunan ad-Daraqutni** | ad-Daraqutni (d. 385 AH) | ~4,700 | Legal chapters with narrator criticism and defect notes. [sunnah.com/daraqutni](https://sunnah.com/daraqutni) |

## Tier 2 — major early sources (large, high benefit)

| Collection | Notes |
|---|---|
| **Musannaf Abd al-Razzaq** (d. 211 AH) | One of the earliest arranged collections; many marasil and companion reports. |
| **Musannaf Ibn Abi Shaybah** (d. 235 AH) | Very large early musannaf; legal/fiqh evidence. |
| **Sunan al-Kubra li al-Bayhaqi** | Extensive with grading; widely referenced across madhhabs. |
| **Sunan an-Nasa'i al-Kubra** | Larger version of an-Nasa'i's Sunan. |
| **Al-Jami' al-Kamil fi al-Hadith al-Sahih** — Ziya-ur-Rahman Azmi | ~16,000 sahih narrations gathered from 200+ sources; modern Salafi compilation. Copyright check needed. |

## Tier 3 — musnads and focused works

- Musnad Abu Ya'la, Musnad al-Bazzar, Musnad Abu Dawud at-Tayalisi, Musnad Ishaq ibn Rahwayh,
  Musnad al-Shafi'i, Musnad Abu Awanah, Musnad Humaidi.
- Sahifah Hammam ibn Munabbih (one of the earliest surviving hadith manuscripts, ~140 reports).
- At-Targhib wat-Tarhib (al-Mundhiri), Shu'ab al-Iman (al-Bayhaqi), Sunan Sa'id ibn Mansur,
  Kitab al-Athar (Abu Yusuf / al-Shaybani), Muwatta Muhammad al-Shaybani.
- Al-Mu'jam al-Kabir / al-Awsat / al-Saghir (al-Tabarani), Majma' al-Zawa'id (al-Haythami),
  Kanz al-Ummal, Al-Jami' al-Saghir (al-Suyuti), Sahih al-Jami' al-Saghir (al-Albani).

## Explicitly excluded

- **Shia**: Kitab al-Kafi, Man La Yahduruhu al-Faqih, Tahdhib al-Ahkam, al-Istibsar,
  Nahj al-Balagha, Wasa'il al-Shia, Bihar al-Anwar, etc.
- **Ibadi**: Jami Sahih, Tartib al-Musnad.
- **Sufi-focused**: Hilyat al-Awliya, Dalail al-Nubuwwa (al-Isfahani), and similar.
- **Fabricated/weak-only**: Al-Mawdu'at al-Kubra, Silsilat al-Ahadith ad-Da'ifah wa al-Mawdu'ah —
  these would mislead users of an authentic-hadith reader.

## Implementation notes

- Data format should match `public/data/hadith-collections/<slug>/hadiths.json` plus `metadata.json`.
- `scripts/import-hadith-data.js` can import from JSON/CSV; book metadata must use canonical book names
  (see the fixed metadata files), not the first hadith's chapter title.
- Translations on Sunnah.com are copyrighted. Use public-domain translations, the existing dataset's
  translator, or secure permission before bundling.
- Each added collection increases APK size; ship compressed JSON (`.gz`) and keep the verifier index
  in sync via `scripts/build-hadith-index.mjs`.
