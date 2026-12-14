import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const form = document.getElementById('form-perusahaan');
const idInput = document.getElementById('perusahaan-id');
const namaInput = document.getElementById('nama-perusahaan');
const npwpInput = document.getElementById('npwp');
const hpInput = document.getElementById('no-hp');
const alamatInput = document.getElementById('alamat');
const ketInput = document.getElementById('keterangan');
const judulForm = document.getElementById('judul-form');
const btnSimpan = document.getElementById('btn-simpan');
const btnBatal = document.getElementById('btn-batal');
const pesanEl = document.getElementById('pesan-form');
const tbody = document.getElementById('tabel-perusahaan');

let daftarPerusahaan = [];

function tampilPesan(teks, isError = false) {
  pesanEl.textContent = teks;
  pesanEl.className = isError ? 'pesan error' : 'pesan';
}

function resetForm() {
  idInput.value = '';
  form.reset();
  judulForm.textContent = 'Tambah Perusahaan Penjual';
  btnSimpan.textContent = 'Simpan Perusahaan';
  btnBatal.style.display = 'none';
}

btnBatal.addEventListener('click', resetForm);

async function muatPerusahaan() {
  const { data, error } = await supabase
    .from('daftar_perusahaan_jual')
    .select('id, nama_perusahaan, npwp, no_hp, alamat, keterangan')
    .eq('is_dihapus', false)
    .order('nama_perusahaan', { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="6">Gagal memuat data: ${error.message}</td></tr>`;
    return;
  }

  daftarPerusahaan = data || [];
  if (daftarPerusahaan.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">Belum ada perusahaan penjual aktif.</td></tr>`;
    return;
  }

  tbody.innerHTML = daftarPerusahaan
    .map(
      (p) => `
      <tr>
        <td>${p.nama_perusahaan}</td>
        <td>${p.npwp || '-'}</td>
        <td>${p.no_hp || '-'}</td>
        <td>${p.alamat || '-'}</td>
        <td>${p.keterangan || '-'}</td>
        <td class="aksi">
          <button class="btn-sm btn-edit" type="button" data-aksi="edit" data-id="${p.id}">Edit</button>
          <button class="btn-sm btn-hapus" type="button" data-aksi="hapus" data-id="${p.id}">Hapus</button>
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
    nama_perusahaan: namaInput.value.trim(),
    npwp: npwpInput.value.trim() || null,
    no_hp: hpInput.value.trim() || null,
    alamat: alamatInput.value.trim() || null,
    keterangan: ketInput.value.trim() || null,
  };

  const editId = idInput.value;
  const res = editId
    ? await supabase.from('daftar_perusahaan_jual').update(payload).eq('id', editId)
    : await supabase.from('daftar_perusahaan_jual').insert(payload);

  btnSimpan.disabled = false;

  if (res.error) {
    tampilPesan('Gagal menyimpan: ' + res.error.message, true);
    return;
  }

  tampilPesan(editId ? 'Data perusahaan berhasil diperbarui.' : 'Perusahaan penjual berhasil ditambahkan.');
  resetForm();
  muatPerusahaan();
});

tbody.addEventListener('click', async (e) => {
  const tombol = e.target.closest('button[data-aksi]');
  if (!tombol) return;

  const { aksi, id } = tombol.dataset;
  const item = daftarPerusahaan.find((p) => p.id === id);
  if (!item) return;

  if (aksi === 'edit') {
    idInput.value = item.id;
    namaInput.value = item.nama_perusahaan;
    npwpInput.value = item.npwp || '';
    hpInput.value = item.no_hp || '';
    alamatInput.value = item.alamat || '';
    ketInput.value = item.keterangan || '';
    judulForm.textContent = 'Edit Perusahaan Penjual';
    btnSimpan.textContent = 'Update Perusahaan';
    btnBatal.style.display = 'inline-block';
    namaInput.focus();
  } else if (aksi === 'hapus') {
    const yakin = confirm(`Hapus (soft delete) perusahaan "${item.nama_perusahaan}"?`);
    if (!yakin) return;

    const { error } = await supabase.from('daftar_perusahaan_jual').delete().eq('id', id);
    if (error) {
      tampilPesan('Gagal menghapus: ' + error.message, true);
      return;
    }

    tampilPesan(`Perusahaan "${item.nama_perusahaan}" berhasil dihapus.`);
    muatPerusahaan();
  }
});

muatPerusahaan();