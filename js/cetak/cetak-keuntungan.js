import { formatRupiah, formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

export function susunBarisKeuntungan({
  penjualanRows,
  detailRows,
  pembelianRows,
  stokRows,
  resolveBuyerFn,
  resolvePerusahaanFn,
  tglDari = '',
  tglSampai = '',
}) {
  const barangMap = new Map(stokRows.map((b) => [String(b.id), b]));

  // Peta asal suplier per barang_id dari riwayat detail_pembelian aktif
  const suplierPerBarangMap = new Map();

  for (const b of stokRows) {
    const namaSuplierBrg = String(b.nama_suplier || b.suplier || '').trim();
    if (namaSuplierBrg) {
      suplierPerBarangMap.set(String(b.id), namaSuplierBrg);
    }
  }

  for (const pb of pembelianRows || []) {
    if (pb.is_dihapus === true) continue;
    const namaSuplierPb = String(pb.daftar_suplier?.nama_suplier || pb.nama_suplier || '').trim();
    if (!namaSuplierPb) continue;

    if (pb.barang_id) {
      suplierPerBarangMap.set(String(pb.barang_id), namaSuplierPb);
    }

    if (Array.isArray(pb.detail_pembelian)) {
      for (const dp of pb.detail_pembelian) {
        if (dp && dp.is_dihapus !== true && dp.barang_id) {
          suplierPerBarangMap.set(String(dp.barang_id), namaSuplierPb);
        }
      }
    }
  }

  const penjualanFiltered = penjualanRows.filter((p) => {
    const tgl = formatTanggal(p.tanggal_jual);
    if (tglDari && tgl < tglDari) return false;
    if (tglSampai && tgl > tglSampai) return false;
    return true;
  });

  // Gabungkan nota agar titip nota per nota akurat
  const notaMap = new Map();
  for (const p of penjualanFiltered) {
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
        ids: [String(p.id)],
        no_nota: noNota,
        tanggal: tgl,
        buyer,
        perusahaan,
        total_tagihan: tagihan,
        total_dibayar: dibayar,
      });
    } else {
      const ex = notaMap.get(key);
      ex.ids.push(String(p.id));
      ex.total_tagihan += tagihan;
      ex.total_dibayar += dibayar;
    }
  }

  const penjualanIdToNota = new Map();
  for (const n of notaMap.values()) {
    n.selisih_titip = Math.max(0, n.total_dibayar - n.total_tagihan);
    for (const id of n.ids) {
      penjualanIdToNota.set(id, n);
    }
  }

  const baris = [];
  const notaSudahMasuk = new Set();

  for (const d of detailRows) {
    const pid = String(d.penjualan_id || d.id_penjualan || '');
    const nota = penjualanIdToNota.get(pid);
    if (!nota) continue;

    const brg = barangMap.get(String(d.barang_id));
    const modalPcs = Number(brg?._modal_pcs || brg?.harga_beli_terakhir || 0);
    const qty = Number(d.jumlah ?? d.qty ?? 0);
    const hargaJual = Number(d.harga_jual ?? d.harga_satuan ?? d.harga ?? 0);
    const penjualanVal = qty * hargaJual;

    const pcsLangsung = Number(d.jumlah_pcs ?? d.total_pcs ?? d.pcs ?? 0);
    const isiSatuan = Number(d.isi_satuan || 1) || 1;
    const jumlahPcs = pcsLangsung > 0 ? pcsLangsung : qty * isiSatuan;
    const modalVal = jumlahPcs * modalPcs;

    // Alokasikan titip nota sekali per nota pada baris pertama nota tersebut
    const titipNotaVal = notaSudahMasuk.has(nota.key) ? 0 : nota.selisih_titip;
    notaSudahMasuk.add(nota.key);

    const keuntunganVal = penjualanVal - modalVal + titipNotaVal;
    const marginPct = modalVal > 0 ? (keuntunganVal / modalVal) * 100 : 0;
    const suplierAsal = suplierPerBarangMap.get(String(d.barang_id)) || '-';

    baris.push({
      tanggal: nota.tanggal,
      no_nota: nota.no_nota,
      buyer: nota.buyer,
      suplier: suplierAsal,
      perusahaan: nota.perusahaan,
      nama_barang: brg?.nama_barang || brg?.nama || '-',
      modal: modalVal,
      penjualan: penjualanVal,
      titip_nota: titipNotaVal,
      keuntungan: keuntunganVal,
      margin_pct: marginPct,
    });
  }

  return baris;
}

export function renderCetakKeuntungan({
  containerEl,
  barisList,
  selectedBuyer = '',
  selectedSuplier = '',
  selectedTanggal = '',
  selectedPerusahaan = '',
  groupBy = 'none', // 'none' | 'buyer' | 'suplier' | 'tanggal' | 'perusahaan'
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  const filtered = barisList.filter((r) => {
    if (selectedBuyer && r.buyer !== selectedBuyer) return false;
    if (selectedSuplier && r.suplier !== selectedSuplier) return false;
    if (selectedTanggal && r.tanggal !== selectedTanggal) return false;
    if (selectedPerusahaan && r.perusahaan !== selectedPerusahaan) return false;
    if (q) {
      const hay = `${r.tanggal} ${r.no_nota} ${r.buyer} ${r.suplier} ${r.perusahaan} ${r.nama_barang}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const buatTabelHalaman = (rows, judulGrup) => {
    const totModal = rows.reduce((a, r) => a + r.modal, 0);
    const totJual = rows.reduce((a, r) => a + r.penjualan, 0);
    const totTitip = rows.reduce((a, r) => a + r.titip_nota, 0);
    const totUntung = rows.reduce((a, r) => a + r.keuntungan, 0);
    const marginTotal = totModal > 0 ? (totUntung / totModal) * 100 : 0;

    const trHtml = rows
      .map(
        (r) => `
        <tr>
          <td>${escapeHtml(r.tanggal)}</td>
          <td><strong>${escapeHtml(r.buyer)}</strong></td>
          <td>${escapeHtml(r.suplier)}</td>
          <td>${escapeHtml(r.perusahaan)}</td>
          <td>${formatRupiah(r.modal)}</td>
          <td>${formatRupiah(r.penjualan)}</td>
          <td>${formatRupiah(r.titip_nota)}</td>
          <td><strong>${formatRupiah(r.keuntungan)}</strong> (${r.margin_pct.toFixed(1)}%)</td>
        </tr>
      `
      )
      .join('');

    return `
      <div class="kop-dokumen">
        <div>
          <h1>LAPORAN MODAL, PENJUALAN & KEUNTUNGAN ${judulGrup ? `— ${escapeHtml(judulGrup)}` : ''}</h1>
          <p>Jejak Transaksi per Buyer, Suplier Asal Barang, Tanggal & Perusahaan Penjual</p>
        </div>
        <div class="kop-meta">
          <div>Margin Total: <strong>${marginTotal.toFixed(1)}%</strong></div>
          <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
        </div>
      </div>

      <div class="summary-strip">
        <div class="strip-box"><small>Total Modal Terjual</small><strong>${formatRupiah(totModal)}</strong></div>
        <div class="strip-box"><small>Total Penjualan</small><strong>${formatRupiah(totJual)}</strong></div>
        <div class="strip-box"><small>Selisih Titip Nota</small><strong>${formatRupiah(totTitip)}</strong></div>
        <div class="strip-box"><small>Keuntungan & Margin</small><strong>${formatRupiah(totUntung)} (${marginTotal.toFixed(1)}%)</strong></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Buyer</th>
              <th>Suplier (Asal Barang)</th>
              <th>Perusahaan Penjual</th>
              <th>Modal</th>
              <th>Penjualan</th>
              <th>Titip Nota</th>
              <th>Keuntungan & Margin</th>
            </tr>
          </thead>
          <tbody>
            ${trHtml || `<tr><td colspan="8">Tidak ada data keuntungan sesuai filter.</td></tr>`}
            <tr class="row-total">
              <td colspan="4">Total</td>
              <td>${formatRupiah(totModal)}</td>
              <td>${formatRupiah(totJual)}</td>
              <td>${formatRupiah(totTitip)}</td>
              <td>${formatRupiah(totUntung)} (${marginTotal.toFixed(1)}%)</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  };

  if (modeMasal && groupBy !== 'none' && filtered.length > 0) {
    const mapGrup = new Map();
    for (const r of filtered) {
      const k = r[groupBy] || '-';
      if (!mapGrup.has(k)) mapGrup.set(k, []);
      mapGrup.get(k).push(r);
    }
    const pages = Array.from(mapGrup.entries()).map(([label, rows]) =>
      buatTabelHalaman(rows, `${groupBy.toUpperCase()}: ${label}`)
    );
    renderLembaranCetak(containerEl, pages);
    return;
  }

  const ketFilter = [
    selectedBuyer ? `Buyer: ${selectedBuyer}` : '',
    selectedSuplier ? `Suplier: ${selectedSuplier}` : '',
    selectedTanggal ? `Tanggal: ${selectedTanggal}` : '',
    selectedPerusahaan ? `Perusahaan: ${selectedPerusahaan}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  renderLembaranCetak(containerEl, [buatTabelHalaman(filtered, ketFilter)]);
}