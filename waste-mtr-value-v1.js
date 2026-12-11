(()=> {
  'use strict';
  const tariffs = {INDCOM:2.18, BIOREVERSE:1.70};
  const number = value => {
    if (value == null || String(value).trim() === '') return null;
    const parsed = Number(String(value).trim().replace(',','.'));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const company = row => String(row.company || '').trim().toUpperCase().replace(/^INDICOM$/, 'INDCOM');
  function environmentalStatus(row) {
    const system = String(row.environmentSystem || 'SEMAD').toUpperCase();
    const weight = number(row.manifestKg) ?? number(row.wasteKg);
    if (system === 'SEMAD' && /^\d{6,20}$/.test(String(row.environmentProtocol || '').trim()) &&
        row.date && company(row) && weight !== null && !['DIVERGENTE','COMPROVADO'].includes(row.environmentStatus)) return 'LANCADO';
    return row.environmentStatus;
  }
  function estimate(row) {
    const carrier = company(row);
    const protocol = String(row.environmentProtocol || '').trim();
    const weight = number(row.manifestKg) ?? number(row.wasteKg);
    const rate = (number(row.contractedPrice) || null) ?? (row.date >= '2026-11-01' ? tariffs[carrier] ?? null : null);
    const valid = Boolean(/^\d{4}-\d{2}-\d{2}$/.test(row.date) && carrier && protocol && weight !== null &&
      ['LANCADO','COMPROVADO'].includes(environmentalStatus(row)));
    return {carrier,protocol,weight,rate,valid,cents:weight !== null && rate !== null ? Math.round(weight * rate * 100) : null};
  }
  function records(state) {
    const deleted = new Set(state?.deleted ?? []);
    const protocols = new Set();
    return (state?.entries ?? []).flatMap(row => {
      if (deleted.has(row.id)) return [];
      const result = estimate(row);
      const key = (row.environmentSystem || 'SEMAD') + ':' + result.protocol;
      if (!result.valid || protocols.has(key)) return [];
      protocols.add(key);
      return [{...result,date:row.date,system:String(row.environmentSystem || 'SEMAD').toUpperCase()}];
    });
  }
  globalThis.GAO_WASTE_MTR_VALUE = {estimate,records,environmentalStatus};
})();
