/* Lecture de relevés → lignes de recharge. Fonctions pures : rien n'est envoyé d'ici.
   CSV : lu localement. PDF : texte masqué (redact) puis réponse de l'IA contrôlée (aiRows). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Importer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Outils ---------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function iso(y, m, d) {
    y = +y; m = +m; d = +d;
    if (!(y >= 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  function toNum(s) {
    if (s == null) return null;
    s = String(s).replace(/[\s  ]/g, '').replace(/[€$]|eur|kwh|kw|l$/ig, '');
    if (!s) return null;
    var c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c > -1) s = s.replace(',', '.');
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function round(n, d) { var p = Math.pow(10, d); return Math.round(n * p) / p; }
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function fmtDur(min) {
    if (!(min > 0)) return '';
    var h = Math.floor(min / 60), m = Math.round(min - h * 60);
    if (m === 60) { h++; m = 0; }
    return h ? h + ' h ' + pad2(m) : m + ' min';
  }
  var MONTHS = { jan: 1, fev: 2, feb: 2, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, aou: 8, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function monthNum(s) {
    s = norm(s);
    if (s.indexOf('juil') === 0 || s === 'jul') return 7;
    if (s.indexOf('juin') === 0 || s === 'jun') return 6;
    return MONTHS[s.slice(0, 3)] || null;
  }

  /* Éléments de texte d'un PDF [{s, x, y}] → lignes (regroupées par hauteur, triées de gauche à droite) */
  function itemsToLines(items) {
    var its = items.filter(function (i) { return i.s && i.s.trim(); })
      .sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [], cur = null;
    its.forEach(function (i) {
      if (!cur || Math.abs(cur.y - i.y) > 2.5) { cur = { y: i.y, a: [] }; lines.push(cur); }
      cur.a.push(i);
    });
    return lines.map(function (l) {
      return l.a.sort(function (p, q) { return p.x - q.x; }).map(function (i) { return i.s.trim(); }).join(' ');
    }).join('\n');
  }

  function finish(kind, label, rows, claimed) {
    var found = { count: rows.length, kwh: 0, cost: 0 };
    rows.forEach(function (r) { if (r.type === 'elec' && r.qtyUnit === 'kwh') found.kwh += r.qty || 0; found.cost += r.cost || 0; });
    found.kwh = round(found.kwh, 3); found.cost = round(found.cost, 2);
    var check = null;
    if (claimed) {
      var ok = true;
      if (claimed.count != null && claimed.count !== found.count) ok = false;
      if (claimed.kwh != null && Math.abs(claimed.kwh - found.kwh) > 0.02) ok = false;
      if (claimed.cost != null && Math.abs(claimed.cost - found.cost) > 0.02) ok = false;
      check = { claimed: claimed, found: found, ok: ok };
    }
    return { kind: kind, label: label, rows: rows, check: check, warnings: [] };
  }

  /* ---------- CSV générique ---------- */
  function splitCsv(text) {
    text = text.replace(/^﻿/, '');
    var first = text.split(/\r?\n/, 1)[0];
    var delim = [';', '\t', ','].map(function (d) { return [d, first.split(d).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  function parseDateTime(s) {
    s = String(s || '').trim();
    var m = /(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s), y, mo, d, hh, mi;
    if (m) { y = m[1]; mo = m[2]; d = m[3]; hh = m[4]; mi = m[5]; }
    else {
      m = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2}))?/.exec(s);
      if (!m) return null;
      d = m[1]; mo = m[2]; y = m[3].length === 2 ? '20' + m[3] : m[3]; hh = m[4]; mi = m[5];
    }
    var date = iso(y, mo, d);
    return date ? { date: date, time: hh != null ? pad2(hh) + ':' + mi : null } : null;
  }
  function parseCsv(text) {
    var all = splitCsv(text);
    if (all.length < 2) throw new Error('Fichier CSV vide ou sans ligne de données.');
    var head = all[0].map(norm);
    var find = function (inc, exc) {
      for (var i = 0; i < head.length; i++) if (inc.test(head[i]) && !(exc && exc.test(head[i]))) return i;
      return -1;
    };
    var iDate = find(/date|jour|day|debut|start/, /fin|end/);
    var iTime = find(/^(heure|time|hour)/);
    var iType = find(/^(type|categorie)$/);
    var iKwh = find(/kwh/, /prix|price|cout 100|100|gain|unit/);
    if (iKwh < 0) iKwh = find(/energie|energy|quantite/, /type/);
    var iKm = find(/(^| )km( |$)|distance/, /100|equivalent/);
    var iLit = find(/litre|liter|volume|(^| )l( |$)/, /100|prix|price/);
    var excCost = /kwh|(^| )l( |$)|litre|100|gain|unit|km|(^| )ht( |$)|tva|duree|temps|prix l/;
    var iCost = find(/cout|cost|montant|amount/, excCost);
    if (iCost < 0) iCost = find(/total|prix|price|eur/, excCost);
    var iNote = find(/note|lieu|place|station|location|emplacement|borne|commentaire/);
    var miss = [];
    if (iDate < 0) miss.push('une colonne date');
    if (iCost < 0) miss.push('une colonne coût (€)');
    if (iKwh < 0 && iKm < 0 && iLit < 0) miss.push('une colonne kWh (ou km, ou litres)');
    if (miss.length) throw new Error('CSV non reconnu : il manque ' + miss.join(', ') + '. En-têtes lus : ' + all[0].join(' | ').slice(0, 120) + '.');
    var rows = [], incomplete = 0;
    all.slice(1).forEach(function (r) {
      if (!r.some(function (c) { return String(c).trim() !== ''; })) return;
      var dt = parseDateTime(r[iDate]), cost = toNum(r[iCost]);
      if (dt && iTime > -1 && !dt.time) { var tm = /(\d{1,2}):(\d{2})/.exec(r[iTime] || ''); if (tm) dt.time = pad2(tm[1]) + ':' + tm[2]; }
      var typ = iType > -1 ? norm(r[iType]) : '';
      var kwh = iKwh > -1 ? toNum(r[iKwh]) : null, km = iKm > -1 ? toNum(r[iKm]) : null, lit = iLit > -1 ? toNum(r[iLit]) : null;
      var essence = /essence|diesel|carburant|fuel|sp98|sp95/.test(typ) || (!(kwh > 0) && !(km > 0) && lit > 0);
      var row = { date: dt ? dt.date : null, time: dt ? dt.time : null, cost: cost != null && cost >= 0 ? cost : null, minutes: null,
        note: iNote > -1 ? String(r[iNote] || '').trim().slice(0, 190) : '' };
      if (essence) { row.type = 'essence'; row.qtyUnit = 'l'; row.qty = lit > 0 ? lit : null; }
      else if (kwh > 0 || (iKwh > -1 && !(km > 0))) { row.type = 'elec'; row.qtyUnit = 'kwh'; row.qty = kwh > 0 ? kwh : null; }
      else { row.type = 'elec'; row.qtyUnit = 'km'; row.qty = km > 0 ? km : null; }
      var full = row.date && row.qty && row.cost != null;
      if (full) row.ik = 'csv:' + row.type + ':' + row.date + ':' + (row.time || '') + ':' + row.qty + ':' + row.cost; else incomplete++;
      rows.push(row);
    });
    if (!rows.length) throw new Error('Ce CSV ne contient aucune ligne de données.');
    var res = finish('csv', 'Fichier CSV', rows, null);
    if (incomplete) res.warnings.push(incomplete + ' ligne(s) avec une valeur absente ou illisible : à compléter (✎) ou à laisser de côté. Rien n’a été deviné.');
    return res;
  }

  /* Regroupe les recharges kWh d'un même jour en une seule entrée */
  function canGroup(rows) {
    var seen = {};
    return rows.some(function (r) {
      if (r.type !== 'elec' || r.qtyUnit !== 'kwh') return false;
      if (seen[r.date]) return true; seen[r.date] = 1; return false;
    });
  }
  function groupByDay(rows, kind, src) {
    var map = {}, out = [];
    rows.forEach(function (r) {
      if (r.type !== 'elec' || r.qtyUnit !== 'kwh') { out.push(r); return; }
      var g = map[r.date];
      if (!g) { g = map[r.date] = { type: 'elec', date: r.date, time: null, qtyUnit: 'kwh', qty: 0, cost: 0, minutes: 0, n: 0 }; out.push(g); }
      g.qty = round(g.qty + r.qty, 3); g.cost = round(g.cost + r.cost, 2); g.minutes += r.minutes || 0; g.n++;
    });
    out.forEach(function (g) {
      if (!g.n) return;
      g.note = (src + ' · ' + g.n + ' recharge' + (g.n > 1 ? 's' : '') + (g.minutes ? ' · ' + fmtDur(g.minutes) : '')).slice(0, 190);
      g.ik = kind + ':jour:' + g.date;
    });
    return out;
  }


  /* ---------- Lecture par IA : masquage des infos perso + contrôle des réponses ---------- */
  function escRe(x) { return String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  /* Retire du texte tout ce qui est personnel AVANT envoi : mots de l'utilisateur, e-mails, téléphones, IBAN, n° de carte. */
  var GENERIC_LOCAL = ['info', 'contact', 'noreply', 'reply', 'mail', 'admin', 'service', 'support', 'client', 'clients', 'billing', 'factures', 'facture', 'compte', 'hello', 'bonjour', 'team', 'equipe', 'accueil', 'commercial', 'gmail', 'yahoo', 'outlook', 'hotmail'];
  function redact(text, terms) {
    var n = 0, out = String(text);
    var sub = function (re, label) { out = out.replace(re, function () { n++; return label; }); };
    // 1) e-mails, même tronqués (« nom@yah… ») ; leurs morceaux (prénom, nom) servent ensuite à masquer le reste du texte
    var tokens = {};
    out.replace(/([A-Z0-9._%+\-]{2,})@[A-Z0-9.\-…]+/gi, function (m, local) {
      local.split(/[._\-+0-9]+/).forEach(function (w) {
        if (/^[a-zà-ÿ]{3,}$/i.test(w) && GENERIC_LOCAL.indexOf(w.toLowerCase()) < 0) tokens[w.toLowerCase()] = 1;
      });
      return m;
    });
    sub(/[A-Z0-9._%+\-]+@[A-Z0-9.\-…]+/gi, '[e-mail masqué]');
    Object.keys(tokens).forEach(function (w) {
      out = out.replace(new RegExp('(^|[^A-Za-zÀ-ÿ])' + escRe(w) + '(?![A-Za-zÀ-ÿ])', 'gi'), function (m, pre) { n++; return pre + '[masqué]'; });
    });
    // 2) mots de l'utilisateur (nom, rue, code postal, badge…)
    (terms || []).forEach(function (t) {
      t = String(t).trim(); if (t.length < 2) return;
      sub(new RegExp(escRe(t).replace(/\s+/g, '\\s+'), 'gi'), '[masqué]');
    });
    // 3) téléphones (séparateur identique partout : une date comme « 01.11.2026 17 » n'en est pas un), IBAN, cartes
    sub(/(?:\+33\s?|\b0033\s?|\b0)[1-9]([ .\-]?)\d{2}\1\d{2}\1\d{2}\1\d{2}\b/g, '[tél. masqué]');
    sub(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/g, '[IBAN masqué]');
    sub(/\b(?:\d[ \-]?){13,19}\b/g, '[n° masqué]');
    return { text: out, count: n };
  }
  function hasNumber(text, n) {
    if (typeof n !== 'number' || !isFinite(n)) return false;
    var forms = [];
    for (var k = 0; k <= 4; k++) {
      var t = n.toFixed(k);
      if (Math.abs(Number(t) - n) > 1e-9) continue;
      if (k === 0) continue;                         // un entier seul est trop banal : voir plus bas
      forms.push(t, t.replace('.', ','));
    }
    var ok = forms.some(function (f) { return new RegExp('(^|[^0-9.,])' + escRe(f) + '(?![0-9])').test(text); });
    if (!ok && Number.isInteger(n)) ok = new RegExp('(^|[^0-9.,])' + n + '\\s?(?:€|EUR|euros?|kWh|kwh|L\\b)').test(text);
    return ok;
  }
  function hasDate(text, date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || ''); if (!m) return false;
    var y = m[1], mo = +m[2], d = +m[3], dd = pad2(d), mm = pad2(mo), t = text.replace(/\s+/g, ' ');
    var f = [dd + '/' + mm + '/' + y, d + '/' + mo + '/' + y, dd + '.' + mm + '.' + y, dd + '-' + mm + '-' + y, y + '-' + mm + '-' + dd, y + '/' + mm + '/' + dd, dd + '/' + mm + '/' + y.slice(2)];
    if (f.some(function (x) { return t.indexOf(x) > -1; })) return true;
    var re = /(\d{1,2})(?:er|st|nd|rd|th)?\s+([A-Za-zÀ-ÿ.]+)\s+(\d{4})/g, x;
    while ((x = re.exec(t))) if (+x[1] === d && monthNum(x[2]) === mo && x[3] === y) return true;
    var re2 = /([A-Za-zÀ-ÿ.]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/g;
    while ((x = re2.exec(t))) if (+x[2] === d && monthNum(x[1]) === mo && x[3] === y) return true;
    return false;
  }
  function hasTime(text, time) {
    var m = /^(\d{2}):(\d{2})$/.exec(time || ''); if (!m) return false;
    return text.indexOf(m[1] + ':' + m[2]) > -1 || text.indexOf(+m[1] + ':' + m[2]) > -1 || text.toLowerCase().indexOf(m[1] + 'h' + m[2]) > -1;
  }
  /* Transforme la réponse de l'IA en lignes. Toute valeur qui n'apparaît pas dans le texte envoyé est
     supprimée (« à compléter ») : l'IA ne peut rien ajouter de son cru. */
  /* La réponse peut nommer les champs un peu autrement, ou donner les nombres en texte : on normalise sans rien inventer. */
  var AI_ALIASES = {
    type: ['type', 'categorie'], date: ['date', 'datesession', 'jour', 'datedebut'], time: ['time', 'heure', 'heuredebut'],
    kwh: ['kwh', 'energiekwh', 'totalenergy', 'energietotale', 'quantitekwh', 'energie', 'quantite', 'energy', 'consommationkwh', 'unitesutilisees'],
    litres: ['litres', 'litre', 'volume', 'quantitel'],
    total_ttc: ['totalttc', 'montantttc', 'ttc', 'total', 'montant', 'montantapayer', 'prix', 'cout', 'amount', 'totaleur'],
    operateur_ou_lieu: ['operateurou lieu', 'operateuroulieu', 'operateur', 'lieu', 'station', 'fournisseur'],
    ambiguite: ['ambiguite', 'ambiguity', 'remarque'],
    preuve: ['preuve', 'evidence', 'extrait']
  };
  function normRow(r) {
    var flat = {};
    Object.keys(r).forEach(function (k) { flat[k.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')] = r[k]; });
    var out = {};
    Object.keys(AI_ALIASES).forEach(function (k) {
      for (var i = 0; i < AI_ALIASES[k].length; i++) {
        var a = AI_ALIASES[k][i].replace(/[^a-z0-9]/g, '');
        if (flat[a] != null && flat[a] !== '') { out[k] = flat[a]; break; }
      }
    });
    ['kwh', 'litres', 'total_ttc'].forEach(function (k) { if (typeof out[k] === 'string') { var n = toNum(out[k]); out[k] = n == null ? null : n; } });
    if (typeof out.type === 'string') out.type = /ess|carb|fuel|plein|diesel|gazole/i.test(out.type) ? 'essence' : 'elec';
    return out;
  }
  function aiRows(json, text, perRow) {      // perRow : image → chaque ligne est contrôlée contre sa propre « preuve » recopiée
    var raw = json && Array.isArray(json.rows) ? json.rows.slice(0, 300) : (Array.isArray(json) ? json.slice(0, 300) : []), rows = [], drop = 0;
    raw.forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      r = normRow(r);
      var text0 = text; if (perRow) text = typeof r.preuve === 'string' ? r.preuve : '';
      var type = r.type === 'essence' ? 'essence' : 'elec', w = [];
      var date = typeof r.date === 'string' && hasDate(text, r.date) ? r.date : null;
      if (r.date && !date) w.push('date non retrouvée dans le document');
      var time = typeof r.time === 'string' && hasTime(text, r.time) ? r.time : null;
      var q0 = type === 'essence' ? r.litres : r.kwh, q = typeof q0 === 'number' && q0 > 0 && hasNumber(text, q0) ? q0 : null;
      if (q0 != null && q == null) w.push('quantité non retrouvée dans le document');
      var c0 = r.total_ttc, cost = typeof c0 === 'number' && c0 >= 0 && hasNumber(text, c0) ? c0 : null;
      if (c0 != null && cost == null) w.push('montant non retrouvé dans le document');
      if (typeof r.ambiguite === 'string' && r.ambiguite.trim()) w.push('ambigu : ' + r.ambiguite.trim().slice(0, 110));
      var op = typeof r.operateur_ou_lieu === 'string' ? r.operateur_ou_lieu.trim().slice(0, 80) : '';
      if (op && text.toLowerCase().indexOf(op.toLowerCase()) < 0) op = '';
      if (!date && q == null && cost == null) { drop++; return; }
      if (perRow) w.push('lue sur une image : à comparer avec ta capture');
      var row = { type: type, date: date, time: time, qtyUnit: type === 'essence' ? 'l' : 'kwh', qty: q, cost: cost, minutes: null,
                  note: ('IA' + (op ? ' · ' + op : '')).slice(0, 190), aiWarn: w };
      if (date && q && cost != null) row.ik = 'ai:' + type + ':' + date + ':' + (time || '') + ':' + q + ':' + cost;
      rows.push(row);
    });
    var res = { kind: 'ia', label: 'Lecture par IA', rows: rows, check: null, warnings: [] };
    if (!rows.length) res.warnings.push('L’IA n’a trouvé aucune recharge ni aucun plein dans ce document.');
    if (drop) res.warnings.push(drop + ' ligne(s) de la réponse ignorée(s) : aucune valeur retrouvée dans le document.');
    if (!perRow) res.warnings.push('Lecture par IA : chaque valeur a été recherchée telle quelle dans le texte du document ; celles qui n’y figurent pas sont laissées vides. Vérifie quand même chaque ligne.');
    return res;
  }

  return { redact: redact, aiRows: aiRows, hasNumber: hasNumber, hasDate: hasDate, itemsToLines: itemsToLines, parseCsv: parseCsv, canGroup: canGroup,
           groupByDay: groupByDay, toNum: toNum, fmtDur: fmtDur };
});
