// Where the person seems to be, from their browser's language or, without a country in it, from their clock. Only to start
// with their own currency, paper and way of writing numbers: all of it can be changed, and nothing is asked or sent.
const COIN = { MX: 'MXN', US: 'USD', PR: 'USD', EC: 'USD', SV: 'USD', PA: 'USD', CU: 'CUP', CO: 'COP', AR: 'ARS', CL: 'CLP', PE: 'PEN', VE: 'VES', BO: 'BOB', PY: 'PYG', UY: 'UYU', BR: 'BRL', CR: 'CRC', GT: 'GTQ', HN: 'HNL', NI: 'NIO', DO: 'DOP', CA: 'CAD', GB: 'GBP', CH: 'CHF', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', IN: 'INR', KR: 'KRW', PH: 'PHP', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', TR: 'TRY', IL: 'ILS', ZA: 'ZAR', NG: 'NGN', KE: 'KES', MA: 'MAD', AE: 'AED', SA: 'SAR', SG: 'SGD', HK: 'HKD', TH: 'THB', ID: 'IDR', VN: 'VND' };
const EURO = 'AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK SM'.split(' ');
const LETTER = 'US CA MX PR CU CO CL VE CR GT HN NI SV PA DO PH'.split(' ');
export const COINS = [...new Set(['USD', 'EUR', 'MXN', 'CUP', ...Object.values(COIN)])];
// First part of the clock's name, or all of it.
const CLOCK = { 'America/Havana': 'CU', 'America/Bogota': 'CO', 'America/Santiago': 'CL', 'America/Punta_Arenas': 'CL', 'America/Lima': 'PE', 'America/Caracas': 'VE', 'America/La_Paz': 'BO', 'America/Asuncion': 'PY', 'America/Montevideo': 'UY', 'America/Costa_Rica': 'CR', 'America/Guatemala': 'GT', 'America/Tegucigalpa': 'HN', 'America/Managua': 'NI', 'America/El_Salvador': 'SV', 'America/Panama': 'PA', 'America/Santo_Domingo': 'DO', 'America/Puerto_Rico': 'PR', 'America/Guayaquil': 'EC', 'America/Sao_Paulo': 'BR', 'America/Buenos_Aires': 'AR', 'America/Argentina': 'AR', 'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES', 'Europe/London': 'GB', 'Europe/Lisbon': 'PT', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Rome': 'IT' };
for (const c of 'Mexico_City Cancun Merida Monterrey Matamoros Chihuahua Ciudad_Juarez Ojinaga Mazatlan Bahia_Banderas Hermosillo Tijuana'.split(' ')) CLOCK['America/' + c] = 'MX';
for (const c of 'New_York Chicago Denver Phoenix Los_Angeles Detroit Anchorage Indiana Kentucky Boise'.split(' ')) CLOCK['America/' + c] = 'US';
export function regionOf(languages = [], zone = '') {
  const clock = CLOCK[zone] || CLOCK[zone.split('/').slice(0, 2).join('/')], said = languages.map((l) => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?-([A-Z]{2})\b/.exec(l)?.[1]).filter(Boolean);
  // A browser that just says «es-ES» or «en-US» often sits elsewhere: there the clock knows better.
  if (clock && (!said[0] || said[0] === 'ES' || said[0] === 'US')) return clock;
  return said[0] || clock || '';
}
export const coinOf = (region) => COIN[region] || (EURO.includes(region) ? 'EUR' : 'USD');
export const paperOf = (region) => (LETTER.includes(region) ? 'letter' : 'a4');
export const localeOf = (lang, region) => (region ? `${lang}-${region}` : lang);
