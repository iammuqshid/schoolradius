# Test report: School finder (Sri Lanka)

**Date:** 20 December 2026
**Build tested:** current `main` working copy
**Data:** Ministry of Education 2024 lists (1,339 Western Province schools), with 118 Colombo schools located by hand

## Summary

The app meets every acceptance criterion in user stories 1–5. Testing found **9 defects** and **6 usability gaps**. All of them are fixed except the data-quality items listed under *Open items*.

| Area | Result after fixes |
|---|---|
| US1 Data import (Ministry Excel files, hand-added coordinates, validation, persistence) | Pass (automated tests) |
| US2 Select home location (map click, drag, address search, device location) | Pass |
| US3 Filters and radius (presets, custom, combined filters, validation, reset) | Pass |
| US4 Map and list (markers, circle, fit, popup, list, sorting, sync, empty state) | Pass |
| US5 Counts and breakdown (total, National/Provincial, radius summary, zero state) | Pass |
| "Schools closer to home than this" | Pass |
| Errors and edge cases (server down, geocoder down, permission denied, outside Sri Lanka) | Pass |
| Accessibility (axe-core, keyboard, focus, contrast) | Pass, no serious or critical axe violations |
| Mobile (375 px): layout, touch targets, bottom sheet | Pass |

There were **106 browser checks** in 6 suites, plus **115 automated unit and API tests** (`npm test`). The only browser "failures" in the final run were in the test scripts themselves: a CSS-class check that Leaflet doesn't update, and a click that landed on an open popup. Corrected versions of those checks pass.

At every step, the browser checks confirmed that the **map marker count, list rows, headline count and National + Provincial breakdown are identical** to the API response. They also confirmed that the results are nearest-first and all inside the radius.

## Method

- **Automated browser tests:** run in Chromium with Playwright against the real API and data, on desktop (1400×860) and mobile (375×740, touch). Each step captures the API response and compares it with what is on screen.
- **Accessibility:** checked with axe-core 4 in each main state (initial, results, comparison view, mobile), plus keyboard-only walkthroughs.
- **Error cases:** produced by stopping the API mid-session, blocking the geocoder, and denying or faking device location.

## Defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| D1 | High | Clicking inside a map popup (e.g. "Show schools closer…") **moved the home pin** to the click point | Map clicks are ignored when they come from a popup, marker or control, including when the popup has already been re-rendered away |
| D2 | High | **Refreshing the page lost everything** (home, filters, results, comparison) | The view is kept in the page address and restored on load. This also makes links shareable |
| D3 | Medium | With the server down, the error read *"Request failed (HTTP 502)"* | Now: *"Could not reach the server. Check that the app is running and try again."* |
| D4 | Medium | After opening the comparison view, keyboard focus was lost (the button that opened it disappears) | Focus moves to the new headline. "Back to all results" returns focus to the results summary |
| D5 | Medium | Keyboard users had to tab through the map and 4 map controls before reaching the search panel | The panel now comes first in the tab order; the visual layout is unchanged |
| D6 | Medium | Grey helper text failed contrast on tinted boxes (4.28:1; at least 4.5:1 is required) | Darker grey (5.1:1 or better on every background) |
| D7 | Low | A radius error stayed visible after choosing a valid preset, until the next search | Clears as soon as the radius is valid |
| D8 | Low | "…within 1 km of **Your** current location" | Lower-case in sentences; capitalised only as a label |
| D9 | Low | Mobile sheet handle was 22 px tall (hard to tap) | 36 px |

## Usability improvements

| # | Improvement | Why |
|---|---|---|
| U1 | **Grades taught** (e.g. *Grades 1–13*, *6–13 (no Grade 1)*) shown in the list and popup, plus a **Year span** filter (any exact span, or "Has Grade 1") | 132 Western Province schools start at Grade 6, so parents of Grade 1 children could see schools that don't take Grade 1 |
| U2 | **School category** (1AB / 1C / Type 2 / Type 3) and **address** in the popup | Parents use the category; the address helps confirm the right school |
| U3 | **Collapsed mobile panel shows the result count** (e.g. *33 schools within 3 km*) | Before, collapsing the panel showed only the app title |
| U4 | **Map re-centres** on the search area when the mobile panel opens or closes | The circle used to stay squashed at the top |
| U5 | **Search** always returns from the comparison view to the radius results | Pressing Search while comparing did nothing visible |
| U6 | Hint under the home location: *"Drag the pin or click the map to move it."* | It was not obvious that the pin can be moved |

Grades and category come from the Ministry file's *Year Span* and *Type* columns. **Re-import the Excel files once** to load them. Existing databases are upgraded automatically.

## Open items (not code defects)

- **Coordinates:** 118 of 391 Colombo schools have coordinates, and none yet in Gampaha or Kalutara. Schools without coordinates cannot appear in results (the app footer says how many).
- **Four coordinates look wrong:** census 10, 70, 3 and 45. See `data/colombo-coordinates-to-check.csv`.
- **Most hand-entered coordinates are about 280 m west of the school.** They were copied from the Google Maps address bar (the map's centre) rather than from the pin. For 1–2 km searches this can move a school across the circle's edge.
- **Address search** uses the free OpenStreetMap geocoder, which is slow or rate-limited at times. The app falls back to clicking the map, and the error says so.
- **Overlapping markers:** where many schools are close together (central Colombo at 10–15 km), markers overlap. The list is the reliable way to browse them. Marker clustering could be added if this matters.

## How to re-run

- `npm test`: 115 unit and API tests (distance, filters, counts, import, matching, page-address state, comparison view).
- The browser checks were run with Playwright scripts outside the repo. The scenarios are listed in the tables above.

## Addendum: redesign (20 December 2026)

The interface was redesigned in a map-first style, with real-time search (no Search button) and a draggable radius. New browser suites totalling **70 checks** (58 for the redesigned UI and 12 for radius dragging) all passed, covering:

- **Real-time results:** results appear when a home is set; each filter chip applies instantly; combined filters; *Clear filters*.
- **Distance:** presets, exact value (including invalid input), keyboard-operated slider.
- **Radius dragging:** the handle label, distance chip and result count update *during* the drag (e.g. 43 → 49 → 55 → 65 schools from 3 to 4.3 km). Requests are throttled (10 for 20 pointer moves). The map doesn't move under the pointer, the radius is clamped at 0.3 km, and the page address is updated.
- **Consistency:** after every change, the map markers, list rows, headline count and National/Provincial breakdown are identical to the API response.
- **Map and list:** list ↔ map selection sync; comparison view (opened from a popup, home not moved, counts match, focus on the headline); empty state with *Search within N km*; tapping the map to move home.
- **Errors:** simulated server outage gives a clear error, and *Try again* recovers. A refresh restores the full view.
- **Keyboard and accessibility:** search box, location button and filter chips come first in the tab order; Escape closes menus and returns focus to the chip; axe-core finds no serious or critical issues on desktop or mobile.
- **Phones:** no sideways scrolling; the sheet snaps to peek / half / full by dragging; the collapsed sheet keeps the count visible; the circle is re-framed above the sheet; the radius handle can be dragged; all touch targets are at least 32 px.

## Addendum: all-island coverage and the overview map (23 December 2026)

**Data used:** the island-wide reference file (10,146 rows, all 25 districts) imported as a stand-in school list, giving 10,025 schools. The 121 rejected rows reuse a census number that appears elsewhere in the file.

| # | Check | Result |
|---|---|---|
| A1 | The import accepts all 25 districts, including MoE spellings (Moneragala, Nuwara Eliya, Mullaitivu) | Pass |
| A2 | Schools that share a name and town but have different census numbers both import | **Fixed.** This used to stop the whole import with a database error. The rule now only blocks rows that repeat a census number. Older databases are upgraded when the app starts. A regression test covers it. |
| A3 | Overview endpoint `/api/schools/all` returns all 10,025 schools | Pass: 0.5 MB in about 17 ms, browser cache 5 min |
| A4 | The map opens fitted to the whole island with every school drawn as a dot | Pass: page ready in 2.8 s; dots are drawn on a canvas |
| A5 | Hovering a dot shows the school name | Pass |
| A6 | Clicking a dot opens its details and does not move home | Pass |
| A7 | Tapping empty map sets home, hides the overview, and results stay consistent (map = list = count) | Pass |
| A8 | Phone layout (390×844): overview and count shown, no script errors | Pass |
| A9 | Unit tests and typecheck | 123 pass; typecheck clean |

## Addendum: coordinates from the reference file (23 December 2026)

- Every school the reference file matches now uses its coordinates, including 140 hand-entered Colombo points, which were about 290 m off (median); 13 were more than 1 km off.
- The matcher learned the reference file's other spellings (T.V / T V / TV, S.V / S V, S.M.V, T.K.V, Mu.V, Mu.K.V, spaced M V) and the Ministry's "Sinala" typo: 9,016 matches, up from 8,677. Nuwara Eliya went from 55% to 85% located.
- Safety checks on the change: 0 previous matches lost to a different school except one correction (Pelmadulla No 02 Tamil V. had been paired with No 1). Two earlier matches became ambiguous and were dropped. All 52 numbered pairs ("No 01", "No 02") agree. Two wrong pairs found in review were fixed by rule (Ambewela Sinhala V. ≠ Norwood S.M.V.; "J S V" is not Sinhala Vidyalaya), with tests.
- 127 tests pass; typecheck clean.

## Addendum: coordinate accuracy checks (23 December 2026)

Reported: Modara Sri Medhananda V. and Mahamathya V. appeared in the sea. Both were hand-entered points (28 km and 7 km offshore) in a database built before the latest Excel files. The reference file places them correctly in Modara and Polhengoda.

New automatic checks (`npm run check:coords`, also run after every import):

| Check | Result on the delivered data |
|---|---|
| In the sea (GSHHG shoreline, >1 km out) | 0. It also catches the two reported points on the old data (28.3 km and 7.4 km). |
| Schools from different places sharing one exact point | 37 found, all from placeholder points in the reference file (e.g. five Batticaloa schools from different villages at one spot); their coordinates were removed |
| Among another district's schools | 5, all near a district border (e.g. Kethsirigama M.V., Moneragala, address in Tissamaharama) |
| Far from the rest of its education zone | 16; most are remote or border schools. Vidyaloka M.V. (Katana) looks like it may have Veyangoda Vidyaloka's location |
| OpenStreetMap second opinion (Colombo, 132 schools) | median 46 m; 125 within 300 m; 7 differ by 300 m–1.3 km |
| Visual: all schools coloured by district | every district forms one block of colour; no stray dots seen |

Matcher fix: a match from the looser steps must land within 10 km of a firmly matched school of the same zone. This removed 3 wrong matches (Sri Rahula V., Eheliyagoda → Rahula Primary School near Balangoda; Mahindha Primary School → Mahinda College; Veyangoda Vidyaloka M.V. → Vidyaloka M.M.) and nothing else.

134 tests pass; typecheck clean.

### Follow-up: St. Anthony's Roman Catholic Boys M.V. in Colombo harbour

- Cause: a hand-entered point (6.96465, 79.85459), 0.5 km past the shoreline, kept because the matcher couldn't pair the school ("Roman Catholic" vs "ST.ANTHONY'S BOYS M.V.", with nine St. Anthony's schools in Colombo). The sea test only flagged points over 1 km out, so it passed.
- Fixes:
  - The sea test now flags points over 300 m out, labelled "in the sea or a lagoon"; 6 lagoon-shore schools are listed for review.
  - The matcher knows "MUS." (Muslim), "MIX." (Mixed) and "G.T.V." (Government Tamil Vidyalaya). This added 79 correct matches island-wide, with none lost or changed.
  - Every remaining hand-entered point (16) was cross-checked: 14 now use the reference file or OpenStreetMap, with the two agreeing where both exist; 2 with no other source were corrected by the measured 286 m shift.
- Result: 9,071 schools located; OpenStreetMap agreement in Colombo is now a median of 44 m, with 90% within 168 m (was 269 m).

## Addendum: static website, SEO and AdSense (23 December 2026)

The app no longer needs a server. The import writes `public/data/schools.json`, and the browser searches it with the same shared search code as before. The Express API and its tests were replaced by `tests/dataset.test.ts`, which covers the same cases: radius, filters, mixed schools for boys/girls, Grade 1, meta, closer-to-home, overview and page paths.

| Check | Result |
|---|---|
| Unit tests and typecheck | 126 pass; clean |
| Browser regression on the built site (overview, tap-to-set home, headline = list, nearest-first order, numbering, Girls filter, radius drag, URL state, closer-to-home, geocoder failure message, phone layout, no script errors) | 12/12 pass |
| Splash screen | shows on first paint, removed once the school data loads (8 s cap) |
| Map tiles unavailable (sandbox blocks them) | falls back from OpenFreeMap to OpenStreetMap raster without errors |
| Build | 10,128 files (Cloudflare Pages free limit is 20,000), about 4 s |
| School and district pages | render on desktop and phone, with schema.org School and breadcrumb data |
| AdSense with test IDs | verification meta tag and loader script on every page; `ads.txt` = `google.com, pub-…, DIRECT, f08c47fec0942fa0`; one labelled ad after the 3rd result, with numbering continuing at 4; one ad on each school and district page; no ad code at all when no ID is set |

## Addendum: clean-up and full retest (23 December 2026)

### Clean-up

- Removed code left over from the server version and the Western-Province-only version: the old database query functions, the Western Province bounds and district list, the unused address-search wrapper, an unused formatter and the 5 km default.
- Removed the OpenStreetMap school matcher (`matchSchools`, `parseOsmSchools`), which no tool used any more. The name and town helpers it shared with the reference-file matcher stay, with their own tests.
- Renamed `src/server/` to `src/tools/`: these are import tools run on your computer, not part of the website.
- Removed the unused web-font package, two duplicate icon files and old import reports. The package is now named `schoolradius`.
- Checked every CSS rule is used (all 165 classes are).

### Full retest (production build)

| Area | Checks | Result |
|---|---|---|
| First visit (title, splash, counts, Any distance, hint, dots, logo, footer) | 10 | pass |
| Search as you type, place choice, school names, Escape, unknown text | 8 | pass |
| Filters: medium, boys/girls, type, district, year span, Escape, Clear filters | 8 | pass |
| Distance: presets, sorted within-radius list, edge drag, typed values and errors, empty state, paging | 9 | pass |
| Results: popup, school page link, "closer than this school" view and back | 7 | pass |
| Map taps: sea / outside Sri Lanka refused with a message, island tap, location prompt, current location | 7 | pass |
| Light/dark: device setting, switch, remembered, static pages | 6 | pass |
| Phone: hint, switch position, bottom sheet, no sideways scroll, school page | 7 | pass |
| Static pages: 400 internal links, 404 page, sitemap/robots/manifest/icons/data, structured data | 11 | pass |
| Keyboard: tab order, focus ring, Enter opens a result | 3 | pass |
| Accessibility scan (axe-core) of 8 views in both themes | 8 | no violations |

Unit tests: 129 pass (the removed OSM matcher's tests went with it); typecheck clean.

### Problems found and fixed

1. **The search circle blocked taps.** In the production build the circle's "not clickable" setting and CSS class were never applied (react-leaflet only applies `pathOptions` as a style update), so tapping inside the circle couldn't move home, and the edge highlight didn't show. These options are now set when the circle is created; the same was fixed for the school-to-home line and school markers.
2. **Home could be set in the sea or outside Sri Lanka** by tapping or dragging the pin there. Such spots are now refused with a red message ("That spot is outside Sri Lanka or out at sea…"), and a dragged pin returns to the old home. A spot counts as valid when it is inside Sri Lanka and within 25 km of a school.
3. **"Tap the map where you live" usually opened a school instead.** At island and district zoom the school dots cover the land. Below town zoom (12), tapping a dot now sets home; zoomed in, it opens the school as before.
4. **Filter chips were cut off without a hint** on laptop screens and phones. The row now fades at the edge where more chips are scrolled out of view.
5. **"Grades 1–13" broke across lines** in the comparison card; each fact now stays on one line.

### Known and accepted

- `npm audit` lists three advisories in packages used by the Excel reader (`exceljs` → `unzipper`, `uuid`). They only run when you import the ministry spreadsheets on your own computer and are not part of the website; the suggested fix downgrades exceljs, so it is not applied.
- `vite preview` shows the app for unknown addresses; Cloudflare Pages serves `404.html` with a 404 status.
