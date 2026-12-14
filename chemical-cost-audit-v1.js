(function (root) {
  'use strict';

  const target = Object.freeze({reaisPerKg: 0.10, unit: 'kg triado CRM', scope: 'Químicos', validity: 'Meta aprovada para esta revisão. Data inicial histórica não informada.'});

  const auditedLegacy = Object.freeze({cost:155327.798598, weight:1276065.26, tunnel:93578.64, extractors:61749.158598});

  function summarize(rows) {
    const eligible = rows.filter(row => Number.isFinite(row.cost) && row.cost >= 0
      && Number.isFinite(row.weight) && row.weight > 0);
    const sum = key => eligible.reduce((total, row) => total + row[key], 0);
    const pairedEquipment = eligible.length > 0 && eligible.every(row =>
      Number.isFinite(row.tunnel) && Number.isFinite(row.extractors));
    const cost = eligible.length ? sum('cost') : null;
    const kg = eligible.length ? sum('weight') : null;
    const rate = kg === null ? null : cost / kg;
    const limit = kg === null ? null : kg * target.reaisPerKg;
    return {
      cost, kg, rate, centavos: rate === null ? null : rate * 100, limit,
      deviation: limit === null ? null : cost - limit,
      deviationPercent: limit === null ? null : (cost / limit - 1) * 100,
      tunnel: pairedEquipment ? sum('tunnel') / kg : null,
      extractors: pairedEquipment ? sum('extractors') / kg : null,
      eligible: eligible.length, excluded: rows.length - eligible.length
    };
  }

  root.GAOChemicalCost = Object.freeze({target, auditedLegacy, summarize});
})(globalThis);
