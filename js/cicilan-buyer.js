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

const form = document.getElementById('form-cicilan-buyer');
const cariNotaInput = document.getElementById('cari-nota');
const pilihNotaInput = document.getElementById('pilih-nota');
const hasilCariNotaEl = document.getElementById('hasil-cari-nota');
const tanggalBayarInput = document.getElementById('tanggal-bayar');
const nominalBayarInput = document.getElementById('nominal-bayar');
const previewNominalEl = document.getElementById('preview-nominal-bayar');
const keteranganInput = document.getElementById('keterangan-bayar');
const hintSisaNota = document.getElementById('hint-sisa-nota');
const btnIsiPelunasan = document.getElementById('btn-isi-pelunasan');
const btnSimpanCicilan = document.getElementById('btn-simpan-cicilan');
const pesanEl = document.getElementById('pesan-form');

const filterStatusSelect = document.getElementById('filter-status');
const tbodyPiutang = document.getElementById('tabel-piutang');

const panelRiwayat = document.getElementById('panel-riwayat-cicilan');
const judulRiwayat = document.getElementById('judul-riwayat-cicilan');
const subjudulRiwayat = document.getElementById('subjudul-riwayat-cicilan');
const btnTutupRiwayat = document.getElementById('btn-tutup-riwayat');
const tbodyRiwayat = document.getElementById('tabel-riwayat-cicilan');

let daftarPerusahaan = [];
let daftarBuyer = [];
let daftarNota = [];
let notaAktifRiwayat = null;

tanggalBayarInput.value = new Date().toISOString().slice(0, 10);

function getNotaTerpilih() {
  return daftarNota.find((item) => item.key === pilihNotaInput.value) || null;
}

function updatePreviewNominal() {
  const num = parseNominalInput(nominalBayarInput.value);
  nominalBayarInput.value = formatRibuan(num);

  if (!num) {
    previewNominalEl.textContent = 'Rp 0';
    return;
  }

  const ng = getNotaTerpilih();
  const sisaNota = ng ? Math.max(0, Number(ng.total_tagihan || 0) - Number(ng.total_dibayar || 0)) : 0;
  const selisihUntung = ng && sisaNota > 0 && num > sisaNota ? num - sisaNota : 0;

  previewNominalEl.textContent =
    selisihUntung > 0
      ? `${formatRupiah(num)} — ${terbilangSatuan(num)} Rupiah (Keuntungan selisih: ${formatRupiah(selisihUntung)})`
      : `${formatRupiah(num)} — ${terbilangSatuan(num)} Rupiah`;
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
  notaAktifRiwayat = null;
  panelRiwayat.style.display = 'none';
});

function gabungkanNotaPenjualan(rows) {
  const map = new Map();

  for (const r of rows) {
    const kunci = (r.no_nota || '').trim().toLowerCase() || `id:${r.id}`;
    if (!map.has(kunci)) {
      map.set(kunci, {
        key: kunci,
        ids: [r.id],
        primary_id: r.id,
        no_nota: r.no_nota || '',
        nama_perusahaan: r.nama_perusahaan || '-',
        nama_buyer: r.nama_buyer || '-',
        tanggal_jual: r.tanggal_jual,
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

  return Array.from(map.values()).map((n) => {
    const sisa = Math.max(0, n.total_tagihan - n.total_dibayar);
    const selisihUntung = Math.max(0, n.total_dibayar - n.total_tagihan);
    n.sisa_piutang = sisa;
    n.keuntungan_selisih = selisihUntung;
    if (n.total_tagihan <= 0 || sisa <= 0) {
      n.status_pembayaran = 'lunas';
    } else if (n.total_dibayar > 0) {
      n.status_pembayaran = 'dicicil';
    } else {
      n.status_pembayaran = 'belum_lunas';
    }
    return n;
  });
}

function updateSummaryCards() {
  const totalTagihan = daftarNota.reduce((acc, n) => acc + Number(n.total_tagihan || 0), 0);
  const totalDibayar = daftarNota.reduce((acc, n) => acc + Number(n.total_dibayar || 0), 0);
  const totalSisa = daftarNota.reduce((acc, n) => acc + Number(n.sisa_piutang || 0), 0);

  sumTagihanEl.textContent = formatRupiah(totalTagihan);
  sumDibayarEl.textContent = formatRupiah(totalDibayar);
  sumSisaEl.textContent = formatRupiah(totalSisa);
}

function sinkronInfoNotaTerpilih() {
  const n = getNotaTerpilih();
  if (!n) {
    document.getElementById('info-no-nota').textContent = '-';
    document.getElementById('info-buyer').textContent = '-';
    document.getElementById('info-total').textContent = 'Rp 0';
    document.getElementById('info-terbayar').textContent = 'Rp 0';
    document.getElementById('info-sisa').textContent = 'Rp 0';
    hintSisaNota.textContent = 'Sisa piutang nota: Rp 0';
    updatePreviewNominal();
    return;
  }

  const sisa = Math.max(0, Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0));
  document.getElementById('info-no-nota').textContent = n.no_nota || '-';
  document.getElementById('info-buyer').textContent = n.nama_buyer;
  document.getElementById('info-total').textContent = formatRupiah(n.total_tagihan);
  document.getElementById('info-terbayar').textContent = formatRupiah(n.total_dibayar);
  document.getElementById('info-sisa').textContent = formatRupiah(sisa);
  hintSisaNota.textContent = `Sisa piutang nota: ${formatRupiah(sisa)} (boleh lebih jika titip nota)`;
  updatePreviewNominal();
}

function pilihNotaDariSearch(n) {
  if (!n) return;
  pilihNotaInput.value = n.key;
  cariNotaInput.value = `${n.no_nota || '(Tanpa No.)'} - ${n.nama_buyer}`;
  hasilCariNotaEl.classList.remove('open');
  sinkronInfoNotaTerpilih();
}

function renderHasilCariNota(keyword = '') {
  const q = keyword.trim().toLowerCase();
  const notaBerpiutang = daftarNota.filter(
    (n) => Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0) > 0
  );
  const sumber = notaBerpiutang.length > 0 ? notaBerpiutang : daftarNota;

  const matches = sumber
    .filter((n) => {
      if (!q) return true;
      const noNota = (n.no_nota || '').toLowerCase();
      const buyer = (n.nama_buyer || '').toLowerCase();
      const tgl = (n.tanggal_jual || '').toLowerCase();
      return noNota.includes(q) || buyer.includes(q) || tgl.includes(q);
    })
    .slice(0, 30);

  if (matches.length === 0) {
    hasilCariNotaEl.innerHTML = `<div class="search-empty">Nota / buyer tidak ditemukan.</div>`;
    hasilCariNotaEl.classList.add('open');
    return;
  }

  hasilCariNotaEl.innerHTML = matches
    .map((n) => {
      const sisa = Math.max(0, Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0));
      return `
        <div class="search-item" data-nota-key="${n.key}">
          <div>
            <strong>${n.no_nota || '(Tanpa No.)'}</strong> — ${n.nama_buyer}
            <div style="font-size:11px;color:#64748b;">Tgl: ${n.tanggal_jual} • Total: ${formatRupiah(n.total_tagihan)}</div>
          </div>
          <span class="search-item-meta">Sisa: ${formatRupiah(sisa)}</span>
        </div>
      `;
    })
    .join('');

  hasilCariNotaEl.classList.add('open');
}

cariNotaInput.addEventListener('focus', () => {
  renderHasilCariNota(cariNotaInput.value);
});

cariNotaInput.addEventListener('input', () => {
  pilihNotaInput.value = '';
  sinkronInfoNotaTerpilih();
  renderHasilCariNota(cariNotaInput.value);
});

hasilCariNotaEl.addEventListener('click', (e) => {
  const itemEl = e.target.closest('.search-item[data-nota-key]');
  if (!itemEl) return;
  const ng = daftarNota.find((n) => n.key === itemEl.dataset.notaKey);
  if (ng) {
    pilihNotaDariSearch(ng);
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box-wrap')) {
    hasilCariNotaEl.classList.remove('open');
  }
});

btnIsiPelunasan.addEventListener('click', () => {
  const n = getNotaTerpilih();
  if (!n) return;
  const sisa = Math.max(0, Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0));
  nominalBayarInput.value = sisa > 0 ? formatRibuan(sisa) : '';
  updatePreviewNominal();
});

function setNotaTerpilihAwal(preferKey = '') {
  const notaBerpiutang = daftarNota.filter(
    (n) => Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0) > 0
  );
  const sumber = notaBerpiutang.length > 0 ? notaBerpiutang : daftarNota;

  let target = null;
  if (preferKey) {
    target = sumber.find((n) => n.key === preferKey) || null;
  } else if (notaBerpiutang.length > 0) {
    target = notaBerpiutang[0];
  }

  if (target) {
    pilihNotaInput.value = target.key;
    cariNotaInput.value = `${target.no_nota || '(Tanpa No.)'} - ${target.nama_buyer}`;
  } else {
    pilihNotaInput.value = '';
    cariNotaInput.value = '';
  }

  sinkronInfoNotaTerpilih();
}

function renderTabelPiutang() {
  const mode = filterStatusSelect.value;
  const rows = daftarNota.filter((n) => {
    const sisa = Math.max(0, Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0));
    if (mode === 'belum_lunas_dan_cicil') return sisa > 0;
    if (mode === 'lunas') return sisa <= 0;
    return true;
  });

  if (rows.length === 0) {
    tbodyPiutang.innerHTML = `<tr><td colspan="9">Tidak ada data nota untuk filter ini.</td></tr>`;
    return;
  }

  tbodyPiutang.innerHTML = rows
    .map((n) => {
      const sisa = Math.max(0, Number(n.total_tagihan || 0) - Number(n.total_dibayar || 0));
      const selisihUntung = Math.max(0, Number(n.total_dibayar || 0) - Number(n.total_tagihan || 0));
      return `
        <tr data-key="${n.key}">
          <td>${n.tanggal_jual}</td>
          <td><strong>${n.no_nota || '-'}</strong></td>
          <td>${n.nama_perusahaan}</td>
          <td>${n.nama_buyer}</td>
          <td>${formatRupiah(n.total_tagihan)}</td>
          <td>${formatRupiah(n.total_dibayar)}</td>
          <td>
            <strong>${formatRupiah(sisa)}</strong>
            ${selisihUntung > 0 ? `<div style="font-size:11px;color:#0f766e;font-weight:600;">Untung selisih: +${formatRupiah(selisihUntung)}</div>` : ''}
          </td>
          <td>${formatStatusBayar(n.status_pembayaran)}</td>
          <td class="aksi">
            ${sisa > 0 ? `<button class="btn-sm btn-bayar" type="button" data-aksi="bayar" data-key="${n.key}">Bayar / Cicil</button>` : ''}
            <button class="btn-sm btn-detail" type="button" data-aksi="riwayat" data-key="${n.key}">Riwayat</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

filterStatusSelect.addEventListener('change', renderTabelPiutang);

async function muatRiwayatCicilan(notaGroup) {
  if (!notaGroup) return;
  notaAktifRiwayat = notaGroup;
  panelRiwayat.style.display = 'block';
  judulRiwayat.textContent = `Riwayat Cicilan — Nota ${notaGroup.no_nota || '(Tanpa No.)'}`;
  subjudulRiwayat.textContent = `Buyer: ${notaGroup.nama_buyer} | Total Tagihan: ${formatRupiah(notaGroup.total_tagihan)} | Terbayar: ${formatRupiah(notaGroup.total_dibayar)}`;
  tbodyRiwayat.innerHTML = `<tr><td colspan="3">Memuat riwayat cicilan...</td></tr>`;

  const { data, error } = await supabase
    .from('cicilan_buyer')
    .select('id, penjualan_id, tanggal_bayar, nominal_bayar, metode_bayar, catatan, is_dihapus, dibuat_pada')
    .in('penjualan_id', notaGroup.ids)
    .order('tanggal_bayar', { ascending: false });

  if (error) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="3">Gagal memuat riwayat cicilan: ${error.message}</td></tr>`;
    return;
  }

  const rows = (data || []).filter((c) => c.is_dihapus !== true);
  if (rows.length === 0) {
    tbodyRiwayat.innerHTML = `<tr><td colspan="3">Belum ada catatan cicilan pada nota ini.</td></tr>`;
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

tbodyPiutang.addEventListener('click', (e) => {
  const btnBayar = e.target.closest('button[data-aksi="bayar"]');
  if (btnBayar) {
    const ng = daftarNota.find((n) => n.key === btnBayar.dataset.key);
    if (ng) {
      pilihNotaDariSearch(ng);
      const sisa = Math.max(0, Number(ng.total_tagihan || 0) - Number(ng.total_dibayar || 0));
      nominalBayarInput.value = sisa > 0 ? formatRibuan(sisa) : '';
      updatePreviewNominal();
      nominalBayarInput.focus();
      form.scrollIntoView({ behavior: 'smooth' });
    }
    return;
  }

  const btnRiwayat = e.target.closest('button[data-aksi="riwayat"]');
  if (btnRiwayat) {
    const ng = daftarNota.find((n) => n.key === btnRiwayat.dataset.key);
    if (ng) {
      muatRiwayatCicilan(ng);
      panelRiwayat.scrollIntoView({ behavior: 'smooth' });
    }
  }
});

async function muatMaster() {
  const [resPerusahaan, resBuyer] = await Promise.all([
    supabase.from('daftar_perusahaan_jual').select('*'),
    supabase.from('daftar_buyer').select('*'),
  ]);

  daftarPerusahaan = (resPerusahaan.data || []).filter((p) => p.is_dihapus !== true);
  daftarBuyer = (resBuyer.data || []).filter((b) => b.is_dihapus !== true);
}

async function muatDataPiutang(preferKey = '') {
  const { data, error } = await supabase
    .from('penjualan')
    .select('*')
    .order('tanggal_jual', { ascending: false })
    .limit(300);

  if (error) {
    tbodyPiutang.innerHTML = `<tr><td colspan="9">Gagal memuat piutang: ${error.message}</td></tr>`;
    return;
  }

  const mapPerusahaan = new Map(
    daftarPerusahaan.map((p) => [String(p.id), p.nama_perusahaan || p.nama || '-'])
  );
  const mapBuyer = new Map(
    daftarBuyer.map((b) => [String(b.id), b.nama_buyer || b.nama || '-'])
  );

  const aktif = (data || [])
    .filter((r) => r.is_dihapus !== true)
    .map((r) => ({
      ...r,
      nama_perusahaan: mapPerusahaan.get(String(r.perusahaan_jual_id)) || '-',
      nama_buyer: mapBuyer.get(String(r.buyer_id)) || '-',
    }));

  daftarNota = gabungkanNotaPenjualan(aktif);

  updateSummaryCards();
  setNotaTerpilihAwal(preferKey);
  renderTabelPiutang();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');

  const ng = getNotaTerpilih();
  if (!ng) {
    tampilPesan('Cari dan pilih nota terlebih dahulu.', true);
    cariNotaInput.focus();
    return;
  }

  const nominal = parseNominalInput(nominalBayarInput.value);
  if (nominal <= 0) {
    tampilPesan('Nominal pembayaran harus lebih dari 0.', true);
    return;
  }

  const sisaSebelum = Math.max(0, Number(ng.total_tagihan || 0) - Number(ng.total_dibayar || 0));
  const selisihUntungBaru = sisaSebelum > 0 && nominal > sisaSebelum ? nominal - sisaSebelum : 0;

  btnSimpanCicilan.disabled = true;

  const ketInput = keteranganInput.value.trim();
  const catatanVal =
    selisihUntungBaru > 0
      ? [ketInput, `Titip nota / selisih keuntungan +${formatRupiah(selisihUntungBaru)}`].filter(Boolean).join(' | ')
      : ketInput || null;

  const { error: errCicilan } = await supabase
    .from('cicilan_buyer')
    .insert({
      penjualan_id: ng.primary_id,
      tanggal_bayar: toIsoTimestampDariTanggal(tanggalBayarInput.value),
      nominal_bayar: nominal,
      catatan: catatanVal,
    });

  if (errCicilan) {
    btnSimpanCicilan.disabled = false;
    tampilPesan('Gagal menyimpan cicilan buyer: ' + errCicilan.message, true);
    return;
  }

  const dibayarBaru = Number(ng.total_dibayar || 0) + nominal;
  const totalTagihan = Number(ng.total_tagihan || 0);
  const statusBaru =
    totalTagihan <= 0 || dibayarBaru >= totalTagihan
      ? 'lunas'
      : dibayarBaru > 0
        ? 'dicicil'
        : 'belum_lunas';

  await supabase
    .from('penjualan')
    .update({
      total_dibayar: dibayarBaru,
      status_pembayaran: statusBaru,
    })
    .eq('id', ng.primary_id);

  btnSimpanCicilan.disabled = false;
  tampilPesan(
    selisihUntungBaru > 0
      ? `Pembayaran ${formatRupiah(nominal)} untuk nota ${ng.no_nota || '-'} tersimpan (Lunas + keuntungan selisih ${formatRupiah(selisihUntungBaru)}).`
      : `Pembayaran ${formatRupiah(nominal)} untuk nota ${ng.no_nota || '-'} berhasil disimpan.`
  );
  nominalBayarInput.value = '';
  updatePreviewNominal();
  keteranganInput.value = '';

  await muatDataPiutang(ng.key);
  const terbaru = daftarNota.find((n) => n.key === ng.key);
  if (terbaru) {
    await muatRiwayatCicilan(terbaru);
  }
});

await muatMaster();
await muatDataPiutang();