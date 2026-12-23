// Copy to config.js and edit. config.js is git-ignored.
window.EKRAN = {
  place: 'Warszawa',               // label above the clock
  // signature: 'ABC',            // optional footer text with a heart
  lat: 52.23, lon: 21.01,          // your location (2 decimals is enough, ~1 km)
  // giosStation: 400,            // Poland only: nearest GIOS station id for measured air quality (see README)
  // imgwTeryt: '1465',           // Poland only: your county's TERYT code for IMGW weather warnings (1465 = Warszawa)
  refreshMinutes: 60,              // weather + air quality refresh
  theme: 'auto',                   // 'auto' (dark during night hours), 'light', 'dark' or 'evening'; the button in the top-right corner changes it
  nightFrom: 22, nightTo: 6,       // night hours for the 'auto' theme
  eveningFrom: 21,                 // 'auto' shows the red evening layout from this hour until nightTo
  // [name, stream URL, optional logo path inside app/, e.g. 'logos/rmf.png']
  // Without a logo the tile shows the station's initials.
  stations: [
    ['RMF FM',    'https://rs101-krk.rmfstream.pl/rmf_fm'],
    ['Radio ZET', 'https://zt01.cdn.eurozet.pl/zet-net.mp3'],
    ['Chillizet', 'https://ch.cdn.eurozet.pl/chi-net.mp3'],
    ['Radio 357', 'https://stream.radio357.pl/'],
    ['Nowy Świat', 'https://stream.nowyswiat.online/mp3'],
    ['TOK FM', 'https://radiostream.pl/tuba10-2.mp3'],
    ['RMF Classic', 'https://rs203-krk.rmfstream.pl/rmf_classic']
  ]
};
