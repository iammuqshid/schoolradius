# Contributing to SchoolRadius

Thank you for helping. The most useful help is keeping the school list accurate.

## Report a school correction or a missing school

Open an issue using one of the forms on the [new issue page](https://github.com/iammuqshid/schoolradius/issues/new/choose):

| Form | Use it when |
|---|---|
| **School correction** | A school is in the wrong place, or its name, medium, boys/girls, grades or type is wrong |
| **Missing school** | A government school isn't in SchoolRadius at all, or is listed but not on the map |
| **Website problem** | Something on the website doesn't work or looks wrong |

No GitHub account? Email muqshidm@gmail.com or send a WhatsApp message (no calls) to [+94 71 781 7445](https://wa.me/94717817445) with the same details.

### What to include

- **The school's name and census number.** The census number is on the school's page in SchoolRadius.
- **What is wrong and what is correct.**
- **For a location:** the correct point, for example `6.9065, 79.8701`. Either use your phone's location while standing at the school gate, or open [openstreetmap.org](https://www.openstreetmap.org), right-click the school's entrance, choose *Show address*, and copy the coordinates shown on the left.
- **Please don't copy locations from Google Maps** or other maps whose terms don't allow reuse; we can only publish locations that are free to share.
- **How you know.** For example: "I live nearby", "school signboard", or a link to the school's website or a Ministry of Education document.

### What can be added

SchoolRadius lists **government schools (National and Provincial)** from the Ministry of Education's school census. Private, international and pirivena schools are not included. A new government school can be added once it appears in a Ministry list or another official source; please include a link.

Please don't send admission marks, personal details of students or staff, or opinions about schools.

## What happens next

A maintainer checks the request and then:

1. Updates the school's row in `data/sources/Tbl20240101.xlsx` (National) or `Tbl20240102.xlsx` (Provincial, one sheet per province). Locations go in the *Latitude* and *Longitude* columns.
2. Runs the import, which also checks every location automatically:
   ```bash
   npm run import:schools -- data/sources/Tbl20240101.xlsx data/sources/Tbl20240102.xlsx
   ```
3. Looks at the check results in `data/import-reports/coordinate-check.html`.
4. Commits the updated Excel file with `Fixes #<issue number>` in the message, then rebuilds and publishes the site.

Details: [docs/DATA.md](docs/DATA.md).

## Contributing code

1. Fork the repository and create a branch.
2. Set up and run the app (needs Node.js 20 or newer):
   ```bash
   npm install
   npm run import:schools -- data/sources/Tbl20240101.xlsx data/sources/Tbl20240102.xlsx
   npm run dev
   ```
3. Make your change and add or update tests.
4. Check that everything passes:
   ```bash
   npm run typecheck
   npm test
   ```
5. Open a pull request that explains what changed and why. Include a screenshot for visual changes.

Please keep changes small and focused. For a bigger idea, open an issue first so we can agree on the approach.

## Licensing of contributions

By contributing, you agree that:

- code you contribute is released under the project's [MIT licence](LICENSE), and
- school information and locations you contribute are released under the [ODbL](data/LICENSE.md), like the rest of the school data.

Only contribute work you have the right to share.

The SchoolRadius™ name and logo are trademarks of Muqshid Mohamed and are not covered by these licences. If you publish your own version, please give it a different name and logo.
