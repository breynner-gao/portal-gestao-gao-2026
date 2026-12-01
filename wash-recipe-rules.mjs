export const number = value => {
  if (value == null || String(value).trim() === '') return null;
  const result = Number(String(value).replace(',', '.'));
  return Number.isFinite(result) && result >= 0 ? result : null;
};

export function audit(recipe, margin = 4) {
  return recipe.channels.filter(c => c.code || c.dose !== 0).map(channel => {
    const water = recipe.chambers.find(c => c.chamber === channel.chamber);
    const delay = number(channel.delay);
    const waterDelay = number(water?.waterDelay);
    const diff = delay == null || waterDelay == null || !channel.chamber ? null : delay - waterDelay;
    const status = channel.dose === 0 || channel.active === false ? 'Inativo'
      : diff == null || channel.dose == null ? 'Pendente'
      : diff < 0 ? 'Vermelho' : diff === 0 ? 'Amarelo' : 'Verde';
    const needsReview = recipe.investigate && (channel.chamber == null || channel.chamber < 10);
    const suggested = !needsReview && diff != null && diff < margin && ['Verde','Amarelo','Vermelho'].includes(status)
      ? waterDelay + margin : null;
    return { channel, waterDelay, diff, status, needsReview, suggested };
  });
}

export function recipeStatus(rows) {
  if (rows.some(c => c.status === 'Vermelho')) return 'Não conforme';
  if (!rows.length || rows.some(c => c.status === 'Pendente' || c.needsReview)) return 'Pendente';
  if (rows.some(c => c.status === 'Amarelo')) return 'Atenção';
  return 'Conforme';
}

export function priceAt(prices, code, date) {
  return prices.filter(p => p.code === code && p.validFrom && p.validFrom <= date)
    .sort((a,b) => b.validFrom.localeCompare(a.validFrom) || String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))[0];
}

export function costs(recipe, prices, date, load = recipe.load) {
  const rows = recipe.channels.map(channel => {
    const dose = number(channel.dose);
    if (dose === 0 || channel.active === false) return {channel, excluded:true};
    const price = priceAt(prices, channel.product || channel.code, date);
    const pack = number(price?.pack);
    const amount = number(price?.amount);
    const density = number(price?.density);
    const unit = {'g/kg':'kg','ml/kg':'L'}[channel.unit];
    let reason = '';
    let factor = 1;
    if (dose == null || !unit) reason = 'Dosagem ou unidade pendente';
    else if (!pack || amount == null || !['kg','L'].includes(price?.unit)) reason = 'Preço ou embalagem pendente';
    else if (unit !== price.unit) {
      if (!density) reason = 'Densidade pendente';
      else factor = unit === 'kg' ? 1 / density : density;
    }
    const perKg = reason ? null : dose / 1000 * factor * amount / pack;
    return {channel, price, reason, perKg, unit, perLoad:perKg == null || number(load) == null ? null : perKg * load,
      quantityLoad:dose == null || !unit || number(load) == null ? null : dose / 1000 * load,
      quantityTon:dose == null || !unit ? null : dose};
  });
  const complete = recipe.channelsComplete === true && rows.length > 0 && rows.every(r => r.excluded || !r.reason);
  const perKg = complete ? rows.reduce((sum,r) => sum + (r.perKg ?? 0), 0) : null;
  return {rows, perKg, perTon:perKg == null ? null : perKg * 1000,
    perLoad:perKg == null || number(load) == null ? null : perKg * load};
}

export function hydraulic(recipe, rates = {}, load = recipe.load) {
  const result = {fresh:null,reused:null,total:null,pct:null,load:null,ton:null,cost:null,savings:null};
  if (recipe.waterComplete !== true || !recipe.chambers.length) return result;
  let fresh = 0, reused = 0, litresFresh = 0, litresReused = 0;
  const weight = number(load);
  for (const chamber of recipe.chambers) {
    const repetitions = number(chamber.additions);
    if (repetitions == null || !Number.isInteger(repetitions) || !Array.isArray(chamber.valves)) return result;
    for (const valve of chamber.valves) {
      const ratio = number(valve.ratio);
      if (ratio == null || !['nova','tanque1','tanque2'].includes(valve.source)) return result;
      const min = number(valve.min), max = number(valve.max);
      if (min != null && max != null && max < min) return result;
      const l = weight == null ? 0 : Math.max(min ?? 0, Math.min(max ?? Infinity, ratio * weight)) * repetitions;
      if (valve.source === 'nova') { fresh += ratio * repetitions; litresFresh += l; }
      else { reused += ratio * repetitions; litresReused += l; }
    }
  }
  const total = fresh + reused;
  const {freshRate,treatment,recovery,effluent,effluentRatio} = rates;
  const reclaimedRate = number(recovery), intake = number(freshRate), inputTreatment = number(treatment);
  const discharge = number(effluent), dischargeRatio = number(effluentRatio);
  const currentFresh = weight ? litresFresh / weight : fresh, currentReused = weight ? litresReused / weight : reused;
  const cost = [intake,inputTreatment,reclaimedRate,discharge,dischargeRatio].some(x => x == null) || dischargeRatio > 1
    ? null : (currentFresh * (intake + inputTreatment) + currentReused * reclaimedRate + (currentFresh + currentReused) * discharge * dischargeRatio) / 1000;
  return {fresh,reused,total,pct:total ? 100 * reused / total : null,load:weight == null ? null : litresFresh + litresReused,
    ton:total * 1000,cost,savings:cost == null ? null : currentReused * (intake + inputTreatment - reclaimedRate) / 1000};
}

export function isoWeek(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return year + '-W' + String(Math.ceil(((d - Date.UTC(year,0,1))/86400000 + 1)/7)).padStart(2,'0');
}

export function changes(before, after, path = '') {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if ((before !== null && typeof before === 'object') || (after !== null && typeof after === 'object')) {
    return [...new Set([...Object.keys(before ?? {}),...Object.keys(after ?? {})])]
      .flatMap(key => changes(before?.[key],after?.[key],path ? path + '.' + key : key));
  }
  return [{path,before,after}];
}
