// Copy to config.js and edit. config.js is git-ignored.
window.EKRAN = {
  place: 'Warszawa',               // label shown under the weather
  lat: 52.23, lon: 21.01,          // your location (2 decimals is enough, ~1 km)
  refreshMinutes: 60,              // weather + air quality refresh
  nightFrom: 22, nightTo: 6,       // dimmed night mode hours
  // [name, stream URL, optional logo path inside app/, e.g. 'logos/rmf.png']
  // Without a logo the tile shows the station's initials.
  stations: [
    ['RMF FM',    'https://rs101-krk.rmfstream.pl/rmf_fm'],
    ['Radio ZET', 'https://zt01.cdn.eurozet.pl/zet-net.mp3'],
    ['Chillizet', 'https://ch.cdn.eurozet.pl/chi-net.mp3']
  ]
};
