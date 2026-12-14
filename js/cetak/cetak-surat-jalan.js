import { formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

export function susunSuratJalanGrup({
  penjualanRows,
  detailRows,
  stokRows,
  resolveBuyerFn,
  resolvePerusahaanFn,
  tglDari = '',
  tglSampai = '',
}) {
  const barangMap = new Map(stokRows.map((b) => [String(b.id), b]));

  const filteredPenjualan = penjualanRows.filter((p) => {
    const tgl = formatTanggal(p.tanggal_jual);
    if (tglDari && tgl < tglDari) return false;
    if (tglSampai && tgl > tglSampai) return false;
    return true;
  });

  const penjualanMap = new Map(filteredPenjualan.map((p) => [String(p.id), p]));
  const grupMap = new Map();

  for (const d of detailRows) {
    const pid = String(d.penjualan_id || d.id_penjualan || '');
    const p = penjualanMap.get(pid);
    if (!p) continue;

    const buyerInfo = resolveBuyerFn(p);
    const namaBuyer = buyerInfo.nama || '-';
    const alamatBuyer = buyerInfo.alamat || '-';
    const namaPerusahaan = resolvePerusahaanFn(p) || '-';
    const noNota = String(p.no_nota || '-');
    const tgl = formatTanggal(p.tanggal_jual);

    const grupKey = `${namaBuyer.toLowerCase()}||${namaPerusahaan.toLowerCase()}`;
    if (!grupMap.has(grupKey)) {
      grupMap.set(grupKey, {
        key: grupKey,
        buyer: namaBuyer,
        alamat_buyer: alamatBuyer,
        perusahaan: namaPerusahaan,
        notas: new Set(),
        items: [],
      });
    }

    const grp = grupMap.get(grupKey);
    grp.notas.add(noNota);

    const brg = barangMap.get(String(d.barang_id));
    const qty = Number(d.jumlah ?? d.qty ?? 0);
    const pcsLangsung = Number(d.jumlah_pcs ?? d.total_pcs ?? d.pcs ?? 0);
    const isiSatuan = Number(d.isi_satuan || 1) || 1;
    const totalPcs = pcsLangsung > 0 ? pcsLangsung : qty * isiSatuan;

    grp.items.push({
      no_nota: noNota,
      tanggal: tgl,
      kode: brg?.kode_barang || brg?.kode || '-',
      nama: brg?.nama_barang || brg?.nama || '-',
      qty,
      satuan: d.satuan || brg?.satuan || 'pcs',
      total_pcs: totalPcs,
    });
  }

  return Array.from(grupMap.values())
    .map((g) => ({
      ...g,
      notas: Array.from(g.notas),
      total_qty: g.items.reduce((acc, it) => acc + it.qty, 0),
      total_pcs: g.items.reduce((acc, it) => acc + it.total_pcs, 0),
    }))
    .sort((a, b) => `${a.buyer} ${a.perusahaan}`.localeCompare(`${b.buyer} ${b.perusahaan}`, 'id'));
}

export function renderCetakSuratJalan({
  containerEl,
  grupList,
  selectedBuyer = '',
  selectedPerusahaan = '',
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  let list = grupList.filter((g) => {
    if (selectedBuyer && g.buyer !== selectedBuyer) return false;
    if (selectedPerusahaan && g.perusahaan !== selectedPerusahaan) return false;
    return true;
  });

  const pages = list
    .map((g) => {
      const itemsFiltered = q
        ? g.items.filter(
            (it) =>
              it.no_nota.toLowerCase().includes(q) ||
              it.kode.toLowerCase().includes(q) ||
              it.nama.toLowerCase().includes(q) ||
              g.buyer.toLowerCase().includes(q) ||
              g.perusahaan.toLowerCase().includes(q)
          )
        : g.items;

      if (q && itemsFiltered.length === 0) return null;

      const totalQty = itemsFiltered.reduce((acc, it) => acc + it.qty, 0);
      const totalPcs = itemsFiltered.reduce((acc, it) => acc + it.total_pcs, 0);

      return `
        <div class="kop-dokumen">
          <div>
            <h1>SURAT JALAN PENGIRIMAN BARANG</h1>
            <p>Perusahaan Penjual: <strong>${escapeHtml(g.perusahaan)}</strong> • Kepada Buyer: <strong>${escapeHtml(g.buyer)}</strong></p>
          </div>
          <div class="kop-meta">
            <div>No. Nota: <strong>${escapeHtml(g.notas.join(', ') || '-')}</strong></div>
            <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
          </div>
        </div>

        <div class="surat-jalan-meta">
          <div><strong>Perusahaan Penjual:</strong><br/>${escapeHtml(g.perusahaan)}</div>
          <div><strong>Kepada Buyer:</strong><br/>${escapeHtml(g.buyer)}</div>
          <div><strong>Alamat Buyer:</strong><br/>${escapeHtml(g.alamat_buyer)}</div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>No. Nota</th>
                <th>Tanggal</th>
                <th>Kode</th>
                <th>Nama Barang</th>
                <th>Qty</th>
                <th>Total (pcs)</th>
              </tr>
            </thead>
            <tbody>
              ${itemsFiltered
                .map(
                  (it) => `
                <tr>
                  <td><strong>${escapeHtml(it.no_nota)}</strong></td>
                  <td>${escapeHtml(it.tanggal)}</td>
                  <td>${escapeHtml(it.kode)}</td>
                  <td><strong>${escapeHtml(it.nama)}</strong></td>
                  <td>${it.qty} ${escapeHtml(it.satuan)}</td>
                  <td><strong>${it.total_pcs} pcs</strong></td>
                </tr>
              `
                )
                .join('')}
              <tr class="row-total">
                <td colspan="4">Total Barang Dikirim</td>
                <td>${totalQty} unit</td>
                <td>${totalPcs} pcs</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="ttd-grid tampil-ttd">
          <div>
            <div>Pengirim / Bagian Gudang</div>
            <div class="ttd-space"></div>
            <div>( ________________________ )</div>
          </div>
          <div>
            <div>Penerima / Buyer</div>
            <div class="ttd-space"></div>
            <div>( ________________________ )</div>
          </div>
        </div>
      `;
    })
    .filter(Boolean);

  if (!modeMasal && pages.length > 1) {
    // Jika tidak mode cetak masal, gabungkan jadi 1 lembar ringkasan filter aktif
    const combinedRows = list.flatMap((g) =>
      g.items.map((it) => ({ ...it, buyer: g.buyer, perusahaan: g.perusahaan }))
    );
    const totalQty = combinedRows.reduce((acc, r) => acc + r.qty, 0);
    const totalPcs = combinedRows.reduce((acc, r) => acc + r.total_pcs, 0);

    renderLembaranCetak(containerEl, [
      `
      <div class="kop-dokumen">
        <div>
          <h1>SURAT JALAN PENGIRIMAN BARANG</h1>
          <p>Perusahaan Penjual: <strong>${escapeHtml(selectedPerusahaan || 'Semua Perusahaan')}</strong> • Buyer: <strong>${escapeHtml(selectedBuyer || 'Semua Buyer')}</strong></p>
        </div>
        <div class="kop-meta">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>No. Nota</th>
              <th>Tanggal</th>
              <th>Perusahaan Penjual</th>
              <th>Buyer</th>
              <th>Kode</th>
              <th>Nama Barang</th>
              <th>Qty</th>
              <th>Total (pcs)</th>
            </tr>
          </thead>
          <tbody>
            ${combinedRows
              .map(
                (r) => `
              <tr>
                <td><strong>${escapeHtml(r.no_nota)}</strong></td>
                <td>${escapeHtml(r.tanggal)}</td>
                <td>${escapeHtml(r.perusahaan)}</td>
                <td>${escapeHtml(r.buyer)}</td>
                <td>${escapeHtml(r.kode)}</td>
                <td><strong>${escapeHtml(r.nama)}</strong></td>
                <td>${r.qty} ${escapeHtml(r.satuan)}</td>
                <td><strong>${r.total_pcs} pcs</strong></td>
              </tr>
            `
              )
              .join('')}
            <tr class="row-total">
              <td colspan="6">Total Barang Dikirim</td>
              <td>${totalQty} unit</td>
              <td>${totalPcs} pcs</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="ttd-grid tampil-ttd">
        <div>
          <div>Pengirim / Bagian Gudang</div>
          <div class="ttd-space"></div>
          <div>( ________________________ )</div>
        </div>
        <div>
          <div>Penerima / Buyer</div>
          <div class="ttd-space"></div>
          <div>( ________________________ )</div>
        </div>
      </div>
      `,
    ]);
    return;
  }

  renderLembaranCetak(containerEl, pages);
}