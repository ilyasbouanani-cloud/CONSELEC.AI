/* Calculs — reprennent les formules du classeur « GTE » (Finance_perso.xlsx).
   Fonctions pures, sans arrondi : l'arrondi n'est fait qu'à l'affichage. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULTS = {
    autonomieKm: 31,        // B2 : km pour un plein…
    capaciteKwh: 7,         // C2 : …de 7 kWh  (31/7 = 4,43 km/kWh, utilisé partout)
    prixKwhMaison: 0.44,    // F2 : prix du kWh proposé par défaut
    puissanceKw: 3.7,       // E6
    prixMinute: 0.04,       // C6
    kwhARecharger: 7,       // D6
    carburants: {
      sp98:   { nom: 'SP98',   prixL: 1.99, l100: 6.1 }, // L2, M2 (prix modifiable, conso fixe)
      diesel: { nom: 'Diesel', prixL: 2.10, l100: 5.3 }  // L3, M3
    }
  };

  function ok(x) { return typeof x === 'number' && isFinite(x); }
  function pos(x) { return ok(x) && x > 0; }

  /* Recharge électrique.
     e = { qtyUnit:'kwh'|'km', qty, costMode:'unit'|'total', costVal }
     unit = €/kWh, total = prix total payé. */
  function elec(e, s) {
    var q = e.qty, v = e.costVal;
    if (!pos(q) || !ok(v) || v < 0 || !pos(s.autonomieKm) || !pos(s.capaciteKwh)) return null;
    var kwh = e.qtyUnit === 'km' ? q * s.capaciteKwh / s.autonomieKm : q;   // km × 7/31
    var km  = e.qtyUnit === 'km' ? q : q * s.autonomieKm / s.capaciteKwh;   // kWh × 31/7  (E2)
    var cout = e.costMode === 'total' ? v : v * kwh;                          // G2 = F2*D2
    return { kwh: kwh, km: km, cout: cout,
             prixKwh: cout / kwh,                                             // F3 = G3/(E3/(31/7))
             cout100: cout * 100 / km };                                      // H2, H3
  }

  /* Plein d'essence. e = { litres, costMode:'unit'|'total', costVal } ; unit = €/L */
  function essence(e) {
    var q = e.litres, v = e.costVal;
    if (!pos(q) || !ok(v) || v < 0) return null;
    var cout = e.costMode === 'total' ? v : v * q;
    return { litres: q, cout: cout, prixL: cout / q };
  }

  /* Référence carburant — K2, K3 : prix au litre × L/100 km */
  function ref100(c) { return ok(c.prixL) && ok(c.l100) ? c.prixL * c.l100 : null; }

  /* Mêmes km en carburant : coût équivalent, gain (>0 = l'électrique est moins chère), écart aux 100 km */
  function compare(c, s) {
    var out = {};
    ['sp98', 'diesel'].forEach(function (k) {
      var r = ref100(s.carburants[k]);
      var trip = r * c.km / 100;
      out[k] = { ref100: r, trip: trip, gain: trip - c.cout, ecart100: c.cout100 - r };
    });
    return out;
  }

  /* Recharge au temps — F6, G6, H6 */
  function auTemps(p) {
    if (!ok(p.kwh) || !pos(p.kw) || !ok(p.prixMin)) return null;
    var heures = p.kwh / p.kw;
    var minutes = heures * 60;
    var prix = minutes * p.prixMin;
    return { heures: heures, minutes: minutes, prix: prix, prixKwh: p.kwh > 0 ? prix / p.kwh : null };
  }

  /* Simulateur v5 : quantité en kWh ou km, prix à la minute / au kWh / au total.
     p = { qtyUnit:'kwh'|'km', qty, mode:'min'|'kwh'|'total', price } ; puissance fixe (s.puissanceKw). */
  function simulation(p, s) {
    if (!pos(p.qty) || !ok(p.price) || p.price < 0 || !pos(s.puissanceKw) || !pos(s.autonomieKm) || !pos(s.capaciteKwh)) return null;
    var kwh = p.qtyUnit === 'km' ? p.qty * s.capaciteKwh / s.autonomieKm : p.qty;
    var km = p.qtyUnit === 'km' ? p.qty : p.qty * s.autonomieKm / s.capaciteKwh;
    var heures = kwh / s.puissanceKw, minutes = heures * 60;                    // F6, G6
    var prix = p.mode === 'min' ? minutes * p.price : p.mode === 'kwh' ? kwh * p.price : p.price;  // H6 si €/min
    return { kwh: kwh, km: km, heures: heures, minutes: minutes, cout: prix, prixKwh: prix / kwh,
             prixMin: minutes > 0 ? prix / minutes : null, cout100: prix * 100 / km };
  }

  /* Prix du kWh « équivalent » : ce que coûtent, en carburant, les km parcourus avec 1 kWh */
  function kwhEquivalent(carb, s) {
    var r = ref100(carb);
    return r == null ? null : r * (s.autonomieKm / s.capaciteKwh) / 100;
  }

  function calcEntry(e, s) {
    if (e.type === 'elec') return elec(e, s);
    if (e.type === 'essence') return essence(e);
    return null;
  }

  /* Cumuls sur une liste d'entrées */
  function resume(entries, s) {
    var r = { nb: entries.length, coutTotal: 0,
              elec: { nb: 0, kwh: 0, km: 0, cout: 0, cout100: null, prixKwh: null },
              essence: { nb: 0, litres: 0, cout: 0, prixL: null },
              gain: { sp98: 0, diesel: 0 }, trip: { sp98: 0, diesel: 0 } };
    entries.forEach(function (e) {
      var se = typeof s === 'function' ? s(e) : s;      // s peut dépendre de la date de l'entrée
      var c = calcEntry(e, se); if (!c) return;
      r.coutTotal += c.cout;
      if (e.type === 'elec') {
        r.elec.nb++; r.elec.kwh += c.kwh; r.elec.km += c.km; r.elec.cout += c.cout;
        var k = compare(c, se);
        ['sp98', 'diesel'].forEach(function (f) { r.gain[f] += k[f].gain; r.trip[f] += k[f].trip; });
      } else { r.essence.nb++; r.essence.litres += c.litres; r.essence.cout += c.cout; }
    });
    if (r.elec.km > 0) { r.elec.cout100 = r.elec.cout * 100 / r.elec.km; r.elec.prixKwh = r.elec.cout / r.elec.kwh; }
    if (r.essence.litres > 0) r.essence.prixL = r.essence.cout / r.essence.litres;
    return r;
  }

  return { DEFAULTS: DEFAULTS, elec: elec, essence: essence, ref100: ref100, compare: compare,
           auTemps: auTemps, simulation: simulation, kwhEquivalent: kwhEquivalent, resume: resume, calcEntry: calcEntry };
});
