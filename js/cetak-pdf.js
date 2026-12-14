import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';
import { jalankanCetakMasal, formatTanggal } from './cetak/cetak-engine.js';
import { renderCetakStok } from './cetak/cetak-stok.js';
import { kelompokkanPembelianPerFaktur, renderCetakPembelian } from './cetak/cetak-pembelian.js';
import { susunSuratJalanGrup, renderCetakSuratJalan } from './cetak/cetak-surat-jalan.js';
import { susunBarisKeuntungan, renderCetakKeuntungan } from './cetak/cetak-keuntungan.js';
import { renderCetakPiutangSuplier } from './cetak/cetak-piutang-suplier.js';
import { renderCetakPiutangBuyer } from './cetak/cetak-piutang-buyer.js';

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const tabBtns = Array.from(document.querySelectorAll('.tab-btn[data-tab]'));
const containerCetak = document.getElementById('container-lembar-cetak');

const wrapTglDari = document.getElementById('wrap-tgl-dari');
const wrapTglSampai = document.getElementById('wrap-tgl-sampai');
const wrapFaktur = document.getElementById('wrap-faktur');
const wrapBuyer = document.getElementById('wrap-buyer');
const wrapSuplier = document.getElementById('wrap-suplier');
const wrapTanggal = document.getElementById('wrap-tanggal');
const wrapPerusahaan = document.getElementById('wrap-perusahaan');
const wrapGroupBy = document.getElementById('wrap-groupby');

const tglDariInput = document.getElementById('filter-tgl-dari');
const tglSampaiInput = document.getElementById('filter-tgl-sampai');
const fakturSelect = document.getElementById('filter-faktur');
const buyerSelect = document.getElementById('filter-buyer');
const suplierSelect = document.getElementById('filter-suplier');
const tanggalSelect = document.getElementById('filter-tanggal');
const perusahaanSelect = document.getElementById('filter-perusahaan');
const groupBySelect = document.getElementById('filter-groupby');
const cariInput = document.getElementById('filter-cari');

const btnCetakSatuan = document.getElementById('btn-cetak-satuan');
const btnCetakMasal = document.getElementById('btn-cetak-masal');
const btnReset = document.getElementById('btn-reset');

let activeTab = 'stok';
let modeMasalAktif = false;

let rawPembelian = [];
let rawCicilanSuplier = [];
let rawDetailPembelian = [];
let rawPenjualan = [];
let rawDetailPenjualan = [];
let rawStok = [];
let rawBuyers = [];
let rawPerusahaan = [];
let rawSupliers = [];

function ambilFieldTeks(obj, keys) {
  if (!obj) return '';
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
      return String(obj[k]).trim();
    }
  }
  return '';
}

function bangunLookupBuyer() {
  const byId = new Map();
  const alamatById = new Map();
  for (const b of rawBuyers) {
    const nama = ambilFieldTeks(b, ['nama_buyer', 'nama', 'nama_toko', 'nama_pelanggan']);
    const alamat = ambilFieldTeks(b, ['alamat', 'alamat_buyer']) || '-';
    for (const idKey of ['id', 'buyer_id', 'id_buyer']) {
      if (b[idKey]) {
        const k = String(b[idKey]).trim();
        if (nama) byId.set(k, nama);
        alamatById.set(k, alamat);
      }
    }
  }
  return { byId, alamatById };
}

function bangunLookupPerusahaan() {
  const byId = new Map();
  for (const c of rawPerusahaan) {
    const nama = ambilFieldTeks(c, ['nama_perusahaan', 'nama', 'nama_pt', 'perusahaan']);
    for (const idKey of ['id', 'perusahaan_jual_id', 'perusahaan_id', 'id_perusahaan']) {
      if (c[idKey]) {
        const k = String(c[idKey]).trim();
        if (nama) byId.set(k, nama);
      }
    }
  }
  return byId;
}

const buyerLookup = () => bangunLookupBuyer();
const corpLookup = () => bangunLookupPerusahaan();

function resolveBuyerPenjualan(p) {
  const bMap = buyerLookup();
  const langsung = ambilFieldTeks(p, ['nama_buyer', 'buyer_nama', 'nama_pembeli']);
  if (langsung) return { nama: langsung, alamat: p.alamat_buyer || p.alamat || '-' };

  for (const fk of ['buyer_id', 'id_buyer', 'pelanggan_id']) {
    const idVal = p[fk] ? String(p[fk]).trim() : '';
    if (idVal && bMap.byId.has(idVal)) {
      return { nama: bMap.byId.get(idVal), alamat: bMap.alamatById.get(idVal) || '-' };
    }
  }
  return { nama: '-', alamat: p.alamat_buyer || p.alamat || '-' };
}

function resolvePerusahaanPenjualan(p) {
  const cMap = corpLookup();
  const langsung = ambilFieldTeks(p, ['nama_perusahaan', 'perusahaan_nama', 'nama_penjual']);
  if (langsung) return langsung;

  for (const fk of ['perusahaan_jual_id', 'perusahaan_id', 'id_perusahaan', 'id_perusahaan_jual']) {
    const idVal = p[fk] ? String(p[fk]).trim() : '';
    if (idVal && cMap.has(idVal)) {
      return cMap.get(idVal);
    }
  }
  return '-';
}

function deteksiKolomAngka(rows, prioritas, regex) {
  if (!rows || rows.length === 0) return prioritas[0] || null;
  const keys = Object.keys(rows[0]);
  for (const k of prioritas) {
    if (keys.includes(k)) return k;
  }
  for (const k of keys) {
    if (regex.test(k)) {
      const v = rows[0][k];
      if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)))) {
        return k;
      }
    }
  }
  return prioritas[0] || null;
}

function normalisasiStok(rows) {
  const colStok = deteksiKolomAngka(
    rows,
    ['stok_pcs', 'sisa_stok_pcs', 'jumlah_stok_pcs', 'stok', 'jumlah_stok', 'qty_pcs'],
    /(stok|sisa|qty|pcs)/i
  );
  const colBox = deteksiKolomAngka(rows, ['isi_per_box', 'isi_box', 'jumlah_per_box'], /(isi|box)/i);
  const colModal = deteksiKolomAngka(
    rows,
    ['harga_beli_terakhir', 'harga_modal_pcs', 'modal_pcs', 'harga_beli', 'harga_modal'],
    /(modal|beli|hpp)/i
  );

  return rows.map((b) => ({
    ...b,
    _stok_pcs: Number(b[colStok] ?? 0),
    _isi_box: Math.max(1, Number(b[colBox] ?? 1)),
    _modal_pcs: Number(b[colModal] ?? 0),
  }));
}

function isiSemuaDropdown() {
  const fakturList = kelompokkanPembelianPerFaktur(rawPembelian, rawDetailPembelian, rawStok);
  fakturSelect.innerHTML =
    `<option value="">-- Semua No. Faktur --</option>` +
    fakturList
      .map((f) => `<option value="${f.key}">${f.no_faktur} (${f.suplier})</option>`)
      .join('');

  const buyerSet = new Set();
  const corpSet = new Set();
  const tglSet = new Set();

  for (const b of rawBuyers) {
    const nb = ambilFieldTeks(b, ['nama_buyer', 'nama', 'nama_toko']);
    if (nb) buyerSet.add(nb);
  }
  for (const c of rawPerusahaan) {
    const nc = ambilFieldTeks(c, ['nama_perusahaan', 'nama', 'nama_pt']);
    if (nc) corpSet.add(nc);
  }
  for (const p of rawPenjualan) {
    const nb = resolveBuyerPenjualan(p).nama;
    const nc = resolvePerusahaanPenjualan(p);
    const tgl = formatTanggal(p.tanggal_jual);
    if (nb && nb !== '-') buyerSet.add(nb);
    if (nc && nc !== '-') corpSet.add(nc);
    if (tgl && tgl !== '-') tglSet.add(tgl);
  }

  buyerSelect.innerHTML =
    `<option value="">-- Semua Buyer --</option>` +
    Array.from(buyerSet)
      .sort((a, b) => a.localeCompare(b, 'id'))
      .map((v) => `<option value="${v}">${v}</option>`)
      .join('');

  perusahaanSelect.innerHTML =
    `<option value="">-- Semua Perusahaan --</option>` +
    Array.from(corpSet)
      .sort((a, b) => a.localeCompare(b, 'id'))
      .map((v) => `<option value="${v}">${v}</option>`)
      .join('');

  tanggalSelect.innerHTML =
    `<option value="">-- Semua Tanggal --</option>` +
    Array.from(tglSet)
      .sort((a, b) => b.localeCompare(a))
      .map((v) => `<option value="${v}">${v}</option>`)
      .join('');

  const supSet = new Set();
  for (const s of rawSupliers) {
    const ns = ambilFieldTeks(s, ['nama_suplier', 'nama']);
    if (ns) supSet.add(ns);
  }
  for (const pb of rawPembelian) {
    const ns = pb.daftar_suplier?.nama_suplier || pb.nama_suplier;
    if (ns) supSet.add(ns);
  }
  suplierSelect.innerHTML =
    `<option value="">-- Semua Suplier --</option>` +
    Array.from(supSet)
      .sort((a, b) => a.localeCompare(b, 'id'))
      .map((v) => `<option value="${v}">${v}</option>`)
      .join('');
}

function sinkronFilterTab() {
  wrapTglDari.style.display = activeTab !== 'stok' ? 'flex' : 'none';
  wrapTglSampai.style.display = activeTab !== 'stok' ? 'flex' : 'none';
  wrapFaktur.style.display = activeTab === 'pembelian' ? 'flex' : 'none';
  wrapBuyer.style.display = ['surat-jalan', 'keuntungan', 'piutang-buyer'].includes(activeTab)
    ? 'flex'
    : 'none';
  wrapPerusahaan.style.display = ['surat-jalan', 'keuntungan', 'piutang-buyer'].includes(activeTab)
    ? 'flex'
    : 'none';
  wrapSuplier.style.display = ['keuntungan', 'piutang-suplier'].includes(activeTab)
    ? 'flex'
    : 'none';
  wrapTanggal.style.display = activeTab === 'keuntungan' ? 'flex' : 'none';
  wrapGroupBy.style.display = ['keuntungan', 'surat-jalan'].includes(activeTab) ? 'flex' : 'none';
}

async function renderAktif() {
  sinkronFilterTab();
  const q = cariInput.value || '';
  const tglDari = tglDariInput.value || '';
  const tglSampai = tglSampaiInput.value || '';

  if (activeTab === 'stok') {
    renderCetakStok({
      containerEl: containerCetak,
      stokList: rawStok,
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  } else if (activeTab === 'pembelian') {
    const fakturList = kelompokkanPembelianPerFaktur(
      rawPembelian.filter((r) => {
        const tgl = formatTanggal(r.tanggal_beli);
        if (tglDari && tgl < tglDari) return false;
        if (tglSampai && tgl > tglSampai) return false;
        return true;
      }),
      rawDetailPembelian,
      rawStok
    );
    renderCetakPembelian({
      containerEl: containerCetak,
      fakturList,
      selectedFakturKey: fakturSelect.value,
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  } else if (activeTab === 'surat-jalan') {
    const grupList = susunSuratJalanGrup({
      penjualanRows: rawPenjualan,
      detailRows: rawDetailPenjualan,
      stokRows: rawStok,
      resolveBuyerFn: resolveBuyerPenjualan,
      resolvePerusahaanFn: resolvePerusahaanPenjualan,
      tglDari,
      tglSampai,
    });
    renderCetakSuratJalan({
      containerEl: containerCetak,
      grupList,
      selectedBuyer: buyerSelect.value,
      selectedPerusahaan: perusahaanSelect.value,
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  } else if (activeTab === 'keuntungan') {
    const barisList = await susunBarisKeuntungan({
      penjualanRows: rawPenjualan,
      detailRows: rawDetailPenjualan,
      pembelianRows: rawPembelian,
      stokRows: rawStok,
      resolveBuyerFn: resolveBuyerPenjualan,
      resolvePerusahaanFn: resolvePerusahaanPenjualan,
      tglDari,
      tglSampai,
    });
    renderCetakKeuntungan({
      containerEl: containerCetak,
      barisList,
      selectedBuyer: buyerSelect.value,
      selectedSuplier: suplierSelect.value,
      selectedTanggal: tanggalSelect.value,
      selectedPerusahaan: perusahaanSelect.value,
      groupBy: groupBySelect.value || 'buyer',
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  } else if (activeTab === 'piutang-suplier') {
    const beliFiltered = rawPembelian.filter((r) => {
      const tgl = formatTanggal(r.tanggal_beli);
      if (tglDari && tgl < tglDari) return false;
      if (tglSampai && tgl > tglSampai) return false;
      return true;
    });
    renderCetakPiutangSuplier({
      containerEl: containerCetak,
      pembelianRows: beliFiltered,
      cicilanSuplierRows: rawCicilanSuplier,
      selectedSuplier: suplierSelect.value,
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  } else if (activeTab === 'piutang-buyer') {
    const jualFiltered = rawPenjualan.filter((r) => {
      const tgl = formatTanggal(r.tanggal_jual);
      if (tglDari && tgl < tglDari) return false;
      if (tglSampai && tgl > tglSampai) return false;
      return true;
    });
    renderCetakPiutangBuyer({
      containerEl: containerCetak,
      penjualanRows: jualFiltered,
      resolveBuyerFn: resolveBuyerPenjualan,
      resolvePerusahaanFn: resolvePerusahaanPenjualan,
      selectedBuyer: buyerSelect.value,
      selectedPerusahaan: perusahaanSelect.value,
      keyword: q,
      modeMasal: modeMasalAktif,
    });
  }
}

async function muatSemuaData() {
  const [resBeli, resCicilanSup, resJual, resDetailJual, resStok, resBuyer, resCorp, resSup] =
    await Promise.all([
      supabase
        .from('pembelian')
        .select(
          'id, no_faktur, tanggal_beli, total_tagihan, total_dibayar, status_pembayaran, is_dihapus, daftar_suplier(nama_suplier), detail_pembelian(barang_id, is_dihapus)'
        )
        .order('tanggal_beli', { ascending: false })
        .limit(1000),
      supabase
        .from('cicilan_suplier')
        .select('*')
        .limit(2000),
      supabase
        .from('penjualan')
        .select('*')
        .order('tanggal_jual', { ascending: false })
        .limit(1000),
      supabase
        .from('detail_penjualan')
        .select('*')
        .limit(3000),
      supabase
        .from('stok_barang')
        .select('*')
        .limit(1000),
      supabase
        .from('daftar_buyer')
        .select('*')
        .limit(500),
      supabase
        .from('daftar_perusahaan_jual')
        .select('*')
        .limit(500),
      supabase
        .from('daftar_suplier')
        .select('*')
        .limit(500),
    ]);

  rawPembelian = (resBeli.data || []).filter((r) => r.is_dihapus !== true);
  rawCicilanSuplier = (resCicilanSup.data || []).filter((c) => c.is_dihapus !== true);
  rawPenjualan = (resJual.data || []).filter((r) => r.is_dihapus !== true);
  rawDetailPenjualan = (resDetailJual.data || []).filter((d) => d.is_dihapus !== true);
  rawStok = normalisasiStok((resStok.data || []).filter((b) => b.is_dihapus !== true));
  rawBuyers = (resBuyer.data || []).filter((b) => b.is_dihapus !== true);
  rawPerusahaan = (resCorp.data || []).filter((c) => c.is_dihapus !== true);
  rawSupliers = (resSup.data || []).filter((s) => s.is_dihapus !== true);

  rawStok.sort((a, b) =>
    String(a.nama_barang || a.nama || '').localeCompare(String(b.nama_barang || b.nama || ''), 'id')
  );

  isiSemuaDropdown();
  await renderAktif();
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    tabBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    modeMasalAktif = false;
    await renderAktif();
  });
});

[
  tglDariInput,
  tglSampaiInput,
  fakturSelect,
  buyerSelect,
  suplierSelect,
  tanggalSelect,
  perusahaanSelect,
  groupBySelect,
].forEach((el) => {
  el.addEventListener('change', async () => {
    modeMasalAktif = false;
    await renderAktif();
  });
});

cariInput.addEventListener('input', async () => {
  await renderAktif();
});

btnReset.addEventListener('click', async () => {
  tglDariInput.value = '';
  tglSampaiInput.value = '';
  fakturSelect.value = '';
  buyerSelect.value = '';
  suplierSelect.value = '';
  tanggalSelect.value = '';
  perusahaanSelect.value = '';
  groupBySelect.value = 'buyer';
  cariInput.value = '';
  modeMasalAktif = false;
  await renderAktif();
});

btnCetakSatuan.addEventListener('click', async () => {
  modeMasalAktif = false;
  await renderAktif();
  jalankanCetakMasal();
});

btnCetakMasal.addEventListener('click', async () => {
  modeMasalAktif = true;
  await renderAktif();
  jalankanCetakMasal();
});

await muatSemuaData();