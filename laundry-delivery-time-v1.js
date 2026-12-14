(function (root) {
  'use strict';

  const timeZone = 'America/Sao_Paulo';
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit'
  });
  const timestamp = value => typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    ? Date.parse(value) : NaN;

  function executionInstant(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) {
      throw Error('Informe a data e a hora da execução.');
    }
    const clock = time.length === 5 ? time + ':00' : time;
    const wall = date + ' ' + clock;
    const utc = Date.parse(wall.replace(' ', 'T') + 'Z');
    if (!Number.isFinite(utc)) throw Error('Data ou hora de execução inválida.');
    const offset = Date.parse(local.format(utc).replace(' ', 'T') + 'Z') - utc;
    const instant = utc - offset;
    if (local.format(instant) !== wall) throw Error('Horário civil inválido em São Paulo.');
    return new Date(instant).toISOString();
  }

  function duration(start, end, observation = '') {
    const first = timestamp(start), last = timestamp(end);
    if (!Number.isFinite(first) || !Number.isFinite(last)) return {minutes:null, reason:'instante ausente ou sem fuso'};
    if (last < first) return {minutes:null, reason:'fim anterior ao início'};
    if (observation?.includes('[LANÇAMENTO GERENCIAL]') && first === last) {
      return {minutes:null, reason:'lançamento gerencial sem duração medida'};
    }
    return {minutes:(last - first) / 60000, reason:null};
  }

  function summarize(rows) {
    const reasons = {};
    let total = 0, eligible = 0, excluded = 0;
    for (const row of rows) {
      const result = duration(row.started_at, row.completed_at, row.observation);
      if (result.reason) {
        reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
        excluded++;
      } else {
        total += result.minutes;
        eligible++;
      }
    }
    return {eligible, excluded, reasons, mean:eligible ? total / eligible : null};
  }

  root.GAODeliveryTime = Object.freeze({executionInstant, duration, summarize, local});
})(globalThis);
