# School data and the import tools

How the school list and coordinates are stored, imported and checked. For how to *report* a missing school or a correction, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## The two source files

Two Excel files in `data/sources/` hold everything the app knows:

| File | Contents |
|---|---|
| `Tbl20240101.xlsx` | **National schools** (396), all provinces |
| `Tbl20240102.xlsx` | **Provincial schools** (9,680), one sheet per province: Western, Central, Southern, Northern, Eastern, North Western, North Central, Uva, Sabaragamuwa |

They are the Ministry of Education's 2024 school lists (https://dmb.moe.gov.lk/showStat2024.php, "01 Government School List"). The Ministry publishes the Provincial schools as nine separate files (`Tbl20240102`–`Tbl20240110`), one per province. Here they are combined as sheets of `Tbl20240102.xlsx`.

Each sheet has **Latitude** and **Longitude** columns after *Medium*. 9,082 of the 10,076 schools (90%) have coordinates:
- most come from the island-wide schools file of the [lanka-schools](https://github.com/mmsalmanfaris/lanka-schools) project (MIT licence), which credits its coordinates to Giga (UNICEF & ITU); matched by name and district (median difference from OpenStreetMap about 45 m)
- 16 Colombo schools whose names differ between the two lists were placed by hand from the same file or OpenStreetMap, checked against each other (2 with no other source are hand-entered points corrected for a measured 286 m shift)

Points that failed the coordinate check (below) were left blank rather than shown in the wrong place.

**To add or correct a school's location,** type its latitude and longitude into the file, then run the import again. Use a location you are free to publish: a GPS reading at the school, or a point from openstreetmap.org (right-click → *Show address*). Don't copy locations from Google Maps; its terms don't allow reusing its content in another map. The data's licence is in [data/LICENSE.md](../data/LICENSE.md). Schools without coordinates are kept but don't appear on the map. The import report lists them.

### Coordinate check

Every import ends with an automatic check of all coordinates, and `npm run check:coords` runs it on its own:

| Check | Flags a school when… |
|---|---|
| In the sea or a lagoon | its point is more than 300 m past the shoreline (GSHHG full-resolution shoreline; inland lakes count as land, open lagoons as water, so lagoon-shore schools can be flagged) |
| Same point as schools from other places | schools with different names share one exact point, which means the source used a placeholder (schools on one campus, such as "Rambuka M.V." and "Rambuka Primary School", are fine) |
| Among another district's schools | none of its 6 nearest schools are in its district, and the nearest one that is is over 5 km away |
| Far from the rest of its education zone | its nearest school of the same zone is over 10 km away and over 5× the zone's usual spacing |

It writes `data/import-reports/coordinate-check.html`, a map to open in your browser. Every school is coloured by district, so a misplaced school stands out as a dot of the wrong colour. Flagged schools are listed with a link that opens the exact point in Google Maps for comparison. The same list goes to `coordinate-check.csv`.

The first two checks find points that are certainly wrong. The last two also flag real schools near district or zone borders, so treat them as "please look".

### How the import works

```bash
npm run import:schools -- data/sources/Tbl20240101.xlsx data/sources/Tbl20240102.xlsx            # load
npm run import:schools -- data/sources/Tbl20240101.xlsx data/sources/Tbl20240102.xlsx --dry-run  # check only
npm run inspect:excel -- data/sources/Tbl20240102.xlsx                                          # describe a file's columns
```

- **Columns are detected automatically,** including the Ministry's codes (`11.Colombo`, `1.Boys`, `4.S/E`, `2.1C`, `6.Grd 6-13`). A sheet name containing "National" or "Provincial" sets the school type.
- **Notes and footers are skipped** ("Data source : 2024 Census Data", "*** Located District …").
- **Validation:**
  - rows without a name are rejected
  - repeated census numbers are rejected
  - coordinates outside Sri Lanka are flagged as invalid; swapped latitude/longitude is corrected with a warning
  - missing medium, gender, district or coordinates are reported as warnings
- **Report.** The console prints a summary, and the full list goes to `data/import-reports/import-<timestamp>.csv`.
- **Re-importing** replaces the school list in one transaction; a failed import changes nothing. Data lives in `data/schools.db` (SQLite). Set `DB_PATH` to use another location.

### Filling the remaining gaps (optional)

- `npm run coords:csv -- <reference.csv>` matches a schools file with coordinates (such as lanka-schools' `data/schools.csv`: `name, district, latitude, longitude, censusNo`) against the imported list. It fills only schools without coordinates (add `--replace` to use the file for every match) and writes a review file to `data/import-reports/`. Matching runs safest-first: census number (only if unique and the names agree), same name with abbreviations expanded (M.V., T.V./T V, S.V., T.K.V., Mu.V., Mus., Mix., G.T.V. …), same distinctive words, name without town words, and names ignoring spaces. A name only matches when it is the only candidate in its district, and names that agree only on "Tamil" or "Sinhala" must not point to different places. A match from the looser steps is also rejected if its point is more than 10 km from every firmly matched school of the same education zone.
- `npm run geocode:missing` searches OpenStreetMap Nominatim for missing schools (one request per second; `--dry-run` to preview).

Both store their results in the database only. To keep a value permanently, copy it into the Excel file.


## Database schema

SQLite, defined in [`src/tools/schema.sql`](../src/tools/schema.sql).

| Table | Purpose |
|---|---|
| `schools` | One row per school: `census_no` (unique), `name`, `school_type` (National/Provincial), `district`, `education_zone`, `city`, `address`, `latitude`, `longitude`, `coord_status` (valid/missing/invalid), `coord_source`, medium flags `medium_sinhala`/`medium_tamil`/`medium_english`, `gender` (Boys/Girls/Mixed), `grade_from`/`grade_to`, `category` (1AB/1C/Type 2/Type 3), raw values, source sheet/row, `extra_json` |
| `coordinate_overrides` | Coordinates added by the optional tools above |
| `import_runs` / `import_issues` | One row per import, and its rejected rows and warnings |

Medium is stored as three flags rather than one value, so bilingual and English-stream schools are represented exactly and the filter can be inclusive.

## How it works

- **No server.** The import writes every school to one compact file, `public/data/schools.json` (about 1.2 MB; about 320 KB compressed). The browser loads it once and runs every search itself (`src/shared/dataset.ts`), so hosting is just static files.
- **Search:** a bounding box pre-filter, then the **haversine** straight-line distance (mean Earth radius 6371.0088 km). The radius is **inclusive**. Filters combine with AND:
  - **Medium = Sinhala** includes Sinhala-only *and* bilingual schools; **Tamil** likewise; **Both** means Sinhala *and* Tamil.
  - **Boys** includes boys' and mixed schools; **Girls** includes girls' and mixed schools; **Mixed** means mixed only.
- Results are sorted by distance, then name. The markers, list, count and breakdown all come from one result array (`src/shared/search.ts`), so they can't disagree.
- **Search as you type** (`src/shared/places.ts`): instant suggestions from the app's own data, with no network:
  - every village, town and suburb named in a school address, placed at the middle of its schools
  - all 25 districts
  - every school by name

  Common spelling variants match (Rathnapura/Ratnapura, Thissamaharama/Tissamaharama, Colombo 07/Colombo 7).
- **Street addresses:**
  - With a LocationIQ key, address suggestions also appear while typing (after a 350 ms pause, at most 2 requests a second, cached).
  - Pressing Enter always runs the full address search through a Nominatim-compatible geocoder.
  - The public OpenStreetMap Nominatim server forbids search-as-you-type, so without a key it is used only on Enter, at most once a second.
- **Map background:** OpenFreeMap vector tiles drawn with MapLibre, loaded only when the map opens. If WebGL or the style is unavailable, it falls back to OpenStreetMap raster tiles.
- **Pages for search engines:** `npm run build` writes `/school/<census>-<name>/` for every school (facts, nearby schools, directions link, schema.org `School` data) and `/district/<name>/` for every district, plus `/districts/`, `/about/`, `/privacy/`, `/terms/`, `/contact/`, `sitemap.xml`, `robots.txt`, `ads.txt` and Cloudflare `_headers`.

## Known limitations

- Distances are straight-line, not road or travel distance.
- 1,005 schools (10%) have no coordinates yet; Mannar (71% located), Badulla (77%) and Kilinochchi (82%) have the most gaps.
- Matched coordinates come from a third-party file. The coordinate check catches gross errors, but a point a few hundred metres off (the wrong end of a village) passes every automatic test.
- Shoreline data: GSHHG (Wessel & Smith), LGPL, stored in `src/tools/geocode/sri-lanka-land.json`. See [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- School locations come from Giga (UNICEF & ITU) via lanka-schools (© M.M. Salman Faris, MIT licence). Credit both, as the site footer does. Licences: [data/LICENSE.md](../data/LICENSE.md).
