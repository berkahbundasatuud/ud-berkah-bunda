import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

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

const elInfoUser = document.getElementById('info-user');
const elBtnLogout = document.getElementById('btn-logout');
if (elBtnLogout) elBtnLogout.addEventListener('click', logoutUser);

const panelForm = document.getElementById('panel-form');
const bannerSusul = document.getElementById('banner-susul');
const teksBannerSusul = document.getElementById('teks-banner-susul');
const btnBatalSusul = document.getElementById('btn-batal-susul');

const form = document.getElementById('form-penjualan');
const perusahaanSelect = document.getElementById('perusahaan-id');
const buyerSelect = document.getElementById('buyer-id');
const noFakturInput = document.getElementById('no-faktur');
const tanggalInput = document.getElementById('tanggal-jual');
const bayarInput = document.getElementById('jumlah-bayar');
const catatanInput = document.getElementById('catatan');

const cariBarangInput = document.getElementById('cari-barang');
const barangIdInput = document.getElementById('pilih-barang');
const hasilCariEl = document.getElementById('hasil-cari-barang');
const satuanSelect = document.getElementById('satuan-jual');
const jumlahInput = document.getElementById('jumlah-jual');
const hargaInput = document.getElementById('harga-jual-item');
const infoStokBarang = document.getElementById('info-stok-barang');
const infoIsiBox = document.getElementById('info-isi-box');
const infoTotalPcs = document.getElementById('info-total-pcs');
const infoHargaPcs = document.getElementById('info-harga-pcs');
const previewSubtotal = document.getElementById('preview-subtotal');
const btnTambahItem = document.getElementById('btn-tambah-item');

const tbodyKeranjang = document.getElementById('tabel-keranjang');
const ringkasanTotal = document.getElementById('ringkasan-total');
const ringkasanBayar = document.getElementById('ringkasan-bayar');
const ringkasanSisa = document.getElementById('ringkasan-sisa');
const btnSimpanNota = document.getElementById('btn-simpan-nota');
const pesanEl = document.getElementById('pesan-form');
const tbodyRiwayat = document.getElementById('tabel-riwayat');

const panelRincian = document.getElementById('panel-rincian');
const judulRincian = document.getElementById('judul-rincian');
const subjudulRincian = document.getElementById('subjudul-rincian');
const btnTutupRincian = document.getElementById('btn-tutup-rincian');
const tbodyRincian = document.getElementById('tabel-rincian');

let daftarPerusahaan = [];
let daftarBuyer = [];
let daftarBarang = [];
let riwayatTergabung = [];
let keranjang = [];
let fakturAktifRincian = null;
let noFakturDieditManual = false;
let currentUser = null;

if (tanggalInput && !tanggalInput.value) {
  tanggalInput.value = new Date().toISOString().slice(0, 10);
}

function tampilPesan(teks, isError = false) {
  if (!pesanEl) return;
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

  const opsi = [
    {
      value: 'dasar',
      label: satuanDasar,
      isi: 1,
      isBesar: false,
    },
  ];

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
  satuanSelect.value = 'dasar';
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

function buatNoFakturOtomatis(tglStr) {
  const cleanTgl = (tglStr || new Date().toISOString().slice(0, 10)).replaceAll('-', '');
  const prefix = `JL-${cleanTgl}-`;
  let maksUrut = 0;

  for (const r of riwayatTergabung) {
    const nf = (r.no_nota || '').trim().toUpperCase();
    if (nf.startsWith(prefix)) {
      const sisa = nf.slice(prefix.length);
      const num = parseInt(sisa, 10);
      if (!Number.isNaN(num) && num > maksUrut) {
        maksUrut = num;
      }
    }
  }

  return `${prefix}${String(maksUrut + 1).padStart(2, '0')}`;
}

function setNoFakturOtomatisJikaBelumDiedit() {
  if (!noFakturDieditManual) {
    noFakturInput.value = buatNoFakturOtomatis(tanggalInput.value);
    updateRingkasan();
  }
}

noFakturInput.addEventListener('input', () => {
  noFakturDieditManual = noFakturInput.value.trim().length > 0;
  updateRingkasan();
});

tanggalInput.addEventListener('change', () => {
  setNoFakturOtomatisJikaBelumDiedit();
});

function resetModeVisual() {
  if (bannerSusul) bannerSusul.classList.remove('aktif');
  if (panelForm) panelForm.classList.remove('mode-susul');
}

if (btnBatalSusul) {
  btnBatalSusul.addEventListener('click', () => {
    resetModeVisual();
    noFakturDieditManual = false;
    perusahaanSelect.value = '';
    buyerSelect.value = '';
    tanggalInput.value = new Date().toISOString().slice(0, 10);
    noFakturInput.value = buatNoFakturOtomatis(tanggalInput.value);
    bayarInput.value = 0;
    if (catatanInput) catatanInput.value = '';
    keranjang = [];
    renderKeranjang();
  });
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
  hasilCariEl.classList.remove('open');
  sinkronDropdownSatuanBarang(barang);
  isiHargaOtomatisDariBarang();
}

function renderHasilPencarian(keyword = '') {
  const q = keyword.trim().toLowerCase();
  const matches = daftarBarang
    .filter((b) => {
      if (!q) return true;
      const kode = (b.kode_barang || '').toLowerCase();
      const nama = (b.nama_barang || '').toLowerCase();
      return kode.includes(q) || nama.includes(q);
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
      const stokDasar = Number(b.jumlah_stok || 0);
      const infoKemasan =
        isiBesar > 1 || satuanBesar
          ? `1 ${satuanBesar || 'kemasan'} = ${isiBesar} ${satuanDasar}`
          : `Satuan: ${satuanDasar}`;

      return `
        <div class="search-item" data-barang-id="${b.id}">
          <div>
            <strong>${b.kode_barang ? b.kode_barang + ' - ' : ''}${b.nama_barang}</strong>
            <div style="font-size:11px;color:#64748b;">Harga/${satuanDasar}: ${formatRupiah(b.harga_jual_standar || 0)} • ${infoKemasan}</div>
          </div>
          <span class="search-item-meta">Stok: ${stokDasar} ${satuanDasar}</span>
        </div>
      `;
    })
    .join('');

  hasilCariEl.classList.add('open');
}

cariBarangInput.addEventListener('focus', () => {
  renderHasilPencarian(cariBarangInput.value);
});

cariBarangInput.addEventListener('input', () => {
  barangIdInput.value = '';
  infoStokBarang.textContent = 'Stok tersedia: -';
  sinkronDropdownSatuanBarang(null);
  updatePreviewItem();
  renderHasilPencarian(cariBarangInput.value);
});

hasilCariEl.addEventListener('click', (e) => {
  const itemEl = e.target.closest('.search-item[data-barang-id]');
  if (!itemEl) return;
  const barang = daftarBarang.find((b) => String(b.id) === String(itemEl.dataset.barangId));
  if (barang) {
    pilihBarangDariSearch(barang);
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box-wrap')) {
    hasilCariEl.classList.remove('open');
  }
});

function isiHargaOtomatisDariBarang() {
  const { barang, satuanDasar, satuanLabel, isBesar, isiSatuan } = getSatuanTerpilihInfo();
  if (!barang) {
    infoStokBarang.textContent = 'Stok tersedia: -';
    updatePreviewItem();
    return;
  }

  const stokDasar = Number(barang.jumlah_stok || 0);
  const labelKemasan = satuanLabel || 'kemasan';
  infoStokBarang.textContent =
    isiSatuan > 1
      ? `Stok tersedia: ${stokDasar} ${satuanDasar} (${(stokDasar / isiSatuan)
          .toFixed(1)
          .replace(/\.0$/, '')} ${labelKemasan})`
      : `Stok tersedia: ${stokDasar} ${satuanDasar}`;

  const hargaDasar = Number(barang.harga_jual_standar || 0);
  hargaInput.value = isBesar ? hargaDasar * isiSatuan : hargaDasar;
  updatePreviewItem();
}

function updatePreviewItem() {
  const { satuanDasar, satuanLabel, isBesar, isiSatuan } = getSatuanTerpilihInfo();
  const jumlah = Math.max(0.0001, Number(jumlahInput.value || 0));
  const harga = Math.max(0, Number(hargaInput.value || 0));

  const totalDasar = jumlah * isiSatuan;
  const subtotal = jumlah * harga;
  const hargaPerDasar = isiSatuan > 0 ? harga / isiSatuan : harga;

  infoIsiBox.textContent = isBesar
    ? `1 ${satuanLabel} = ${isiSatuan} ${satuanDasar}`
    : `1 ${satuanLabel} = 1 ${satuanDasar}`;
  infoTotalPcs.textContent = `Total keluar: ${totalDasar} ${satuanDasar}`;
  infoHargaPcs.textContent = `Harga/${satuanDasar}: ${formatRupiah(hargaPerDasar)}`;
  previewSubtotal.textContent = formatRupiah(subtotal);
}

satuanSelect.addEventListener('change', isiHargaOtomatisDariBarang);
jumlahInput.addEventListener('input', updatePreviewItem);
hargaInput.addEventListener('input', updatePreviewItem);
bayarInput.addEventListener('input', updateRingkasan);

function cariFakturSudahAda(noNota) {
  const clean = (noNota || '').trim().toLowerCase();
  if (!clean) return null;
  return riwayatTergabung.find((r) => (r.no_nota || '').trim().toLowerCase() === clean) || null;
}

function updateRingkasan() {
  const subtotalItemBaru = keranjang.reduce((acc, item) => acc + item.subtotal, 0);
  const fakturLama = cariFakturSudahAda(noFakturInput.value);

  const totalTagihan = (fakturLama ? Number(fakturLama.total_tagihan || 0) : 0) + subtotalItemBaru;
  const dibayar =
    Math.max(0, Number(bayarInput.value || 0)) ||
    (fakturLama ? Number(fakturLama.total_dibayar || 0) : 0);
  const sisaPiutang = Math.max(0, totalTagihan - dibayar);

  ringkasanTotal.textContent = formatRupiah(totalTagihan);
  ringkasanBayar.textContent = formatRupiah(dibayar);
  ringkasanSisa.textContent = formatRupiah(sisaPiutang);
}

function renderKeranjang() {
  if (keranjang.length === 0) {
    tbodyKeranjang.innerHTML = `<tr><td colspan="7">Belum ada item ditambahkan.</td></tr>`;
    updateRingkasan();
    return;
  }

  tbodyKeranjang.innerHTML = keranjang
    .map(
      (item, idx) => `
      <tr>
        <td>${item.nama_barang}</td>
        <td>${item.satuan_jual}</td>
        <td>${item.jumlah}</td>
        <td>${item.jumlah_pcs} ${item.satuan_dasar}</td>
        <td>${formatRupiah(item.harga_jual)}</td>
        <td>${formatRupiah(item.subtotal)}</td>
        <td>
          <button class="btn-sm btn-hapus" type="button" data-hapus-idx="${idx}">Hapus</button>
        </td>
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
    tampilPesan('Jumlah jual harus lebih dari 0.', true);
    jumlahInput.focus();
    return;
  }

  const hargaJual = Math.max(0, Number(hargaInput.value || 0));
  const jumlahDasar = jumlah * isiSatuan;
  const stokTersedia = Number(barang.jumlah_stok || 0);

  const sudahDiKeranjangDasar = keranjang
    .filter((k) => String(k.barang_id) === String(barang.id))
    .reduce((acc, k) => acc + k.jumlah_pcs, 0);

  if (jumlahDasar + sudahDiKeranjangDasar > stokTersedia) {
    tampilPesan(
      `Stok "${barang.nama_barang}" tidak mencukupi (tersedia ${stokTersedia} ${satuanDasar}, diminta ${
        jumlahDasar + sudahDiKeranjangDasar
      } ${satuanDasar}).`,
      true
    );
    return;
  }

  const subtotal = jumlah * hargaJual;
  const hargaJualPerDasar = jumlahDasar > 0 ? subtotal / jumlahDasar : hargaJual;
  const hargaBeliSaatJual = Number(barang.harga_beli_terakhir || 0);

  keranjang.push({
    barang_id: barang.id,
    nama_barang: barang.nama_barang,
    satuan_jual: keySatuanSimpan,
    satuan_label: satuanLabel,
    satuan_dasar: satuanDasar,
    isi_satuan: isiSatuan,
    jumlah,
    jumlah_pcs: jumlahDasar,
    harga_jual: hargaJual,
    harga_jual_per_pcs: hargaJualPerDasar,
    harga_beli_saat_jual: hargaBeliSaatJual,
    subtotal,
  });

  cariBarangInput.value = '';
  barangIdInput.value = '';
  sinkronDropdownSatuanBarang(null);
  jumlahInput.value = 1;
  hargaInput.value = 0;
  infoStokBarang.textContent = 'Stok tersedia: -';
  renderKeranjang();
  updatePreviewItem();
  cariBarangInput.focus();
});

tbodyKeranjang.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-hapus-idx]');
  if (!btn) return;
  const idx = Number(btn.dataset.hapusIdx);
  keranjang.splice(idx, 1);
  renderKeranjang();
});

function gabungkanRiwayatPerFaktur(rows) {
  const map = new Map();

  for (const r of rows) {
    const kunci = (r.no_nota || '').trim().toLowerCase() || `id:${r.id}`;
    const pId = r.perusahaan_jual_id ?? null;

    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        ids: [r.id],
        primary_id: r.id,
        perusahaan_jual_id: pId,
        nama_perusahaan:
          r.daftar_perusahaan_jual?.nama_perusahaan || r.daftar_perusahaan_jual?.nama || '-',
        buyer_id: r.buyer_id,
        nama_buyer: r.daftar_buyer?.nama_buyer || r.daftar_buyer?.nama || '-',
        tanggal_jual: r.tanggal_jual,
        no_nota: r.no_nota || '',
        total_tagihan: Number(r.total_tagihan || 0),
        total_dibayar: Number(r.total_dibayar || 0),
        status_pembayaran: r.status_pembayaran || 'belum_lunas',
      });
    } else {
      const existing = map.get(kunci);
      existing.ids.push(r.id);
      existing.total_tagihan += Number(r.total_tagihan || 0);
      existing.total_dibayar += Number(r.total_dibayar || 0);
      if (r.tanggal_jual > existing.tanggal_jual) {
        existing.tanggal_jual = r.tanggal_jual;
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

async function muatRincianFaktur(fakturGroup) {
  if (!fakturGroup) return;
  fakturAktifRincian = fakturGroup;
  panelRincian.style.display = 'block';
  judulRincian.textContent = `Rincian Barang — Nota ${fakturGroup.no_nota || '(Tanpa No. Nota)'}`;
  subjudulRincian.textContent = `Perusahaan: ${fakturGroup.nama_perusahaan} | Buyer: ${fakturGroup.nama_buyer} | Tanggal: ${fakturGroup.tanggal_jual} | Total: ${formatRupiah(fakturGroup.total_tagihan)}`;
  tbodyRincian.innerHTML = `<tr><td colspan="8">Memuat rincian barang...</td></tr>`;

  const { data, error } = await supabase
    .from('detail_penjualan')
    .select(
      'id, penjualan_id, barang_id, jumlah, harga_jual, subtotal, is_dihapus, stok_barang(kode_barang, nama_barang, satuan)'
    )
    .in('penjualan_id', fakturGroup.ids)
    .order('id', { ascending: true });

  if (error) {
    tbodyRincian.innerHTML = `<tr><td colspan="8">Gagal memuat rincian: ${error.message}</td></tr>`;
    return;
  }

  const rows = (data || []).filter((d) => d.is_dihapus !== true);
  if (rows.length === 0) {
    tbodyRincian.innerHTML = `<tr><td colspan="8">Belum ada item barang pada nota ini.</td></tr>`;
    return;
  }

  tbodyRincian.innerHTML = rows
    .map((d) => {
      const satuanDasar = d.stok_barang?.satuan || 'Pcs';
      const jumlahDasar = Number(d.jumlah || 0);
      const hargaSatuan = Number(d.harga_jual || 0);
      const subtotal = Number(d.subtotal ?? jumlahDasar * hargaSatuan);

      return `
        <tr>
          <td>${d.stok_barang?.kode_barang || '-'}</td>
          <td>${d.stok_barang?.nama_barang || '-'}</td>
          <td>${satuanDasar}</td>
          <td>${jumlahDasar}</td>
          <td>${jumlahDasar} ${satuanDasar}</td>
          <td>${formatRupiah(hargaSatuan)}</td>
          <td>${formatRupiah(subtotal)}</td>
          <td>
            <button class="btn-sm btn-hapus" type="button" data-hapus-detail="${d.id}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function isiFormDariFaktur(fakturGroup) {
  if (!fakturGroup) return;
  if (fakturGroup.perusahaan_jual_id) perusahaanSelect.value = fakturGroup.perusahaan_jual_id;
  if (fakturGroup.buyer_id) buyerSelect.value = fakturGroup.buyer_id;
  noFakturInput.value = fakturGroup.no_nota || '';
  noFakturDieditManual = Boolean(fakturGroup.no_nota);
  tanggalInput.value = fakturGroup.tanggal_jual || new Date().toISOString().slice(0, 10);
  bayarInput.value = Number(fakturGroup.total_dibayar || 0);

  if (panelForm) panelForm.classList.add('mode-susul');
  if (bannerSusul) bannerSusul.classList.add('aktif');
  if (teksBannerSusul) {
    teksBannerSusul.textContent = `Nota ${fakturGroup.no_nota || '-'} (${fakturGroup.nama_perusahaan}) terisi — item baru masuk dengan nomor nota yang sama & total dihitung di frontend.`;
  }
  updateRingkasan();
  panelForm.scrollIntoView({ behavior: 'smooth' });
}

async function hapusFakturPenjualan(fakturGroup) {
  if (!fakturGroup || !Array.isArray(fakturGroup.ids) || fakturGroup.ids.length === 0) return;

  if (Number(fakturGroup.total_dibayar || 0) > 0) {
    tampilPesan(
      'Nota penjualan ini sudah memiliki pembayaran/cicilan. Hapus atau sesuaikan cicilan buyer terlebih dahulu.',
      true
    );
    return;
  }

  const { data: cicilanRows, error: errCicilan } = await supabase
    .from('cicilan_buyer')
    .select('id')
    .in('penjualan_id', fakturGroup.ids)
    .limit(1);

  if (!errCicilan && Array.isArray(cicilanRows) && cicilanRows.length > 0) {
    tampilPesan(
      'Nota penjualan ini sudah memiliki data cicilan buyer. Hapus atau sesuaikan cicilan buyer terlebih dahulu.',
      true
    );
    return;
  }

  const labelNota = fakturGroup.no_nota || '(Tanpa No. Nota)';
  const sisaPiutang = Math.max(
    0,
    Number(fakturGroup.total_tagihan || 0) - Number(fakturGroup.total_dibayar || 0)
  );

  const yakin = confirm(
    `Hapus nota penjualan ${labelNota}?\n` +
      `Buyer: ${fakturGroup.nama_buyer}\n` +
      `Tanggal: ${fakturGroup.tanggal_jual}\n` +
      `Total Tagihan: ${formatRupiah(fakturGroup.total_tagihan)} | Sisa Piutang: ${formatRupiah(sisaPiutang)}`
  );
  if (!yakin) return;

  tampilPesan('Menghapus nota penjualan...');

  let { error: errDetail } = await supabase
    .from('detail_penjualan')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: currentUser?.id || null,
    })
    .in('penjualan_id', fakturGroup.ids);

  if (errDetail) {
    const resDelDetail = await supabase
      .from('detail_penjualan')
      .delete()
      .in('penjualan_id', fakturGroup.ids);
    errDetail = resDelDetail.error;
  }

  if (errDetail) {
    tampilPesan('Gagal menghapus rincian penjualan: ' + errDetail.message, true);
    return;
  }

  const { error: errPenjualan } = await supabase
    .from('penjualan')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: currentUser?.id || null,
    })
    .in('id', fakturGroup.ids);

  if (errPenjualan) {
    tampilPesan('Gagal menghapus nota penjualan: ' + errPenjualan.message, true);
    return;
  }

  if (fakturAktifRincian && fakturAktifRincian.key === fakturGroup.key) {
    fakturAktifRincian = null;
    panelRincian.style.display = 'none';
  }

  tampilPesan(`Nota penjualan ${labelNota} berhasil dihapus.`);
  await Promise.all([muatMaster(), muatRiwayat()]);
}

tbodyRiwayat.addEventListener('click', async (e) => {
  const btnHapus = e.target.closest('button[data-aksi="hapus"]');
  if (btnHapus) {
    const fg = riwayatTergabung.find((r) => r.key === btnHapus.dataset.key);
    if (fg) {
      btnHapus.disabled = true;
      await hapusFakturPenjualan(fg);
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

  const yakin = confirm('Hapus item ini dari nota penjualan?');
  if (!yakin) return;

  let { error } = await supabase
    .from('detail_penjualan')
    .update({
      is_dihapus: true,
      dihapus_pada: new Date().toISOString(),
      dihapus_oleh: currentUser?.id || null,
    })
    .eq('id', btn.dataset.hapusDetail);

  if (error) {
    const resDel = await supabase
      .from('detail_penjualan')
      .delete()
      .eq('id', btn.dataset.hapusDetail);
    error = resDel.error;
  }

  if (error) {
    tampilPesan('Gagal menghapus item: ' + error.message, true);
    return;
  }

  tampilPesan('Item berhasil dihapus dari nota penjualan.');
  await Promise.all([muatMaster(), muatRiwayat()]);
  const terbaru = riwayatTergabung.find((r) => r.key === fakturAktifRincian.key);
  if (terbaru) await muatRincianFaktur(terbaru);
});

async function muatMaster() {
  const [resPerusahaan, resBuyer, resBarang] = await Promise.all([
    supabase.from('daftar_perusahaan_jual').select('*'),
    supabase.from('daftar_buyer').select('*'),
    supabase.from('stok_barang').select('*').order('nama_barang', { ascending: true }),
  ]);

  if (resPerusahaan.error) throw new Error('Gagal memuat perusahaan: ' + resPerusahaan.error.message);
  if (resBuyer.error) throw new Error('Gagal memuat buyer: ' + resBuyer.error.message);
  if (resBarang.error) throw new Error('Gagal memuat barang: ' + resBarang.error.message);

  daftarPerusahaan = (resPerusahaan.data || []).filter((p) => p.is_dihapus !== true);
  daftarBuyer = (resBuyer.data || []).filter((b) => b.is_dihapus !== true);
  daftarBarang = (resBarang.data || []).filter((b) => b.is_dihapus !== true);

  perusahaanSelect.innerHTML =
    `<option value="">-- Pilih Perusahaan Penjual --</option>` +
    daftarPerusahaan
      .map((p) => `<option value="${p.id}">${p.nama_perusahaan || p.nama || p.id}</option>`)
      .join('');

  buyerSelect.innerHTML =
    `<option value="">-- Pilih Buyer --</option>` +
    daftarBuyer
      .map((b) => `<option value="${b.id}">${b.nama_buyer || b.nama || b.id}</option>`)
      .join('');

  sinkronDropdownSatuanBarang(getBarangTerpilih());
  updatePreviewItem();
}

async function muatRiwayat() {
  const res = await supabase
    .from('penjualan')
    .select('*')
    .order('tanggal_jual', { ascending: false })
    .limit(200);

  if (res.error) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="9">Gagal memuat riwayat: ${res.error.message}</td></tr>`;
    return;
  }

  const rows = (res.data || []).filter((r) => r.is_dihapus !== true);

  const mapPerusahaan = new Map(
    daftarPerusahaan.map((p) => [String(p.id), p.nama_perusahaan || p.nama || '-'])
  );
  const mapBuyer = new Map(
    daftarBuyer.map((b) => [String(b.id), b.nama_buyer || b.nama || '-'])
  );

  const enriched = rows.map((r) => ({
    ...r,
    daftar_perusahaan_jual: {
      nama_perusahaan: mapPerusahaan.get(String(r.perusahaan_jual_id)) || '-',
    },
    daftar_buyer: { nama_buyer: mapBuyer.get(String(r.buyer_id)) || '-' },
  }));

  riwayatTergabung = gabungkanRiwayatPerFaktur(enriched);
  setNoFakturOtomatisJikaBelumDiedit();

  if (riwayatTergabung.length === 0) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="9">Belum ada nota penjualan.</td></tr>`;
    updateRingkasan();
    return;
  }

  tbodyRiwayat.innerHTML = riwayatTergabung
    .map((r) => {
      const totalTagihan = Number(r.total_tagihan || 0);
      const totalDibayar = Number(r.total_dibayar || 0);
      const sisaPiutang = Math.max(0, totalTagihan - totalDibayar);

      return `
        <tr data-key="${r.key}" style="cursor:pointer;">
          <td>${r.tanggal_jual}</td>
          <td><strong>${r.no_nota || '-'}</strong></td>
          <td>${r.nama_perusahaan}</td>
          <td>${r.nama_buyer}</td>
          <td>${formatRupiah(totalTagihan)}</td>
          <td>${formatRupiah(totalDibayar)}</td>
          <td>${formatRupiah(sisaPiutang)}</td>
          <td>${formatStatusBayar(r.status_pembayaran)}</td>
          <td class="aksi">
            <button class="btn-sm btn-detail" type="button" data-aksi="rincian" data-key="${r.key}">Rincian</button>
            <button class="btn-sm btn-susul" type="button" data-aksi="susul" data-key="${r.key}">+ Susul Item</button>
            <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-key="${r.key}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join('');

  updateRingkasan();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');

  if (!perusahaanSelect.value) {
    tampilPesan('Pilih perusahaan penjual terlebih dahulu.', true);
    return;
  }
  if (!buyerSelect.value) {
    tampilPesan('Pilih buyer terlebih dahulu.', true);
    return;
  }
  if (keranjang.length === 0) {
    tampilPesan('Tambahkan minimal satu item barang.', true);
    return;
  }

  btnSimpanNota.disabled = true;

  const noNotaVal =
    (noFakturInput.value.trim() || buatNoFakturOtomatis(tanggalInput.value)) || null;
  const dibayarInput = Math.max(0, Number(bayarInput.value || 0));

  let tersimpanCount = 0;

  for (const item of keranjang) {
    const statusAwal =
      dibayarInput >= item.subtotal && item.subtotal > 0
        ? 'lunas'
        : dibayarInput > 0
          ? 'dicicil'
          : 'belum_lunas';

    const { data: notaBaru, error: errNota } = await supabase
      .from('penjualan')
      .insert({
        perusahaan_jual_id: perusahaanSelect.value,
        buyer_id: buyerSelect.value,
        no_nota: noNotaVal,
        tanggal_jual: tanggalInput.value,
        total_tagihan: item.subtotal,
        total_dibayar: dibayarInput,
        status_pembayaran: statusAwal,
      })
      .select('id')
      .single();

    if (errNota || !notaBaru) {
      btnSimpanNota.disabled = false;
      tampilPesan(
        'Gagal menyimpan nota penjualan: ' + (errNota?.message || 'Tidak diketahui'),
        true
      );
      return;
    }

    const { error: errDetail } = await supabase.from('detail_penjualan').insert({
      penjualan_id: notaBaru.id,
      barang_id: item.barang_id,
      jumlah: item.jumlah_pcs,
      harga_beli_saat_jual: item.harga_beli_saat_jual,
      harga_jual: item.harga_jual_per_pcs,
    });

    if (errDetail) {
      btnSimpanNota.disabled = false;
      tampilPesan('Gagal menyimpan detail penjualan: ' + errDetail.message, true);
      return;
    }

    tersimpanCount += 1;
  }

  btnSimpanNota.disabled = false;
  tampilPesan(
    `${tersimpanCount} item penjualan berhasil disimpan ke nota ${noNotaVal || '(tanpa nomor)'}.`
  );

  const kunciFaktur = (noNotaVal || '').trim().toLowerCase();
  keranjang = [];
  if (catatanInput) catatanInput.value = '';
  noFakturDieditManual = false;
  renderKeranjang();
  await Promise.all([muatMaster(), muatRiwayat()]);

  if (kunciFaktur) {
    const fgTerbaru = riwayatTergabung.find((r) => r.key === kunciFaktur);
    if (fgTerbaru) await muatRincianFaktur(fgTerbaru);
  }
});

(async () => {
  try {
    currentUser = await wajibLogin();
    if (currentUser && elInfoUser) {
      elInfoUser.textContent = currentUser.email;
    }
    await Promise.all([muatMaster(), muatRiwayat()]);
  } catch (err) {
    console.error(err);
    if (elInfoUser) elInfoUser.textContent = 'Gagal memuat user';
    tbodyRiwayat.innerHTML = `<tr><td colspan="9">Error: ${err.message || 'Gagal memuat data'}</td></tr>`;
    tampilPesan(err.message || 'Terjadi kesalahan saat memuat halaman.', true);
  }
})();
```[cite: 8]

Setelah di-upload ke GitHub dan *build* selesai, coba tes tombol **Hapus** di nota yang belum ada cicilannya maupun yang sudah punya cicilan/pembayaran (`total_dibayar > 0` atau ada di `cicilan_buyer`)[cite: 4, 8].
