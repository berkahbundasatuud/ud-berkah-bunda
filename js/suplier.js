import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const form = document.getElementById('form-suplier');
const idInput = document.getElementById('suplier-id');
const namaInput = document.getElementById('nama-suplier');
const hpInput = document.getElementById('no-hp');
const alamatInput = document.getElementById('alamat');
const judulForm = document.getElementById('judul-form');
const btnSimpan = document.getElementById('btn-simpan');
const btnBatal = document.getElementById('btn-batal');
const pesanEl = document.getElementById('pesan-form');
const tbody = document.getElementById('tabel-suplier');

let daftarSuplier = [];

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function resetForm() {
  idInput.value = '';
  form.reset();
  judulForm.textContent = 'Tambah Suplier';
  btnSimpan.textContent = 'Simpan Suplier';
  btnBatal.style.display = 'none';
}

btnBatal.addEventListener('click', resetForm);

async function muatSuplier() {
  const { data, error } = await supabase
    .from('daftar_suplier')
    .select('id, nama_suplier, no_hp, alamat')
    .eq('is_dihapus', false)
    .order('nama_suplier', { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="4">Gagal memuat data: ${error.message}</td></tr>`;
    return;
  }

  daftarSuplier = data || [];
  if (daftarSuplier.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4">Belum ada suplier aktif.</td></tr>`;
    return;
  }

  tbody.innerHTML = daftarSuplier
    .map(
      (s) => `
      <tr>
        <td>${s.nama_suplier}</td>
        <td>${s.no_hp || '-'}</td>
        <td>${s.alamat || '-'}</td>
        <td class="aksi">
          <button class="btn-sm btn-edit" type="button" data-aksi="edit" data-id="${s.id}">Edit</button>
          <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-id="${s.id}">Hapus</button>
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
    nama_suplier: namaInput.value.trim(),
    no_hp: hpInput.value.trim() || null,
    alamat: alamatInput.value.trim() || null,
  };

  const editId = idInput.value;
  const res = editId
    ? await supabase.from('daftar_suplier').update(payload).eq('id', editId)
    : await supabase.from('daftar_suplier').insert(payload);

  btnSimpan.disabled = false;

  if (res.error) {
    tampilPesan('Gagal menyimpan: ' + res.error.message, true);
    return;
  }

  tampilPesan(editId ? 'Data suplier berhasil diperbarui.' : 'Suplier baru berhasil ditambahkan.');
  resetForm();
  muatSuplier();
});

tbody.addEventListener('click', async (e) => {
  const tombol = e.target.closest('button[data-aksi]');
  if (!tombol) return;

  const { aksi, id } = tombol.dataset;
  const item = daftarSuplier.find((s) => s.id === id);
  if (!item) return;

  if (aksi === 'edit') {
    idInput.value = item.id;
    namaInput.value = item.nama_suplier;
    hpInput.value = item.no_hp || '';
    alamatInput.value = item.alamat || '';
    judulForm.textContent = 'Edit Suplier';
    btnSimpan.textContent = 'Update Suplier';
    btnBatal.style.display = 'inline-block';
    namaInput.focus();
  } else if (aksi === 'hapus') {
    const yakin = confirm(`Hapus (soft delete) suplier "${item.nama_suplier}"?`);
    if (!yakin) return;

    const { error } = await supabase.from('daftar_suplier').delete().eq('id', id);
    if (error) {
      tampilPesan('Gagal menghapus: ' + error.message, true);
      return;
    }

    tampilPesan(`Suplier "${item.nama_suplier}" berhasil dihapus.`);
    muatSuplier();
  }
});

muatSuplier();