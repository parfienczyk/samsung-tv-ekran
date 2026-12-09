// Tests for the app script in app/index.html: air quality sources and remote keys.
// Runs the inline <script> in a bare sandbox with fake DOM, network and audio. No dependencies.
// Run: node --test tools/test_app.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
const SCRIPT = html.split('\n<script>\n')[1].split('\n</script>')[0];

function element() {
  const e = {
    innerHTML: '', textContent: '', className: '', style: {}, addEventListener() {},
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
function start(config, routes) {
  const els = {}, keys = [];
  const ctx = {
    document: {
      getElementById: (id) => els[id] || (els[id] = element()),
      addEventListener: (type, fn) => { if (type === 'keydown') keys.push(fn); },
      body: { className: '', style: {} },
    },
    localStorage: { getItem: () => null, setItem() {} },
    Audio: function () { return { addEventListener() {}, play() {}, pause() {}, removeAttribute() {}, load() {} }; },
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
  assert.strictEqual(app.ctx.grajaca, 0);
  app.press(PLAY);
  assert.strictEqual(app.ctx.grajaca, 0, 'Play on a playing station must not stop it');
  app.press(PLAY_PAUSE);
  assert.strictEqual(app.ctx.grajaca, -1);
  app.press(PLAY_PAUSE);
  assert.strictEqual(app.ctx.grajaca, 0);
});
