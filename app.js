/* ═══════════════════════════════════════════════
   MerdekaBelajar AI — Application Logic
   Generator Perangkat Pembelajaran Kurikulum Merdeka
   ═══════════════════════════════════════════════ */

'use strict';

// ──────────────────────────────────────────
// 1. STATE
// ──────────────────────────────────────────
const state = {
  apiKey: '',
  apiProvider: 'openai',
  isConnected: false,
  isGenerating: false,
  generatedDocs: {},   // { prota, prosem, atp, modul, lkpd, penilaian }
  currentDoc: 'prota',
  identitas: {},
  cp: {}
};

const DOC_META = {
  prota:     { label: 'Program Tahunan (PROTA)',     emoji: '📅' },
  prosem:    { label: 'Program Semester (PROSEM)',    emoji: '📆' },
  atp:       { label: 'Alur Tujuan Pembelajaran (ATP / Silabus)', emoji: '🗺️' },
  modul:     { label: 'Modul Ajar',                  emoji: '📖' },
  lkpd:      { label: 'Lembar Kerja Peserta Didik (LKPD)', emoji: '📝' },
  penilaian: { label: 'Penilaian Formatif Harian',   emoji: '📊' }
};

// ──────────────────────────────────────────
// 2. HELPERS
// ──────────────────────────────────────────
function $(id) { return document.getElementById(id); }

function showToast(msg, type = 'info', duration = 3500) {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(16px)'; t.style.transition = '0.3s'; setTimeout(() => t.remove(), 320); }, duration);
}

function encodeKey(k) { return btoa(unescape(encodeURIComponent(k))); }
function decodeKey(k) { try { return decodeURIComponent(escape(atob(k))); } catch { return ''; } }

function saveConfig() {
  localStorage.setItem('mb_provider', state.apiProvider);
  localStorage.setItem('mb_key', encodeKey(state.apiKey));
}

function loadConfig() {
  state.apiProvider = localStorage.getItem('mb_provider') || 'openai';
  const raw = localStorage.getItem('mb_key') || '';
  state.apiKey = raw ? decodeKey(raw) : '';
  if ($('selProvider')) $('selProvider').value = state.apiProvider;
  if ($('inpApiKey') && state.apiKey) $('inpApiKey').value = state.apiKey;
  updateApiStatus();
}

function updateApiStatus() {
  const dot = $('apiDot');
  const lbl = $('apiLabel');
  if (state.apiKey) {
    dot.className = 'api-dot connected';
    const providerNames = { openai: 'OpenAI GPT-4o', 'openai-mini': 'GPT-4o Mini', 'gemini-pro': 'Gemini 1.5 Pro', 'gemini-flash': 'Gemini 1.5 Flash', claude: 'Claude 3.5' };
    lbl.textContent = '✓ ' + (providerNames[state.apiProvider] || 'API Terhubung');
    state.isConnected = true;
  } else {
    dot.className = 'api-dot';
    lbl.textContent = 'API Belum Dikonfigurasi';
    state.isConnected = false;
  }
}

function getFaseFromKelas(k) {
  const n = parseInt(k);
  if (n <= 2) return 'Fase A (Kelas 1–2)';
  if (n <= 4) return 'Fase B (Kelas 3–4)';
  if (n <= 6) return 'Fase C (Kelas 5–6)';
  return '';
}

function getFaseShort(k) {
  const n = parseInt(k);
  if (n <= 2) return 'Fase A';
  if (n <= 4) return 'Fase B';
  if (n <= 6) return 'Fase C';
  return '';
}

function collectIdentitas() {
  const kelas = $('selKelas').value;
  const semEl = document.querySelector('input[name="semester"]:checked');
  return {
    namaSekolah:   $('namaSekolah').value.trim(),
    kelas:         kelas ? `Kelas ${kelas}` : '',
    kelasNum:      kelas,
    fase:          getFaseShort(kelas),
    faseLabel:     $('inpFase').value,
    mapel:         $('selMapel').value,
    semester:      semEl ? semEl.value : '',
    tahunAjaran:   $('tahunAjaran').value.trim(),
    penyusun:      $('penyusun').value.trim(),
    nip:           $('nip').value.trim() || '–'
  };
}

function collectCP() {
  return {
    teks:       $('cpText').value.trim(),
    totalJP:    $('totalJP').value,
    pertemuan:  $('jmlPertemuan').value
  };
}

function validateForm() {
  const id = collectIdentitas();
  const cp = collectCP();
  const errors = [];
  if (!id.namaSekolah)   errors.push('Nama Sekolah wajib diisi');
  if (!id.kelasNum)      errors.push('Kelas wajib dipilih');
  if (!id.mapel)         errors.push('Mata Pelajaran wajib dipilih');
  if (!id.semester)      errors.push('Semester wajib dipilih');
  if (!id.tahunAjaran)   errors.push('Tahun Ajaran wajib diisi');
  if (!id.penyusun)      errors.push('Nama Penyusun wajib diisi');
  if (!cp.teks || cp.teks.length < 30) errors.push('Capaian Pembelajaran terlalu singkat (min. 30 karakter)');
  if (!cp.totalJP)       errors.push('Total Jam Pelajaran wajib diisi');
  if (!cp.pertemuan)     errors.push('Jumlah Pertemuan wajib diisi');
  return errors;
}

// ──────────────────────────────────────────
// 3. API CALLS
// ──────────────────────────────────────────
async function callAI(systemPrompt, userPrompt) {
  const p = state.apiProvider;

  if (p === 'openai' || p === 'openai-mini') {
    const model = p === 'openai-mini' ? 'gpt-4o-mini' : 'gpt-4o';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${state.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
        temperature: 0.7,
        max_tokens: 4000
      })
    });
    if (!res.ok) { const err = await res.json(); throw new Error(err.error?.message || `HTTP ${res.status}`); }
    const data = await res.json();
    return data.choices[0].message.content;
  }

  if (p === 'gemini-pro' || p === 'gemini-flash') {
    const model = p === 'gemini-flash' ? 'gemini-1.5-flash' : 'gemini-1.5-pro';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${state.apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: systemPrompt + '\n\n' + userPrompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 4000 }
      })
    });
    if (!res.ok) { const err = await res.json(); throw new Error(err.error?.message || `HTTP ${res.status}`); }
    const data = await res.json();
    return data.candidates[0].content.parts[0].text;
  }

  if (p === 'claude') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': state.apiKey,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-allow-browser': 'true'
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 4000,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }]
      })
    });
    if (!res.ok) { const err = await res.json(); throw new Error(err.error?.message || `HTTP ${res.status}`); }
    const data = await res.json();
    return data.content[0].text;
  }

  throw new Error('Provider tidak dikenal.');
}

async function testConnection() {
  const tr = $('testResult');
  tr.className = 'loading'; tr.textContent = '⏳ Menghubungi server AI…';
  try {
    await callAI('Anda adalah asisten.', 'Jawab dengan tepat: "Koneksi berhasil!" (hanya kalimat itu)');
    tr.className = 'success'; tr.textContent = '✅ Koneksi berhasil! API Key valid dan siap digunakan.';
    return true;
  } catch (e) {
    tr.className = 'error'; tr.textContent = `❌ Gagal: ${e.message}`;
    return false;
  }
}

// ──────────────────────────────────────────
// 4. SYSTEM PROMPT
// ──────────────────────────────────────────
function getSystemPrompt() {
  return `Anda adalah pakar pendidikan dasar Indonesia yang berpengalaman dalam Kurikulum Merdeka dan pendekatan Pembelajaran Mendalam (Deep Learning). Anda memiliki keahlian mendalam dalam:
- Struktur Kurikulum Merdeka (Permendikbudristek No. 12/2024)
- Pendekatan pembelajaran mendalam: Mindful, Meaningful, Joyful Learning
- Profil Pelajar Pancasila (6 dimensi)
- Asesmen formatif dan sumatif berbasis kompetensi
- Taksonomi Bloom revisi (C1–C6)
- HOTS (Higher Order Thinking Skills)
- Penulisan Tujuan Pembelajaran yang SMART

ATURAN OUTPUT:
1. Gunakan Bahasa Indonesia yang baku, profesional, dan mudah dipahami guru SD
2. Format output dalam Markdown yang rapi dengan tabel, judul bertingkat (##, ###), dan daftar
3. Pastikan konten LENGKAP, DETAIL, dan SIAP PAKAI — jangan ringkas atau potong
4. Selalu cantumkan identitas pada setiap dokumen
5. Integrasikan prinsip Deep Learning (Mindful-Meaningful-Joyful) dalam setiap dokumen
6. Cantumkan Profil Pelajar Pancasila yang relevan
7. Gunakan HOTS untuk soal dan kegiatan pembelajaran`;
}

// ──────────────────────────────────────────
// 5. DOCUMENT GENERATORS
// ──────────────────────────────────────────
function buildHeader(id) {
  return `**Nama Sekolah :** ${id.namaSekolah}
**Mata Pelajaran :** ${id.mapel}
**Kelas / Fase :** ${id.kelas} / ${id.fase}
**Semester :** ${id.semester}
**Tahun Ajaran :** ${id.tahunAjaran}
**Penyusun :** ${id.penyusun}
**NIP :** ${id.nip}`;
}

async function genProta(id, cp) {
  const prompt = `Buatkan PROGRAM TAHUNAN (PROTA) yang lengkap dan profesional dengan data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

Total Jam Pelajaran per Semester: ${cp.totalJP} JP
Jumlah Pertemuan per Semester: ${cp.pertemuan} pertemuan

STRUKTUR PROTA YANG HARUS DIBUAT:

# PROGRAM TAHUNAN
## [Identitas Lengkap dalam tabel]

## A. DISTRIBUSI CAPAIAN PEMBELAJARAN
[Uraikan seluruh Capaian Pembelajaran yang ada, petakan ke Semester 1 dan Semester 2]

## B. PEMETAAN MATERI PER BULAN
[Tabel dengan kolom: No | Bulan | Tema/Topik | Materi Pokok | Alokasi JP | Ket]
[Buat untuk kedua semester — Juli s/d Desember (Sem 1), Januari s/d Juni (Sem 2)]

## C. REKAPITULASI ALOKASI WAKTU
[Tabel: Semester | Total Minggu Efektif | Total JP | Keterangan]

## D. CATATAN PEMBELAJARAN MENDALAM (DEEP LEARNING)
[Jelaskan bagaimana prinsip Mindful-Meaningful-Joyful diterapkan dalam keseluruhan program]

## E. PROFIL PELAJAR PANCASILA
[Sebutkan dimensi yang dikembangkan dalam mapel ini]

---
*Mengetahui,*
*Kepala Sekolah*                    *Guru ${id.mapel}*

*...................................*  *...................................*
*NIP. ..........................*    *NIP. ${id.nip}*

Buat dokumen yang LENGKAP dan DETAIL. Isi semua bagian dengan konten nyata sesuai CP yang diberikan.`;

  return await callAI(getSystemPrompt(), prompt);
}

async function genProsem(id, cp) {
  const prompt = `Buatkan PROGRAM SEMESTER (PROSEM) yang lengkap untuk Semester ${id.semester} dengan data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

Total JP Semester ${id.semester}: ${cp.totalJP} JP
Jumlah Pertemuan: ${cp.pertemuan} pertemuan

STRUKTUR PROSEM YANG HARUS DIBUAT:

# PROGRAM SEMESTER ${id.semester}

## [Identitas dalam tabel]

## A. KALENDER AKADEMIK SEMESTER ${id.semester}
[Tabel distribusi minggu efektif per bulan: Bulan | Jumlah Minggu | Minggu Efektif | Keterangan]
${id.semester === '1' ? '[Bulan: Juli, Agustus, September, Oktober, November, Desember]' : '[Bulan: Januari, Februari, Maret, April, Mei, Juni]'}

## B. DISTRIBUSI TUJUAN PEMBELAJARAN
[Tabel: No | Tujuan Pembelajaran | Materi Pokok | Alokasi JP | Bulan/Minggu ke- | Ket]
[Buat minimal 8-12 Tujuan Pembelajaran yang rinci dan terukur dari CP yang diberikan]

## C. JADWAL MINGGUAN EFEKTIF
[Tabel per minggu: Minggu ke- | Bulan | Tujuan Pembelajaran | Indikator | JP | Media/Sumber]

## D. REKAPITULASI
[Total JP: Pembelajaran | UTS/PTS | UAS/PAS | Cadangan | Total]

## E. CATATAN PENDEKATAN DEEP LEARNING
[Strategi pembelajaran per topik: Mindful, Meaningful, Joyful]

---
*Mengetahui,*
*Kepala Sekolah*                    *Guru ${id.mapel}*

*...................................*  *...................................*

Buat PROSEM yang LENGKAP dengan semua tabel terisi data nyata sesuai CP dan ${id.mapel} ${id.kelas}.`;

  return await callAI(getSystemPrompt(), prompt);
}

async function genAtp(id, cp) {
  const prompt = `Buatkan ALUR TUJUAN PEMBELAJARAN (ATP) / SILABUS yang lengkap dengan data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

Total JP: ${cp.totalJP} JP | Pertemuan: ${cp.pertemuan}

STRUKTUR ATP YANG HARUS DIBUAT:

# ALUR TUJUAN PEMBELAJARAN (ATP) / SILABUS

## [Identitas dalam tabel]

## A. RASIONAL
[Jelaskan alur dan logika urutan tujuan pembelajaran yang dipilih, kaitannya dengan Deep Learning]

## B. CAPAIAN PEMBELAJARAN
[Tulis lengkap CP yang menjadi dasar]

## C. TABEL ALUR TUJUAN PEMBELAJARAN
[Buat tabel LENGKAP dan DETAIL dengan kolom:]
| No | Elemen CP | Tujuan Pembelajaran (TP) | Indikator Ketercapaian TP (IKTP) | Materi Pokok | Profil Pelajar Pancasila | Deep Learning | JP | Sumber/Media |

[Buat minimal 8-12 TP yang berurutan secara logis dari sederhana ke kompleks]
[Setiap TP harus SMART: Spesifik, Measurable, Achievable, Relevant, Time-bound]
[Kolom Deep Learning: tulis aspek Mindful/Meaningful/Joyful yang dominan]

## D. PETA KOMPETENSI
[Jelaskan alur perkembangan kompetensi dari TP pertama hingga akhir]

## E. ASESMEN YANG DIRENCANAKAN
[Tabel: TP ke- | Teknik Asesmen | Instrumen | Waktu]

---
*Mengetahui,*  *Kepala Sekolah*  *Guru ${id.mapel}*

Buat ATP yang LENGKAP dengan tabel terisi penuh. Setiap TP harus memiliki IKTP yang operasional dan terukur.`;

  return await callAI(getSystemPrompt(), prompt);
}

async function genModul(id, cp) {
  const prompt = `Buatkan MODUL AJAR yang lengkap dan komprehensif dengan pendekatan Pembelajaran Mendalam (Deep Learning) untuk data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

Total JP: ${cp.totalJP} JP | Pertemuan: ${cp.pertemuan} (ambil 2-3 pertemuan pertama sebagai contoh detail)

STRUKTUR MODUL AJAR YANG HARUS DIBUAT (format lengkap Kurikulum Merdeka):

# MODUL AJAR
## ${id.mapel.toUpperCase()} — ${id.kelas.toUpperCase()} (${id.fase})

---
## I. INFORMASI UMUM

| Komponen | Keterangan |
[tabel identitas lengkap]

**A. Kompetensi Awal**
[Pengetahuan/keterampilan yang sudah dimiliki siswa sebelum belajar topik ini]

**B. Profil Pelajar Pancasila**
[Sebutkan 2-3 dimensi yang paling relevan dengan alasan]

**C. Sarana dan Prasarana**
[Daftar media, alat, bahan yang dibutuhkan]

**D. Target Peserta Didik**
[Deskripsi target: siswa reguler, siswa dengan hambatan belajar, siswa cerdas berbakat]

**E. Model Pembelajaran:** [Pilih dan jelaskan: PBL, PjBL, Discovery Learning, dll.]

---
## II. KOMPONEN INTI

**A. Tujuan Pembelajaran**
[Tulis 3-5 TP yang terukur dan operasional]

**B. Indikator Ketercapaian Tujuan Pembelajaran (IKTP)**
[Tulis IKTP detail untuk setiap TP — gunakan kata kerja operasional Bloom C1-C6]

**C. Pemahaman Bermakna**
[Pernyataan konsep besar yang akan dipahami siswa setelah mempelajari topik ini]

**D. Pertanyaan Pemantik (Essential Questions)**
[3-5 pertanyaan terbuka yang memancing rasa ingin tahu dan berpikir kritis]

---
## III. KEGIATAN PEMBELAJARAN

### PERTEMUAN 1 (... JP)
#### Tujuan Pertemuan
[TP yang dicapai pada pertemuan ini]

#### A. Pendahuluan (±15 menit)
[Langkah-langkah: apersepsi, motivasi, pertanyaan pemantik, penyampaian tujuan, ice breaking]

#### B. Kegiatan Inti (±... menit) — Pendekatan DEEP LEARNING
**🧠 Mindful Learning (Pembelajaran Penuh Kesadaran)**
[Aktivitas yang membantu siswa fokus dan sadar tujuan belajar]

**💡 Meaningful Learning (Pembelajaran Bermakna)**
[Koneksi materi dengan kehidupan nyata siswa — kontekstual]

**😊 Joyful Learning (Pembelajaran Menyenangkan)**
[Aktivitas yang membuat belajar menyenangkan: game, eksplorasi, kreasi]

**Diferensiasi:**
- Konten: [untuk siswa yang membutuhkan pengayaan vs remedial]
- Proses: [variasi cara kerja]
- Produk: [variasi bentuk hasil]

#### C. Penutup (±15 menit)
[Refleksi, kesimpulan, jurnal belajar, tindak lanjut, informasi pertemuan berikutnya]

### PERTEMUAN 2 (... JP)
[Ulangi struktur yang sama untuk pertemuan 2]

---
## IV. ASESMEN

**A. Asesmen Diagnostik**
[Pertanyaan/aktivitas untuk mengetahui kemampuan awal]

**B. Asesmen Formatif**
[Teknik dan instrumen selama proses pembelajaran]

**C. Asesmen Sumatif**
[Teknik dan instrumen di akhir pembelajaran]

**D. Rubrik Penilaian**
[Tabel rubrik dengan kriteria dan skor]

---
## V. PENGAYAAN DAN REMEDIAL

**Pengayaan:**
[Kegiatan untuk siswa yang telah mencapai TP]

**Remedial:**
[Kegiatan untuk siswa yang belum mencapai TP]

---
## VI. LAMPIRAN
- Bahan Bacaan Guru dan Siswa
- Glosarium penting
- Daftar Pustaka

Buat MODUL AJAR yang SANGAT LENGKAP, PROFESIONAL, dan bisa langsung digunakan guru.`;

  return await callAI(getSystemPrompt(), prompt);
}

async function genLkpd(id, cp) {
  const prompt = `Buatkan LEMBAR KERJA PESERTA DIDIK (LKPD) yang menarik, interaktif, dan berbasis HOTS untuk data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

LKPD ini untuk SATU PERTEMUAN pembelajaran mendalam (Deep Learning)

STRUKTUR LKPD YANG HARUS DIBUAT:

# LEMBAR KERJA PESERTA DIDIK (LKPD)
## ${id.mapel} — ${id.kelas} / ${id.fase}

---
### HEADER SISWA
| Nama | : _________________________________ |
| Kelas | : _________ No. Absen : _________ |
| Tanggal | : _________________________________ |
| Mata Pelajaran | : ${id.mapel} |

---
## 🎯 Tujuan Pembelajaran
[Tulis 2-3 TP yang dicapai dalam LKPD ini]

## 📋 Petunjuk Umum
[Petunjuk pengerjaan yang jelas dan ramah anak]

---
## 🌟 Mari Kita Mulai! (Apersepsi)
[Skenario kontekstual / cerita pembuka yang menarik dan relevan dengan kehidupan siswa SD]
[Pertanyaan pemantik 2-3 buah]

---
## 📝 KEGIATAN 1 — Ayo Mengamati! (C1-C2)
[Aktivitas mengamati: gambar, teks, fenomena]
[Pertanyaan-pertanyaan berbasis observasi]
[Tempat menjawab yang cukup luas]

## 🔍 KEGIATAN 2 — Ayo Mencari Tahu! (C2-C3)
[Aktivitas eksplorasi/percobaan sederhana atau studi kasus]
[Langkah-langkah yang jelas]
[Tabel untuk mencatat hasil]

## 💬 KEGIATAN 3 — Ayo Berdiskusi! (C3-C4)
[Pertanyaan diskusi kelompok]
[Tugas kolaboratif]
[Tempat menulis kesimpulan diskusi]

## 🧠 KEGIATAN 4 — Ayo Berpikir Kritis! (C4-C5) — HOTS
[Soal analisis — kasus/situasi yang membutuhkan analisis mendalam]
[Soal evaluasi — siswa diminta menilai/membandingkan]
[Pertanyaan terbuka yang memancing berpikir tingkat tinggi]

## 🎨 KEGIATAN 5 — Ayo Berkreasi! (C6) — HOTS
[Tugas kreatif: membuat produk, diagram, karya, atau solusi orisinal]
[Petunjuk kreasi yang menarik]

---
## 🪞 Refleksi Diri
[Jurnal belajar siswa — pertanyaan refleksi]
1. Hal baru yang aku pelajari hari ini: _______________
2. Hal yang masih membingungkan aku: _______________
3. Aku akan menerapkan pelajaran ini dengan: _______________

## ⭐ Catatan Guru
| Nilai | Paraf | Komentar |
|_______|_______|_________|

---
Buat LKPD yang MENARIK, RAMAH ANAK, menggunakan bahasa yang sesuai usia SD, dan HOTS yang bertingkat dari mudah ke sulit. Gunakan ikon dan format yang membuat siswa antusias mengerjakan.`;

  return await callAI(getSystemPrompt(), prompt);
}

async function genPenilaian(id, cp) {
  const prompt = `Buatkan instrumen PENILAIAN FORMATIF HARIAN yang lengkap untuk data berikut:

${buildHeader(id)}

CAPAIAN PEMBELAJARAN:
${cp.teks}

STRUKTUR PENILAIAN FORMATIF YANG HARUS DIBUAT:

# PENILAIAN FORMATIF HARIAN
## ${id.mapel} — ${id.kelas} (${id.fase})

---
## A. KISI-KISI SOAL

[Tabel kisi-kisi lengkap:]
| No | Tujuan Pembelajaran | Materi | Indikator Soal | Level Kognitif | Bentuk Soal | No. Soal |

---
## B. INSTRUMEN SOAL

### 📝 BAGIAN I — PILIHAN GANDA (5 soal)
*Pilih jawaban yang paling tepat!*

[Buat 5 soal pilihan ganda dengan 4 opsi (A, B, C, D)]
[Level: campuran C1-C4, pastikan ada minimal 2 soal HOTS (C3-C4)]
[Setiap soal harus berkaitan langsung dengan CP yang diberikan]
[Konteks soal: situasi nyata kehidupan siswa SD]

1. [Soal 1 — lengkap dengan 4 opsi]
2. [Soal 2]
...
5. [Soal 5]

### ✍️ BAGIAN II — ISIAN SINGKAT (3 soal)
*Lengkapi kalimat berikut dengan jawaban yang tepat!*

[Buat 3 soal isian singkat — level C2-C4]
6. _______________________________________________
7. _______________________________________________
8. _______________________________________________

### 📖 BAGIAN III — URAIAN / ESSAY (2 soal HOTS)
*Jawablah pertanyaan berikut dengan lengkap!*

[Buat 2 soal uraian HOTS — level C5-C6]
[Gunakan konteks nyata dan situasi kehidupan sehari-hari]
9. [Soal uraian — evaluasi/analisis]
10. [Soal uraian — kreasi/sintesis]

---
## C. KUNCI JAWABAN DAN PEDOMAN PENSKORAN

### Pilihan Ganda
| No | Kunci | Pembahasan Singkat |

### Isian Singkat
| No | Kunci | Skor |

### Uraian
| No | Kriteria Jawaban | Skor Maksimal |
[Rubrik penilaian detail untuk soal uraian]

### Konversi Nilai
| Skor | Nilai | Predikat |
[PG: 5 soal × 2 = 10 poin | Isian: 3 × 5 = 15 poin | Uraian: 2 × 15 = 30 poin | Total: 55 poin → konversi ke 100]

---
## D. INSTRUMEN PENILAIAN NON-KOGNITIF

### 1. Lembar Observasi Profil Pelajar Pancasila
[Tabel: Nama Siswa | Dimensi PPP | Indikator | Skor 1-4 | Catatan]
[Pilih 2 dimensi yang paling relevan]

### 2. Lembar Observasi Keterampilan
[Tabel observasi keterampilan proses yang diamati]

### 3. Jurnal Guru
[Format catatan harian guru untuk memantau perkembangan siswa]

---
Buat instrumen penilaian yang VALID, RELIABEL, dan SESUAI tingkat perkembangan siswa SD. Soal harus JELAS, TIDAK AMBIGU, dan berdasarkan CP yang diberikan.`;

  return await callAI(getSystemPrompt(), prompt);
}

// ──────────────────────────────────────────
// 6. GENERATION ORCHESTRATOR
// ──────────────────────────────────────────
const DOCS_ORDER = ['prota', 'prosem', 'atp', 'modul', 'lkpd', 'penilaian'];

async function generateAll() {
  if (state.isGenerating) return;
  if (!state.apiKey) { showToast('⚠️ Silakan konfigurasi API Key terlebih dahulu!', 'error'); $('btnOpenApi').click(); return; }

  const errors = validateForm();
  if (errors.length) { showToast('⚠️ ' + errors[0], 'error', 4000); return; }

  state.isGenerating = true;
  state.identitas = collectIdentitas();
  state.cp = collectCP();
  state.generatedDocs = {};

  // Show progress, hide results
  $('progressCard').style.display = 'block';
  $('resultsWrap').style.display = 'none';
  $('btnGenerate').disabled = true;
  $('progressCard').scrollIntoView({ behavior: 'smooth', block: 'center' });

  const generators = {
    prota:     () => genProta(state.identitas, state.cp),
    prosem:    () => genProsem(state.identitas, state.cp),
    atp:       () => genAtp(state.identitas, state.cp),
    modul:     () => genModul(state.identitas, state.cp),
    lkpd:      () => genLkpd(state.identitas, state.cp),
    penilaian: () => genPenilaian(state.identitas, state.cp)
  };

  const total = DOCS_ORDER.length;

  for (let i = 0; i < DOCS_ORDER.length; i++) {
    const key = DOCS_ORDER[i];
    const meta = DOC_META[key];
    const pct = Math.round((i / total) * 100);

    // Update UI
    setProgress(pct, `${meta.emoji} Membuat ${meta.label}…`, `Dokumen ${i + 1} dari ${total}`, key, 'active');

    try {
      const result = await generators[key]();
      state.generatedDocs[key] = result;
      setStepDone(key);
    } catch (err) {
      state.generatedDocs[key] = `## ❌ Gagal Membuat ${meta.label}\n\n**Error:** ${err.message}\n\nSilakan klik tombol **🔄 Ulangi Generate** untuk mencoba kembali.`;
      setStepDone(key, true);
      showToast(`⚠️ ${meta.label} gagal: ${err.message}`, 'error', 5000);
    }
  }

  // Done
  setProgress(100, '✅ Semua Dokumen Selesai!', 'Perangkat pembelajaran siap diunduh', null, null);

  state.isGenerating = false;
  $('btnGenerate').disabled = false;

  // Show results
  setTimeout(() => {
    $('progressCard').style.display = 'none';
    $('resultsWrap').style.display = 'block';
    renderDoc('prota');
    $('resultsWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    showToast('🎉 6 dokumen berhasil dibuat!', 'success', 4000);
  }, 800);
}

function setProgress(pct, title, sub, activeKey, state_) {
  $('progBar').style.width = pct + '%';
  $('progTitle').textContent = title;
  $('progSub').textContent = sub;

  if (activeKey) {
    document.querySelectorAll('.pstep').forEach(el => {
      if (el.dataset.key === activeKey && state_ === 'active') {
        el.classList.add('active');
      }
    });
  }
}

function setStepDone(key, isErr = false) {
  const el = document.querySelector(`.pstep[data-key="${key}"]`);
  if (el) { el.classList.remove('active'); el.classList.add('done'); if (isErr) el.style.color = '#f87171'; }
}

// ──────────────────────────────────────────
// 7. DOCUMENT RENDERING
// ──────────────────────────────────────────
function renderDoc(key) {
  state.currentDoc = key;
  const meta = DOC_META[key];
  const raw = state.generatedDocs[key];

  // Update tab active state
  document.querySelectorAll('.dtab').forEach(t => t.classList.toggle('active', t.dataset.doc === key));
  $('viewerDocName').textContent = `${meta.emoji} ${meta.label}`;

  if (!raw) {
    $('viewerBody').innerHTML = '<p style="color:var(--text-faint);text-align:center;padding:60px">Dokumen belum dibuat.</p>';
    return;
  }

  // Render markdown
  if (typeof marked !== 'undefined') {
    marked.setOptions({ breaks: true, gfm: true });
    $('viewerBody').innerHTML = marked.parse(raw);
  } else {
    $('viewerBody').innerHTML = `<pre style="white-space:pre-wrap;font-size:0.85rem">${raw.replace(/</g,'&lt;')}</pre>`;
  }
}

// ──────────────────────────────────────────
// 8. EXPORT FUNCTIONS
// ──────────────────────────────────────────
function markdownToWordHtml(md) {
  // Convert markdown to basic HTML for Word
  let html = '';
  if (typeof marked !== 'undefined') {
    html = marked.parse(md);
  } else {
    html = md.replace(/</g,'&lt;');
  }
  return html;
}

function downloadAsWord(filename, mdContent) {
  const html = markdownToWordHtml(mdContent);
  const wordHtml = `<!DOCTYPE html>
<html xmlns:o='urn:schemas-microsoft-com:office:office'
      xmlns:w='urn:schemas-microsoft-com:office:word'
      xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset='UTF-8'>
  <title>${filename}</title>
  <!--[if gte mso 9]>
  <xml><w:WordDocument><w:View>Print</w:View><w:Zoom>90</w:Zoom></w:WordDocument></xml>
  <![endif]-->
  <style>
    @page {
      size: A4 portrait;
      margin: 2.5cm 2.5cm 2.5cm 3cm;
      mso-page-orientation: portrait;
    }
    body {
      font-family: 'Times New Roman', serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #000;
    }
    h1 {
      font-size: 16pt; font-weight: bold;
      text-align: center; margin: 12pt 0 6pt;
      border-bottom: 2pt solid #000;
      padding-bottom: 6pt;
    }
    h2 { font-size: 13pt; font-weight: bold; margin: 12pt 0 6pt; }
    h3 { font-size: 12pt; font-weight: bold; margin: 10pt 0 4pt; }
    h4 { font-size: 12pt; font-weight: bold; font-style: italic; margin: 8pt 0 4pt; }
    p { margin: 6pt 0; text-align: justify; }
    table {
      width: 100%; border-collapse: collapse;
      margin: 8pt 0; font-size: 10pt;
    }
    th {
      background: #dce6f1; font-weight: bold;
      border: 1pt solid #4472c4;
      padding: 4pt 6pt; text-align: center;
    }
    td {
      border: 1pt solid #bfbfbf;
      padding: 4pt 6pt; vertical-align: top;
    }
    tr:nth-child(even) td { background: #f9f9f9; }
    ul, ol { margin: 4pt 0 4pt 20pt; }
    li { margin-bottom: 2pt; }
    strong { font-weight: bold; }
    em { font-style: italic; }
    blockquote {
      border-left: 4pt solid #4472c4;
      margin: 8pt 0 8pt 16pt; padding-left: 8pt;
      color: #44546a; font-style: italic;
    }
    hr { border-top: 1pt solid #bfbfbf; margin: 12pt 0; }
    code { font-family: 'Courier New', monospace; font-size: 10pt; background: #f2f2f2; padding: 1pt 3pt; }
  </style>
</head>
<body>${html}</body>
</html>`;

  const blob = new Blob([wordHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename + '.doc';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCurrentDoc() {
  const key = state.currentDoc;
  const doc = state.generatedDocs[key];
  if (!doc) { showToast('Dokumen belum tersedia', 'error'); return; }
  const meta = DOC_META[key];
  const id = state.identitas;
  const fname = `${meta.label} - ${id.mapel} ${id.kelas} ${id.fase} Sem${id.semester} - ${id.namaSekolah}`;
  downloadAsWord(fname, doc);
  showToast(`⬇️ Mengunduh ${meta.label}…`, 'info');
}

function downloadAll() {
  const keys = Object.keys(state.generatedDocs);
  if (keys.length === 0) { showToast('Tidak ada dokumen untuk diunduh', 'error'); return; }
  showToast(`⬇️ Mengunduh ${keys.length} dokumen…`, 'info', 3000);
  keys.forEach((key, i) => {
    setTimeout(() => {
      const doc = state.generatedDocs[key];
      if (!doc) return;
      const meta = DOC_META[key];
      const id = state.identitas;
      const fname = `${i+1}_${meta.label} - ${id.mapel} ${id.kelas}`;
      downloadAsWord(fname, doc);
    }, i * 800);
  });
}

// ──────────────────────────────────────────
// 9. UI SETUP
// ──────────────────────────────────────────
function setupModal() {
  $('btnOpenApi').addEventListener('click', () => {
    $('modalBackdrop').classList.add('open');
  });
  $('btnCloseModal').addEventListener('click', () => {
    $('modalBackdrop').classList.remove('open');
  });
  $('modalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('modalBackdrop')) $('modalBackdrop').classList.remove('open');
  });

  // Guide tabs
  document.querySelectorAll('.gtab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.gtab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.guide-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      $(`guide-${btn.dataset.for}`).classList.add('active');
    });
  });

  // Eye toggle
  $('btnEye').addEventListener('click', () => {
    const inp = $('inpApiKey');
    const isPass = inp.type === 'password';
    inp.type = isPass ? 'text' : 'password';
    $('btnEye').textContent = isPass ? '🙈' : '👁️';
  });

  // Save API
  $('btnSaveApi').addEventListener('click', () => {
    const key = $('inpApiKey').value.trim();
    const prov = $('selProvider').value;
    if (!key) { showToast('API Key tidak boleh kosong', 'error'); return; }
    state.apiKey = key;
    state.apiProvider = prov;
    saveConfig();
    updateApiStatus();
    $('modalBackdrop').classList.remove('open');
    showToast('✅ API Key berhasil disimpan!', 'success');
  });

  // Test API
  $('btnTest').addEventListener('click', async () => {
    const key = $('inpApiKey').value.trim();
    const prov = $('selProvider').value;
    if (!key) { showToast('Masukkan API Key terlebih dahulu', 'error'); return; }
    state.apiKey = key;
    state.apiProvider = prov;
    $('btnTest').disabled = true;
    $('btnTest').textContent = '⏳ Testing…';
    await testConnection();
    $('btnTest').disabled = false;
    $('btnTest').textContent = '🔌 Test Koneksi';
  });

  // Provider change — sync guide tab
  $('selProvider').addEventListener('change', () => {
    const v = $('selProvider').value;
    let guide = 'openai';
    if (v.startsWith('gemini')) guide = 'gemini';
    if (v === 'claude') guide = 'claude';
    document.querySelector(`.gtab[data-for="${guide}"]`).click();
  });
}

function setupForm() {
  // Kelas → Fase auto-fill
  $('selKelas').addEventListener('change', () => {
    const k = $('selKelas').value;
    $('inpFase').value = k ? getFaseFromKelas(k) : '';
  });

  // CP char count
  $('cpText').addEventListener('input', () => {
    const len = $('cpText').value.length;
    $('cpCount').textContent = len;
    $('cpCount').style.color = len > 4800 ? '#f87171' : 'var(--text-faint)';
  });

  // Tahun ajaran auto-suggest
  const now = new Date();
  const y = now.getFullYear();
  $('tahunAjaran').placeholder = `${y}/${y+1}`;
}

function setupDocTabs() {
  document.querySelectorAll('.dtab').forEach(btn => {
    btn.addEventListener('click', () => renderDoc(btn.dataset.doc));
  });

  $('btnDlDoc').addEventListener('click', downloadCurrentDoc);
  $('btnDlAll').addEventListener('click', downloadAll);

  $('btnRegen').addEventListener('click', async () => {
    const key = state.currentDoc;
    if (!key || state.isGenerating) return;
    state.isGenerating = true;
    $('btnRegen').disabled = true;
    $('btnRegen').textContent = '⏳ Mengulang…';
    $('viewerBody').innerHTML = '<div style="text-align:center;padding:60px;"><div class="skeleton" style="width:80%;margin:8px auto;"></div><div class="skeleton" style="width:60%;margin:8px auto;"></div><div class="skeleton" style="width:70%;margin:8px auto;"></div></div>';

    const generators = {
      prota:     () => genProta(state.identitas, state.cp),
      prosem:    () => genProsem(state.identitas, state.cp),
      atp:       () => genAtp(state.identitas, state.cp),
      modul:     () => genModul(state.identitas, state.cp),
      lkpd:      () => genLkpd(state.identitas, state.cp),
      penilaian: () => genPenilaian(state.identitas, state.cp)
    };

    try {
      const result = await generators[key]();
      state.generatedDocs[key] = result;
      renderDoc(key);
      showToast('✅ Dokumen berhasil di-generate ulang!', 'success');
    } catch (err) {
      showToast(`❌ Gagal: ${err.message}`, 'error', 5000);
      renderDoc(key);
    }
    state.isGenerating = false;
    $('btnRegen').disabled = false;
    $('btnRegen').textContent = '🔄 Ulangi Generate';
  });
}

// ──────────────────────────────────────────
// 10. INIT
// ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadConfig();
  setupModal();
  setupForm();
  setupDocTabs();

  $('btnGenerate').addEventListener('click', generateAll);

  // Smooth reveal on scroll
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.style.opacity = '1';
        e.target.style.transform = 'none';
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.card').forEach(card => {
    card.style.opacity = '0';
    card.style.transform = 'translateY(20px)';
    card.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    observer.observe(card);
  });

  // If API key exists, show a welcome toast
  if (state.apiKey) {
    setTimeout(() => showToast('✅ API Key terkonfigurasi — Siap generate!', 'success', 3000), 500);
  } else {
    setTimeout(() => showToast('👋 Klik "API Key" di kanan atas untuk mulai!', 'info', 5000), 800);
  }
});
