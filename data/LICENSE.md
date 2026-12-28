# School data licence

The SchoolRadius school database is made available under the
[Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
Any rights in individual contents of the database are licensed under the
[Database Contents License (DbCL) 1.0](https://opendatacommons.org/licenses/dbcl/1-0/).

The database is:

- `data/sources/Tbl20240101.xlsx` and `data/sources/Tbl20240102.xlsx` (the school lists with their *Latitude* and *Longitude* columns), and
- `public/data/schools.json`, which the build creates from them.

The code that processes it is under the MIT licence ([LICENSE](../LICENSE)).

## Sources and credits

If you reuse the data, credit **"SchoolRadius, Ministry of Education Sri Lanka, Giga (UNICEF & ITU) and lanka-schools (M.M. Salman Faris)"** and link to this file.

| Part | Source | Licence |
|---|---|---|
| School names, census numbers, type, district, zone, medium, boys/girls, grades | Ministry of Education, Sri Lanka: lists of National and Provincial schools, school census 2024 ([dmb.moe.gov.lk](https://dmb.moe.gov.lk/)) | Published by the Ministry |
| School locations | [lanka-schools](https://github.com/mmsalmanfaris/lanka-schools) `data/schools.csv`, Copyright (c) 2026 M.M. Salman Faris, which credits its coordinates to the [Giga](https://giga.global) initiative (UNICEF & ITU). Giga's data also draws on OpenStreetMap | MIT licence (lanka-schools); Giga open data |
| Corrections | SchoolRadius users and maintainers | ODbL 1.0, as above |

SchoolRadius changed the source data: it matched schools by name and district, corrected or removed locations that failed checks, and added corrections reported by users.

SchoolRadius can only license the rights it holds. It is not affiliated with or endorsed by the Ministry of Education, Giga or the lanka-schools project. The ODbL is used for the whole database because some of Giga's locations come from OpenStreetMap, whose licence requires it.

## Adding locations

Contributed locations are released under these terms. Only send locations you are free to share: your own GPS reading at the school, or a point from OpenStreetMap. Please don't copy locations from Google Maps or other maps whose terms forbid reuse. See [CONTRIBUTING.md](../CONTRIBUTING.md).
