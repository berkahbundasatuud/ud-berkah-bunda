export const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

export const formatTanggal = (tglStr) => {
  if (!tglStr) return '-';
  return String(tglStr).slice(0, 10) || '-';
};

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderLembaranCetak(containerEl, pagesHtml) {
  if (!containerEl) return;
  if (!pagesHtml || pagesHtml.length === 0) {
    containerEl.innerHTML = `
      <div class="lembar-cetak">
        <div class="kop-dokumen">
          <div>
            <h1>DOKUMEN KOSONG</h1>
            <p>UD Berkah Bunda — Sistem Distributor</p>
          </div>
          <div class="kop-meta">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
        </div>
        <p style="color:#64748b;margin:0;">Tidak ada data yang cocok dengan filter cetak saat ini.</p>
      </div>
    `;
    return;
  }

  containerEl.innerHTML = pagesHtml
    .map(
      (html, idx) => `
      <article class="lembar-cetak ${idx < pagesHtml.length - 1 ? 'page-break' : ''}">
        ${html}
      </article>
    `
    )
    .join('');
}

export function jalankanCetakMasal() {
  window.print();
}
export function ambilSatuanDasar(barang, fallback = 'pcs') {
  if (!barang || typeof barang !== 'object') return fallback;
  const raw =
    barang.satuan ||
    barang.satuan_dasar ||
    barang.satuan_stok ||
    barang.unit ||
    fallback;
  const s = String(raw || '').trim();
  return s || fallback;
}

export function ambilLabelKemasanBesar(barang) {
  if (!barang || typeof barang !== 'object') return 'kemasan';
  const raw =
    barang.satuan_kemasan ||
    barang.nama_kemasan ||
    barang.kemasan ||
    '';
  const s = String(raw || '').trim();
  return s || 'kemasan';
}