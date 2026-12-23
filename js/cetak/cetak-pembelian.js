import { formatRupiah, formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

function normalisasiKey(val) {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function kelompokkanPembelianPerFaktur(pembelianRows, detailRows = [], stokRows = []) {
  const barangMap = new Map((stokRows || []).map((b) => [String(b.id), b]));
  const detailByBeliId = new Map();

  for (const d of detailRows || []) {
    const key = String(d.pembelian_id || d.id_pembelian || '');
    if (!key) continue;
    if (!detailByBeliId.has(key)) detailByBeliId.set(key, []);
    detailByBeliId.get(key).push(d);
  }

  const map = new Map();
  for (const r of pembelianRows || []) {
    if (r.is_dihapus === true) continue;

    const suplier = String(r.daftar_suplier?.nama_suplier || r.nama_suplier || '-').trim() || '-';
    const suplierId = String(r.suplier_id || '').trim();
    const noFakturAsli = String(r.no_faktur || r.no_nota || '').trim();
    const noFaktur = noFakturAsli || `TANPA-FAKTUR-${r.id}`;

    const supKey = suplierId ? `id:${suplierId}` : `nm:${normalisasiKey(suplier)}`;
    const nfKey = noFakturAsli ? `nf:${normalisasiKey(noFakturAsli)}` : `row:${r.id}`;
    const key = `${supKey}__${nfKey}`;

    const tglRaw = String(r.tanggal_beli || '');
    const tgl = formatTanggal(tglRaw);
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
        satuan: d.satuan_beli || d.satuan || brg?.satuan || 'pcs',
        harga,
        subtotal,
      };
    });

    if (!map.has(key)) {
      map.set(key, {
        key,
        no_faktur: noFaktur,
        suplier,
        tanggal_raw: tglRaw,
        tanggal: tgl,
        total_tagihan: tagihan,
        total_dibayar: dibayar,
        jumlah_item: itemsDetail.length,
        items: itemsDetail,
      });
    } else {
      const ex = map.get(key);
      ex.total_tagihan += tagihan;
      ex.total_dibayar += dibayar;
      ex.jumlah_item += itemsDetail.length;
      if (tglRaw > ex.tanggal_raw) {
        ex.tanggal_raw = tglRaw;
        ex.tanggal = tgl;
      }
      ex.items.push(...itemsDetail);
    }
  }

  return Array.from(map.values())
    .map((f) => ({
      ...f,
      sisa_hutang: Math.max(0, f.total_tagihan - f.total_dibayar),
    }))
    .sort((a, b) => {
      const cmpTgl = String(b.tanggal_raw || '').localeCompare(String(a.tanggal_raw || ''));
      if (cmpTgl !== 0) return cmpTgl;
      const cmpSup = a.suplier.localeCompare(b.suplier, 'id', { sensitivity: 'base' });
      if (cmpSup !== 0) return cmpSup;
      return a.no_faktur.localeCompare(b.no_faktur, 'id', { sensitivity: 'base' });
    });
}

function buatHalamanRekap(list, judulTambahan = '') {
  const totTagihan = list.reduce((acc, f) => acc + Number(f.total_tagihan || 0), 0);
  const totDibayar = list.reduce((acc, f) => acc + Number(f.total_dibayar || 0), 0);
  const totSisa = list.reduce((acc, f) => acc + Number(f.sisa_hutang || 0), 0);
  const totItem = list.reduce((acc, f) => acc + Number(f.jumlah_item || f.items?.length || 0), 0);

  const rowsHtml = list
    .map((f, idx) => {
      const jmlItem = Number(f.jumlah_item || f.items?.length || 0);
      const status =
        f.sisa_hutang <= 0 ? 'Lunas' : f.total_dibayar > 0 ? 'Dicicil' : 'Belum Lunas';

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(f.tanggal)}</td>
          <td><strong>${escapeHtml(f.no_faktur)}</strong></td>
          <td>${escapeHtml(f.suplier)}</td>
          <td>${jmlItem}</td>
          <td>${formatRupiah(f.total_tagihan)}</td>
          <td>${formatRupiah(f.total_dibayar)}</td>
          <td><strong>${formatRupiah(f.sisa_hutang)}</strong></td>
          <td>${escapeHtml(status)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="kop-dokumen">
      <div>
        <h1>REKAP PEMBELIAN (KULAKAN) ${judulTambahan ? `— ${escapeHtml(judulTambahan)}` : ''}</h1>
        <p>UD Berkah Bunda — Rekap Nota Pembelian Per Suplier &amp; Per No. Faktur</p>
      </div>
      <div class="kop-meta">
        <div>Total Faktur: <strong>${list.length}</strong></div>
        <div>Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>
    </div>

    <div class="summary-strip">
      <div class="strip-box"><small>Jumlah Faktur</small><strong>${list.length} faktur</strong></div>
      <div class="strip-box"><small>Total Baris Item</small><strong>${totItem} item</strong></div>
      <div class="strip-box"><small>Total Tagihan</small><strong>${formatRupiah(totTagihan)}</strong></div>
      <div class="strip-box"><small>Total Dibayar</small><strong>${formatRupiah(totDibayar)}</strong></div>
      <div class="strip-box"><small>Total Sisa Hutang</small><strong>${formatRupiah(totSisa)}</strong></div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>No</th>
            <th>Tanggal</th>
            <th>No. Faktur</th>
            <th>Suplier</th>
            <th>Item</th>
            <th>Total Tagihan</th>
            <th>Dibayar</th>
            <th>Sisa Hutang</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${
            rowsHtml ||
            `<tr><td colspan="9">Tidak ada data pembelian yang sesuai filter.</td></tr>`
          }
          <tr class="row-total">
            <td colspan="4">Total Rekap</td>
            <td>${totItem}</td>
            <td>${formatRupiah(totTagihan)}</td>
            <td>${formatRupiah(totDibayar)}</td>
            <td>${formatRupiah(totSisa)}</td>
            <td>-</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

export function renderCetakPembelian({
  containerEl,
  fakturList,
  selectedFakturKey = '',
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  let targetList = fakturList || [];
  if (selectedFakturKey) {
    targetList = targetList.filter((f) => f.key === selectedFakturKey);
  }

  if (q) {
    targetList = targetList.filter(
      (f) =>
        f.no_faktur.toLowerCase().includes(q) ||
        f.suplier.toLowerCase().includes(q) ||
        f.tanggal.toLowerCase().includes(q) ||
        (f.items || []).some(
          (it) => it.nama.toLowerCase().includes(q) || it.kode.toLowerCase().includes(q)
        )
    );
  }

  if (modeMasal && targetList.length > 0) {
    const bySuplier = new Map();
    for (const f of targetList) {
      if (!bySuplier.has(f.suplier)) bySuplier.set(f.suplier, []);
      bySuplier.get(f.suplier).push(f);
    }

    const pages = Array.from(bySuplier.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'id', { sensitivity: 'base' }))
      .map(([sup, list]) => buatHalamanRekap(list, sup));

    renderLembaranCetak(containerEl, pages);
    return;
  }

  renderLembaranCetak(containerEl, [buatHalamanRekap(targetList)]);
}
