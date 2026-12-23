import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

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

const formatKonversiBesar = (nilai) => {
  const num = Number(nilai || 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('id-ID', { maximumFractionDigits: 2 });
};

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const form = document.getElementById('form-barang');
const idInput = document.getElementById('barang-id');
const kodeInput = document.getElementById('kode-barang');
const namaInput = document.getElementById('nama-barang');
const satuanInput = document.getElementById('satuan');
const satuanBesarInput = document.getElementById('satuan-besar');
const isiBoxInput = document.getElementById('isi-per-box');
const stokInput = document.getElementById('jumlah-stok');
const beliBoxInput = document.getElementById('harga-beli-box');
const beliInput = document.getElementById('harga-beli');
const jualInput = document.getElementById('harga-jual');
const judulForm = document.getElementById('judul-form');
const btnSimpan = document.getElementById('btn-simpan');
const btnBatal = document.getElementById('btn-batal');
const pesanEl = document.getElementById('pesan-form');
const tbody = document.getElementById('tabel-barang');

if (isiBoxInput) {
  isiBoxInput.setAttribute('step', 'any');
  isiBoxInput.setAttribute('min', '0.001');
}

let daftarBarang = [];
let modalDieditManual = false;
let kolomSatuanBesarTersedia = true;

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function ambilSatuanBesar(item) {
  const val = item?.satuan_besar ?? item?.satuan_kemasan ?? '';
  return String(val || '').trim();
}

function ambilIsiBesar() {
  const raw = Number(isiBoxInput?.value ?? 1);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  return raw;
}

function formatTampilanStok(b) {
  const satuanDasar = String(b.satuan || 'Pcs').trim() || 'Pcs';
  const satuanBesar = ambilSatuanBesar(b);
  const isiBesar = Math.max(1, Number(b.isi_per_box || 1));
  const stokDasar = Number(b.jumlah_stok || 0);

  if (isiBesar > 1 && satuanBesar) {
    const estimasiBesar = stokDasar / isiBesar;
    return `<strong>${formatAngka(stokDasar)} ${satuanDasar}</strong> <small style="color:#475569;font-weight:600;">(${formatKonversiBesar(estimasiBesar)} ${satuanBesar})</small>`;
  }

  return `<strong>${formatAngka(stokDasar)} ${satuanDasar}</strong>`;
}

async function buatKodeOtomatis() {
  const { data, error } = await supabase
    .from('stok_barang')
    .select('kode_barang')
    .ilike('kode_barang', 'BRG-%');

  if (error || !data) {
    kodeInput.value = 'BRG-0001';
    return;
  }

  let maksNomor = 0;
  for (const row of data) {
    const cocok = /^BRG-(\d+)$/i.exec((row.kode_barang || '').trim());
    if (cocok) {
      const num = parseInt(cocok[1], 10);
      if (num > maksNomor) maksNomor = num;
    }
  }

  const berikutnya = String(maksNomor + 1).padStart(4, '0');
  kodeInput.value = `BRG-${berikutnya}`;
}

function hitungModalDariSatuanBesar() {
  if (modalDieditManual) return;
  const isi = ambilIsiBesar();
  const hargaBesar = Number(beliBoxInput.value || 0);
  if (hargaBesar > 0) {
    beliInput.value = Math.round((hargaBesar / isi) * 100) / 100;
  }
}

function hitungIsiDariHargaDanModal() {
  const hargaBesar = Number(beliBoxInput.value || 0);
  const modalDasar = Number(beliInput.value || 0);
  if (hargaBesar > 0 && modalDasar > 0) {
    const perkiraanIsi = Math.max(1, Math.round((hargaBesar / modalDasar) * 1000) / 1000);
    isiBoxInput.value = perkiraanIsi;
  }
}

beliBoxInput.addEventListener('input', () => {
  modalDieditManual = false;
  hitungModalDariSatuanBesar();
});

isiBoxInput.addEventListener('input', () => {
  hitungModalDariSatuanBesar();
});

beliInput.addEventListener('input', () => {
  modalDieditManual = true;
  hitungIsiDariHargaDanModal();
});

function resetForm() {
  idInput.value = '';
  form.reset();
  satuanInput.value = 'Pcs';
  satuanBesarInput.value = '';
  isiBoxInput.value = 1;
  stokInput.value = 0;
  beliBoxInput.value = 0;
  beliInput.value = 0;
  jualInput.value = 0;
  modalDieditManual = false;
  judulForm.textContent = 'Tambah Barang Baru';
  btnSimpan.textContent = 'Simpan Barang';
  btnBatal.style.display = 'none';
  buatKodeOtomatis();
}

btnBatal.addEventListener('click', resetForm);

async function muatBarang() {
  const res = await supabase
    .from('stok_barang')
    .select('*')
    .order('nama_barang', { ascending: true });

  if (res.error) {
    tbody.innerHTML = `<tr><td colspan="10">Gagal memuat data: ${res.error.message}</td></tr>`;
    return;
  }

  daftarBarang = (res.data || []).filter((b) => b.is_dihapus !== true);
  if (daftarBarang.length > 0) {
    kolomSatuanBesarTersedia = 'satuan_besar' in daftarBarang[0];
  }

  if (typeof window.setSuggestStokBarang === 'function') {
    window.setSuggestStokBarang(daftarBarang);
  }

  if (daftarBarang.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10">Belum ada barang aktif.</td></tr>`;
    if (!idInput.value) {
      await buatKodeOtomatis();
    }
    return;
  }

  tbody.innerHTML = daftarBarang
    .map((b) => {
      const satuanDasar = String(b.satuan || 'Pcs').trim() || 'Pcs';
      const satuanBesar = ambilSatuanBesar(b);
      const isiBesar = Math.max(1, Number(b.isi_per_box || 1));

      return `
        <tr>
          <td>${b.kode_barang || '-'}</td>
          <td><strong>${b.nama_barang}</strong></td>
          <td>${satuanDasar}</td>
          <td>${satuanBesar || '-'}</td>
          <td>${isiBesar > 1 ? `${formatAngka(isiBesar)} ${satuanDasar}` : '-'}</td>
          <td>${formatRupiah(b.harga_beli_box)}</td>
          <td>${formatRupiah(b.harga_beli_terakhir)}</td>
          <td>${formatRupiah(b.harga_jual_standar)}</td>
          <td>${formatTampilanStok(b)}</td>
          <td class="aksi">
            <button class="btn-sm btn-edit" type="button" data-aksi="edit" data-id="${b.id}">Edit</button>
            <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-id="${b.id}">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join('');

  if (!idInput.value) {
    await buatKodeOtomatis();
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');
  btnSimpan.disabled = true;

  const isiBesar = ambilIsiBesar();
  const hargaBesar = Number(beliBoxInput.value || 0);
  let modalDasar = Number(beliInput.value || 0);
  if (modalDasar === 0 && hargaBesar > 0) {
    modalDasar = Math.round((hargaBesar / isiBesar) * 100) / 100;
  }

  const satuanBesarVal = satuanBesarInput.value.trim() || null;

  const payload = {
    kode_barang: kodeInput.value.trim() || null,
    nama_barang: namaInput.value.trim(),
    satuan: satuanInput.value.trim() || 'Pcs',
    isi_per_box: isiBesar,
    jumlah_stok: Number(stokInput.value || 0),
    harga_beli_box: hargaBesar,
    harga_beli_terakhir: modalDasar,
    harga_jual_standar: Number(jualInput.value || 0),
  };

  if (kolomSatuanBesarTersedia) {
    payload.satuan_besar = satuanBesarVal;
  }

  const editId = idInput.value;
  let res = editId
    ? await supabase.from('stok_barang').update(payload).eq('id', editId)
    : await supabase.from('stok_barang').insert(payload);

  if (res.error && /satuan_besar/i.test(res.error.message)) {
    kolomSatuanBesarTersedia = false;
    delete payload.satuan_besar;
    res = editId
      ? await supabase.from('stok_barang').update(payload).eq('id', editId)
      : await supabase.from('stok_barang').insert(payload);
  }

  btnSimpan.disabled = false;

  if (res.error) {
    tampilPesan('Gagal menyimpan: ' + res.error.message, true);
    return;
  }

  tampilPesan(editId ? 'Data barang berhasil diperbarui.' : 'Barang baru berhasil ditambahkan.');
  resetForm();
  await muatBarang();
});

tbody.addEventListener('click', async (e) => {
  const tombol = e.target.closest('button[data-aksi]');
  if (!tombol) return;

  const { aksi, id } = tombol.dataset;
  const item = daftarBarang.find((b) => String(b.id) === String(id));
  if (!item) return;

  if (aksi === 'edit') {
    idInput.value = item.id;
    kodeInput.value = item.kode_barang || '';
    namaInput.value = item.nama_barang;
    satuanInput.value = item.satuan || 'Pcs';
    satuanBesarInput.value = ambilSatuanBesar(item);
    isiBoxInput.value = Math.max(1, Number(item.isi_per_box || 1));
    stokInput.value = Number(item.jumlah_stok || 0);
    beliBoxInput.value = item.harga_beli_box || 0;
    beliInput.value = item.harga_beli_terakhir || 0;
    jualInput.value = item.harga_jual_standar || 0;
    modalDieditManual = true;
    judulForm.textContent = 'Edit Barang';
    btnSimpan.textContent = 'Update Barang';
    btnBatal.style.display = 'inline-block';
    namaInput.focus();
  } else if (aksi === 'hapus') {
    const yakin = confirm(`Hapus barang "${item.nama_barang}"?`);
    if (!yakin) return;

    let res = await supabase
      .from('stok_barang')
      .update({
        is_dihapus: true,
        dihapus_pada: new Date().toISOString(),
        dihapus_oleh: user?.id || null,
      })
      .eq('id', id);

    if (res.error) {
      res = await supabase.from('stok_barang').delete().eq('id', id);
    }

    if (res.error) {
      tampilPesan('Gagal menghapus: ' + res.error.message, true);
      return;
    }

    tampilPesan(`Barang "${item.nama_barang}" berhasil dihapus.`);
    await muatBarang();
  }
});

await muatBarang();
