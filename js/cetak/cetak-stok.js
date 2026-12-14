import {
  formatRupiah,
  escapeHtml,
  renderLembaranCetak,
  ambilSatuanDasar,
  ambilLabelKemasanBesar,
} from './cetak-engine.js';

export function renderCetakStok({ containerEl, stokList, keyword = '', modeMasal = false }) {
  const q = keyword.trim().toLowerCase();
  const rows = stokList.filter((b) => {
    if (!q) return true;
    const kode = String(b.kode_barang || b.kode || '').toLowerCase();
    const nama = String(b.nama_barang || b.nama || '').toLowerCase();
    const satuan = ambilSatuanDasar(b, '').toLowerCase();
    return kode.includes(q) || nama.includes(q) || satuan.includes(q);
  });

  let totalNilaiModal = 0;
  const totalPerSatuan = new Map();

  const trHtml = rows
    .map((b) => {
      const stokDasar = Number(b._stok_pcs || 0);
      const satuan = ambilSatuanDasar(b, 'unit');
      const isiKemasan = Math.max(1, Number(b._isi_box || 1));
      const labelKemasan = ambilLabelKemasanBesar(b);
      const modalSatuan = Number(b._modal_pcs || 0);
      const nilaiModal = stokDasar * modalSatuan;

      totalNilaiModal += nilaiModal;
      totalPerSatuan.set(satuan, (totalPerSatuan.get(satuan) || 0) + stokDasar);

      let konversiTampil = '-';
      if (isiKemasan > 1) {
        const jmlKemasan = stokDasar / isiKemasan;
        const angkaFmt = Number.isInteger(jmlKemasan) ? jmlKemasan : jmlKemasan.toFixed(2);
        konversiTampil = `${angkaFmt} ${labelKemasan} (isi ${isiKemasan})`;
      }

      return `
        <tr>
          <td>${escapeHtml(b.kode_barang || b.kode || '-')}</td>
          <td><strong>${escapeHtml(b.nama_barang || b.nama || '-')}</strong></td>
          <td>${escapeHtml(satuan)}</td>
          <td><strong>${stokDasar} ${escapeHtml(satuan)}</strong></td>
          <td>${escapeHtml(konversiTampil)}</td>
          <td>${formatRupiah(modalSatuan)} / ${escapeHtml(satuan)}</td>
          <td><strong>${formatRupiah(nilaiModal)}</strong></td>
        </tr>
      `;
    })
    .join('');

  const ringkasanSatuan =
    Array.from(totalPerSatuan.entries())
      .map(([sat, jml]) => `${jml} ${sat}`)
      .join(' • ') || '0';

  const judulLaporan = modeMasal
    ? 'LAPORAN DATA STOK BARANG (REKAP SEMUA BARANG)'
    : 'LAPORAN DATA STOK BARANG';

  const halamanHtml = `
    <div class="kop-dokumen">
      <div>
        <h1>${escapeHtml(judulLaporan)}</h1>
        <p>UD Berkah Bunda — Rincian Stok & Nilai Modal Tersedia (Multi-Satuan)</p>
      </div>
      <div class="kop-meta">
        <div>Jumlah Item: ${rows.length} barang</div>
        <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>
    </div>

    <div class="summary-strip">
      <div class="strip-box"><small>Total Jenis Barang</small><strong>${rows.length} item</strong></div>
      <div class="strip-box"><small>Total Stok per Satuan</small><strong>${escapeHtml(ringkasanSatuan)}</strong></div>
      <div class="strip-box"><small>Total Nilai Modal Stok</small><strong>${formatRupiah(totalNilaiModal)}</strong></div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kode</th>
            <th>Nama Barang</th>
            <th>Satuan</th>
            <th>Stok</th>
            <th>Konversi Kemasan</th>
            <th>Modal / Satuan</th>
            <th>Nilai Modal Stok</th>
          </tr>
        </thead>
        <tbody>
          ${
            trHtml ||
            `<tr><td colspan="7">Tidak ada data stok barang.</td></tr>`
          }
          <tr class="row-total">
            <td colspan="3">Total</td>
            <td>${escapeHtml(ringkasanSatuan)}</td>
            <td>-</td>
            <td>-</td>
            <td>${formatRupiah(totalNilaiModal)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  renderLembaranCetak(containerEl, [halamanHtml]);
}