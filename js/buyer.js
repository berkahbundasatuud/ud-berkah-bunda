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

const form = document.getElementById('form-buyer');
const idInput = document.getElementById('buyer-id');
const namaInput = document.getElementById('nama-buyer');
const hpInput = document.getElementById('no-hp');
const alamatInput = document.getElementById('alamat');
const limitInput = document.getElementById('batas-piutang');
const judulForm = document.getElementById('judul-form');
const btnSimpan = document.getElementById('btn-simpan');
const btnBatal = document.getElementById('btn-batal');
const pesanEl = document.getElementById('pesan-form');
const tbody = document.getElementById('tabel-buyer');

let daftarBuyer = [];

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function resetForm() {
  idInput.value = '';
  form.reset();
  limitInput.value = 0;
  judulForm.textContent = 'Tambah Buyer';
  btnSimpan.textContent = 'Simpan Buyer';
  btnBatal.style.display = 'none';
}

btnBatal.addEventListener('click', resetForm);

async function muatBuyer() {
  const { data, error } = await supabase
    .from('daftar_buyer')
    .select('id, nama_buyer, no_hp, alamat, batas_piutang')
    .eq('is_dihapus', false)
    .order('nama_buyer', { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5">Gagal memuat data: ${error.message}</td></tr>`;
    return;
  }

  daftarBuyer = data || [];
  if (daftarBuyer.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5">Belum ada buyer aktif.</td></tr>`;
    return;
  }

  tbody.innerHTML = daftarBuyer
    .map(
      (b) => `
      <tr>
        <td>${b.nama_buyer}</td>
        <td>${b.no_hp || '-'}</td>
        <td>${b.alamat || '-'}</td>
        <td>${formatRupiah(b.batas_piutang)}</td>
        <td class="aksi">
          <button class="btn-sm btn-edit" type="button" data-aksi="edit" data-id="${b.id}">Edit</button>
          <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-id="${b.id}">Hapus</button>
        </td>
      </tr>
    `
    )
    .join('');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  tampilPesan('');
  btnSimpan.disabled = true;

  const payload = {
    nama_buyer: namaInput.value.trim(),
    no_hp: hpInput.value.trim() || null,
    alamat: alamatInput.value.trim() || null,
    batas_piutang: Number(limitInput.value || 0),
  };

  const editId = idInput.value;
  const res = editId
    ? await supabase.from('daftar_buyer').update(payload).eq('id', editId)
    : await supabase.from('daftar_buyer').insert(payload);

  btnSimpan.disabled = false;

  if (res.error) {
    tampilPesan('Gagal menyimpan: ' + res.error.message, true);
    return;
  }

  tampilPesan(editId ? 'Data buyer berhasil diperbarui.' : 'Buyer baru berhasil ditambahkan.');
  resetForm();
  muatBuyer();
});

tbody.addEventListener('click', async (e) => {
  const tombol = e.target.closest('button[data-aksi]');
  if (!tombol) return;

  const { aksi, id } = tombol.dataset;
  const item = daftarBuyer.find((b) => b.id === id);
  if (!item) return;

  if (aksi === 'edit') {
    idInput.value = item.id;
    namaInput.value = item.nama_buyer;
    hpInput.value = item.no_hp || '';
    alamatInput.value = item.alamat || '';
    limitInput.value = item.batas_piutang;
    judulForm.textContent = 'Edit Buyer';
    btnSimpan.textContent = 'Update Buyer';
    btnBatal.style.display = 'inline-block';
    namaInput.focus();
  } else if (aksi === 'hapus') {
    const yakin = confirm(`Hapus (soft delete) buyer "${item.nama_buyer}"?`);
    if (!yakin) return;

    const { error } = await supabase.from('daftar_buyer').delete().eq('id', id);
    if (error) {
      tampilPesan('Gagal menghapus: ' + error.message, true);
      return;
    }

    tampilPesan(`Buyer "${item.nama_buyer}" berhasil dihapus.`);
    muatBuyer();
  }
});

muatBuyer();