import { supabase } from './supabase-client.js';
import { wajibLogin, logoutUser } from './auth.js';

const formatRupiah = (angka) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(angka || 0));

const formatSingkatRp = (angka) => {
  const n = Number(angka || 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}Jt`;
  if (abs >= 1_000) return `${Math.round(n / 1_000)}rb`;
  return String(Math.round(n));
};

const user = await wajibLogin();
if (user) {
  document.getElementById('info-user').textContent = user.email;
}
document.getElementById('btn-logout').addEventListener('click', logoutUser);

const valTotalBelanjaEl = document.getElementById('val-total-belanja');
const subTotalBelanjaEl = document.getElementById('sub-total-belanja');
const valTotalPenjualanEl = document.getElementById('val-total-penjualan');
const subTotalPenjualanEl = document.getElementById('sub-total-penjualan');
const valMarginKeuntunganEl = document.getElementById('val-margin-keuntungan');
const subMarginKeuntunganEl = document.getElementById('sub-margin-keuntungan');
const valJumlahAsetEl = document.getElementById('val-jumlah-aset');
const subJumlahAsetEl = document.getElementById('sub-jumlah-aset');

const svgBarEl = document.getElementById('diagram-batang');
const svgDonutEl = document.getElementById('diagram-donat');
const svgLineEl = document.getElementById('diagram-garis');

const donatValModalEl = document.getElementById('donat-val-modal');
const donatValLabaJualEl = document.getElementById('donat-val-laba-jual');
const donatValTitipNotaEl = document.getElementById('donat-val-titip-nota');

const tbodyKomponen = document.getElementById('tabel-komponen-profit');
const tbodyStok = document.getElementById('tabel-stok-dashboard');
const cariStokInput = document.getElementById('cari-stok-dashboard');

let rawPembelian = [];
let rawPenjualan = [];
let rawDetailPenjualan = [];
let rawStok = [];

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function deteksiKolomAngka(rows, kandidatPrioritas, fallbackRegex) {
  if (!rows || rows.length === 0) return kandidatPrioritas[0] || null;
  const keys = Object.keys(rows[0]);

  for (const k of kandidatPrioritas) {
    if (keys.includes(k)) return k;
  }

  for (const k of keys) {
    if (fallbackRegex.test(k)) {
      const val = rows[0][k];
      if (
        typeof val === 'number' ||
        (typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val)))
      ) {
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
        tanggal_jual: r.tanggal_jual ? String(r.tanggal_jual).slice(0, 10) : '-',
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

function renderDiagramBatang(items) {
  const width = 520;
  const height = 245;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 24;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(...items.map((it) => Math.max(0, it.value)), 100_000);

  let gridHtml = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const ratio = i / ticks;
    const val = ratio * maxVal;
    const y = padTop + plotH - ratio * plotH;
    gridHtml += `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="4 3" />
      <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${escapeXml(formatSingkatRp(val))}</text>
    `;
  }

  const slotW = plotW / Math.max(items.length, 1);
  const barW = Math.min(54, slotW * 0.52);

  const barsHtml = items
    .map((it, idx) => {
      const val = Math.max(0, Number(it.value || 0));
      const h = (val / maxVal) * plotH;
      const x = padLeft + idx * slotW + (slotW - barW) / 2;
      const y = padTop + plotH - h;
      const cx = x + barW / 2;
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 2).toFixed(1)}" rx="5" fill="${it.color}">
          <title>${escapeXml(it.label)}: ${formatRupiah(val)}</title>
        </rect>
        <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="#0f172a" font-size="10.5" font-weight="700">${escapeXml(formatSingkatRp(val))}</text>
        <text x="${cx.toFixed(1)}" y="${height - 14}" text-anchor="middle" fill="#334155" font-size="11" font-weight="600">${escapeXml(it.shortLabel)}</text>
      `;
    })
    .join('');

  svgBarEl.innerHTML = `
    ${gridHtml}
    <line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="#94a3b8" />
    <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - padRight}" y2="${padTop + plotH}" stroke="#94a3b8" />
    ${barsHtml}
  `;
}

function renderDiagramDonat(modalVal, labaJualVal, titipNotaVal) {
  const m = Math.max(0, Number(modalVal || 0));
  const l = Math.max(0, Number(labaJualVal || 0));
  const t = Math.max(0, Number(titipNotaVal || 0));
  const total = m + l + t;

  donatValModalEl.textContent = formatRupiah(m);
  donatValLabaJualEl.textContent = formatRupiah(l);
  donatValTitipNotaEl.textContent = formatRupiah(t);

  if (total <= 0) {
    svgDonutEl.innerHTML = `
      <circle cx="135" cy="112" r="68" fill="none" stroke="#e2e8f0" stroke-width="26" />
      <text x="135" y="116" text-anchor="middle" fill="#64748b" font-size="12" font-weight="600">Rp 0</text>
      <text x="245" y="116" fill="#64748b" font-size="12">Belum ada transaksi</text>
    `;
    return;
  }

  const cx = 125;
  const cy = 112;
  const r = 68;
  const circumference = 2 * Math.PI * r;

  const segs = [
    { label: 'Modal Terjual', val: m, color: '#d97706' },
    { label: 'Laba Jualan', val: l, color: '#2563eb' },
    { label: 'Titip Nota', val: t, color: '#0f766e' },
  ].filter((s) => s.val > 0);

  let offsetAcc = 0;
  const arcsHtml = segs
    .map((s) => {
      const frac = s.val / total;
      const dashLen = frac * circumference;
      const dashArray = `${dashLen.toFixed(2)} ${circumference.toFixed(2)}`;
      const dashOffset = (-offsetAcc).toFixed(2);
      offsetAcc += dashLen;

      return `
        <circle
          cx="${cx}"
          cy="${cy}"
          r="${r}"
          fill="none"
          stroke="${s.color}"
          stroke-width="26"
          stroke-dasharray="${dashArray}"
          stroke-dashoffset="${dashOffset}"
          transform="rotate(-90 ${cx} ${cy})"
        >
          <title>${escapeXml(s.label)}: ${formatRupiah(s.val)} (${(frac * 100).toFixed(1)}%)</title>
        </circle>
      `;
    })
    .join('');

  const totalKeuntungan = l + t;
  const legendSideHtml = [
    { label: 'Modal Terjual', val: m, color: '#d97706' },
    { label: 'Laba Jualan', val: l, color: '#2563eb' },
    { label: 'Titip Nota', val: t, color: '#0f766e' },
  ]
    .map((s, idx) => {
      const pct = ((s.val / total) * 100).toFixed(1);
      const yBase = 62 + idx * 50;
      return `
        <rect x="225" y="${yBase - 9}" width="11" height="11" rx="2" fill="${s.color}" />
        <text x="242" y="${yBase}" fill="#0f172a" font-size="12" font-weight="700">${escapeXml(s.label)} (${pct}%)</text>
        <text x="242" y="${yBase + 16}" fill="#475569" font-size="11.5">${escapeXml(formatRupiah(s.val))}</text>
      `;
    })
    .join('');

  svgDonutEl.innerHTML = `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="26" />
    ${arcsHtml}
    <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#64748b" font-size="10.5" font-weight="600">Total Untung</text>
    <text x="${cx}" y="${cy + 13}" text-anchor="middle" fill="#0f766e" font-size="11.5" font-weight="700">${escapeXml(formatSingkatRp(totalKeuntungan))}</text>
    ${legendSideHtml}
  `;
}

function renderDiagramGaris(points) {
  if (!points || points.length === 0) {
    svgLineEl.innerHTML = `
      <text x="410" y="128" text-anchor="middle" fill="#64748b" font-size="14">
        Belum ada data transaksi untuk ditampilkan pada diagram garis.
      </text>`;
    return;
  }

  const width = 820;
  const height = 255;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 40;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const semuaNilai = points.flatMap((p) => [p.penjualan, p.modal, p.keuntungan, 0]);
  const maxVal = Math.max(...semuaNilai, 100_000);
  const minVal = Math.min(...semuaNilai, 0);
  const rangeVal = Math.max(maxVal - minVal, 1);

  const getX = (idx) => {
    if (points.length === 1) return padLeft + plotW / 2;
    return padLeft + (idx / (points.length - 1)) * plotW;
  };
  const getY = (val) => padTop + plotH - ((val - minVal) / rangeVal) * plotH;

  let gridHtml = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const ratio = i / ticks;
    const val = minVal + ratio * rangeVal;
    const y = padTop + plotH - ratio * plotH;
    gridHtml += `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="4 3" />
      <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${escapeXml(formatSingkatRp(val))}</text>
    `;
  }

  const buatPolyline = (key, warna) => {
    const coords = points.map((p, i) => `${getX(i).toFixed(1)},${getY(p[key]).toFixed(1)}`).join(' ');
    const dots = points
      .map((p, i) => {
        const cx = getX(i).toFixed(1);
        const cy = getY(p[key]).toFixed(1);
        return `<circle cx="${cx}" cy="${cy}" r="4" fill="${warna}" stroke="#ffffff" stroke-width="1.5"><title>${escapeXml(p.label)} • ${formatRupiah(p[key])}</title></circle>`;
      })
      .join('');
    return `<polyline fill="none" stroke="${warna}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${coords}" />${dots}`;
  };

  const labelStep = Math.max(1, Math.ceil(points.length / 8));
  const xLabels = points
    .map((p, i) => {
      if (i % labelStep !== 0 && i !== points.length - 1) return '';
      const x = getX(i).toFixed(1);
      return `<text x="${x}" y="${height - 13}" text-anchor="middle" fill="#475569" font-size="11">${escapeXml(p.label)}</text>`;
    })
    .join('');

  svgLineEl.innerHTML = `
    ${gridHtml}
    <line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="#94a3b8" />
    <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - padRight}" y2="${padTop + plotH}" stroke="#94a3b8" />
    ${buatPolyline('penjualan', '#2563eb')}
    ${buatPolyline('modal', '#d97706')}
    ${buatPolyline('keuntungan', '#0f766e')}
    ${xLabels}
  `;
}

function hitungNilaiAsetStok() {
  let totalStokPcs = 0;
  let totalNilaiAset = 0;

  for (const b of rawStok) {
    const stokPcs = ambilStokPcsBarang(b);
    const modalPcs = ambilModalPerPcs(b);
    totalStokPcs += stokPcs;
    totalNilaiAset += stokPcs * modalPcs;
  }

  return { totalStokPcs, totalNilaiAset };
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
      <td colspan="2">Total Aset Stok Barang</td>
      <td>${totalStokPcs} pcs</td>
      <td>-</td>
      <td>-</td>
      <td>${formatRupiah(totalNilaiModalStok)}</td>
    </tr>
  `;
}

function hitungDanRenderDashboard() {
  const fakturHutang = gabungkanFakturPembelian(rawPembelian);
  const notaPiutang = gabungkanNotaPenjualan(rawPenjualan);

  const totalBelanjaSuplier = fakturHutang.reduce((acc, f) => acc + Number(f.total_tagihan || 0), 0);
  const hutangTersisa = fakturHutang.reduce((acc, f) => acc + f.sisa_hutang, 0);

  const tagihanKeBuyer = notaPiutang.reduce((acc, n) => acc + n.sisa_piutang, 0);
  const selisihTitipNota = notaPiutang.reduce((acc, n) => acc + n.selisih_titip, 0);

  const mapModalBarang = new Map(rawStok.map((b) => [String(b.id), ambilModalPerPcs(b)]));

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

  const modalPerPenjualanId = new Map();
  const jualPerPenjualanId = new Map();

  for (const d of rawDetailPenjualan) {
    const pid = String(d.penjualan_id);
    const jumlah = Number(d[colJumlahDetail] ?? d.jumlah ?? 0);
    const hargaJual = Number(d[colHargaJualDetail] ?? d.harga_jual ?? 0);
    const subtotalJual = jumlah * hargaJual;

    const pcsLangsung = Number(d[colJumlahPcsDetail] ?? d.jumlah_pcs ?? 0);
    const isiSatuan = Number(d.isi_satuan || 1) || 1;
    const jumlahPcs = pcsLangsung > 0 ? pcsLangsung : jumlah * isiSatuan;
    const modalPcs = mapModalBarang.get(String(d.barang_id)) || 0;

    jualPerPenjualanId.set(pid, (jualPerPenjualanId.get(pid) || 0) + subtotalJual);
    modalPerPenjualanId.set(pid, (modalPerPenjualanId.get(pid) || 0) + jumlahPcs * modalPcs);
  }

  let totalPenjualanBarang = 0;
  let totalModalBarangTerjual = 0;
  const trenMap = new Map();

  for (const n of notaPiutang) {
    let jualNota = 0;
    let modalNota = 0;
    for (const id of n.ids) {
      jualNota += jualPerPenjualanId.get(String(id)) || 0;
      modalNota += modalPerPenjualanId.get(String(id)) || 0;
    }
    if (jualNota === 0 && n.total_tagihan > 0) {
      jualNota = n.total_tagihan;
    }

    totalPenjualanBarang += jualNota;
    totalModalBarangTerjual += modalNota;

    const tglKey = n.tanggal_jual || '-';
    const untungNota = jualNota - modalNota + n.selisih_titip;
    if (!trenMap.has(tglKey)) {
      trenMap.set(tglKey, { label: tglKey, penjualan: 0, modal: 0, keuntungan: 0 });
    }
    const bucket = trenMap.get(tglKey);
    bucket.penjualan += jualNota;
    bucket.modal += modalNota;
    bucket.keuntungan += untungNota;
  }

  const labaKotorBarang = totalPenjualanBarang - totalModalBarangTerjual;
  const totalKeuntungan = labaKotorBarang + selisihTitipNota;
  const marginPersen =
    totalModalBarangTerjual > 0 ? (totalKeuntungan / totalModalBarangTerjual) * 100 : 0;

  const { totalStokPcs, totalNilaiAset } = hitungNilaiAsetStok();

  // 4 Kartu Utama
  valTotalBelanjaEl.textContent = formatRupiah(totalBelanjaSuplier);
  subTotalBelanjaEl.textContent = `Sisa hutang: ${formatRupiah(hutangTersisa)}`;

  valTotalPenjualanEl.textContent = formatRupiah(totalPenjualanBarang);
  subTotalPenjualanEl.textContent = `Tagihan buyer tersisa: ${formatRupiah(tagihanKeBuyer)}`;

  valMarginKeuntunganEl.textContent = formatRupiah(totalKeuntungan);
  subMarginKeuntunganEl.textContent = `Margin: ${marginPersen.toFixed(1)}% dari modal ${formatRupiah(totalModalBarangTerjual)}`;

  valJumlahAsetEl.textContent = formatRupiah(totalNilaiAset);
  subJumlahAsetEl.textContent = `Total stok aktif: ${totalStokPcs} pcs`;

  // Diagram Batang & Donat & Garis
  renderDiagramBatang([
    { label: 'Belanja Suplier', shortLabel: 'Belanja', value: totalBelanjaSuplier, color: '#b91c1c' },
    { label: 'Penjualan Buyer', shortLabel: 'Penjualan', value: totalPenjualanBarang, color: '#2563eb' },
    { label: 'Margin Keuntungan', shortLabel: 'Keuntungan', value: totalKeuntungan, color: '#0f766e' },
    { label: 'Aset Stok Barang', shortLabel: 'Aset Stok', value: totalNilaiAset, color: '#7c3aed' },
  ]);

  renderDiagramDonat(totalModalBarangTerjual, labaKotorBarang, selisihTitipNota);

  const trenPoints = Array.from(trenMap.values()).sort((a, b) =>
    String(a.label).localeCompare(String(b.label))
  );
  renderDiagramGaris(trenPoints);

  tbodyKomponen.innerHTML = `
    <tr>
      <td><strong>Jumlah Total Belanja ke Suplier</strong></td>
      <td>Akumulasi seluruh faktur pembelian suplier (Sisa hutang: ${formatRupiah(hutangTersisa)})</td>
      <td>${formatRupiah(totalBelanjaSuplier)}</td>
    </tr>
    <tr>
      <td><strong>Jumlah Total Penjualan ke Buyer</strong></td>
      <td>Akumulasi seluruh tagihan nota penjualan buyer (Sisa tagihan buyer: ${formatRupiah(tagihanKeBuyer)})</td>
      <td>${formatRupiah(totalPenjualanBarang)}</td>
    </tr>
    <tr>
      <td><strong>Modal Barang Terjual</strong></td>
      <td>Jumlah pcs barang terjual dikali modal/pcs barang</td>
      <td>${formatRupiah(totalModalBarangTerjual)}</td>
    </tr>
    <tr>
      <td><strong>Laba Kotor Penjualan Reguler</strong></td>
      <td>Total Penjualan Barang − Modal Barang Terjual</td>
      <td>${formatRupiah(labaKotorBarang)}</td>
    </tr>
    <tr>
      <td><strong>Hasil dari Selisih Titip Nota</strong></td>
      <td>Kelebihan bayar buyer di atas tagihan nota</td>
      <td><strong>${formatRupiah(selisihTitipNota)}</strong></td>
    </tr>
    <tr style="background:#ecfeff;font-weight:700;">
      <td><strong>Jumlah Margin Keuntungan</strong></td>
      <td>Laba Kotor + Selisih Titip Nota (Margin ${marginPersen.toFixed(1)}% dari modal terjual)</td>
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

  hitungDanRenderDashboard();
}

cariStokInput.addEventListener('input', renderStokBarang);

await muatSemuaData();