import { formatRupiah, formatTanggal, escapeHtml, renderLembaranCetak } from './cetak-engine.js';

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

function deteksiKolomTanggal(rows) {
  if (!rows || rows.length === 0) return 'tanggal_bayar';
  const keys = Object.keys(rows[0]);
  for (const k of ['tanggal_bayar', 'tgl_bayar', 'tanggal', 'dibuat_pada', 'created_at']) {
    if (keys.includes(k)) return k;
  }
  for (const k of keys) {
    if (/(tgl|tanggal|bayar|waktu|created|dibuat)/i.test(k)) return k;
  }
  return 'tanggal_bayar';
}

export function renderCetakPiutangSuplier({
  containerEl,
  pembelianRows,
  cicilanSuplierRows,
  selectedSuplier = '',
  keyword = '',
  modeMasal = false,
}) {
  const q = keyword.trim().toLowerCase();

  const colNominal = deteksiKolomAngka(
    cicilanSuplierRows,
    ['nominal_bayar', 'nominal', 'jumlah_bayar', 'jumlah', 'bayar'],
    /(nominal|bayar|jumlah)/i
  );
  const colTanggal = deteksiKolomTanggal(cicilanSuplierRows);

  // Petakan cicilan berdasarkan pembelian_id DAN berdasarkan suplier + no_faktur
  const cicilanByBeliId = new Map();
  const cicilanBySupFaktur = new Map();

  for (const c of cicilanSuplierRows || []) {
    const nom = Number(c[colNominal] ?? c.nominal_bayar ?? 0);
    const tgl = formatTanggal(c[colTanggal] ?? c.tanggal_bayar ?? c.dibuat_pada);
    const entry = { tanggal: tgl, nominal: nom };

    const bid = String(c.pembelian_id || c.id_pembelian || c.faktur_id || '').trim();
    if (bid) {
      if (!cicilanByBeliId.has(bid)) cicilanByBeliId.set(bid, []);
      cicilanByBeliId.get(bid).push(entry);
    }

    const nf = String(c.no_faktur || '').trim().toLowerCase();
    const supKey = String(c.daftar_suplier?.nama_suplier || c.nama_suplier || c.suplier_id || '')
      .trim()
      .toLowerCase();
    if (nf) {
      const kSupFaktur = supKey ? `${supKey}::${nf}` : nf;
      if (!cicilanBySupFaktur.has(kSupFaktur)) cicilanBySupFaktur.set(kSupFaktur, []);
      cicilanBySupFaktur.get(kSupFaktur).push(entry);
    }
  }

  // Gabungkan faktur berdasarkan (suplier + no_faktur) agar tidak tercampur antar suplier
  const fakturMap = new Map();
  for (const p of pembelianRows || []) {
    const suplier = String(p.daftar_suplier?.nama_suplier || p.nama_suplier || '-').trim() || '-';
    const suplierId = String(p.suplier_id || '').trim();
    const noFaktur = String(p.no_faktur || '').trim() || `ID-${p.id}`;
    const supKey = suplierId || suplier.toLowerCase();
    const nfKey = noFaktur.toLowerCase();
    const key = `${supKey}::${nfKey}`;

    const tglRaw = String(p.tanggal_beli || '');
    const tglFaktur = formatTanggal(tglRaw);
    const tagihan = Number(p.total_tagihan || 0);
    const dibayar = Number(p.total_dibayar || 0);

    if (!fakturMap.has(key)) {
      fakturMap.set(key, {
        key,
        supKey: suplier.toLowerCase(),
        nfKey,
        ids: [String(p.id)],
        suplier,
        no_faktur: noFaktur,
        tanggal_raw: tglRaw,
        tanggal_faktur: tglFaktur,
        total_tagihan: tagihan,
        total_dibayar: dibayar,
      });
    } else {
      const ex = fakturMap.get(key);
      ex.ids.push(String(p.id));
      ex.total_tagihan += tagihan;
      ex.total_dibayar += dibayar;
      if (tglRaw > ex.tanggal_raw) {
        ex.tanggal_raw = tglRaw;
        ex.tanggal_faktur = tglFaktur;
      }
    }
  }

  const rows = [];
  for (const f of fakturMap.values()) {
    const sisaHutang = Math.max(0, f.total_tagihan - f.total_dibayar);
    if (sisaHutang <= 0) continue;
    if (selectedSuplier && f.suplier !== selectedSuplier) continue;

    const kumpCicilan = [];
    for (const id of f.ids) {
      const listById = cicilanByBeliId.get(id) || [];
      kumpCicilan.push(...listById);
    }
    if (kumpCicilan.length === 0) {
      const listBySupNf =
        cicilanBySupFaktur.get(`${f.supKey}::${f.nfKey}`) ||
        cicilanBySupFaktur.get(f.nfKey) ||
        [];
      kumpCicilan.push(...listBySupNf);
    }

    const dicicilStr =
      kumpCicilan.length > 0
        ? kumpCicilan.map((x) => `${x.tanggal} (${formatRupiah(x.nominal)})`).join(', ')
        : '-';

    if (q) {
      const hay = `${f.suplier} ${f.no_faktur} ${f.tanggal_faktur} ${dicicilStr}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    rows.push({
      suplier: f.suplier,
      no_faktur: f.no_faktur,
      tanggal_raw: f.tanggal_raw,
      tanggal_faktur: f.tanggal_faktur,
      dicicil: dicicilStr,
      total_tagihan: f.total_tagihan,
      total_dibayar: f.total_dibayar,
      sisa_hutang: sisaHutang,
    });
  }

  // Urutkan per Suplier (A-Z), lalu Tanggal Faktur (terbaru dulu), lalu No. Faktur
  rows.sort((a, b) => {
    const cmpSup = a.suplier.localeCompare(b.suplier, 'id', { sensitivity: 'base' });
    if (cmpSup !== 0) return cmpSup;
    const cmpTgl = String(b.tanggal_raw || '').localeCompare(String(a.tanggal_raw || ''));
    if (cmpTgl !== 0) return cmpTgl;
    return a.no_faktur.localeCompare(b.no_faktur, 'id', { sensitivity: 'base' });
  });

  const buatHal = (list, sub) => {
    const totTagihan = list.reduce((a, r) => a + r.total_tagihan, 0);
    const totSisa = list.reduce((a, r) => a + r.sisa_hutang, 0);

    return `
      <div class="kop-dokumen">
        <div>
          <h1>LAPORAN HUTANG / PIUTANG SUPLIER ${sub ? `— ${escapeHtml(sub)}` : ''}</h1>
          <p>UD Berkah Bunda — Rincian Tagihan Per Suplier &amp; Per No. Faktur, Cicilan &amp; Sisa Hutang</p>
        </div>
        <div class="kop-meta">Dicetak: ${new Date().toLocaleDateString('id-ID')}</div>
      </div>

      <div class="summary-strip">
        <div class="strip-box"><small>Jumlah Faktur Berhutang</small><strong>${list.length} faktur</strong></div>
        <div class="strip-box"><small>Total Tagihan</small><strong>${formatRupiah(totTagihan)}</strong></div>
        <div class="strip-box"><small>Total Sisa Hutang</small><strong>${formatRupiah(totSisa)}</strong></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Suplier</th>
              <th>No. Faktur</th>
              <th>Tanggal Faktur</th>
              <th>Dicicil Tanggal &amp; Nominal</th>
              <th>Total Tagihan</th>
              <th>Sisa Hutang</th>
            </tr>
          </thead>
          <tbody>
            ${
              list
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.suplier)}</strong></td>
                  <td>${escapeHtml(r.no_faktur)}</td>
                  <td>${escapeHtml(r.tanggal_faktur)}</td>
                  <td><strong>${escapeHtml(r.dicicil)}</strong></td>
                  <td>${formatRupiah(r.total_tagihan)}</td>
                  <td><strong>${formatRupiah(r.sisa_hutang)}</strong></td>
                </tr>
              `
                )
                .join('') || `<tr><td colspan="6">Tidak ada sisa hutang suplier aktif.</td></tr>`
            }
            <tr class="row-total">
              <td colspan="4">Total Sisa Hutang</td>
              <td>${formatRupiah(totTagihan)}</td>
              <td>${formatRupiah(totSisa)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  };

  if (modeMasal && rows.length > 0) {
    const bySup = new Map();
    for (const r of rows) {
      if (!bySup.has(r.suplier)) bySup.set(r.suplier, []);
      bySup.get(r.suplier).push(r);
    }
    renderLembaranCetak(
      containerEl,
      Array.from(bySup.entries()).map(([sup, list]) => buatHal(list, sup))
    );
    return;
  }

  renderLembaranCetak(containerEl, [buatHal(rows, selectedSuplier)]);
}
