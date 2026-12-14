// Durum cizgisi metinleri (saf).
const hhmm = iso => {
  const d = iso && new Date(iso);
  return d && !isNaN(d) ? d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '--:--';
};

// Durum cizgisi metinleri (bos dizi: cizgi gizli).
export function statusTexts({ online, pending, failed = 0, refreshOk, fetchedAt, now = Date.now() }) {
  const out = [];
  if (!online) out.push('Çevrimdışı');
  if (pending > 0) out.push(`${pending} maç gönderilmeyi bekliyor`);
  if (failed > 0) out.push(`${failed} maç gönderilemedi`);
  const t = fetchedAt ? Date.parse(fetchedAt) : NaN;
  if (!refreshOk && isNaN(t)) out.push('Veriler henüz indirilmedi');
  else if (!refreshOk && now - t > 10 * 60 * 1000) out.push(`Son güncelleme: ${hhmm(fetchedAt)}, güncel değil`);
  return out;
}
