# SchoolRadius

Find government schools near your home, anywhere in Sri Lanka.

<p>
  <img src="docs/screenshots/results.jpg" height="360" alt="Schools within 2 km of Nugegoda on a laptop">
  <img src="docs/screenshots/phone-light-dark.jpg" height="360" alt="The same phone screen in light and dark mode">
</p>

Set your home, pick a distance, and see every National and Provincial school around you, nearest first. Filter by medium, boys/girls, type, year span and district. Distances are straight-line; there are no admission marks.

## Run it

Needs Node.js 20+.

```bash
npm install
npm run import:schools -- data/sources/Tbl20240101.xlsx data/sources/Tbl20240102.xlsx
npm run dev
```

## Report a school

A school missing or wrong? [Open an issue](https://github.com/iammuqshid/schoolradius/issues/new/choose); see [CONTRIBUTING.md](CONTRIBUTING.md) for what to include.
No GitHub? Email muqshidm@gmail.com or WhatsApp [+94 71 781 7445](https://wa.me/94717817445) (messages only).

## Docs

[School data](docs/DATA.md) · [Publishing](docs/DEPLOY.md) · [Test report](docs/TEST-REPORT.md)

## Licence

[MIT](LICENSE) © Muqshid Mohamed. The SchoolRadius™ name and logo are not covered.
School list: Ministry of Education, Sri Lanka (2024). Locations: [Giga](https://giga.global) (UNICEF & ITU, CC BY 4.0) and [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
