// Tests for the app script in app/index.html: air quality sources, IMGW warnings, the rain sentence, remote keys and night hours.
// Runs the inline <script> in a bare sandbox with fake DOM, network and audio. No dependencies.
// Run: node --test tools/test_app.js
'use strict';
process.env.TZ = 'Europe/Warsaw';   // the app shows local time; CI runs in UTC
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
const SCRIPT = html.split('\n<script>\n')[1].split('\n</script>')[0];

function element() {
  const e = {
    innerHTML: '', textContent: '', className: '', style: {}, addEventListener() {}, setAttribute() {},
    insertAdjacentHTML(_, h) { e.innerHTML += h; },
    // only the air quality tag is looked up by class
    getElementsByClassName(c) {
      if (e.innerHTML.indexOf('class="' + c) < 0) return [];
      return [{ parentNode: { removeChild() { e.innerHTML = e.innerHTML.replace(/<span class="tag[^]*?<\/span>/, ''); } } }];
    },
  };
  return e;
}

// routes: url fragment -> JSON body (200), a number (that HTTP status) or null (network error)
// now: optional timestamp the app sees as the current time
function start(config, routes, now) {
  const els = {}, keys = [];
  const ctx = {
    document: {
      getElementById: (id) => els[id] || (els[id] = element()),
      addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); },
      body: { className: '', style: {} },
    },
    localStorage: { getItem: () => null, setItem() {} },
    // fire(type) runs the app's handler for that audio event; plays counts play() calls
    Audio: function () {
      const on = {};
      return { plays: 0, addEventListener(type, fn) { on[type] = fn; }, fire(type) { on[type](); },
               play() { this.plays++; }, pause() {}, removeAttribute() {}, load() {} };
    },
    XMLHttpRequest: function () {
      const x = this;
      x.open = (_, url) => { x.url = url; };
      x.send = () => {
        const hit = Object.keys(ctx.routes).find((k) => x.url.indexOf(k) >= 0);
        const r = hit ? ctx.routes[hit] : null;
        if (r === null) return x.onerror();
        x.status = typeof r === 'number' ? r : 200;
        x.responseText = JSON.stringify(r);
        x.onload();
      };
    },
    setTimeout: () => 1, clearTimeout() {}, setInterval() {},
    routes,
  };
  ctx.window = ctx;
  if (now) ctx.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } };
  ctx.EKRAN = config;
  vm.createContext(ctx);
  vm.runInContext(SCRIPT, ctx);
  return { ctx, el: (id) => els[id], press: (k) => keys.forEach((fn) => fn({ keyCode: k, preventDefault() {} })) };
}

const FORECAST = {
  current: { temperature_2m: 3.4, apparent_temperature: 1, weather_code: 3, wind_speed_10m: 12, is_day: 1 },
  daily: { time: ['2026-12-08', '2026-12-09'], weather_code: [3, 61], temperature_2m_max: [5, 6], temperature_2m_min: [-1, 2],
           precipitation_probability_max: [10, 80], sunrise: ['2026-12-08T07:40'], sunset: ['2026-12-08T15:30'] },
};
const GIOS_OK = {
  'aqindex/getIndex': { AqIndex: { 'Wartość indeksu': 1 } },
  'station/sensors': { 'Lista stanowisk pomiarowych dla podanej stacji': [{ 'Wskaźnik - kod': 'PM2.5', 'Identyfikator stanowiska': 5 }] },
  'data/getData/5': { 'Lista danych pomiarowych': [{ 'Wartość': null }, { 'Wartość': 12.4 }] },
};
const MODEL_OK = { 'air-quality-api': { current: { european_aqi: 45, pm2_5: 20.2 } } };
const MODEL_DOWN = { 'air-quality-api': 503 };

test('GIOŚ answers: official index with measured PM2.5', () => {
  const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST }, GIOS_OK, MODEL_DOWN));
  assert.match(app.el('meta').innerHTML, /Powietrze<span class="m">dobry · PM2\.5 12 · GIOŚ/);
});

test('GIOŚ down: falls back to the model', () => {
  const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST, 'aqindex/getIndex': 500 }, MODEL_OK));
  assert.match(app.el('meta').innerHTML, /Powietrze<span class="m">umiarkowana · PM2\.5 20 · model/);
});

test('GIOŚ answers without an index: falls back to the model', () => {
  for (const v of [null, -1]) {
    const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST, 'aqindex/getIndex': { AqIndex: { 'Wartość indeksu': v } } }, MODEL_OK));
    assert.match(app.el('meta').innerHTML, /umiarkowana · PM2\.5 20 · model/);
  }
});

test('GIOŚ: the PM2.5 number does not blink on refresh, and turns into a dash when the station has no reading', () => {
  const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST }, GIOS_OK));
  const el = app.el('ePm'), shown = [];
  Object.defineProperty(el, 'textContent', { get: () => shown[shown.length - 1], set: (v) => shown.push(v) });
  app.ctx.loadAll();
  assert.equal(shown.join(), '12');
  const NO_SENSOR = { 'station/sensors': { x: [{ 'Wskaźnik - kod': 'NO2', 'Identyfikator stanowiska': 6 }] } };
  for (const broken of [{ 'data/getData/5': 500 }, { 'data/getData/5': { 'Lista danych pomiarowych': [{ 'Wartość': null }] } }, NO_SENSOR]) {
    app.ctx.routes = Object.assign({ forecast: FORECAST }, GIOS_OK);
    app.ctx.loadAll();
    assert.equal(el.textContent, 12);                 // a good number first, so the dash is not left from the round before
    app.ctx.giosPm25 = null;
    app.ctx.routes = Object.assign({ forecast: FORECAST }, GIOS_OK, broken);
    app.ctx.loadAll();
    assert.strictEqual(el.textContent, '—');
    assert.strictEqual(app.el('eAirTxt').textContent, 'dobra');   // the index itself still shows
  }
});

test('both air sources down after a good reading: the old tag goes away', () => {
  const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST }, GIOS_OK));
  assert.match(app.el('meta').innerHTML, /Powietrze/);
  app.ctx.routes = Object.assign({ forecast: FORECAST, 'aqindex/getIndex': null }, MODEL_DOWN);
  app.ctx.loadAll();
  assert.doesNotMatch(app.el('meta').innerHTML, /Powietrze/);
  assert.match(app.el('meta').innerHTML, /Odczuwalna/);   // the weather itself still shows
});

test('remote: Play only starts, Play/Pause toggles', () => {
  const app = start({ stations: [['Radio', 'https://example.invalid/stream']] }, { forecast: FORECAST, 'air-quality-api': MODEL_OK['air-quality-api'] });
  const PLAY = 415, PLAY_PAUSE = 10252;
  app.press(PLAY);
  assert.strictEqual(app.ctx.playing, 0);
  app.press(PLAY);
  assert.strictEqual(app.ctx.playing, 0, 'Play on a playing station must not stop it');
  app.press(PLAY_PAUSE);
  assert.strictEqual(app.ctx.playing, -1);
  app.press(PLAY_PAUSE);
  assert.strictEqual(app.ctx.playing, 0);
});

test('remote: after the stream drops, OK, Play and Play/Pause restart it instead of stopping', () => {
  const app = start({ stations: [['Radio', 'https://example.invalid/stream']] }, { forecast: FORECAST, 'air-quality-api': MODEL_OK['air-quality-api'] });
  const OK = 13, PLAY = 415, PLAY_PAUSE = 10252;
  for (const [key, event] of [[OK, 'ended'], [PLAY, 'error'], [PLAY_PAUSE, 'ended']]) {
    app.press(OK);                                   // start (or restart after the previous round)
    const plays = app.ctx.audio.plays;
    app.ctx.audio.fire(event);
    app.press(key);
    assert.strictEqual(app.ctx.playing, 0, 'key ' + key + ' after ' + event + ' must not stop the radio');
    assert.strictEqual(app.ctx.audio.plays, plays + 1, 'key ' + key + ' after ' + event + ' must reconnect');
    app.ctx.audio.fire('playing');
    app.press(OK);                                   // a working stream: OK still turns it off
    assert.strictEqual(app.ctx.playing, -1);
  }
});

test('night hours wrap past midnight: auto theme is dark at 23:00 and 05:00, light at 12:00', () => {
  const at = (h) => start({ nightFrom: 22, nightTo: 6 }, { forecast: FORECAST }, new Date(2026, 11, 9, h, 0).getTime());
  assert.match(at(23).ctx.document.body.className, /\bdark\b/);
  assert.match(at(5).ctx.document.body.className, /\bdark\b/);
  assert.doesNotMatch(at(12).ctx.document.body.className, /\bdark\b/);
});

test('evening: auto theme turns red at 21:00 and back at nightTo, also when night starts earlier', () => {
  for (const nightFrom of [20, 22]) {
    const at = (h) => start({ nightFrom, nightTo: 6 }, { forecast: FORECAST }, new Date(2026, 11, 9, h, 0).getTime()).ctx.document.body.className;
    for (const h of [21, 23, 5]) assert.match(at(h), /\bevening\b/);
    for (const h of [6, 12, 20]) assert.doesNotMatch(at(h), /\bevening\b/);
  }
});

test('evening: at night the idle clock replaces the tiles, and the first key only wakes the screen', () => {
  const app = start({ nightFrom: 22, nightTo: 6 }, { forecast: FORECAST }, new Date(2026, 11, 9, 23, 0).getTime());
  app.ctx.idle = true; app.ctx.applyClasses();
  assert.match(app.ctx.document.body.className, /\bnight\b/);
  assert.doesNotMatch(app.ctx.document.body.className, /\bevening\b/);
  app.press(38);
  assert.match(app.ctx.document.body.className, /\bevening\b/);
  assert.strictEqual(app.ctx.onBtn, false);
});

test('remote: Up goes to the theme button, OK there changes the theme, Down goes back to the radio', () => {
  const app = start({ stations: [['Radio', 'https://example.invalid/stream']] }, { forecast: FORECAST }, new Date(2026, 11, 9, 12, 0).getTime());
  const UP = 38, DOWN = 40, OK = 13;
  app.press(UP);
  assert.strictEqual(app.ctx.theme, 'auto', 'Up alone must not change the theme');
  for (const name of ['light', 'dark', 'evening', 'auto']) {
    app.press(OK);
    assert.strictEqual(app.ctx.theme, name);
    assert.strictEqual(app.ctx.playing, -1, 'OK on the button must not start the radio');
  }
  app.press(DOWN);
  app.press(OK);
  assert.strictEqual(app.ctx.theme, 'auto');
  assert.strictEqual(app.ctx.playing, 0);
});

test('evening air tile: measured PM2.5 and the index step, dashes when both sources are down', () => {
  const app = start({ giosStation: 400 }, Object.assign({ forecast: FORECAST }, GIOS_OK));
  assert.equal(app.el('ePm').textContent, 12);
  assert.strictEqual(app.el('eAirTxt').textContent, 'dobra');
  assert.strictEqual(app.el('eScale').innerHTML, '<i class="lo"></i><i class="on"></i><i></i><i></i><i></i><i></i>');
  app.ctx.routes = Object.assign({ forecast: FORECAST, 'aqindex/getIndex': null }, MODEL_DOWN);
  app.ctx.loadAll();
  assert.strictEqual(app.el('ePm').textContent, '—');
  assert.doesNotMatch(app.el('eScale').innerHTML, /on/);
});

test('evening tiles: the forecast is filled in and the dial shows the time', () => {
  const app = start({}, { forecast: FORECAST }, new Date(2026, 11, 9, 21, 30).getTime());
  assert.match(app.el('eDays').innerHTML, />Jutro<.*>80%<.*>6°<.*>2°</);
  const hands = {};
  for (const id of ['hH', 'hM', 'hS']) app.el(id).setAttribute = (_, v) => { hands[id] = v; };
  app.ctx.tick();
  assert.deepStrictEqual(hands, { hH: 'rotate(285)', hM: 'rotate(180)', hS: 'rotate(0)' });
  assert.strictEqual(app.el('eDate').textContent, 'ŚR 9');
});

test('remote: 10 seconds after the last key the focus goes back from the theme button to the stations', () => {
  const app = start({ stations: [['Radio', 'https://example.invalid/stream']] }, { forecast: FORECAST }, new Date(2026, 11, 9, 12, 0).getTime());
  let idle = null;
  app.ctx.setTimeout = (fn, ms) => { if (ms === 10000) idle = fn; return 1; };
  app.press(38);
  assert.match(app.ctx.document.body.className, /\bbtn\b/);
  idle();
  assert.doesNotMatch(app.ctx.document.body.className, /\bbtn\b/);
  app.press(13);
  assert.strictEqual(app.ctx.theme, 'auto');
  assert.strictEqual(app.ctx.playing, 0);
});

test('evening radio: initials until the red logo is ready, also when the logo file is missing', () => {
  const app = start({ stations: [['Radio Test', 'https://example.invalid/s', 'logos/x.png']] }, { forecast: FORECAST }, new Date(2026, 11, 9, 12, 0).getTime());
  let img = null;
  app.ctx.Image = function () { img = this; };
  app.ctx.tick();
  assert.strictEqual(img, null, 'no logo work outside the evening theme');
  app.ctx.theme = 'evening';
  app.ctx.tick();
  assert.match(app.el('eLogo').innerHTML, />RT</);
  app.ctx.redLogo = () => 'data:red';
  img.onload();
  assert.match(app.el('eLogo').innerHTML, /src="data:red"/);
});

// IMGW warnings: the clock reads 2026-12-15 18:00
const NOW = new Date(2026, 11, 15, 18, 0).getTime();
const warn = (stopien, nazwa, od, doo, teryt) =>
  ({ nazwa_zdarzenia: nazwa, stopien: String(stopien), obowiazuje_od: od, obowiazuje_do: doo, tresc: 'Gołoledź.\r\n', teryt });

test('IMGW: the highest warning for the county shows, others count as +n', () => {
  const app = start({ imgwTeryt: '1261' }, { forecast: FORECAST, warningsmeteo: [
    warn(1, 'Opady marznące', '2026-12-15 17:00:00', '2026-12-16 02:00:00', ['1261', '1263']),
    warn(2, 'Silny wiatr', '2026-12-16 06:00:00', '2026-12-16 20:00:00', ['1261']),
    warn(3, 'Burze', '2026-12-15 12:00:00', '2026-12-15 20:00:00', ['1465']),        // another county
    warn(3, 'Mróz', '2026-12-14 12:00:00', '2026-12-15 17:00:00', ['1261']),          // already over
  ] }, NOW);
  assert.strictEqual(app.el('alert').className, 'show');
  assert.strictEqual(app.el('alertName').textContent, 'Silny wiatr');
  assert.strictEqual(app.el('alertLv').textContent, 'Ostrzeżenie 2. stopnia');
  assert.strictEqual(app.el('alertWhen').textContent, 'od jutra 6:00 do jutra 20:00 · +1');
  assert.strictEqual(app.el('alertTxt').textContent, 'Gołoledź. ');
  assert.strictEqual(app.el('eAlert').className, 'show');   // the evening tile shows the same warning
  assert.strictEqual(app.el('eAlertName').textContent, 'Silny wiatr · 2.\u00a0stopień');
  assert.strictEqual(app.el('eAlertWhen').textContent, app.el('alertWhen').textContent);
});

test('IMGW down: only IMGW is asked again after 2 minutes', () => {
  const app = start({ imgwTeryt: '1261' }, Object.assign({ forecast: FORECAST, warningsmeteo: [] }, MODEL_OK), NOW);
  const timers = [], urls = [], Xhr = app.ctx.XMLHttpRequest;
  app.ctx.setTimeout = (fn, ms) => { if (ms === 120000) timers.push(fn); return 1; };
  app.ctx.routes = Object.assign({ forecast: FORECAST, warningsmeteo: null }, MODEL_OK);
  app.ctx.loadAll();
  assert.strictEqual(timers.length, 1);
  app.ctx.XMLHttpRequest = function () { Xhr.call(this); const open = this.open; this.open = (m, url) => { urls.push(url); open(m, url); }; };
  timers[0]();
  assert.strictEqual(urls.length, 1);
  assert.match(urls[0], /warningsmeteo/);
  assert.strictEqual(timers.length, 2, 'and again, as long as it is down');
});

test('IMGW: a known warning stays when IMGW is down, and goes away when it runs out or is withdrawn', () => {
  const app = start({ imgwTeryt: '1261' }, { forecast: FORECAST, warningsmeteo: [
    warn(1, 'Opady marznące', '2026-12-15 17:00:00', '2026-12-15 22:00:00', ['1261']),
  ] }, NOW);
  assert.strictEqual(app.el('alertWhen').textContent, 'do 22:00');
  app.ctx.routes = { forecast: FORECAST, warningsmeteo: null };
  app.ctx.loadAll();
  assert.strictEqual(app.el('alert').className, 'show');
  app.ctx.warnings[0].obowiazuje_do = '2026-12-15 17:59:00';
  app.ctx.showWarning();
  assert.strictEqual(app.el('alert').className, '');
  assert.strictEqual(app.el('eAlert').className, '');
  const none = start({ imgwTeryt: '1261' }, { forecast: FORECAST, warningsmeteo: [] }, NOW);
  assert.strictEqual(none.el('alert').className, '');
});

// rain sentence: 2026-12-15 12:20 UTC, forecast time zone UTC+1, so the 12 hours start at 13
const RAIN_AT = Date.UTC(2026, 11, 15, 12, 20);
// falls: { hour: [mm, %, code] } for the hour that STARTS then; the API puts it in the next entry
function hourly(falls) {
  const h = { time: [], precipitation: [], precipitation_probability: [], weather_code: [] };
  for (let i = 0; i < 48; i++) {
    const [mm, pr, code] = falls[i - 1] || [0, 5, 3];
    h.time.push(new Date(Date.UTC(2026, 11, 15, i)).toISOString().slice(0, 16));
    h.precipitation.push(mm); h.precipitation_probability.push(pr); h.weather_code.push(code);
  }
  return Object.assign({ utc_offset_seconds: 3600, hourly: h }, FORECAST);
}
const rainApp = (falls) => start({}, { forecast: hourly(falls) }, RAIN_AT);

test('rain: the sentence says when it rains, for each shape of the day', () => {
  const R = [0.4, 80, 61], S = [0.4, 80, 73], T = [0.4, 80, 95], I = [0.4, 80, 66];
  const cases = [
    [{ 15: R, 16: [2, 90, 63], 17: R }, 'Deszcz ok. 15:00–18:00, najmocniej ok. 16:00'],
    [{ 13: R, 14: R }, 'Deszcz do ok. 15:00'],
    [{ 23: S, 24: S }, 'Śnieg od ok. 23:00'],
    [{ 14: R, 18: R }, 'Deszcz ok. 14:00–15:00, potem znów ok. 18:00'],
    [{ 14: R, 18: T, 19: T }, 'Deszcz ok. 14:00–15:00, potem burza ok. 18:00'],
    [{ 14: R, 18: S }, 'Deszcz ok. 14:00–15:00, potem śnieg ok. 18:00'],
    [{ 14: R, 15: R, 16: T, 17: R }, 'Deszcz ok. 14:00–18:00, burza ok. 16:00'],   // one hour of storm is not a storm all day
    [{ 14: T, 15: R, 16: T, 17: T }, 'Deszcz ok. 14:00–18:00, burza ok. 14:00 i ok. 16:00–18:00'],
    [{ 14: T, 15: T }, 'Burza ok. 14:00–16:00'],
    [{ 14: R, 16: R, 17: I, 20: T }, 'Deszcz ok. 14:00–15:00, potem znów ok. 16:00, marznący deszcz ok. 17:00, burza ok. 20:00'],
    [{ 15: [0.05, 11, 66] }, 'Marznący deszcz ok. 15:00–16:00'],   // a hazard counts even as a trace
    [{ 16: [0.08, 18, 71], 17: [0.05, 11, 71] }, 'Możliwe opady ok. 16:00'],   // a trace of snow is not "Bez opadów"
    [{ 22: R, 23: S }, 'Deszcz ze śniegiem ok. 22:00–0:00'],
    [{ 15: [0, 80, 3] }, 'Opady ok. 15:00–16:00'],
    [{ 14: [0, 50, 3], 15: [0, 60, 3] }, 'Możliwe opady ok. 15:00'],
    [{ 14: R, 15: [0, 60, 3], 16: [0, 55, 3] }, 'Deszcz ok. 14:00–15:00'],   // a chance alone does not make the rain longer
    [{ 15: [0, 30, 3] }, 'Raczej bez opadów do 1:00'],
    [{ 12: R, 25: R }, 'Bez opadów do 1:00'],              // already over, and past the 12 hours
    [Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, R])), 'Deszcz co najmniej do 1:00'],
  ];
  for (const [falls, text] of cases) {
    const app = rainApp(falls);
    assert.strictEqual(app.el('rain').textContent.replace(/\u00a0/g, ' '), text);
    assert.strictEqual(app.el('eRain').textContent, app.el('rain').textContent);   // the evening tile says the same
  }
});

test('rain: the sentence moves on with the clock', () => {
  const app = rainApp({ 13: [1, 80, 61] });
  assert.match(app.el('rain').textContent, /^Deszcz/);
  app.ctx.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [RAIN_AT + 36e5])); } };
  app.ctx.tick();
  assert.match(app.el('rain').textContent, /^Bez opadów/);
});

test('rain: without hourly data the sentence hides and the rest of the weather still shows', () => {
  const app = start({}, Object.assign({ forecast: FORECAST }, MODEL_OK), RAIN_AT);
  assert.strictEqual(app.el('rain').textContent, '');
  assert.match(app.el('meta').innerHTML, /Odczuwalna/);
  assert.strictEqual(app.el('status').className, '');
});

test('rain: hours match the clock on the screen across a clock change', () => {
  // first entry's UTC time, offset the API uses for all its labels, hour (UTC) of the rain
  const at = (utc0, offset, rainUtc, now) => {
    const h = { time: [], precipitation: [], precipitation_probability: [], weather_code: [] };
    for (let i = 0; i < 48; i++) {
      const t = utc0 + i * 36e5, wet = t - 36e5 === rainUtc;
      h.time.push(new Date(t + offset * 1000).toISOString().slice(0, 16));
      h.precipitation.push(wet ? 1 : 0); h.precipitation_probability.push(wet ? 80 : 5); h.weather_code.push(wet ? 61 : 3);
    }
    const app = start({}, { forecast: Object.assign({ utc_offset_seconds: offset, hourly: h }, FORECAST) }, now);
    return app.el('rain').textContent.replace(/\u00a0/g, ' ');
  };
  // spring 2027-03-28: 05:00 UTC is 7:00, autumn 2027-10-31: 05:00 UTC is 6:00
  assert.strictEqual(at(Date.UTC(2027, 2, 26, 23), 3600, Date.UTC(2027, 2, 28, 5), Date.UTC(2027, 2, 27, 19)), 'Deszcz ok. 7:00–8:00');
  assert.strictEqual(at(Date.UTC(2027, 9, 29, 22), 7200, Date.UTC(2027, 9, 31, 5), Date.UTC(2027, 9, 30, 19)), 'Deszcz ok. 6:00–7:00');
});
