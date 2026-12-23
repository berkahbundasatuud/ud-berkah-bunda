import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const APPS_SCRIPT_UPLOAD_URL =
  'https://script.google.com/macros/s/AKfycbwzi17xnREn15K44uMzfdpDfdtj7wfgV46yjUlZVrRq3APyp34Qr7NBae8t_X_fhvxq/exec';
const APPS_SCRIPT_SECRET = 'berkahbunda-rahasia-2026';

const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

const formatAngka = (nilai) => {
  const num = Number(nilai || 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, '');
};

const formatStatusBayar = (status) => {
  switch (status) {
    case 'lunas':
      return 'Lunas';
    case 'dicicil':
      return 'Dicicil';
    case 'belum_lunas':
    default:
      return 'Belum Lunas';
  }
};

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const panelForm = document.getElementById('panel-form');
const judulForm = document.getElementById('judul-form');
const bannerSusul = document.getElementById('banner-susul');
const teksBannerSusul = document.getElementById('teks-banner-susul');
const btnBatalSusul = document.getElementById('btn-batal-susul');

const form = document.getElementById('form-pembelian');
const suplierSelect = document.getElementById('suplier-id');
const noNotaInput = document.getElementById('no-nota');
const tanggalInput = document.getElementById('tanggal-beli');
const bayarInput = document.getElementById('jumlah-bayar');
const catatanInput = document.getElementById('catatan');
const fileLampiranInput = document.getElementById('file-lampiran');

const cariBarangInput = document.getElementById('cari-barang');
const barangIdInput = document.getElementById('pilih-barang');
const hasilCariEl = document.getElementById('hasil-cari-barang');
const infoBarangTerpilih = document.getElementById('info-barang-terpilih');
const satuanSelect = document.getElementById('satuan-beli');
const jumlahInput = document.getElementById('jumlah-beli');
const hargaInput = document.getElementById('harga-beli-item');
const infoIsiBox = document.getElementById('info-isi-box');
const infoTotalPcs = document.getElementById('info-total-pcs');
const infoModalPcs = document.getElementById('info-modal-pcs');
const previewSubtotal = document.getElementById('preview-subtotal');
const btnTambahItem = document.getElementById('btn-tambah-item');

const tbodyKeranjang = document.getElementById('tabel-keranjang');
const ringkasanTotal = document.getElementById('ringkasan-total');
const ringkasanBayar = document.getElementById('ringkasan-bayar');
const ringkasanSisa = document.getElementById('ringkasan-sisa');
const btnSimpanNota = document.getElementById('btn-simpan-nota');
const pesanEl = document.getElementById('pesan-form');
const tbodyRiwayat = document.getElementById('tabel-riwayat');

// Filter & Sort DGV Riwayat
const filterDariEl = document.getElementById('filter-tanggal-dari');
const filterSampaiEl = document.getElementById('filter-tanggal-sampai');
const filterSuplierEl = document.getElementById('filter-suplier');
const btnResetFilterEl = document.getElementById('btn-reset-filter');
const thSortTanggal = document.getElementById('th-sort-tanggal');
const thSortSuplier = document.getElementById('th-sort-suplier');
const infoSortRiwayat = document.getElementById('info-sort-riwayat');

const panelRincian = document.getElementById('panel-rincian');
const judulRincian = document.getElementById('judul-rincian');
const subjudulRincian = document.getElementById('subjudul-rincian');
const btnTutupRincian = document.getElementById('btn-tutup-rincian');
const tbodyRincian = document.getElementById('tabel-rincian');

let daftarSuplier = [];
let daftarBarang = [];
let riwayatRaw = [];
let riwayatTergabung = [];
let keranjang = [];
let fakturAktifRincian = null;

const sortRiwayat = {
  primary: 'tanggal', // 'tanggal' | 'suplier'
  tanggalDir: 'desc', // 'asc' | 'desc'
  suplierDir: 'asc',  // 'asc' | 'desc'
};

tanggalInput.value = new Date().toISOString().slice(0, 10);

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function getSatuanDasarBarang(barang) {
  return String(barang?.satuan || barang?.satuan_dasar || 'Pcs').trim() || 'Pcs';
}

function getSatuanBesarBarang(barang) {
  const val = barang?.satuan_besar ?? barang?.satuan_kemasan ?? '';
  return String(val || '').trim();
}

function getOpsiSatuanBarang(barang) {
  if (!barang) {
    return [{ value: 'dasar', label: '-- Pilih Barang --', isi: 1, isBesar: false }];
  }

  const satuanDasar = getSatuanDasarBarang(barang);
  const satuanBesar = getSatuanBesarBarang(barang);
  const isiBesar = Math.max(1, Number(barang.isi_per_box || 1));

  const opsi = [{ value: 'dasar', label: satuanDasar, isi: 1, isBesar: false }];
  if (isiBesar > 1 || satuanBesar) {
    opsi.push({
      value: 'besar',
      label: satuanBesar || 'Kemasan Besar',
      isi: isiBesar,
      isBesar: true,
    });
  }
  return opsi;
}

function sinkronDropdownSatuanBarang(barang) {
  const opsiList = getOpsiSatuanBarang(barang);
  satuanSelect.innerHTML = opsiList
    .map((o) => `<option value="${o.value}">${o.label}</option>`)
    .join('');

  const opsiBesar = opsiList.find((o) => o.value === 'besar');
  satuanSelect.value =
    opsiBesar && Number(barang?.harga_beli_box || 0) > 0 ? 'besar' : 'dasar';
}

function getSatuanTerpilihInfo() {
  const barang = getBarangTerpilih();
  const opsiList = getOpsiSatuanBarang(barang);
  const terpilih = opsiList.find((o) => o.value === satuanSelect.value) || opsiList[0];
  const satuanDasar = getSatuanDasarBarang(barang);
  return {
    barang,
    satuanDasar,
    satuanLabel: terpilih.label,
    isBesar: terpilih.isBesar,
    isiSatuan: Math.max(1, Number(terpilih.isi || 1)),
    keySatuanSimpan: terpilih.isBesar ? terpilih.label : satuanDasar,
  };
}

function keluarModeSusul() {
  if (bannerSusul) bannerSusul.classList.remove('aktif');
  if (panelForm) panelForm.classList.remove('mode-susul');
  if (judulForm) judulForm.textContent = 'Input Nota Pembelian Baru';
  btnSimpanNota.textContent = 'Simpan Nota Pembelian';
  updateRingkasan();
}

if (btnBatalSusul) {
  btnBatalSusul.addEventListener('click', keluarModeSusul);
}

btnTutupRincian.addEventListener('click', () => {
  fakturAktifRincian = null;
  panelRincian.style.display = 'none';
});

function getBarangTerpilih() {
  return daftarBarang.find((b) => String(b.id) === String(barangIdInput.value)) || null;
}

function pilihBarangDariSearch(barang) {
  if (!barang) return;
  barangIdInput.value = barang.id;
  cariBarangInput.value = `${barang.kode_barang ? barang.kode_barang + ' - ' : ''}${barang.nama_barang}`;

  const satuanDasar = getSatuanDasarBarang(barang);
  const satuanBesar = getSatuanBesarBarang(barang);
  const isiBesar = Math.max(1, Number(barang.isi_per_box || 1));

  if (infoBarangTerpilih) {
    infoBarangTerpilih.textContent =
      isiBesar > 1 || satuanBesar
        ? `Dasar: ${satuanDasar} • 1 ${satuanBesar || 'kemasan'} = ${formatAngka(isiBesar)} ${satuanDasar}`
        : `Satuan dasar: ${satuanDasar}`;
  }

  hasilCariEl.classList.remove('open');
  sinkronDropdownSatuanBarang(barang);
  isiHargaOtomatisDariBarang();
}

function renderHasilPencarian(keyword = '') {
  const q = keyword.trim().toLowerCase();
  const matches = daftarBarang
    .filter((b) => {
      if (!q) return true;
      return (
        (b.kode_barang || '').toLowerCase().includes(q) ||
        (b.nama_barang || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 30);

  if (matches.length === 0) {
    hasilCariEl.innerHTML = `<div class="search-empty">Barang tidak ditemukan.</div>`;
    hasilCariEl.classList.add('open');
    return;
  }

  hasilCariEl.innerHTML = matches
    .map((b) => {
      const satuanDasar = getSatuanDasarBarang(b);
      const satuanBesar = getSatuanBesarBarang(b);
      const isiBesar = Math.max(1, Number(b.isi_per_box || 1));
      const infoKemasan =
        isiBesar > 1 || satuanBesar
          ? `1 ${satuanBesar || 'kemasan'} = ${formatAngka(isiBesar)} ${satuanDasar}`
          : `Satuan: ${satuanDasar}`;

      return `
        <div class="search-item" data-barang-id="${b.id}">
          <div>
            <strong>${b.kode_barang ? b.kode_barang + ' - ' : ''}${b.nama_barang}</strong>
            <div style="font-size:11px;color:#64748b;">Modal/${satuanDasar}: ${formatRupiah(b.harga_beli_terakhir || 0)} • Harga ${satuanBesar || 'kemasan'}: ${formatRupiah(b.harga_beli_box || 0)}</div>
          </div>
          <span class="search-item-meta">${infoKemasan}</span>
        </div>
      `;
    })
    .join('');

  hasilCariEl.classList.add('open');
}

cariBarangInput.addEventListener('focus', () => renderHasilPencarian(cariBarangInput.value));
cariBarangInput.addEventListener('input', () => {
  barangIdInput.value = '';
  if (infoBarangTerpilih) infoBarangTerpilih.textContent = 'Pilih barang dari hasil ketikan';
  sinkronDropdownSatuanBarang(null);
  updatePreviewItem();
  renderHasilPencarian(cariBarangInput.value);
});

hasilCariEl.addEventListener('click', (e) => {
  const itemEl = e.target.closest('.search-item[data-barang-id]');
  if (!itemEl) return;
  const barang = daftarBarang.find((b) => String(b.id) === String(itemEl.dataset.barangId));
  if (barang) pilihBarangDariSearch(barang);
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box-wrap')) hasilCariEl.classList.remove('open');
});

function isiHargaOtomatisDariBarang() {
  const { barang, satuanDasar, isBesar, isiSatuan } = getSatuanTerpilihInfo();
  if (!barang) {
    updatePreviewItem();
    return;
  }

  const hargaBesar = Number(barang.harga_beli_box || 0);
  const modalDasar = Number(barang.harga_beli_terakhir || 0);

  if (isBesar) {
    hargaInput.value = hargaBesar > 0 ? hargaBesar : modalDasar * isiSatuan;
  } else {
    hargaInput.value =
      modalDasar > 0
        ? modalDasar
        : hargaBesar > 0
          ? Math.round((hargaBesar / isiSatuan) * 100) / 100
          : 0;
  }

  infoModalPcs.textContent = `Modal/${satuanDasar}: ${formatRupiah(
    modalDasar || (isiSatuan > 0 ? hargaBesar / isiSatuan : 0)
  )}`;
  updatePreviewItem();
}

function updatePreviewItem() {
  const { satuanDasar, satuanLabel, isBesar, isiSatuan } = getSatuanTerpilihInfo();
  const jumlah = Math.max(0, Number(jumlahInput.value || 0));
  const harga = Math.max(0, Number(hargaInput.value || 0));

  const totalDasar = jumlah * isiSatuan;
  const subtotal = jumlah * harga;
  const modalDasar = totalDasar > 0 ? subtotal / totalDasar : 0;

  infoIsiBox.textContent = isBesar
    ? `1 ${satuanLabel} = ${formatAngka(isiSatuan)} ${satuanDasar}`
    : `1 ${satuanLabel} = 1 ${satuanDasar}`;
  infoTotalPcs.textContent = `Total: ${formatAngka(totalDasar)} ${satuanDasar}`;
  infoModalPcs.textContent = `Modal/${satuanDasar}: ${formatRupiah(modalDasar)}`;
  previewSubtotal.textContent = formatRupiah(subtotal);
}

satuanSelect.addEventListener('change', isiHargaOtomatisDariBarang);
jumlahInput.addEventListener('input', updatePreviewItem);
hargaInput.addEventListener('input', updatePreviewItem);
bayarInput.addEventListener('input', updateRingkasan);
noNotaInput.addEventListener('input', updateRingkasan);
suplierSelect.addEventListener('change', updateRingkasan);

function validasiFileLampiran(file) {
  if (!file) return null;
  const namaLower = file.name.toLowerCase();
  const validExt =
    namaLower.endsWith('.pdf') || namaLower.endsWith('.jpg') || namaLower.endsWith('.jpeg');
  const validMime = file.type === 'application/pdf' || file.type === 'image/jpeg';
  if (!validExt && !validMime) return 'File lampiran harus berformat PDF atau JPG.';
  if (file.size > 10 * 1024 * 1024) return 'Ukuran file lampiran maksimal 10 MB.';
  return null;
}

function fileKeBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Gagal membaca file lampiran.'));
    reader.readAsDataURL(file);
  });
}

async function uploadLampiranKeDrive(file, noFaktur) {
  const base64 = await fileKeBase64(file);
  const mimeType =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : 'image/jpeg';

  const res = await fetch(APPS_SCRIPT_UPLOAD_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      secret: APPS_SCRIPT_SECRET,
      fileName: file.name,
      mimeType,
      noFaktur: noFaktur || '',
      base64,
    }),
  });

  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Gagal mengupload file ke Google Drive.');
  return json;
}

function getKunciFaktur(suplierId, noFaktur) {
  const cleanFaktur = String(noFaktur || '').trim().toLowerCase();
  const cleanSup = String(suplierId || '').trim();
  if (!cleanFaktur) return '';
  return cleanSup ? `${cleanSup}::${cleanFaktur}` : cleanFaktur;
}

function cariFakturSudahAda(noFaktur, suplierId = '') {
  const cleanFaktur = String(noFaktur || '').trim().toLowerCase();
  if (!cleanFaktur) return null;
  const cleanSup = String(suplierId || '').trim();

  return (
    riwayatTergabung.find((r) => {
      const samaFaktur = String(r.no_faktur || '').trim().toLowerCase() === cleanFaktur;
      if (!samaFaktur) return false;
      if (!cleanSup) return false;
      return String(r.suplier_id || '') === cleanSup;
    }) || null
  );
}

function updateRingkasan() {
  const subtotalItemBaru = keranjang.reduce((acc, item) => acc + item.subtotal, 0);
  const sedangSusul = Boolean(bannerSusul?.classList.contains('aktif'));
  const fakturLama = sedangSusul
    ? cariFakturSudahAda(noNotaInput.value, suplierSelect.value)
    : null;

  const totalTagihan = (fakturLama ? Number(fakturLama.total_tagihan || 0) : 0) + subtotalItemBaru;
  const dibayar =
    Math.max(0, Number(bayarInput.value || 0)) ||
    (fakturLama ? Number(fakturLama.total_dibayar || 0) : 0);
  const sisaHutang = Math.max(0, totalTagihan - dibayar);

  ringkasanTotal.textContent = formatRupiah(totalTagihan);
  ringkasanBayar.textContent = formatRupiah(dibayar);
  ringkasanSisa.textContent = formatRupiah(sisaHutang);
}

function renderKeranjang() {
  if (keranjang.length === 0) {
    tbodyKeranjang.innerHTML = `<tr><td colspan="8">Belum ada item ditambahkan.</td></tr>`;
    updateRingkasan();
    return;
  }

  tbodyKeranjang.innerHTML = keranjang
    .map(
      (item, idx) => `
      <tr>
        <td>${item.nama_barang}</td>
        <td><strong>${item.satuan_beli}</strong></td>
        <td>${formatAngka(item.jumlah)}</td>
        <td>${formatAngka(item.jumlah_pcs)} ${item.satuan_dasar}</td>
        <td>${formatRupiah(item.harga_beli)}</td>
        <td>${formatRupiah(item.harga_beli_per_pcs)}</td>
        <td>${formatRupiah(item.subtotal)}</td>
        <td><button class="btn-sm btn-hapus" type="button" data-hapus-idx="${idx}">Hapus</button></td>
      </tr>
    `
    )
    .join('');

  updateRingkasan();
}

btnTambahItem.addEventListener('click', () => {
  tampilPesan('');
  const { barang, satuanDasar, satuanLabel, isiSatuan, keySatuanSimpan } = getSatuanTerpilihInfo();
  if (!barang) {
    tampilPesan('Cari dan pilih barang dari daftar terlebih dahulu.', true);
    cariBarangInput.focus();
    return;
  }

  const jumlah = Number(jumlahInput.value || 0);
  if (jumlah <= 0) {
    tampilPesan('Jumlah beli harus lebih dari 0.', true);
    jumlahInput.focus();
    return;
  }

  const hargaBeli = Math.max(0, Number(hargaInput.value || 0));
  const jumlahDasar = Math.round(jumlah * isiSatuan * 1000) / 1000;
  const subtotal = jumlah * hargaBeli;
  const hargaBeliPerDasar = jumlahDasar > 0 ? Math.round((subtotal / jumlahDasar) * 100) / 100 : hargaBeli;

  keranjang.push({
    barang_id: barang.id,
    nama_barang: barang.nama_barang,
    satuan_beli: keySatuanSimpan,
    satuan_label: satuanLabel,
    satuan_dasar: satuanDasar,
    isi_satuan: isiSatuan,
    jumlah,
    jumlah_pcs: jumlahDasar,
    harga_beli: hargaBeli,
    harga_beli_per_pcs: hargaBeliPerDasar,
    subtotal,
  });

  cariBarangInput.value = '';
  barangIdInput.value = '';
  if (infoBarangTerpilih) infoBarangTerpilih.textContent = 'Pilih barang dari hasil ketikan';
  sinkronDropdownSatuanBarang(null);
  jumlahInput.value = 1;
  hargaInput.value = 0;
  renderKeranjang();
  updatePreviewItem();
  cariBarangInput.focus();
});

tbodyKeranjang.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-hapus-idx]');
  if (!btn) return;
  keranjang.splice(Number(btn.dataset.hapusIdx), 1);
  renderKeranjang();
});

function gabungkanRiwayatPerFaktur(rows) {
  const map = new Map();

  for (const r of rows) {
    const cleanFaktur = String(r.no_faktur || '').trim().toLowerCase();
    const kunci = cleanFaktur
      ? `${String(r.suplier_id || '')}::${cleanFaktur}`
      : `id:${r.id}`;

    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        ids: [r.id],
        primary_id: r.id,
        suplier_id: r.suplier_id,
        nama_suplier: r.daftar_suplier?.nama_suplier || '-',
        tanggal_beli: r.tanggal_beli,
        no_faktur: r.no_faktur || '',
        total_tagihan: Number(r.total_tagihan || 0),
        total_dibayar: Number(r.total_dibayar || 0),
        status_pembayaran: r.status_pembayaran || 'belum_lunas',
        lampiran_drive_url: r.lampiran_drive_url || '',
        lampiran_nama_file: r.lampiran_nama_file || '',
      });
    } else {
      const existing = map.get(kunci);
      existing.ids.push(r.id);
      existing.total_tagihan += Number(r.total_tagihan || 0);
      existing.total_dibayar += Number(r.total_dibayar || 0);
      if (r.tanggal_beli > existing.tanggal_beli) existing.tanggal_beli = r.tanggal_beli;
      if (!existing.lampiran_drive_url && r.lampiran_drive_url) {
        existing.lampiran_drive_url = r.lampiran_drive_url;
        existing.lampiran_nama_file = r.lampiran_nama_file || '';
      }
    }
  }

  return Array.from(map.values()).map((item) => {
    if (item.total_tagihan <= 0 || item.total_dibayar >= item.total_tagihan) {
      item.status_pembayaran = 'lunas';
    } else if (item.total_dibayar > 0) {
      item.status_pembayaran = 'dicicil';
    } else {
      item.status_pembayaran = 'belum_lunas';
    }
    return item;
  });
}

function sinkronDropdownFilterSuplier() {
  if (!filterSuplierEl) return;
  const prev = filterSuplierEl.value;
  const namaSet = new Set(
    daftarSuplier.map((s) => String(s.nama_suplier || '').trim()).filter(Boolean)
  );
  for (const r of riwayatTergabung) {
    if (r.nama_suplier && r.nama_suplier !== '-') namaSet.add(r.nama_suplier.trim());
  }
  const sorted = [...namaSet].sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));

  filterSuplierEl.innerHTML =
    '<option value="">Semua</option>' +
    sorted.map((n) => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');

  if (prev && sorted.includes(prev)) filterSuplierEl.value = prev;
}

function updateSortHeaderUI() {
  const tArrow = sortRiwayat.tanggalDir === 'asc' ? '▲' : '▼';
  const sArrow = sortRiwayat.suplierDir === 'asc' ? '▲' : '▼';
  if (thSortTanggal) thSortTanggal.textContent = `Tanggal ${tArrow}`;
  if (thSortSuplier) thSortSuplier.textContent = `Suplier ${sArrow}`;
  if (infoSortRiwayat) {
    infoSortRiwayat.textContent =
      sortRiwayat.primary === 'tanggal'
        ? `Sort: Tgl ${tArrow} → Suplier ${sArrow}`
        : `Sort: Suplier ${sArrow} → Tgl ${tArrow}`;
  }
}

function renderRiwayatDGV() {
  updateSortHeaderUI();

  if (riwayatTergabung.length === 0) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="8">Belum ada nota pembelian.</td></tr>`;
    updateRingkasan();
    return;
  }

  const dari = filterDariEl?.value || '';
  const sampai = filterSampaiEl?.value || '';
  const supFilter = (filterSuplierEl?.value || '').trim().toLowerCase();

  const filtered = riwayatTergabung.filter((r) => {
    const tgl = String(r.tanggal_beli || '').slice(0, 10);
    const sup = String(r.nama_suplier || '').trim().toLowerCase();
    if (dari && (!tgl || tgl < dari)) return false;
    if (sampai && (!tgl || tgl > sampai)) return false;
    if (supFilter && sup !== supFilter) return false;
    return true;
  });

  filtered.sort((a, b) => {
    const tA = new Date(`${String(a.tanggal_beli || '').slice(0, 10)}T00:00:00`).getTime() || 0;
    const tB = new Date(`${String(b.tanggal_beli || '').slice(0, 10)}T00:00:00`).getTime() || 0;
    const cmpT = (tA - tB) * (sortRiwayat.tanggalDir === 'asc' ? 1 : -1);
    const cmpS =
      String(a.nama_suplier || '').localeCompare(String(b.nama_suplier || ''), 'id', {
        sensitivity: 'base',
      }) * (sortRiwayat.suplierDir === 'asc' ? 1 : -1);

    return sortRiwayat.primary === 'tanggal'
      ? cmpT !== 0 ? cmpT : cmpS
      : cmpS !== 0 ? cmpS : cmpT;
  });

  if (filtered.length === 0) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="8">Tidak ada nota pembelian yang sesuai filter.</td></tr>`;
    updateRingkasan();
    return;
  }

  tbodyRiwayat.innerHTML = filtered
    .map((r) => {
      const totalTagihan = Number(r.total_tagihan || 0);
      const totalDibayar = Number(r.total_dibayar || 0);
      const sisaHutang = Math.max(0, totalTagihan - totalDibayar);
      const tombolLampiran = r.lampiran_drive_url
        ? `<a class="btn-sm btn-detail" href="${r.lampiran_drive_url}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:inline-flex;align-items:center;">Lihat Nota</a>`
        : '';

      return `
        <tr data-key="${r.key}" style="cursor:pointer;">
          <td>${r.tanggal_beli}</td>
          <td><strong>${r.no_faktur || '-'}</strong></td>
          <td>${r.nama_suplier}</td>
          <td>${formatRupiah(totalTagihan)}</td>
          <td>${formatRupiah(totalDibayar)}</td>
          <td>${formatRupiah(sisaHutang)}</td>
          <td>${formatStatusBayar(r.status_pembayaran)}</td>
          <td class="aksi">
            <button class="btn-sm btn-detail" type="button" data-aksi="rincian" data-key="${r.key}">Rincian</button>
            <button class="btn-sm btn-susul" type="button" data-aksi="susul" data-key="${r.key}">+ Susul Item</button>
            <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-key="${r.key}">Hapus</button>
            ${tombolLampiran}
          </td>
        </tr>
      `;
    })
    .join('');

  updateRingkasan();
}

thSortTanggal?.addEventListener('click', () => {
  if (sortRiwayat.primary === 'tanggal') {
    sortRiwayat.tanggalDir = sortRiwayat.tanggalDir === 'desc' ? 'asc' : 'desc';
  } else {
    sortRiwayat.primary = 'tanggal';
  }
  renderRiwayatDGV();
});

thSortSuplier?.addEventListener('click', () => {
  if (sortRiwayat.primary === 'suplier') {
    sortRiwayat.suplierDir = sortRiwayat.suplierDir === 'asc' ? 'desc' : 'asc';
  } else {
    sortRiwayat.primary = 'suplier';
  }
  renderRiwayatDGV();
});

filterDariEl?.addEventListener('change', renderRiwayatDGV);
filterSampaiEl?.addEventListener('change', renderRiwayatDGV);
filterSuplierEl?.addEventListener('change', renderRiwayatDGV);
btnResetFilterEl?.addEventListener('click', () => {
  if (filterDariEl) filterDariEl.value = '';
  if (filterSampaiEl) filterSampaiEl.value = '';
  if (filterSuplierEl) filterSuplierEl.value = '';
  renderRiwayatDGV();
});

async function muatRincianFaktur(fakturGroup) {
  if (!fakturGroup) return;
  fakturAktifRincian = fakturGroup;
  panelRincian.style.display = 'block';
  judulRincian.textContent = `Rincian Barang — Faktur ${fakturGroup.no_faktur || '(Tanpa No. Faktur)'}`;
  subjudulRincian.textContent = `Suplier: ${fakturGroup.nama_suplier} | Tanggal: ${fakturGroup.tanggal_beli} | Total Tagihan: ${formatRupiah(fakturGroup.total_tagihan)}`;
  tbodyRincian.innerHTML = `<tr><td colspan="9">Memuat rincian barang...</td></tr>`;

  const { data, error } = await supabase
    .from('detail_pembelian')
    .select(
      'id, pembelian_id, barang_id, satuan_beli, isi_satuan, jumlah, jumlah_pcs, harga_beli, harga_beli_per_pcs, subtotal, is_dihapus, stok_barang(kode_barang, nama_barang, satuan, satuan_besar, isi_per_box)'
    )
    .in('pembelian_id', fakturGroup.ids)
    .order('id', { ascending: true });

  if (error) {
    tbodyRincian.innerHTML = `<tr><td colspan="9">Gagal memuat rincian: ${error.message}</td></tr>`;
    return;
  }

  const rows = (data || []).filter((d) => d.is_dihapus !== true);
  if (rows.length === 0) {
    tbodyRincian.innerHTML = `<tr><td colspan="9">Belum ada item barang pada faktur ini.</td></tr>`;
    return;
  }

  tbodyRincian.innerHTML = rows
    .map((d) => {
      const satuanDasar = getSatuanDasarBarang(d.stok_barang);
      const satuanBesar = getSatuanBesarBarang(d.stok_barang);
      const isiSatuan = Math.max(1, Number(d.isi_satuan || 1));
      const jumlah = Number(d.jumlah || 0);
      const hargaSatuan = Number(d.harga_beli || 0);
      const subtotal = Number(d.subtotal ?? jumlah * hargaSatuan);
      const totalDasar = Number(d.jumlah_pcs || jumlah * isiSatuan);
      const modalDasar = Number(
        d.harga_beli_per_pcs || (totalDasar > 0 ? subtotal / totalDasar : hargaSatuan)
      );

      const satuanRaw = String(d.satuan_beli || '').trim();
      const satuanTampil =
        satuanRaw && satuanRaw.toLowerCase() !== 'pcs'
          ? satuanRaw
          : isiSatuan > 1 && satuanBesar
            ? satuanBesar
            : satuanRaw || satuanDasar;

      return `
        <tr>
          <td>${d.stok_barang?.kode_barang || '-'}</td>
          <td>${d.stok_barang?.nama_barang || '-'}</td>
          <td><strong>${satuanTampil}</strong></td>
          <td>${formatAngka(jumlah)}</td>
          <td>${formatAngka(totalDasar)} ${satuanDasar}</td>
          <td>${formatRupiah(hargaSatuan)}</td>
          <td>${formatRupiah(modalDasar)}</td>
          <td>${formatRupiah(subtotal)}</td>
          <td>
            <button class="btn-sm btn-hapus" type="button" data-hapus-detail="${d.id}" data-pembelian-id="${d.pembelian_id}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function isiFormDariFaktur(fakturGroup) {
  if (!fakturGroup) return;
  suplierSelect.value = fakturGroup.suplier_id || '';
  noNotaInput.value = fakturGroup.no_faktur || '';
  tanggalInput.value = fakturGroup.tanggal_beli || new Date().toISOString().slice(0, 10);
  bayarInput.value = Number(fakturGroup.total_dibayar || 0);

  if (panelForm) panelForm.classList.add('mode-susul');
  if (bannerSusul) bannerSusul.classList.add('aktif');
  if (judulForm) judulForm.textContent = `Susul Item ke Faktur ${fakturGroup.no_faktur || ''}`;
  if (teksBannerSusul) {
    teksBannerSusul.textContent = `Faktur ${fakturGroup.no_faktur || '-'} sudah terisi — item baru akan masuk dengan nomor faktur yang sama & total dihitung otomatis di frontend.`;
  }
  updateRingkasan();
  panelForm.scrollIntoView({ behavior: 'smooth' });
}

async function hapusFakturPembelian(fakturGroup) {
  if (!fakturGroup || !Array.isArray(fakturGroup.ids) || fakturGroup.ids.length === 0) return;

  const { data: cicilanRows, error: errCicilan } = await supabase
    .from('cicilan_suplier')
    .select('id')
    .in('pembelian_id', fakturGroup.ids)
    .limit(1);

  if (!errCicilan && Array.isArray(cicilanRows) && cicilanRows.length > 0) {
    tampilPesan(
      'Nota ini sudah memiliki data cicilan suplier. Hapus atau sesuaikan cicilan suplier terlebih dahulu.',
      true
    );
    return;
  }

  const labelFaktur = fakturGroup.no_faktur || '(Tanpa No. Faktur)';
  const sisaHutang = Math.max(
    0,
    Number(fakturGroup.total_tagihan || 0) - Number(fakturGroup.total_dibayar || 0)
  );

  const yakin = confirm(
    `Hapus nota pembelian ${labelFaktur}?\n` +
      `Suplier: ${fakturGroup.nama_suplier}\n` +
      `Tanggal: ${fakturGroup.tanggal_beli}\n` +
      `Total Tagihan: ${formatRupiah(fakturGroup.total_tagihan)} | Sisa Hutang: ${formatRupiah(sisaHutang)}`
  );
  if (!yakin) return;

  tampilPesan('Menghapus nota pembelian...');

  let { error: errDetail } = await supabase
    .from('detail_pembelian')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: user?.id || null,
    })
    .in('pembelian_id', fakturGroup.ids);

  if (errDetail) {
    const resDelDetail = await supabase
      .from('detail_pembelian')
      .delete()
      .in('pembelian_id', fakturGroup.ids);
    errDetail = resDelDetail.error;
  }

  if (errDetail) {
    tampilPesan('Gagal menghapus rincian pembelian: ' + errDetail.message, true);
    return;
  }

  const { error: errPembelian } = await supabase
    .from('pembelian')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: user?.id || null,
    })
    .in('id', fakturGroup.ids);

  if (errPembelian) {
    tampilPesan('Gagal menghapus nota pembelian: ' + errPembelian.message, true);
    return;
  }

  if (fakturAktifRincian && fakturAktifRincian.key === fakturGroup.key) {
    fakturAktifRincian = null;
    panelRincian.style.display = 'none';
  }

  tampilPesan(`Nota pembelian ${labelFaktur} berhasil dihapus.`);
  await Promise.all([muatMaster(), muatRiwayat()]);
}

tbodyRiwayat.addEventListener('click', async (e) => {
  const btnHapus = e.target.closest('button[data-aksi="hapus"]');
  if (btnHapus) {
    const fg = riwayatTergabung.find((r) => r.key === btnHapus.dataset.key);
    if (fg) {
      btnHapus.disabled = true;
      await hapusFakturPembelian(fg);
      btnHapus.disabled = false;
    }
    return;
  }

  const btnSusul = e.target.closest('button[data-aksi="susul"]');
  if (btnSusul) {
    const fg = riwayatTergabung.find((r) => r.key === btnSusul.dataset.key);
    if (fg) {
      isiFormDariFaktur(fg);
      muatRincianFaktur(fg);
    }
    return;
  }

  if (e.target.closest('a')) return;

  const rowOrBtn = e.target.closest('button[data-aksi="rincian"], tr[data-key]');
  if (!rowOrBtn) return;
  const fg = riwayatTergabung.find((r) => r.key === rowOrBtn.dataset.key);
  if (fg) {
    muatRincianFaktur(fg);
    panelRincian.scrollIntoView({ behavior: 'smooth' });
  }
});

tbodyRincian.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-hapus-detail]');
  if (!btn || !fakturAktifRincian) return;

  const detailId = btn.dataset.hapusDetail;
  const pembelianId = btn.dataset.pembelianId;
  if (!confirm('Hapus item ini dari faktur?')) return;

  btn.disabled = true;
  tampilPesan('');

  let { error } = await supabase
    .from('detail_pembelian')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: user?.id || null,
    })
    .eq('id', detailId);

  if (error) {
    const resDel = await supabase.from('detail_pembelian').delete().eq('id', detailId);
    error = resDel.error;
  }

  if (error) {
    btn.disabled = false;
    tampilPesan('Gagal menghapus rincian: ' + error.message, true);
    return;
  }

  if (pembelianId) {
    const { data: sisaDetail } = await supabase
      .from('detail_pembelian')
      .select('jumlah, harga_beli, is_dihapus')
      .eq('pembelian_id', pembelianId);

    const sisaAktif = (sisaDetail || []).filter((d) => d.is_dihapus !== true);
    const totalBaru = sisaAktif.reduce(
      (sum, d) => sum + Number(d.jumlah || 0) * Number(d.harga_beli || 0),
      0
    );

    const pRow = riwayatRaw.find((r) => r.id === pembelianId);
    const dibayar = Number(pRow?.total_dibayar || 0);
    const statusBaru =
      totalBaru <= 0 || dibayar >= totalBaru ? 'lunas' : dibayar > 0 ? 'dicicil' : 'belum_lunas';

    await supabase
      .from('pembelian')
      .update({ total_tagihan: totalBaru, status_pembayaran: statusBaru })
      .eq('id', pembelianId);
  }

  tampilPesan('Item rincian berhasil dihapus.');
  await Promise.all([muatMaster(), muatRiwayat()]);
  const terbaru = riwayatTergabung.find((r) => r.key === fakturAktifRincian.key);
  if (terbaru) {
    await muatRincianFaktur(terbaru);
  } else {
    panelRincian.style.display = 'none';
  }
});

async function muatMaster() {
  const [resSuplier, resBarang] = await Promise.all([
    supabase
      .from('daftar_suplier')
      .select('id, nama_suplier, is_dihapus')
      .order('nama_suplier', { ascending: true }),
    supabase.from('stok_barang').select('*').order('nama_barang', { ascending: true }),
  ]);

  daftarSuplier = (resSuplier.data || []).filter((s) => s.is_dihapus !== true);
  daftarBarang = (resBarang.data || []).filter((b) => b.is_dihapus !== true);

  const suplierSebelumnya = suplierSelect.value;
  suplierSelect.innerHTML =
    `<option value="">-- Pilih Suplier --</option>` +
    daftarSuplier.map((s) => `<option value="${s.id}">${s.nama_suplier}</option>`).join('');
  if (suplierSebelumnya) suplierSelect.value = suplierSebelumnya;

  sinkronDropdownFilterSuplier();
  sinkronDropdownSatuanBarang(getBarangTerpilih());
  updatePreviewItem();
}

async function muatRiwayat() {
  const { data, error } = await supabase
    .from('pembelian')
    .select(
      'id, suplier_id, tanggal_beli, no_faktur, total_tagihan, total_dibayar, status_pembayaran, lampiran_drive_url, lampiran_nama_file, is_dihapus, daftar_suplier(nama_suplier)'
    )
    .order('tanggal_beli', { ascending: false })
    .limit(200);

  if (error) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="8">Gagal memuat riwayat: ${error.message}</td></tr>`;
    return;
  }

  riwayatRaw = (data || []).filter((r) => r.is_dihapus !== true);
  riwayatTergabung = gabungkanRiwayatPerFaktur(riwayatRaw);

  sinkronDropdownFilterSuplier();
  renderRiwayatDGV();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');

  if (!suplierSelect.value) {
    tampilPesan('Pilih suplier terlebih dahulu.', true);
    return;
  }
  if (keranjang.length === 0) {
    tampilPesan('Tambahkan minimal satu item barang.', true);
    return;
  }

  const fileTerpilih = fileLampiranInput?.files?.[0] || null;
  const pesanErrorFile = validasiFileLampiran(fileTerpilih);
  if (pesanErrorFile) {
    tampilPesan(pesanErrorFile, true);
    return;
  }

  btnSimpanNota.disabled = true;

  const noFakturVal = noNotaInput.value.trim() || null;
  const dibayarInput = Math.max(0, Number(bayarInput.value || 0));
  const catatanVal = catatanInput.value.trim() || null;

  let infoDrive = { webViewLink: null, fileId: null, fileName: null };
  if (fileTerpilih) {
    try {
      tampilPesan('Sedang mengupload lampiran ke Google Drive...');
      infoDrive = await uploadLampiranKeDrive(fileTerpilih, noFakturVal);
    } catch (errUpload) {
      btnSimpanNota.disabled = false;
      tampilPesan(errUpload.message, true);
      return;
    }
  }

  let tersimpanCount = 0;

  for (const item of keranjang) {
    const statusAwal =
      dibayarInput >= item.subtotal && item.subtotal > 0
        ? 'lunas'
        : dibayarInput > 0
          ? 'dicicil'
          : 'belum_lunas';

    const { data: notaBaru, error: errNota } = await supabase
      .from('pembelian')
      .insert({
        suplier_id: suplierSelect.value,
        no_faktur: noFakturVal,
        tanggal_beli: tanggalInput.value,
        total_tagihan: item.subtotal,
        total_dibayar: dibayarInput,
        status_pembayaran: statusAwal,
        catatan: catatanVal,
        lampiran_drive_url: infoDrive.webViewLink,
        lampiran_drive_id: infoDrive.fileId,
        lampiran_nama_file: infoDrive.fileName,
      })
      .select('id')
      .single();

    if (errNota || !notaBaru) {
      btnSimpanNota.disabled = false;
      tampilPesan('Gagal menyimpan nota: ' + (errNota?.message || 'Tidak diketahui'), true);
      return;
    }

    const { error: errDetail } = await supabase.from('detail_pembelian').insert({
      pembelian_id: notaBaru.id,
      barang_id: item.barang_id,
      satuan_beli: item.satuan_beli,
      isi_satuan: Math.round(item.isi_satuan),
      jumlah: item.jumlah,
      jumlah_pcs: item.jumlah_pcs,
      harga_beli: item.harga_beli,
      harga_beli_per_pcs: item.harga_beli_per_pcs,
    });

    if (errDetail) {
      btnSimpanNota.disabled = false;
      tampilPesan('Gagal menyimpan detail item: ' + errDetail.message, true);
      return;
    }

    tersimpanCount += 1;
  }

  btnSimpanNota.disabled = false;
  tampilPesan(
    `${tersimpanCount} item berhasil disimpan ke database dengan nomor faktur ${noFakturVal || '(tanpa nomor)'}.`
  );

  const kunciFaktur = getKunciFaktur(suplierSelect.value, noFakturVal);
  keranjang = [];
  catatanInput.value = '';
  if (fileLampiranInput) fileLampiranInput.value = '';
  keluarModeSusul();
  renderKeranjang();
  await Promise.all([muatMaster(), muatRiwayat()]);

  if (kunciFaktur) {
    const fgTerbaru = riwayatTergabung.find((r) => r.key === kunciFaktur);
    if (fgTerbaru) await muatRincianFaktur(fgTerbaru);
  }
});

await muatMaster();
await muatRiwayat();
