import { formatRupiah, formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

export function kelompokkanPembelianPerFaktur(pembelianRows, detailRows = [], stokRows = []) {
  const barangMap = new Map(stokRows.map((b) => [String(b.id), b]));
  const detailByBeliId = new Map();
  for (const d of detailRows) {
    const key = String(d.pembelian_id || d.id_pembelian || '');
    if (!key) continue;
    if (!detailByBeliId.has(key)) detailByBeliId.set(key, []);
    detailByBeliId.get(key).push(d);
  }

  const map = new Map();
  for (const r of pembelianRows) {
    const noFaktur = String(r.no_faktur || '').trim() || `TANPA-FAKTUR-${r.id}`;
    const key = noFaktur.toLowerCase();
    const suplier = r.daftar_suplier?.nama_suplier || r.nama_suplier || '-';
    const tgl = formatTanggal(r.tanggal_beli);
    const tagihan = Number(r.total_tagihan || 0);
    const dibayar = Number(r.total_dibayar || 0);

    const itemsDetail = (detailByBeliId.get(String(r.id)) || []).map((d) => {
      const brg = barangMap.get(String(d.barang_id));
      const qty = Number(d.jumlah ?? d.qty ?? 0);
      const harga = Number(d.harga_beli ?? d.harga_satuan ?? d.harga ?? 0);
      const subtotal = Number(d.subtotal ?? qty * harga);
      return {
        kode: brg?.kode_barang || brg?.kode || '-',
        nama: brg?.nama_barang || brg?.nama || '-',
        qty,
        satuan: d.satuan || brg?.satuan || 'pcs',
        harga,
        subtotal,
      };
    });

    if (!map.has(key)) {
      map.set(key, {
        key,
        no_faktur: noFaktur,
        suplier,
        tanggal: tgl,
        total_tagihan: tagihan,
        total_dibayar: dibayar,
        items: itemsDetail,
      });
    } else {
      const ex = map.get(key);
      ex.total_tagihan += tagihan;
      ex.total_dibayar += dibayar;
      if (tgl > ex.tanggal) ex.tanggal = tgl;
      ex.items.push(...itemsDetail);
    }
  }

  return Array.from(map.values())
    .map((f) => ({
      ...f,
      sisa_hutang: Math.max(0, f.total_tagihan - f.total_dibayar),
    }))
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)));
}

export function renderCetakPembelian({
  containerEl,
  fakturList,
  selectedFakturKey = '',
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  let targetList = fakturList;
  if (!modeMasal && selectedFakturKey) {
    targetList = fakturList.filter((f) => f.key === selectedFakturKey);
  }

  if (q) {
    targetList = targetList.filter(
      (f) =>
        f.no_faktur.toLowerCase().includes(q) ||
        f.suplier.toLowerCase().includes(q) ||
        f.items.some((it) => it.nama.toLowerCase().includes(q) || it.kode.toLowerCase().includes(q))
    );
  }

  const pages = targetList.map((f) => {
    const rincianHtml =
      f.items.length > 0
        ? `
        <div class="table-wrap" style="margin-top:10px;">
          <table>
            <thead>
              <tr>
                <th>Kode</th>
                <th>Nama Barang</th>
                <th>Qty</th>
                <th>Harga Beli</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${f.items
                .map(
                  (it) => `
                <tr>
                  <td>${escapeHtml(it.kode)}</td>
                  <td><strong>${escapeHtml(it.nama)}</strong></td>
                  <td>${it.qty} ${escapeHtml(it.satuan)}</td>
                  <td>${formatRupiah(it.harga)}</td>
                  <td>${formatRupiah(it.subtotal)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
        : '';

    return `
      <div class="kop-dokumen">
        <div>
          <h1>FAKTUR PEMBELIAN — ${escapeHtml(f.no_faktur)}</h1>
          <p>UD Berkah Bunda • Suplier: <strong>${escapeHtml(f.suplier)}</strong> • Tanggal: ${escapeHtml(f.tanggal)}</p>
        </div>
        <div class="kop-meta">
          <div>No. Faktur: <strong>${escapeHtml(f.no_faktur)}</strong></div>
          <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
        </div>
      </div>

      <div class="summary-strip">
        <div class="strip-box"><small>Total Tagihan Faktur</small><strong>${formatRupiah(f.total_tagihan)}</strong></div>
        <div class="strip-box"><small>Sudah Dibayar</small><strong>${formatRupiah(f.total_dibayar)}</strong></div>
        <div class="strip-box"><small>Sisa Hutang</small><strong>${formatRupiah(f.sisa_hutang)}</strong></div>
      </div>

      ${rincianHtml}
    `;
  });

  renderLembaranCetak(containerEl, pages);
}