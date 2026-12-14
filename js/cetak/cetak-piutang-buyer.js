import { formatRupiah, formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

export function renderCetakPiutangBuyer({
  containerEl,
  penjualanRows,
  resolveBuyerFn,
  resolvePerusahaanFn,
  selectedBuyer = '',
  selectedPerusahaan = '',
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  const notaMap = new Map();
  for (const p of penjualanRows) {
    const noNota = String(p.no_nota || '').trim() || `ID-${p.id}`;
    const key = noNota.toLowerCase();
    const buyer = resolveBuyerFn(p).nama || '-';
    const perusahaan = resolvePerusahaanFn(p) || '-';
    const tgl = formatTanggal(p.tanggal_jual);
    const tagihan = Number(p.total_tagihan || 0);
    const dibayar = Number(p.total_dibayar || 0);

    if (!notaMap.has(key)) {
      notaMap.set(key, {
        key,
        no_nota: noNota,
        tanggal: tgl,
        buyer,
        perusahaan,
        total_tagihan: tagihan,
        total_dibayar: dibayar,
      });
    } else {
      const ex = notaMap.get(key);
      ex.total_tagihan += tagihan;
      ex.total_dibayar += dibayar;
    }
  }

  const rows = Array.from(notaMap.values())
    .map((n) => ({
      ...n,
      sisa_piutang: Math.max(0, n.total_tagihan - n.total_dibayar),
      titip_nota: Math.max(0, n.total_dibayar - n.total_tagihan),
    }))
    .filter((n) => {
      if (n.sisa_piutang <= 0) return false;
      if (selectedBuyer && n.buyer !== selectedBuyer) return false;
      if (selectedPerusahaan && n.perusahaan !== selectedPerusahaan) return false;
      if (q) {
        const hay = `${n.buyer} ${n.no_nota} ${n.perusahaan} ${n.tanggal}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  const buatHal = (list, sub) => {
    const totTagihan = list.reduce((a, r) => a + r.total_tagihan, 0);
    const totSisa = list.reduce((a, r) => a + r.sisa_piutang, 0);

    return `
      <div class="kop-dokumen">
        <div>
          <h1>LAPORAN PIUTANG BUYER ${sub ? `— ${escapeHtml(sub)}` : ''}</h1>
          <p>UD Berkah Bunda — Rincian Tagihan Buyer per Nota & Perusahaan Penjual</p>
        </div>
        <div class="kop-meta">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>

      <div class="summary-strip">
        <div class="strip-box"><small>Jumlah Nota Piutang</small><strong>${list.length} nota</strong></div>
        <div class="strip-box"><small>Total Tagihan Nota</small><strong>${formatRupiah(totTagihan)}</strong></div>
        <div class="strip-box"><small>Total Sisa Piutang</small><strong>${formatRupiah(totSisa)}</strong></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Buyer</th>
              <th>No. Nota</th>
              <th>Perusahaan Penjual</th>
              <th>Tanggal</th>
              <th>Total Tagihan</th>
              <th>Sisa Piutang</th>
            </tr>
          </thead>
          <tbody>
            ${
              list
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.buyer)}</strong></td>
                  <td><strong>${escapeHtml(r.no_nota)}</strong></td>
                  <td>${escapeHtml(r.perusahaan)}</td>
                  <td>${escapeHtml(r.tanggal)}</td>
                  <td>${formatRupiah(r.total_tagihan)}</td>
                  <td><strong>${formatRupiah(r.sisa_piutang)}</strong></td>
                </tr>
              `
                )
                .join('') || `<tr><td colspan="6">Tidak ada sisa piutang buyer aktif.</td></tr>`
            }
            <tr class="row-total">
              <td colspan="4">Total Sisa Piutang Buyer</td>
              <td>${formatRupiah(totTagihan)}</td>
              <td>${formatRupiah(totSisa)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  };

  if (modeMasal && rows.length > 0) {
    const byBuyer = new Map();
    for (const r of rows) {
      if (!byBuyer.has(r.buyer)) byBuyer.set(r.buyer, []);
      byBuyer.get(r.buyer).push(r);
    }
    renderLembaranCetak(
      containerEl,
      Array.from(byBuyer.entries()).map(([buyer, list]) => buatHal(list, buyer))
    );
    return;
  }

  renderLembaranCetak(containerEl, [buatHal(rows, selectedBuyer || selectedPerusahaan)]);
}