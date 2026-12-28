# Third-party notices

SchoolRadius's own code is under the [MIT licence](LICENSE), and the school data under the [ODbL](data/LICENSE.md). It also uses the following, each under its own licence.

## Software shipped in the website

The build writes the full licence texts to `dist/third-party-licenses.txt`, which is published at `/third-party-licenses.txt` and linked from the About page.

| Library | Licence |
|---|---|
| React, React DOM, Scheduler | MIT |
| Leaflet | BSD-2-Clause |
| React Leaflet (`react-leaflet`, `@react-leaflet/core`) | Hippocratic License 2.1 |
| MapLibre GL JS | BSD-3-Clause |
| MapLibre GL Leaflet | ISC |

The Hippocratic License is not an OSI-approved open-source licence: it adds human-rights conditions to how the software may be used. Check it before reusing this project in a way it may not allow.

Build and import tools (Vite, TypeScript, Vitest, better-sqlite3, ExcelJS and others) are used only on the developer's computer and in the build; they keep their own licences in `node_modules`.

## Data and services

| What | Source | Licence / terms |
|---|---|---|
| School list | Ministry of Education, Sri Lanka ([dmb.moe.gov.lk](https://dmb.moe.gov.lk/)), 2024 school census | Published by the Ministry |
| School locations (`data/sources/*.xlsx`) | [lanka-schools](https://github.com/mmsalmanfaris/lanka-schools), Copyright (c) 2026 M.M. Salman Faris, crediting the Giga initiative (UNICEF & ITU) | MIT licence |
| Shoreline used by the location check (`src/tools/geocode/sri-lanka-land.json`) | GSHHG full-resolution shoreline (Wessel & Smith) | LGPL |
| Map | [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL (map data) |
| Address search | OpenStreetMap Nominatim ([usage policy](https://operations.osmfoundation.org/policies/nominatim/)) or LocationIQ | Provider's terms |
