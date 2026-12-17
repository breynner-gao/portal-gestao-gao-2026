const quantity = value => Math.max(0, Number(value) || 0);
const localDay = value => {
  if (!value) return null;
  const text = String(value);
  const date = new Date(text.length === 10 ? text + 'T12:00:00Z' : text);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit'}).format(date);
};

// Somente retornos deste lote são recebimentos. Previsão e data de gravação não comprovam a entrega.
export function sewingReceiptSummary({sent, records = [], documents = []}) {
  const received = records.filter(row => quantity(row.accepted_pieces) + quantity(row.rejected_pieces) > 0);
  const accepted = received.reduce((total, row) => total + quantity(row.accepted_pieces), 0);
  const rejected = received.reduce((total, row) => total + quantity(row.rejected_pieces), 0);
  const pending = Math.max(0, quantity(sent) - accepted - rejected);
  const documentIds = new Set(received.map(row => row.delivery_document_id).filter(Boolean));
  const receipts = documents.filter(doc => documentIds.has(doc.id)).sort((a,b) => String(a.delivered_on||'').localeCompare(String(b.delivered_on||'')));
  const days = received.map(row => {
    const doc = receipts.find(doc => doc.id === row.delivery_document_id);
    return localDay(doc?.delivered_on) || localDay(row.returned_at);
  }).filter(Boolean).sort();
  const code = rejected > 0 ? 'divergence' : pending > 0 ? (accepted > 0 ? 'partial' : 'sewing') : quantity(sent) > 0 ? 'received' : 'empty';
  const labels = {sewing:'Em costura', partial:'Recebimento parcial', received:'Recebido na GAO', divergence:'Recebido com divergência', empty:'Sem peças no lote'};
  return {accepted, rejected, pending, code, label:labels[code], receivedOn:days.at(-1) || null, receiptIds:receipts.map(doc => doc.id)};
}
