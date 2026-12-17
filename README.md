# Improved Attendance – 42 Lyon

Unofficial Firefox / Chromium (Chrome, Brave, Edge, Arc…) extension for [attendance.42lyon.fr](https://attendance.42lyon.fr).
Not affiliated with or endorsed by 42 Lyon.

![The panel under the progress bar on the /me page](docs/screenshot.png)

On the **/me** page, a panel shows up under your progress bar:

- **Done / Goal / Left** for the month shown
- **Left today**: today's quota minus the hours you've already done today (session in progress included)
- **Per day**: how many hours you need on each of the next planned presence days to reach the goal
- **Current pace** (average per presence day so far) and an **end-of-month projection**
- **Remaining days**: click a day to say whether you're coming, and the per-day target updates right away.
  Weekends and French public holidays are off by default. A dot • marks a day you changed by hand.
- **Settings**: your usual presence days, and whether today counts as a remaining day

The panel follows the site's language (French or English).

### Privacy

The extension only reads numbers the page already shows. It makes no network requests, collects no data,
and keeps its settings in the browser (`storage.local`). It runs on `https://attendance.42lyon.fr/*` only.

## Install

Download the latest version from the [**Releases**](https://github.com/69Nesta/improved-attendance/releases/latest) page.

### Firefox

Click `improved-attendance-<version>.xpi` and accept the installation.
The file is signed by Mozilla and updates itself (Firefox reads `updates.json` from the latest release).

### Chrome / Brave / Edge / Arc

Chrome does not install extensions from outside the Chrome Web Store in one click, so it goes through developer mode:

1. Download `improved-attendance-<version>.zip` and unzip it
2. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`)
3. Turn on **Developer mode**
4. **Load unpacked** → pick the unzipped folder

There are no automatic updates on Chrome: repeat these steps with the new version
(or replace the folder's contents, then click ↻).

## Develop

- Chrome: load the `extension/` folder as above, or run `make run-chrome`
- Firefox: `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `extension/manifest.json`, or run `make run-firefox`

After changing the code, click ↻ on the extensions page, then reload the site's tab.

| Command | What it does |
|---|---|
| `make run-firefox` / `make run-chrome` | opens a fresh browser with the extension loaded (reloads on save) |
| `make lint` | checks the extension with Mozilla's linter |
| `make build` | creates `dist/improved-attendance-<version>.zip` |
| `make sign` | signs `dist/improved-attendance-<version>.xpi` locally (keys in `.env`, see `.env.example`) |
| `make release V=0.2.0` | bumps the version, commits, tags `v0.2.0` and pushes: the GitHub Action makes the release |

## Release

```sh
make release V=0.2.0
```

The [`release.yml`](.github/workflows/release.yml) GitHub Action runs on the tag. It:

1. checks that the tag matches the manifest version, then lints
2. builds the `.zip`
3. has addons.mozilla.org sign the `.xpi` on the **unlisted** channel: signed, but nothing is published on the store
4. writes `updates.json` for Firefox auto-updates
5. creates the GitHub release with the three files

**One-time setup**: add your AMO API keys ([addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/))
to the repository secrets, as `AMO_API_KEY` (JWT issuer) and `AMO_API_SECRET` (JWT secret):

```sh
gh secret set AMO_API_KEY
gh secret set AMO_API_SECRET
```

Each version can only be signed once: to fix a release, publish a new version.

## Layout

```
extension/
  manifest.json     Manifest V3, shared by Firefox and Chromium
  content.js        reads the hours on /me and draws the panel (fr/en)
  content.css       styles (reuses the site's CSS variables, dark theme included)
  _locales/         extension name and description (en, fr)
  icons/
scripts/
  build.sh          → dist/improved-attendance-<version>.zip
  sign.sh           → dist/improved-attendance-<version>.xpi (signed, unlisted)
  updates-json.py   → updates.json for Firefox updates
  make-icons.py     regenerates the icons (no dependencies)
.github/workflows/
  ci.yml            lint + build on every push
  release.yml       GitHub release on every v* tag
Makefile
```

## How it works

The site is a SvelteKit app: pages change without reloading. `content.js` watches the DOM (MutationObserver),
reads the `[aria-label="user progress"]` block and the `done / to do` pill just above it, finds the month shown
(text such as "décembre 2026" or "December 2026") and redraws the panel when something changes.
The language comes from the URL (`/fr/…`) or from `<html lang>`.

If the site changes its HTML, `readProgress()`, `detectMonth()` and `detectLang()` in `content.js` are the places to update.

## License

MIT, see [LICENSE](LICENSE).
