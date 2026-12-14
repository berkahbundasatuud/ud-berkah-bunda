import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

const formatRibuan = (angka) => {
  const num = Math.max(0, Math.round(Number(angka || 0)));
  if (!num) return '';
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(num);
};

const parseNominalInput = (val) => {
  const digits = String(val || '').replace(/\D/g, '');
  return digits ? Number(digits) : 0;
};

const terbilangSatuan = (n) => {
  const kata = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  n = Math.floor(Number(n || 0));
  if (n < 12) return kata[n];
  if (n < 20) return `${terbilangSatuan(n - 10)} Belas`;
  if (n < 100) return `${terbilangSatuan(Math.floor(n / 10))} Puluh ${terbilangSatuan(n % 10)}`.trim();
  if (n < 200) return `Seratus ${terbilangSatuan(n - 100)}`.trim();
  if (n < 1000) return `${terbilangSatuan(Math.floor(n / 100))} Ratus ${terbilangSatuan(n % 100)}`.trim();
  if (n < 2000) return `Seribu ${terbilangSatuan(n - 1000)}`.trim();
  if (n < 1000000) return `${terbilangSatuan(Math.floor(n / 1000))} Ribu ${terbilangSatuan(n % 1000)}`.trim();
  if (n < 1000000000) return `${terbilangSatuan(Math.floor(n / 1000000))} Juta ${terbilangSatuan(n % 1000000)}`.trim();
  return `${terbilangSatuan(Math.floor(n / 1000000000))} Miliar ${terbilangSatuan(n % 1000000000)}`.trim();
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

const sumTagihanEl = document.getElementById('sum-tagihan');
const sumDibayarEl = document.getElementById('sum-dibayar');
const sumSisaEl = document.getElementById('sum-sisa');

const form = document.getElementById('form-cicilan');
const cariFakturInput = document.getElementById('cari-faktur');
const pilihFakturInput = document.getElementById('pilih-faktur');
const hasilCariFakturEl = document.getElementById('hasil-cari-faktur');
const tanggalBayarInput = document.getElementById('tanggal-bayar');
const nominalBayarInput = document.getElementById('nominal-bayar');
const previewNominalEl = document.getElementById('preview-nominal-bayar');
const keteranganInput = document.getElementById('keterangan-bayar');
const hintSisaFaktur = document.getElementById('hint-sisa-faktur');
const btnIsiPelunasan = document.getElementById('btn-isi-pelunasan');
const btnSimpanCicilan = document.getElementById('btn-simpan-cicilan');
const pesanEl = document.getElementById('pesan-form');

const filterStatusSelect = document.getElementById('filter-status');
const tbodyHutang = document.getElementById('tabel-hutang');

const panelRiwayat = document.getElementById('panel-riwayat-cicilan');
const judulRiwayat = document.getElementById('judul-riwayat-cicilan');
const subjudulRiwayat = document.getElementById('subjudul-riwayat-cicilan');
const btnTutupRiwayat = document.getElementById('btn-tutup-riwayat');
const tbodyRiwayat = document.getElementById('tabel-riwayat-cicilan');

let daftarFaktur = [];
let fakturAktifRiwayat = null;

tanggalBayarInput.value = new Date().toISOString().slice(0, 10);

function getFakturTerpilih() {
  return daftarFaktur.find((item) => item.key === pilihFakturInput.value) || null;
}

function updatePreviewNominal() {
  const num = parseNominalInput(nominalBayarInput.value);
  nominalBayarInput.value = formatRibuan(num);
  if (!num) {
    previewNominalEl.textContent = 'Rp 0';
    return;
  }
  previewNominalEl.textContent = `${formatRupiah(num)} — ${terbilangSatuan(num)} Rupiah`;
}

nominalBayarInput.addEventListener('input', updatePreviewNominal);

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function toIsoTimestampDariTanggal(tglStr) {
  if (!tglStr) return new Date().toISOString();
  const dt = new Date(`${tglStr}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
}

btnTutupRiwayat.addEventListener('click', () => {
  fakturAktifRiwayat = null;
  panelRiwayat.style.display = 'none';
});

function gabungkanFakturPembelian(rows) {
  const map = new Map();

  for (const r of rows) {
    const kunci = (r.no_faktur || '').trim().toLowerCase() || `id:${r.id}`;
    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        ids: [r.id],
        primary_id: r.id,
        no_faktur: r.no_faktur || '',
        nama_suplier: r.daftar_suplier?.nama_suplier || '-',
        tanggal_beli: r.tanggal_beli,
        total_tagihan: Number(r.total_tagihan || 0),
        total_dibayar: Number(r.total_dibayar || 0),
        status_pembayaran: r.status_pembayaran || 'belum_lunas',
      });
    } else {
      const existing = map.get(kunci);
      existing.ids.push(r.id);
      existing.total_tagihan += Number(r.total_tagihan || 0);
      existing.total_dibayar += Number(r.total_dibayar || 0);
      if (r.tanggal_beli > existing.tanggal_beli) {
        existing.tanggal_beli = r.tanggal_beli;
      }
    }
  }

  return Array.from(map.values()).map((f) => {
    const sisa = Math.max(0, f.total_tagihan - f.total_dibayar);
    f.sisa_hutang = sisa;
    if (f.total_tagihan <= 0 || sisa <= 0) {
      f.status_pembayaran = 'lunas';
    } else if (f.total_dibayar > 0) {
      f.status_pembayaran = 'dicicil';
    } else {
      f.status_pembayaran = 'belum_lunas';
    }
    return f;
  });
}

function updateSummaryCards() {
  const totalTagihan = daftarFaktur.reduce((acc, f) => acc + Number(f.total_tagihan || 0), 0);
  const totalDibayar = daftarFaktur.reduce((acc, f) => acc + Number(f.total_dibayar || 0), 0);
  const totalSisa = daftarFaktur.reduce((acc, f) => acc + Number(f.sisa_hutang || 0), 0);

  sumTagihanEl.textContent = formatRupiah(totalTagihan);
  sumDibayarEl.textContent = formatRupiah(totalDibayar);
  sumSisaEl.textContent = formatRupiah(totalSisa);
}

function sinkronInfoFakturTerpilih() {
  const f = getFakturTerpilih();
  if (!f) {
    document.getElementById('info-no-faktur').textContent = '-';
    document.getElementById('info-suplier').textContent = '-';
    document.getElementById('info-total').textContent = 'Rp 0';
    document.getElementById('info-terbayar').textContent = 'Rp 0';
    document.getElementById('info-sisa').textContent = 'Rp 0';
    hintSisaFaktur.textContent = 'Sisa hutang faktur: Rp 0';
    return;
  }

  const sisa = Math.max(0, Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0));
  document.getElementById('info-no-faktur').textContent = f.no_faktur || '-';
  document.getElementById('info-suplier').textContent = f.nama_suplier;
  document.getElementById('info-total').textContent = formatRupiah(f.total_tagihan);
  document.getElementById('info-terbayar').textContent = formatRupiah(f.total_dibayar);
  document.getElementById('info-sisa').textContent = formatRupiah(sisa);
  hintSisaFaktur.textContent = `Sisa hutang faktur: ${formatRupiah(sisa)}`;
}

function pilihFakturDariSearch(f) {
  if (!f) return;
  pilihFakturInput.value = f.key;
  cariFakturInput.value = `${f.no_faktur || '(Tanpa No.)'} - ${f.nama_suplier}`;
  hasilCariFakturEl.classList.remove('open');
  sinkronInfoFakturTerpilih();
}

function renderHasilCariFaktur(keyword = '') {
  const q = keyword.trim().toLowerCase();
  const fakturBerhutang = daftarFaktur.filter(
    (f) => Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0) > 0
  );
  const sumber = fakturBerhutang.length > 0 ? fakturBerhutang : daftarFaktur;

  const matches = sumber
    .filter((f) => {
      if (!q) return true;
      const noFaktur = (f.no_faktur || '').toLowerCase();
      const suplier = (f.nama_suplier || '').toLowerCase();
      const tgl = (f.tanggal_beli || '').toLowerCase();
      return noFaktur.includes(q) || suplier.includes(q) || tgl.includes(q);
    })
    .slice(0, 30);

  if (matches.length === 0) {
    hasilCariFakturEl.innerHTML = `<div class="search-empty">Faktur / suplier tidak ditemukan.</div>`;
    hasilCariFakturEl.classList.add('open');
    return;
  }

  hasilCariFakturEl.innerHTML = matches
    .map((f) => {
      const sisa = Math.max(0, Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0));
      return `
        <div class="search-item" data-faktur-key="${f.key}">
          <div>
            <strong>${f.no_faktur || '(Tanpa No.)'}</strong> — ${f.nama_suplier}
            <div style="font-size:11px;color:#64748b;">Tgl: ${f.tanggal_beli} • Total: ${formatRupiah(f.total_tagihan)}</div>
          </div>
          <span class="search-item-meta">Sisa: ${formatRupiah(sisa)}</span>
        </div>
      `;
    })
    .join('');

  hasilCariFakturEl.classList.add('open');
}

cariFakturInput.addEventListener('focus', () => {
  renderHasilCariFaktur(cariFakturInput.value);
});

cariFakturInput.addEventListener('input', () => {
  pilihFakturInput.value = '';
  sinkronInfoFakturTerpilih();
  renderHasilCariFaktur(cariFakturInput.value);
});

hasilCariFakturEl.addEventListener('click', (e) => {
  const itemEl = e.target.closest('.search-item[data-faktur-key]');
  if (!itemEl) return;
  const fg = daftarFaktur.find((f) => f.key === itemEl.dataset.fakturKey);
  if (fg) {
    pilihFakturDariSearch(fg);
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box-wrap')) {
    hasilCariFakturEl.classList.remove('open');
  }
});

btnIsiPelunasan.addEventListener('click', () => {
  const f = getFakturTerpilih();
  if (!f) return;
  const sisa = Math.max(0, Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0));
  nominalBayarInput.value = sisa > 0 ? formatRibuan(sisa) : '';
  updatePreviewNominal();
});

function setFakturTerpilihAwal(preferKey = '') {
  const fakturBerhutang = daftarFaktur.filter(
    (f) => Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0) > 0
  );
  const sumber = fakturBerhutang.length > 0 ? fakturBerhutang : daftarFaktur;

  let target = null;
  if (preferKey) {
    target = sumber.find((f) => f.key === preferKey) || null;
  } else if (fakturBerhutang.length > 0) {
    target = fakturBerhutang[0];
  }

  if (target) {
    pilihFakturInput.value = target.key;
    cariFakturInput.value = `${target.no_faktur || '(Tanpa No.)'} - ${target.nama_suplier}`;
  } else {
    pilihFakturInput.value = '';
    cariFakturInput.value = '';
  }

  sinkronInfoFakturTerpilih();
}

function renderTabelHutang() {
  const mode = filterStatusSelect.value;
  const rows = daftarFaktur.filter((f) => {
    const sisa = Math.max(0, Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0));
    if (mode === 'belum_lunas_dan_cicil') return sisa > 0;
    if (mode === 'lunas') return sisa <= 0;
    return true;
  });

  if (rows.length === 0) {
    tbodyHutang.innerHTML = `<tr><td colspan="8">Tidak ada data faktur untuk filter ini.</td></tr>`;
    return;
  }

  tbodyHutang.innerHTML = rows
    .map((f) => {
      const sisa = Math.max(0, Number(f.total_tagihan || 0) - Number(f.total_dibayar || 0));
      return `
        <tr data-key="${f.key}">
          <td>${f.tanggal_beli}</td>
          <td><strong>${f.no_faktur || '-'}</strong></td>
          <td>${f.nama_suplier}</td>
          <td>${formatRupiah(f.total_tagihan)}</td>
          <td>${formatRupiah(f.total_dibayar)}</td>
          <td><strong>${formatRupiah(sisa)}</strong></td>
          <td>${formatStatusBayar(f.status_pembayaran)}</td>
          <td class="aksi">
            ${sisa > 0 ? `<button class="btn-sm btn-bayar" type="button" data-aksi="bayar" data-key="${f.key}">Bayar / Cicil</button>` : ''}
            <button class="btn-sm btn-detail" type="button" data-aksi="riwayat" data-key="${f.key}">Riwayat</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

filterStatusSelect.addEventListener('change', renderTabelHutang);

async function muatRiwayatCicilan(fakturGroup) {
  if (!fakturGroup) return;
  fakturAktifRiwayat = fakturGroup;
  panelRiwayat.style.display = 'block';
  judulRiwayat.textContent = `Riwayat Cicilan — Faktur ${fakturGroup.no_faktur || '(Tanpa No.)'}`;
  subjudulRiwayat.textContent = `Suplier: ${fakturGroup.nama_suplier} | Total Tagihan: ${formatRupiah(fakturGroup.total_tagihan)} | Terbayar: ${formatRupiah(fakturGroup.total_dibayar)}`;
  tbodyRiwayat.innerHTML = `<tr><td colspan="3">Memuat riwayat cicilan...</td></tr>`;

  const { data, error } = await supabase
    .from('cicilan_suplier')
    .select('id, pembelian_id, tanggal_bayar, nominal_bayar, metode_bayar, catatan, is_dihapus, dibuat_pada')
    .in('pembelian_id', fakturGroup.ids)
    .order('tanggal_bayar', { ascending: false });

  if (error) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="3">Gagal memuat riwayat cicilan: ${error.message}</td></tr>`;
    return;
  }

  const rows = (data || []).filter((c) => c.is_dihapus !== true);
  if (rows.length === 0) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="3">Belum ada catatan cicilan pada faktur ini.</td></tr>`;
    return;
  }

  tbodyRiwayat.innerHTML = rows
    .map((c) => {
      const rawTgl = c.tanggal_bayar || c.dibuat_pada || '';
      const tgl = rawTgl ? String(rawTgl).slice(0, 10) : '-';
      const nom = Number(c.nominal_bayar || 0);
      const ketParts = [];
      if (c.metode_bayar) ketParts.push(c.metode_bayar.toUpperCase());
      if (c.catatan) ketParts.push(c.catatan);
      const ket = ketParts.length > 0 ? ketParts.join(' — ') : '-';

      return `
        <tr>
          <td>${tgl}</td>
          <td><strong>${formatRupiah(nom)}</strong></td>
          <td>${ket}</td>
        </tr>
      `;
    })
    .join('');
}

tbodyHutang.addEventListener('click', (e) => {
  const btnBayar = e.target.closest('button[data-aksi="bayar"]');
  if (btnBayar) {
    const fg = daftarFaktur.find((f) => f.key === btnBayar.dataset.key);
    if (fg) {
      pilihFakturDariSearch(fg);
      const sisa = Math.max(0, Number(fg.total_tagihan || 0) - Number(fg.total_dibayar || 0));
      nominalBayarInput.value = sisa > 0 ? formatRibuan(sisa) : '';
      updatePreviewNominal();
      nominalBayarInput.focus();
      form.scrollIntoView({ behavior: 'smooth' });
    }
    return;
  }

  const btnRiwayat = e.target.closest('button[data-aksi="riwayat"]');
  if (btnRiwayat) {
    const fg = daftarFaktur.find((f) => f.key === btnRiwayat.dataset.key);
    if (fg) {
      muatRiwayatCicilan(fg);
      panelRiwayat.scrollIntoView({ behavior: 'smooth' });
    }
  }
});

async function muatDataHutang(preferKey = '') {
  const { data, error } = await supabase
    .from('pembelian')
    .select('id, no_faktur, tanggal_beli, total_tagihan, total_dibayar, status_pembayaran, is_dihapus, daftar_suplier(nama_suplier)')
    .order('tanggal_beli', { ascending: false })
    .limit(300);

  if (error) {
    tbodyHutang.innerHTML = `<tr><td colspan="8">Gagal memuat hutang: ${error.message}</td></tr>`;
    return;
  }

  const aktif = (data || []).filter((r) => r.is_dihapus !== true);
  daftarFaktur = gabungkanFakturPembelian(aktif);

  updateSummaryCards();
  setFakturTerpilihAwal(preferKey);
  renderTabelHutang();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');

  const fg = getFakturTerpilih();
  if (!fg) {
    tampilPesan('Cari dan pilih faktur terlebih dahulu.', true);
    cariFakturInput.focus();
    return;
  }

  const nominal = parseNominalInput(nominalBayarInput.value);
  if (nominal <= 0) {
    tampilPesan('Nominal pembayaran harus lebih dari 0.', true);
    return;
  }

  const sisaSebelum = Math.max(0, Number(fg.total_tagihan || 0) - Number(fg.total_dibayar || 0));
  if (sisaSebelum > 0 && nominal > sisaSebelum) {
    tampilPesan(
      `Nominal bayar (${formatRupiah(nominal)}) melebihi sisa hutang (${formatRupiah(sisaSebelum)}).`,
      true
    );
    return;
  }

  btnSimpanCicilan.disabled = true;

  const catatanVal = keteranganInput.value.trim() || null;

  // Trigger trg_cicilan_suplier_status di DB akan otomatis memperbarui total_dibayar & status_pembayaran pada pembelian
  const { error: errCicilan } = await supabase
    .from('cicilan_suplier')
    .insert({
      pembelian_id: fg.primary_id,
      tanggal_bayar: toIsoTimestampDariTanggal(tanggalBayarInput.value),
      nominal_bayar: nominal,
      catatan: catatanVal,
    });

  btnSimpanCicilan.disabled = false;

  if (errCicilan) {
    tampilPesan('Gagal menyimpan cicilan: ' + errCicilan.message, true);
    return;
  }

  tampilPesan(`Pembayaran ${formatRupiah(nominal)} untuk faktur ${fg.no_faktur || '-'} berhasil disimpan.`);
  nominalBayarInput.value = '';
  updatePreviewNominal();
  keteranganInput.value = '';

  await muatDataHutang(fg.key);
  const terbaru = daftarFaktur.find((f) => f.key === fg.key);
  if (terbaru) {
    await muatRiwayatCicilan(terbaru);
  }
});

await muatDataHutang();