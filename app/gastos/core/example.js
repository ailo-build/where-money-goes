// A made-up file to see the tool at work before opening your own. It says it is one on the screen.
import { dayOf } from './cells.js';
const ES = [['Nómina empresa ejemplo', 1, 24500], ['Alquiler departamento', 2, -8200], ['Supermercado La Palma', 4, -1240.5], ['Cafetería Sol', 5, -86], ['Gasolinera Norte', 7, -700], ['Video en casa suscripción', 8, -199], ['Farmacia Central', 10, -312.4], ['Luz recibo', 12, -487.9], ['Supermercado La Palma', 14, -1180.25], ['Retiro cajero', 15, -1000], ['Restaurante El Patio', 18, -560.8], ['Internet en casa', 20, -599], ['Gimnasio Uno', 21, -450], ['Supermercado La Palma', 25, -980.6], ['Tienda de ropa Azul', 26, -899], ['Traspaso entre cuentas propias', 28, -2000]];
const EN = [['Payroll Example Inc', 1, 4200], ['Rent Example Apartments', 2, -1450], ['Grocery Corner', 4, -118.4], ['Coffee House', 5, -6.75], ['Gas station North', 7, -48.2], ['Home video subscription', 8, -15.49], ['Pharmacy Central', 10, -23.1], ['Electric bill', 12, -90.44], ['Grocery Corner', 14, -102.77], ['ATM withdrawal', 15, -100], ['Restaurant The Patio', 18, -64.2], ['Internet service', 20, -65], ['Gym One', 21, -35], ['Grocery Corner', 25, -97.6], ['Blue clothing', 26, -89], ['Transfer between accounts', 28, -200]];
export function exampleFile(lang, name) {
  const now = new Date(), rows = [[lang === 'es' ? 'Fecha' : 'Date', lang === 'es' ? 'Concepto' : 'Description', lang === 'es' ? 'Importe' : 'Amount']];
  for (let back = 4; back; back--) {
    const at = new Date(Date.UTC(now.getFullYear(), now.getMonth() - back, 1)), nth = 4 - back;
    for (const [text, d, amount] of lang === 'es' ? ES : EN) {
      let n = amount;
      if (/super|grocery/i.test(text)) n *= [1, 1.08, 0.94, 1.15][nth]; else if (/restaur/i.test(text)) n *= [1, 0.7, 1.4, 2.1][nth]; else if (/luz|electric/i.test(text)) n *= [1, 1.1, 0.9, 1.2][nth]; else if (/ropa|clothing/i.test(text) && nth < 3) n *= [0.4, 1.7, 0.6][nth]; else if (/farmac|pharm/i.test(text)) n *= [1, 0.3, 1.9, 0.6][nth]; else if (/video/i.test(text) && nth > 1) n = lang === 'es' ? -249 : -17.99;
      const row = [dayOf(at.getUTCFullYear(), at.getUTCMonth() + 1, d), text, n.toFixed(2)]; rows.push(row);
      if (nth === 3 && /ropa|clothing/i.test(text)) rows.push(row);
    }
    if (nth === 1) rows.push([dayOf(at.getUTCFullYear(), at.getUTCMonth() + 1, 27), lang === 'es' ? 'Zapatería Paso' : 'Shoe store Step', lang === 'es' ? '-1350.00' : '-120.00']);
  }
  return new File([rows.map((r) => r.join(',')).join('\n')], `${name}.csv`, { type: 'text/csv' });
}
