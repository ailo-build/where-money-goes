// Which group a movement belongs to, from the words on it, in Spanish and in English. The person's own corrections always win.
import { fold } from './cells.js';
export const GROUPS = ['home', 'bills', 'food', 'eat', 'move', 'health', 'shop', 'fun', 'learn', 'trip', 'family', 'fees', 'cash', 'card', 'send', 'other'];
// Written the way banks cut them: a word matches from its start. «=word» only matches whole.
const WORDS = {
  fees: '=comision comisiones =interes intereses interest =fee =fees =iva cobro_iva mantenimiento_de_cuenta manejo_de_cuenta anualidad annual_fee overdraft sobregiro late_fee service_charge foreign_transaction recargo gravamen 4x1000 itbis =itf seguro_de_desgravamen',
  cash: 'cajero retiro_en retiro_efectivo retiro_atm retiro_cajero retiro_de_efectivo atm_withdrawal =atm cash_withdrawal cash_advance disposicion_de_efectivo reintegro disposicion_efectivo efectivo_en',
  home: 'renta_ =renta =rent alquiler arriendo arrendamiento hipoteca mortgage landlord property_management apartments apartamento condominio administracion_edificio comunidad_propietarios comunidad_de_propietarios hoa_ home_insurance seguro_hogar ferreteria hardware home_depot lowes leroy_merlin sodimac ikea mueble furniture',
  bills: 'luz_ =luz =cfe electric energia energy endesa iberdrola naturgy edenor edesur enel gas_natural gas_bill =gas metrogas aguas_ =agua agua_ water_ sewer acueducto canal_de_isabel telefon telmex telcel movistar vodafone orange_ claro_ =claro entel tigo personal_flow izzi totalplay megacable internet broadband verizon at&t t-mobile tmobile comcast xfinity spectrum cox_comm utility utilities servicios_publicos epm recibo_ factura_ seguro_ =seguro insurance geico allstate progressive mapfre state_farm predial property_tax impuesto =irs hacienda =sat',
  food: 'supermercad supermarket super_ =super hipermercad grocer mercado_ =mercado mercadona carrefour lidl aldi walmart wal-mart bodega_aurrera bodega soriana chedraui heb_ =heb h-e-b la_comer costco sams_club sam\'s kroger safeway publix trader_joe whole_foods wholefds food_lion wegmans albertsons exito_ =exito jumbo olimpica d1_ =d1 ara_ lider_ =lider unimarc tottus wong plaza_vea metro_super disco_ coto_ =coto dia_ =dia eroski alcampo ahorramas consum fruteria fruit verduleria carniceria butcher panaderia bakery tortilleria pescaderia abarrotes oxxo 7-eleven 7_eleven seven_eleven minimarket minisuper tienda_de_abarrotes farmers_market kiosco',
  eat: 'restauran =bar =bares cafe_ =cafe cafeter coffee starbucks dunkin mcdonald burger pizz taco taqueria sushi grill parrilla asador cantina bistro diner deli_ panda_express chipotle subway_ kfc domino wendy popeyes chick-fil little_caesars vips sanborns_rest rappi uber_eats ubereats ubr_eats didi_food glovo just_eat doordash grubhub pedidosya comedor cocina kitchen heladeria ice_cream juguer loncheria fonda_',
  move: 'uber =uber lyft didi cabify taxi bolt_ parking estaciona parkimeter parquimetro peaje toll_ e-zpass ezpass gasolin gasoliner gasolinera gas_station pemex shell_ =shell chevron exxon mobil_ =mobil texaco repsol cepsa =bp bp_ terpel copec petro ypf primax fuel combustible diesel metro_ =metro mta_ metrobus bus_ autobus cercanias renfe transmilenio transporte transit ecobici bicing taller_mec mechanic auto_parts autozone refaccion llanta tire_ car_wash lavado_auto verificacion =dmv tenencia',
  health: 'farmac pharmac drogueria cvs walgreens rite_aid benavides guadalajara_farm doctor_ dr_ dra_ medic medico hospital clinic dental dentist odonto optica optic laborator salud_ health psicol therap terapia fisio veterin vet_ =vet gym_ =gym gimnasio fitness smart_fit yoga pilates',
  fun: 'netflix spotify disney hbo =max hulu youtube prime_video primevideo paramount crunchyroll apple.com itunes icloud google_play google_one google_storage openai chatgpt claude.ai microsoft_365 dropbox adobe canva patreon twitch steam playstation xbox nintendo cine_ =cine cinema cinepolis cinemex cinemark theater theatre teatro concert ticket boleto entrada_ museo museum bowling audible kindle deezer tidal suscrip subscription membership membresia streaming',
  learn: 'colegi escuela school universi college tuition matricula colegiatura curso_ course academi udemy coursera duolingo libreria bookstore books papeleria',
  trip: 'hotel hostal hostel airbnb booking expedia despegar airline aerolinea aeromexico volaris viva_aero vivaaerobus latam_air avianca iberia vueling ryanair easyjet delta_air united_air american_air southwest jetblue copa_air vuelo flight aeropuerto airport viaje travel hertz avis_rent rent_a_car renta_de_auto',
  shop: 'amazon amzn mercado_libre mercadolibre mercadopago ebay etsy aliexpress shein temu zara h&m pull&bear bershka mango_ primark uniqlo =gap old_navy nike adidas target_ =target best_buy bestbuy liverpool palacio_de_hierro coppel elektra falabella ripley paris_ corte_ingles decathlon media_markt mediamarkt tj_maxx ross_store marshalls macy kohl sephora ulta_ zapater shoe ropa_ =ropa boutique clothing tienda_ =tienda store_ =store department electron joyeria juguet toy_ peluquer barber salon_ estetica hair_ nails',
  family: 'guarderia daycare childcare nanny pension_alimenticia child_support donacion donation donativo iglesia church regalo_ gift_ florer flowers mascota pet_ petco petsmart',
  card: 'pago_tarjeta pago_de_tarjeta pago_tdc pago_t.c pago_tc pago_tarj credit_card_payment card_payment payment_to_credit payment_to_card card_autopay cc_payment credit_crd recibo_tarjeta liquidacion_tarjeta',
  send: 'transferencia transfer transf_ =transf spei bizum zelle venmo cash_app cashapp paypal_inst envio_ remesa remitly western_union wire_ ach_ yape =plin nequi daviplata pago_movil traspaso pago_a_tercero cheque_ =cheque check_ =check',
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const build = (list) => new RegExp(`(?:^|[^a-z0-9])(?:${list.trim().split(/\s+/).map((w) => (w[0] === '=' ? `${esc(w.slice(1).replace(/_/g, ' '))}(?![a-z0-9])` : esc(w).replace(/_$/, '(?![a-z0-9])').replace(/_/g, ' '))).join('|')})`);
const TESTS = ['card', 'eat', 'fees', 'cash', 'fun', 'food', 'health', 'trip', 'move', 'learn', 'shop', 'home', 'bills', 'family', 'send'].map((g) => [g, build(WORDS[g])]);
const INCOME = build('nomina sueldo salario payroll salary direct_dep deposito_nomina abono_nomina paycheck wages pension_ honorarios deposito deposit intereses_ganados interest_paid interest_earned reembolso refund devolucion tax_ref cashback dividend beca');
const OWN = build('entre_cuentas cuenta_propia cuentas_propias traspaso_propio traspaso_a_ahorro traspaso_ahorro traspaso_a_cuenta traspaso_de_cuenta traspaso_a_mi traspaso_desde_mi own_account between_accounts to_savings from_savings to_checking from_checking transfer_to_sav transfer_from_sav transfer_to_chk transfer_from_chk online_transfer_to_ch online_transfer_to_sav online_transfer_from_sav savings_transfer apartado_ =apartado hucha inversion_diaria');
// On the card's own file, the payment that arrives is not income: it is the person paying the card.
const PAID = build('payment_thank thank_you pago_recibido payment_received autopay automatic_payment su_pago gracias_por_su_pago pago_de_tarjeta pago_tarjeta pago_tdc online_payment mobile_payment electronic_payment abono_a_tarjeta su_abono_gracias');
const MOVED = build('traspaso transfer transf spei pago payment abono deposit online_pmt pmt ach');
const clean = (s) => fold(s).replace(/[*_#/|\\]+/g, ' ').replace(/\s+/g, ' ');
const memo = new Map();
/** The group its words say, or ''. */
export function guess(text) {
  const s = clean(text);
  if (memo.has(s)) return memo.get(s);
  const g = TESTS.find(([, re]) => re.test(s))?.[0] || '';
  if (memo.size > 20000) memo.clear();
  memo.set(s, g);
  return g;
}
export const isSpend = (text) => /^(?:home|bills|food|eat|move|health|shop|fun|learn|trip|fees|cash)$/.test(guess(text)) && !INCOME.test(clean(text));
export const isIncome = (text) => INCOME.test(clean(text));
export const isOwn = (text, cents) => { const s = clean(text); return OWN.test(s) || (cents > 0 && PAID.test(s)); };
export const isMoved = (text) => MOVED.test(clean(text));

const START = /^(?:(?:compra|pago|cargo|consumo|purchase|payment|pos|debit|debito|card|tarjeta|tarj\.?|visa|mastercard|checkcard|recurring|recurrente|con|en|de|del|la|el|in|at|to|authorized|on|web|online|directo|automatico|domiciliado|domiciliacion|recibo|electronic|ach|tpv|nacional|internacional|autorizacion|ref|comercio|sq|tst|pp|paypal|py|sp|ext|int)\b[ .:*-]*)+/;
const SMALL = /^(?:de|del|la|el|las|los|y|en|a|of|the|and)$/;
/** The shop inside «COMPRA TARJ 4821 SUPER LA PALMA 0032 MADRID»: what stays the same from one month to the next. */
export function keyOf(text) {
  const s = clean(text).replace(/[^\p{L}\p{N}&.' ]+/gu, ' ').replace(/\b(?=[a-z.]*\d)[\p{L}\p{N}.]*\d[\p{L}\p{N}.]*\b/gu, ' ').replace(/\b(?:x{2,}|s\.? ?a\.?(?: ?de ?c\.? ?v\.?)?|s\.? ?l\.?|inc|llc|ltd|corp|com|www|mx|usa|us|esp)\b\.?/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = s.replace(START, '').trim() || s;
  return cut.split(' ').filter((w) => /\p{L}/u.test(w)).filter((w, i, a) => a.slice(0, i).filter((x) => !SMALL.test(x)).length < 3).join(' ').replace(/(?: (?:de|del|la|el|las|los|y|en|of|the|and))+$/, '').replace(/^[.' ]+|[.' ]+$/g, '') || fold(text).slice(0, 40);
}
/** That name to be read, with the accents the file gives it. */
export const nameOf = (key, text = '') => key.split(' ').map((w) => [...text.matchAll(/[\p{L}\p{M}&.']+/gu)].find((m) => fold(m[0]) === w)?.[0].toLowerCase() || w).map((w, i) => (i && SMALL.test(w) ? w : w.replace(/(^|&)\p{L}/gu, (c) => c.toUpperCase()))).join(' ');
