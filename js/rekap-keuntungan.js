import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const tglDariInput = document.getElementById('tgl-dari');
const tglSampaiInput = document.getElementById('tgl-sampai');
const btnResetFilter = document.getElementById('btn-reset-filter');
const btnCetak = document.getElementById('btn-cetak');
const printPeriodeEl = document.getElementById('print-periode');
const cariStokInput = document.getElementById('cari-stok-rekap');

const valHutangTersisaEl = document.getElementById('val-hutang-tersisa');
const subHutangTersisaEl = document.getElementById('sub-hutang-tersisa');
const valTagihanBuyerEl = document.getElementById('val-tagihan-buyer');
const subTagihanBuyerEl = document.getElementById('sub-tagihan-buyer');
const valSelisihTitipEl = document.getElementById('val-selisih-titip');
const valKeuntunganBersihEl = document.getElementById('val-keuntungan-bersih');
const subMarginModalEl = document.getElementById('sub-margin-modal');

const tbodyKomponen = document.getElementById('tabel-komponen-profit');
const tbodyStok = document.getElementById('tabel-stok-rekap');

let rawPembelian = [];
let rawPenjualan = [];
let rawDetailPenjualan = [];
let rawStok = [];

function deteksiKolomAngka(rows, kandidatPrioritas, fallbackRegex) {
  if (!rows || rows.length === 0) return kandidatPrioritas[0] || null;
  const keys = Object.keys(rows[0]);

  for (const k of kandidatPrioritas) {
    if (keys.includes(k)) return k;
  }

  for (const k of keys) {
    if (fallbackRegex.test(k)) {
      const val = rows[0][k];
      if (typeof val === 'number' || (typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val)))) {
        return k;
      }
    }
  }

  return kandidatPrioritas[0] || null;
}

function ambilStokPcsBarang(b) {
  const col = deteksiKolomAngka(
    rawStok,
    ['stok_pcs', 'sisa_stok_pcs', 'jumlah_stok_pcs', 'stok', 'jumlah_stok', 'qty_pcs', 'total_pcs'],
    /(stok|sisa|qty|pcs)/i
  );
  if (col && b[col] !== undefined && b[col] !== null && b[col] !== '') {
    return Number(b[col] || 0);
  }
  return 0;
}

function ambilIsiPerBox(b) {
  const col = deteksiKolomAngka(
    rawStok,
    ['isi_per_box', 'isi_box', 'jumlah_per_box', 'konversi_box'],
    /(isi|box|konversi)/i
  );
  const val = col ? Number(b[col] || 0) : 0;
  return val > 0 ? val : 1;
}

function ambilModalPerPcs(b) {
  const col = deteksiKolomAngka(
    rawStok,
    ['harga_beli_terakhir', 'harga_modal_pcs', 'modal_pcs', 'harga_beli', 'harga_modal', 'hpp'],
    /(modal|beli|hpp)/i
  );
  if (col && b[col] !== undefined && b[col] !== null && b[col] !== '') {
    return Number(b[col] || 0);
  }
  return 0;
}

function dalamRentangTanggal(tglStr) {
  const dari = tglDariInput.value;
  const sampai = tglSampaiInput.value;
  if (!dari && !sampai) return true;
  if (!tglStr) return false;
  const tgl = String(tglStr).slice(0, 10);
  if (dari && tgl < dari) return false;
  if (sampai && tgl > sampai) return false;
  return true;
}

function updatePrintPeriodeLabel() {
  const dari = tglDariInput.value;
  const sampai = tglSampaiInput.value;
  if (!dari && !sampai) {
    printPeriodeEl.textContent = 'Periode: Semua Tanggal';
  } else if (dari && sampai) {
    printPeriodeEl.textContent = `Periode: ${dari} s/d ${sampai}`;
  } else if (dari) {
    printPeriodeEl.textContent = `Periode: Mulai ${dari}`;
  } else {
    printPeriodeEl.textContent = `Periode: Sampai ${sampai}`;
  }
}

function gabungkanFakturPembelian(rows) {
  const map = new Map();
  for (const r of rows) {
    const kunci = (r.no_faktur || '').trim().toLowerCase() || `id:${r.id}`;
    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        total_tagihan: Number(r.total_tagihan || 0),
        total_dibayar: Number(r.total_dibayar || 0),
      });
    } else {
      const ex = map.get(kunci);
      ex.total_tagihan += Number(r.total_tagihan || 0);
      ex.total_dibayar += Number(r.total_dibayar || 0);
    }
  }
  return Array.from(map.values()).map((f) => ({
    ...f,
    sisa_hutang: Math.max(0, f.total_tagihan - f.total_dibayar),
  }));
}

function gabungkanNotaPenjualan(rows) {
  const map = new Map();
  for (const r of rows) {
    const kunci = (r.no_nota || '').trim().toLowerCase() || `id:${r.id}`;
    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        ids: [r.id],
        total_tagihan: Number(r.total_tagihan || 0),
        total_dibayar: Number(r.total_dibayar || 0),
      });
    } else {
      const ex = map.get(kunci);
      ex.ids.push(r.id);
      ex.total_tagihan += Number(r.total_tagihan || 0);
      ex.total_dibayar += Number(r.total_dibayar || 0);
    }
  }
  return Array.from(map.values()).map((n) => ({
    ...n,
    sisa_piutang: Math.max(0, n.total_tagihan - n.total_dibayar),
    selisih_titip: Math.max(0, n.total_dibayar - n.total_tagihan),
  }));
}

function renderStokBarang() {
  const q = (cariStokInput.value || '').trim().toLowerCase();
  const rows = rawStok.filter((b) => {
    if (!q) return true;
    const kode = (b.kode_barang || b.kode || '').toLowerCase();
    const nama = (b.nama_barang || b.nama || '').toLowerCase();
    return kode.includes(q) || nama.includes(q);
  });

  if (rows.length === 0) {
    tbodyStok.innerHTML = `<tr><td colspan="6">Tidak ada data stok barang.</td></tr>`;
    return;
  }

  let totalStokPcs = 0;
  let totalNilaiModalStok = 0;

  const htmlRows = rows
    .map((b) => {
      const stokPcs = ambilStokPcsBarang(b);
      const isiBox = ambilIsiPerBox(b);
      const stokBox = stokPcs / isiBox;
      const modalPcs = ambilModalPerPcs(b);
      const nilaiModal = stokPcs * modalPcs;

      totalStokPcs += stokPcs;
      totalNilaiModalStok += nilaiModal;

      return `
        <tr>
          <td>${b.kode_barang || b.kode || '-'}</td>
          <td><strong>${b.nama_barang || b.nama || '-'}</strong></td>
          <td>${stokPcs} pcs</td>
          <td>${Number.isInteger(stokBox) ? stokBox : stokBox.toFixed(2)} box</td>
          <td>${formatRupiah(modalPcs)}</td>
          <td><strong>${formatRupiah(nilaiModal)}</strong></td>
        </tr>
      `;
    })
    .join('');

  tbodyStok.innerHTML =
    htmlRows +
    `
    <tr style="background:#f1f5f9;font-weight:700;">
      <td colspan="2">Total Stok Barang</td>
      <td>${totalStokPcs} pcs</td>
      <td>-</td>
      <td>-</td>
      <td>${formatRupiah(totalNilaiModalStok)}</td>
    </tr>
  `;
}

function hitungDanRenderRekap() {
  updatePrintPeriodeLabel();

  const pembelianFiltered = rawPembelian.filter((r) => dalamRentangTanggal(r.tanggal_beli));
  const penjualanFiltered = rawPenjualan.filter((r) => dalamRentangTanggal(r.tanggal_jual));

  const fakturHutang = gabungkanFakturPembelian(pembelianFiltered);
  const notaPiutang = gabungkanNotaPenjualan(penjualanFiltered);

  const hutangTersisa = fakturHutang.reduce((acc, f) => acc + f.sisa_hutang, 0);
  const fakturBerhutangCount = fakturHutang.filter((f) => f.sisa_hutang > 0).length;

  const tagihanKeBuyer = notaPiutang.reduce((acc, n) => acc + n.sisa_piutang, 0);
  const notaBerpiutangCount = notaPiutang.filter((n) => n.sisa_piutang > 0).length;

  const selisihTitipNota = notaPiutang.reduce((acc, n) => acc + n.selisih_titip, 0);

  const penjualanIds = new Set(penjualanFiltered.map((p) => p.id));
  const detailFiltered = rawDetailPenjualan.filter((d) => penjualanIds.has(d.penjualan_id));

  const mapModalBarang = new Map(
    rawStok.map((b) => [String(b.id), ambilModalPerPcs(b)])
  );

  const colJumlahDetail = deteksiKolomAngka(
    rawDetailPenjualan,
    ['jumlah', 'qty', 'jumlah_jual'],
    /(jumlah|qty)/i
  );
  const colJumlahPcsDetail = deteksiKolomAngka(
    rawDetailPenjualan,
    ['jumlah_pcs', 'total_pcs', 'pcs', 'keluar_pcs'],
    /(pcs|keluar)/i
  );
  const colHargaJualDetail = deteksiKolomAngka(
    rawDetailPenjualan,
    ['harga_jual', 'harga_satuan', 'harga'],
    /harga/i
  );

  let totalPenjualanBarang = 0;
  let totalModalBarangTerjual = 0;

  for (const d of detailFiltered) {
    const jumlah = Number(d[colJumlahDetail] ?? d.jumlah ?? 0);
    const hargaJual = Number(d[colHargaJualDetail] ?? d.harga_jual ?? 0);
    const subtotalJual = jumlah * hargaJual;

    const pcsLangsung = Number(d[colJumlahPcsDetail] ?? d.jumlah_pcs ?? 0);
    const isiSatuan = Number(d.isi_satuan || 1) || 1;
    const jumlahPcs = pcsLangsung > 0 ? pcsLangsung : jumlah * isiSatuan;
    const modalPcs = mapModalBarang.get(String(d.barang_id)) || 0;

    totalPenjualanBarang += subtotalJual;
    totalModalBarangTerjual += jumlahPcs * modalPcs;
  }

  if (detailFiltered.length === 0 && penjualanFiltered.length > 0) {
    totalPenjualanBarang = penjualanFiltered.reduce(
      (acc, p) => acc + Number(p.total_tagihan || 0),
      0
    );
  }

  const labaKotorBarang = totalPenjualanBarang - totalModalBarangTerjual;
  const totalKeuntungan = labaKotorBarang + selisihTitipNota;
  const marginPersen =
    totalModalBarangTerjual > 0 ? (totalKeuntungan / totalModalBarangTerjual) * 100 : 0;

  valHutangTersisaEl.textContent = formatRupiah(hutangTersisa);
  subHutangTersisaEl.textContent = `Dari ${fakturBerhutangCount} faktur berhutang`;

  valTagihanBuyerEl.textContent = formatRupiah(tagihanKeBuyer);
  subTagihanBuyerEl.textContent = `Dari ${notaBerpiutangCount} nota berpiutang`;

  valSelisihTitipEl.textContent = formatRupiah(selisihTitipNota);

  valKeuntunganBersihEl.textContent = formatRupiah(totalKeuntungan);
  subMarginModalEl.textContent = `Margin: ${marginPersen.toFixed(1)}% dari modal ${formatRupiah(totalModalBarangTerjual)}`;

  tbodyKomponen.innerHTML = `
    <tr>
      <td><strong>Total Penjualan Barang</strong></td>
      <td>Akumulasi tagihan barang terjual pada periode terpilih</td>
      <td>${formatRupiah(totalPenjualanBarang)}</td>
    </tr>
    <tr>
      <td><strong>Total Modal Barang Terjual</strong></td>
      <td>Jumlah pcs terjual dikali modal/pcs barang</td>
      <td>${formatRupiah(totalModalBarangTerjual)}</td>
    </tr>
    <tr>
      <td><strong>Laba Kotor Barang</strong></td>
      <td>Total Penjualan Barang − Total Modal Barang Terjual</td>
      <td>${formatRupiah(labaKotorBarang)}</td>
    </tr>
    <tr>
      <td><strong>Selisih Titip Nota</strong></td>
      <td>Kelebihan pembayaran buyer di atas tagihan nota</td>
      <td><strong>${formatRupiah(selisihTitipNota)}</strong></td>
    </tr>
    <tr style="background:#ecfeff;font-weight:700;">
      <td><strong>Total Keuntungan & Margin Modal</strong></td>
      <td>Laba Kotor Barang + Selisih Titip Nota (Margin ${marginPersen.toFixed(1)}% dari modal)</td>
      <td>${formatRupiah(totalKeuntungan)} (${marginPersen.toFixed(1)}%)</td>
    </tr>
  `;

  renderStokBarang();
}

async function muatSemuaData() {
  const [resBeli, resJual, resDetailJual, resStok] = await Promise.all([
    supabase
      .from('pembelian')
      .select('id, no_faktur, tanggal_beli, total_tagihan, total_dibayar, is_dihapus')
      .limit(1000),
    supabase
      .from('penjualan')
      .select('id, no_nota, tanggal_jual, total_tagihan, total_dibayar, is_dihapus')
      .limit(1000),
    supabase
      .from('detail_penjualan')
      .select('*')
      .limit(2000),
    supabase
      .from('stok_barang')
      .select('*')
      .limit(1000),
  ]);

  rawPembelian = (resBeli.data || []).filter((r) => r.is_dihapus !== true);
  rawPenjualan = (resJual.data || []).filter((r) => r.is_dihapus !== true);
  rawDetailPenjualan = (resDetailJual.data || []).filter((d) => d.is_dihapus !== true);
  rawStok = (resStok.data || []).filter((b) => b.is_dihapus !== true);

  rawStok.sort((a, b) =>
    String(a.nama_barang || a.nama || '').localeCompare(String(b.nama_barang || b.nama || ''), 'id')
  );

  hitungDanRenderRekap();
}

tglDariInput.addEventListener('change', hitungDanRenderRekap);
tglSampaiInput.addEventListener('change', hitungDanRenderRekap);
cariStokInput.addEventListener('input', renderStokBarang);

btnResetFilter.addEventListener('click', () => {
  tglDariInput.value = '';
  tglSampaiInput.value = '';
  cariStokInput.value = '';
  hitungDanRenderRekap();
});

btnCetak.addEventListener('click', () => {
  window.print();
});

await muatSemuaData();