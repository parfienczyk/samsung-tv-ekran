# samsung-tv-ekran

[![CI](https://github.com/parfienczyk/samsung-tv-ekran/actions/workflows/ci.yml/badge.svg)](https://github.com/parfienczyk/samsung-tv-ekran/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/parfienczyk/samsung-tv-ekran)](https://github.com/parfienczyk/samsung-tv-ekran/releases/latest)
[![License: MIT](https://img.shields.io/github/license/parfienczyk/samsung-tv-ekran)](LICENSE)
![Samsung Tizen 5+](https://img.shields.io/badge/Samsung-Tizen%205%2B-1428A0)
![Apple Silicon, no Rosetta](https://img.shields.io/badge/macOS-Apple%20Silicon%2C%20no%20Rosetta-555)

A full-screen **clock, weather and internet radio** app for Samsung Smart TVs (Tizen), plus a way to
sign and install it **from an Apple Silicon Mac without Tizen Studio's IDE and without Rosetta**.

![Ekran on a TV, example config (Warsaw)](docs/screenshot.png)

![The evening theme](docs/screenshot-evening.png)

Built for and tested on a 2019 **Samsung UE43RU7402U (Tizen 5.0)**. The on-screen text is Polish.

## Features

- tvOS-style layout: a small clock and date in the top-left corner, the theme button in the top-right corner, the weather
  below and the stations at the bottom.
- Current weather, sunrise and sunset, and the next 5 days in an editorial table with temperature range bars coloured by temperature
  ([Open-Meteo](https://open-meteo.com), no API key).
- One sentence saying when rain or snow is expected in the next 12 hours, e.g. "Deszcz ok. 15:00–18:00".
- Air quality. In Poland: the official index and measured PM2.5 from the nearest [GIOŚ](https://powietrze.gios.gov.pl)
  station (set `giosStation`). Elsewhere, or when GIOŚ does not answer: European AQI from the CAMS model (Open-Meteo).
  The label shows which source it used.
- Weather warnings in Poland from [IMGW](https://danepubliczne.imgw.pl) for your county (set `imgwTeryt`): one quiet line
  above the weather with the level, the event, when it starts or ends and the forecaster's text. It shows only while a
  warning is in force or coming.
- Internet radio row of 5:3 tiles like tvOS app icons (logo or initials). The focused tile lifts and shows its name,
  the playing one shows a live indicator. It scrolls sideways for any number of stations.
  Use ←/→ to pick a station, OK or Play/Pause to start and stop, 1–9 to play a station directly.
- Themes: automatic (dark during configurable night hours, the evening theme from `eveningFrom`), always light, always dark
  or always evening. Up on the remote goes to the button in the top-right corner, OK there changes the theme and Down goes
  back to the stations. The TV remembers the choice.
- Evening theme: red on black, in five large tiles: weather, an analog clock, PM2.5, the radio with a recoloured logo and the next 5 days.
- Night: with the automatic theme, 10 seconds after the last key at night only a dim red clock stays, grown larger
  (like iPhone StandBy), with a dim line for what is playing. The first key brings the screen back. By day the station row always stays.
- Subtle pixel shift every 2 minutes.
- Blocks the TV's own screensaver while the app is open.
- Written for the old Tizen 5 browser engine: ES5, no flex `gap`, no build step.

The app is not a system screensaver, because Tizen doesn't allow third-party ones. It's an app you open,
and Back closes it.

## Configure

```sh
cp app/config.example.js app/config.js     # git-ignored
```

Set your place name, `lat`/`lon`, the default theme and night hours, an optional footer signature and
your stations in `app/config.js`. For a station
logo, put the image in `app/logos/` (git-ignored) and add its path as the third item. Stream URLs can be
found on [radio-browser.info](https://www.radio-browser.info).

To find your nearest GIOŚ station id (put your own `lat`/`lon` in the command):
```sh
curl -s 'https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll?size=500' | python3 -c "import json,sys,math; lat,lon=52.23,21.01; s=json.load(sys.stdin)['Lista stacji pomiarowych']; [print(x['Identyfikator stacji'], x['Nazwa stacji']) for x in sorted(s,key=lambda x:math.hypot(float(x['WGS84 φ N'])-lat,(float(x['WGS84 λ E'])-lon)*0.6))[:3]]"
```

For IMGW warnings set `imgwTeryt` to your county's (powiat) 4-digit TERYT code: the first four digits of your
gmina's code in [TERYT](https://eteryt.stat.gov.pl), for example `1465` for Warszawa or `1261` for Kraków.

To preview, open `app/index.html` in a desktop browser (add `?theme=light`, `?theme=dark` or `?theme=evening` to force a theme). A desktop browser blocks the GIOŚ API (CORS), so the
preview always shows the model data.

## Install on the TV

### 1. TV: Developer Mode
Open **Apps**, type `1 2 3 4 5` on the remote, turn **Developer mode** on and set **Host PC IP** to
your Mac's IP. Then restart the TV.

### 2. Mac: tools (Apple Silicon, no Rosetta)
- Java: `brew install openjdk@17`
- Samsung's `tizen` CLI is Java, so it runs natively. Download these packages from
  `https://download.tizen.org/sdk/tizenstudio/official/binary/`:
  - `new-common-cli_2.5.107_macos-64.zip`
  - `new-web-cli_2.5.107_macos-64.zip`
  - `sdk-utils_0.2.26_macos-64.zip`
  - `sdk-utils-core_0.2.26_macos-64.zip`

  Then:
  ```sh
  mkdir -p ~/tizen-studio ~/tizen-studio-data
  for z in *.zip; do unzip -q -o "$z" -d x; done && cp -R x/data/. ~/tizen-studio/
  printf 'TIZEN_SDK_INSTALLED_PATH=%s\nTIZEN_SDK_DATA_PATH=%s\nJDK_PATH=\n' ~/tizen-studio ~/tizen-studio-data > ~/tizen-studio/sdk.info
  export PATH=/opt/homebrew/opt/openjdk@17/bin:$PATH
  ~/tizen-studio/tools/ide/bin/tizen cli-config "profiles.path=$HOME/tizen-studio-data/profile/profiles.xml"
  ```
- Samsung's `sdb` is an Intel binary and isn't needed. `tools/install_wgt.py` speaks SDB (port 26101)
  in pure Python.

### 3. Samsung certificate (once a year)
You need your TV's DUID (a device ID the certificate is bound to):
```sh
python3 -I tools/install_wgt.py --duid 192.168.1.50      # your TV's IP
pip3 install cryptography
python3 -I tools/make_cert.py <DUID> --out ~/tizen-studio-data/keystore/ekran
```
This opens the Samsung account sign-in in your browser. The token goes to `localhost:4794` and stays
in memory. Then register the signing profile:
```sh
PW=$(cat ~/tizen-studio-data/keystore/ekran/password.txt)
~/tizen-studio/tools/ide/bin/tizen security-profiles add -n Ekran -f \
  -a ~/tizen-studio-data/keystore/ekran/author.p12 -p "$PW" \
  -d ~/tizen-studio-data/keystore/ekran/distributor.p12 -dp "$PW"
```
The certificates are valid for one year. Updates must be signed with the same author certificate. With
a new one, uninstall the app from the TV first. To renew, pass a new `--out` folder: the script refuses
to overwrite an existing `author.p12`, so the old keys stay until the new ones work.

### 4. Deploy
```sh
echo 'TV_IP=192.168.1.50' > tools/tv.env    # optional, git-ignored
tools/deploy.sh                            # or: tools/deploy.sh 192.168.1.50
```
It packages and signs `app/` and installs the result. Then it opens the app on the TV. The package
and app ids come from `app/config.xml`.

## Tips

- Tests: `python3 -I -m unittest discover -s tools` (certificate script) and `node --test tools/test_app.js`
  (the app: air quality sources, remote keys and night hours, no dependencies).
- **Autostart:** "Autorun Last App" on 2019 and 2020 Samsung TVs doesn't reopen sideloaded apps. Move
  the app to the first spot on the Home bar instead.
- Sideloaded apps usually keep working after Developer Mode is turned off. A factory reset removes them.

## Releasing

1. Bump `version` in `app/config.xml` (e.g. `1.0.1`) and commit.
2. Tag and push:
   ```sh
   git tag -a v1.0.1 -m "v1.0.1"
   git push --follow-tags
   ```
CI runs the tests and checks that the tag matches the version in `app/config.xml`. Then it creates a
GitHub release with generated notes. There is no `.wgt` attached, because every TV needs a package signed
with its owner's own Samsung certificate.

## Credits

- SDB client: [free-my-tv](https://github.com/simbasjungles/free-my-tv) `tizen/install.py`, MIT, see
  `tools/vendor/LICENSE-free-my-tv`.
- Certificate script: based on [samsung-tizen-clock-app](https://github.com/anandhuremanan/samsung-tizen-clock-app)
  `tools/make_samsung_cert.py`, MIT, see `tools/vendor/LICENSE-tv-clock`. This version fixes the parsing
  of Samsung's sign-in callback.
- Weather and air quality: [Open-Meteo](https://open-meteo.com) (CC BY 4.0). Air quality measurements in Poland:
  [GIOŚ](https://powietrze.gios.gov.pl) (Główny Inspektorat Ochrony Środowiska).
- Fonts (bundled in `app/fonts/`, SIL Open Font License 1.1): [Geist](https://github.com/vercel/geist-font), and [Inter Display](https://github.com/rsms/inter) for the clock digits.
- Weather icons: [Phosphor Icons](https://phosphoricons.com), Bold weight, MIT, see `app/LICENSE-phosphor-icons`.
- Not affiliated with Samsung. Radio stream URLs and station names belong to their broadcasters.

## License

MIT, see [LICENSE](LICENSE).
