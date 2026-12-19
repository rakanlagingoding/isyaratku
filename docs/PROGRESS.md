# PROGRESS — IsyaratKu

Diperbarui setiap kali satu tugas atau fase selesai. Agent: centang tugas, isi tanggal, catat bug.

**Fase aktif:** Fase 7 (ekspresi, suara, 4 tahap, percakapan). Utang uji HP Fase 1–3 dan 5 masih terbuka.
**Terakhir diperbarui:** 2026-12-19 (tampilan iOS + avatar baru — #63; suara di HP lewat server — #62; suara lokal dimatikan di HP — #61; suara lokal jadi bawaan + terunduh otomatis, suara AI dihapus — #60; folder dirapikan, README baru, daftar uji HP memuat suara lokal — #59; 2026-12-18: Suara lokal Supertonic 3 di HP — #58; Mode B: model dipatok + panggilan cadangan — #57; 2026-12-17: `api/` siap Vercel — #56; 2026-12-16: halaman Belajar: avatar 63 kata — #55; 2026-12-01: suara AI bawaan + perbaikan review + folder dirapikan — #52–#54; eval Mode B diulang; 2026-11-30: mode hemat FPS + alat ukur FPS/latensi — DECISIONS #49; ekspresi wajah aktif lagi + kotak/label emosi + kalibrasi wajah netral — DECISIONS #47; F8, F7, F11 — #46; laju deteksi — #45)

## Fase 1 — Fondasi (23–29 Nov 2026)

- [x] Setup Vite + React + TS + Tailwind + React Router + Zustand (2026-11-19)
- [x] ESLint + Prettier + Vitest berjalan (2026-11-19)
- [x] Layout dasar + `BottomNav` (Terjemah, Percakapan, Belajar, Pengaturan). **Tidak ada menu Rekam** (dihapus 2026-11-21, DECISIONS #21, #28)
- [x] F1: `CameraView` kamera depan + overlay titik tangan MediaPipe (2026-11-19; worker, One Euro, aset sendiri: DECISIONS #12–#15)
- [x] Deploy ke Vercel (2026-12-17, DECISIONS #56): https://isyaratku-ecru.vercel.app; belum diuji di HP
- [x] Uji di HP via HTTPS lokal (`https://192.168.1.6:5173`) (2026-11-21): kamera + titik tangan tampil; deteksi terasa lambat (lihat Bug)
- [ ] Verifikasi angka: ≥ 15 FPS, izin ditolak → pesan + "Coba lagi", label kiri/kanan (DECISIONS #10) — dibawa ke optimasi Fase 7

## Fase 2 — Abjad jari (30 Nov–6 Des)

- [x] F2: `features.ts` + unit test normalisasi (2026-11-21; 126 fitur dua tangan #16, koreksi rasio aspek #19)
- [x] ~~F10 menu Rekam~~ — dibuat lalu **dihapus** 2026-11-21 (DECISIONS #21); `record_dataset.py` dari kit **ditunda** (#28)
- [x] F3: `classifier.ts` dengan mode mock (2026-11-21; TF.js lazy #20; badge "Model belum dimuat" + prediksi huruf di Mode debug)
- [x] `training/train_letters.ipynb` + `training/README.md` (2026-11-21; dataset Kaggle Meisya Vira + Roboflow opsional; ekspor manual #23)
- [x] Latih `letters` di Colab, model di `public/models/letters/` (2026-11-21; akurasi uji 93,5%, 93 sampel; dimuat TF.js OK)
- [ ] Uji realtime di HP: huruf terdeteksi dengan model (Mode debug di halaman Terjemah)

## Fase 3 — Suara dan PWA (7–13 Des)

- [x] F6: `speech.ts` TTS versi Web Speech + `prosody.json` (2026-11-23; Azure menyusul di Fase 7)
- [x] F4: mode eja (huruf → gloss `FS:`) di `segmenter.ts` (2026-11-23; akhir kalimat 2,5 dtk, DECISIONS #30)
- [x] F7: halaman Terjemah versi awal — chip (ketuk = hapus), "58% — tahan lebih stabil", teks hasil, Mulai/Jeda, Ucapkan ulang, Hapus, toggle Abjad/Kata (Kata nonaktif) (2026-11-23; dicek di emulasi 360 px)
- [x] F12: PWA — manifest, ikon sementara, service worker (2026-11-23; lewat tunnel: SW `activated`)
- [ ] Uji di HP lewat tunnel: eja nama → chip → terucap; Instal aplikasi dari menu Chrome

## Fase 4 — Dataset kata (14–20 Des)

- [x] Cari dataset BISINDO kata tambahan (2026-11-22). Dipakai: Mendeley `yzhzkzbnmw` (Binus, CC BY 4.0, 40 kata × 60 sampel landmark). Tata letak 447 kolom dipastikan dari data (DECISIONS #29); vocab kamera jadi 63 gloss + `_IDLE`.
- [ ] Unduh WL-BISINDO (Kaggle, 2,16 GB), konversi video → landmark (resample ke laju deteksi aplikasi, `_IDLE` dari awal/akhir video; DECISIONS #22) — dikerjakan otomatis oleh `train_signs.ipynb`
- [ ] Unduh Mendeley `yzhzkzbnmw` (±258 MB), ambil blok tangan kolom 107–148, taksir `aspect` (±16/9), normalisasi ulang (DECISIONS #29) — dikerjakan otomatis oleh `train_signs.ipynb`
- [x] Notebook `train_signs.ipynb` + augmentasi + time-warp, uji signer-independent (2026-11-26; DECISIONS #31; bagian NumPy dites pada sampel Mendeley asli, belum dijalankan di Colab)
- [x] Jalankan `train_signs.ipynb` di Colab, salin model ke `public/models/signs/` (2026-11-27; GRU 30×126 → 64 kelas; uji 1009 sampel: **akurasi 92,7%, macro-F1 0,896**; `_IDLE` 1,00. Terlemah: BERANGKAT 0,00 (7/10 jadi CARI), AIR 0,50 (↔ MALAM), CARI 0,60, APA 0,62 (BAGAIMANA → APA 5/19), HIJAU 0,62 (↔ HITAM). Mendeley diunduh manual: API 403 → zip lewat Google Drive)

## Fase 5 — Model kata (21–27 Des)

- [x] Latih dan ekspor model `signs` (2026-11-27; dikerjakan di Fase 4, model di `public/models/signs/`)
- [x] F4: segmenter mode kata `WordSegmenter` (window 30, prediksi tiap 2 frame, 3 prediksi stabil, ulang hanya setelah `_IDLE`, akhir kalimat 1000 ms) + 14 unit test; toggle Kata di Terjemah aktif hanya jika model `signs` termuat (2026-11-27)

## Fase 6 — Mesin penerjemah (28 Des–3 Jan)

- [x] F5 Mode A: `ruleBased.ts` lolos mustPass 13 + mustPassWithFace 3, dan identik dengan `reference_rules.py` di 72 pasangan korpus (2026-11-26; dipakai halaman Terjemah untuk kalimat dari chip)
- [x] F5 Mode B: `api/translate.ts` (Gemini) + validasi + rate limit + fallback Mode A; jalan di `vite dev`/`preview`; pilihan Mode A/B di Pengaturan; `npm run eval` mengisi kolom Mode B jika `LLM_API_KEY` ada (2026-11-27, DECISIONS #40). Belum diuji dengan key asli / di HP
- [x] `npm run eval` (`eval/evaluate.ts` + `eval/run_eval.mjs`): BLEU + chrF Mode A per subset → `eval/results.csv` (2026-11-26; metrik = sacreBLEU 2.6.0, dicek silang); kolom Mode B menunggu Mode B

## Fase 7 — Ekspresi, suara, 4 tahap, percakapan (4–10 Jan)

- [x] Ekspresi wajah **aktif lagi** (2026-11-30, DECISIONS #47 mengganti #39): bawaan nyala, sakelar di Pengaturan
- [x] Tampilan gaya iOS di semua halaman + avatar "Boneka lembut" dengan 3 ekspresi (2026-12-19, DECISIONS #63); dicek di emulasi 360 dan 390 px
- [x] Suara HP lewat `api/speak.ts`, tanpa unduhan (2026-12-19, DECISIONS #62); diukur di Vercel; suara M1 keluar di iPhone 13 (uji pemilik 2026-12-19)
- [x] Perbaikan bug suara M1, penolakan situs lain, header, catatan UI, dan daftar kata Belajar per kategori (2026-12-19, DECISIONS #64); dicek di Chrome 360 px, belum diuji di iPhone
- [ ] Sisa uji iPhone 13: kamera 2 menit tanpa reload (#61), tampilan dan avatar (#63), offline (#62) (`docs/panduan/uji-hp.md` bagian 5)
- [x] F13: `emotion.ts` (`toEmotion` + `FaceTracker` ringkasan kalimat) + 10 unit test blendshapes sintetis; FaceLandmarker di worker tangan tiap 3 frame (tanpa `face.ts` terpisah, DECISIONS #36); tahap Ekspresi menampilkan emosi live (2026-11-27). Belum diuji di HP: FPS ≥ 15 tangan + wajah, deteksi ≤ 0,5 dtk. Kalibrasi wajah netral → F11
- [x] Emosi ke translator Mode A: R9 (alis naik → `?`) lewat `takeSentence(face)`; emosi kalimat → nada suara `speak` (2026-11-27)
- [x] Emosi + isQuestion di prompt Mode B (2026-11-27; `buildGeminiRequest` di `src/lib/translator/llm.ts`)
- [x] F6: `api/tts.ts` suara AI: **Gemini TTS** (key Mode B) atau Azure, prosody/gaya per emosi, fallback Web Speech (offline, gagal, timeout 3 dtk, `play()` ditolak; 503 = lewati sesi itu) (2026-11-27/28, DECISIONS #41–#42). Uji key asli 2026-11-28: Gemini TTS jalan (WAV, Kore/Charon) tapi **~5 dtk per kalimat** → timeout dinaikkan ke 8/9 dtk (DECISIONS #43). Kuota gratis Gemini TTS = **10 request/hari** → suara utama kini **suara HP** (Web Speech, `pickVoice` memilih suara terbaik + jenis suara), suara AI opsional di Pengaturan (DECISIONS #44). Belum diuji di HP: nama suara terpilih di Chrome/Edge Android
- [x] F7: `StageBar` 4 tahap + layout Terjemah (2026-11-26; tahap aktif: warna + ● + `aria-current`, ketuk = detail; Ekspresi belum aktif sampai F13; dicek 360 px)
- [x] F7: `TranslationText` — kata tambahan penerjemah digaris bawah (`addedWords.ts`, Mode A dan B) (2026-11-30, DECISIONS #46)
- [x] F7: `EmotionBadge` — kotak wajah + label emosi digambar di kanvas kamera (`drawFaceBox`), Terjemah + Percakapan (2026-11-30, #47)
- [x] Suara lokal (pilihan ketiga di Pengaturan): Supertonic 3 fp16 di HP lewat WebGPU, unduh 202 MB sekali, offline, tanpa kuota (2026-12-18, DECISIONS #58). Laptop: 0,8 dtk/kalimat. **Belum diuji di HP:** WebGPU di iPhone 13 / Android, kecepatan, memori
- [x] Suara lokal jadi bawaan, terunduh otomatis, pengaman crash; suara AI (`api/tts.ts`) dihapus (2026-12-19, DECISIONS #60). Hanya laptop sejak #61
- [x] F11 sebagian: pilihan suara Perempuan/Laki-laki (`settingsStore.voice`) + sumber suara HP/AI (`speechProvider`) + nama suara HP terpilih di Pengaturan (2026-11-28)
- [x] F8 Percakapan: isyarat → kalimat bersuara + bubble, mikrofon tahan-untuk-bicara (`stt.ts`, id-ID), riwayat sesi + Hapus riwayat; pipeline isyarat dibagi lewat `useSignTranslation` (2026-11-30, DECISIONS #46). Dicek di 360 px (headless). **Belum diuji di HP:** STT di Chrome Android, izin mikrofon ditolak, offline
- [x] F11: ambang keyakinan 0,5–0,95 (slider, dipakai segmenter + petunjuk) (2026-11-30). Provider/suara/mode penerjemah sudah ada sebelumnya
- [x] F11: sakelar Ekspresi wajah + kalibrasi wajah netral 2 dtk (Terjemah › ketuk tahap Ekspresi; hapus di Pengaturan) (2026-11-30, #47). Tidak dibuat: tangan dominan (fitur tidak memakai handedness), mode gelap (aplikasi selalu gelap). **Belum diuji di HP:** label emosi ≤ 0,5 dtk, alis naik → `?`, FPS tangan + wajah
- [ ] Optimasi ≥ 15 FPS dengan tangan + wajah aktif — sebagian (2026-11-30, DECISIONS #45): laju deteksi 20 fps / 5 fps tanpa tangan, berhenti saat tab tersembunyi, ms klasifikasi di Mode debug. Mode hemat PRD §10 + alat ukur (2026-11-30, DECISIONS #49): FPS < 12 selama 3 dtk → kamera 480×360, 3 dtk lagi → wajah tiap 5 deteksi; Mode debug menampilkan FPS rata-rata menit 1 vs menit 5 dan latensi isyarat → suara. Sisa: **ukur di HP** dan isi tabel metrik
- [ ] (Opsional) F9 Belajar — sebagian (2026-12-16, DECISIONS #55): avatar landmark untuk 63 kata, Jeda/Putar, Gerak lambat. Sisa: abjad, deskripsi teks, mode latihan, uji Wan-Animate 3 kata, tinjauan pengguna BISINDO, uji di HP

## Fase 8 — Uji dan laporan (11–17 Jan)

- [x] Daftar periksa uji HP `docs/panduan/uji-hp.md` dan skenario video `docs/panduan/video-demo.md` (2026-12-01)
- [ ] Isi daftar periksa uji HP, rekam video demo
- [ ] Uji pengguna 3–5 orang, kuesioner SUS
- [ ] Rekap metrik PRD bagian 2

## Hasil metrik

| Metrik | Target | Hasil | Tanggal |
| --- | --- | --- | --- |
| Akurasi abjad | ≥ 90% | 93,5% (split uji Kaggle, 93 sampel, 3–4/huruf; peraga bisa sama dengan data latih) | 2026-11-21 |
| Akurasi kata | ≥ 80% | 92,7% (macro-F1 0,896; uji 1009 sampel WL-BISINDO + Mendeley; BERANGKAT 0,00) | 2026-11-27 |
| BLEU / chrF Mode A | – | semua 89,83 / 94,46 · mudah 100 / 100 · sulit 45,37 / 72,01 (72 pasangan) | 2026-11-26 |
| BLEU / chrF Mode B | > Mode A | semua 85,33 / 92,93 · mudah 89,60 / 95,38 · **sulit 69,00 / 83,17** (Gemini `gemini-3.1-flash-lite`, 72 pasangan). Secara keseluruhan B **belum** melampaui A: referensi kalimat mudah sama persis dengan keluaran aturan; B menang jauh di kalimat sulit. Angka alias `gemini-flash-lite-latest` (1 Des): 85,99 / 92,23 | 2026-12-18 |
| FPS di HP | ≥ 15 | iPhone 13 (Chrome): menit 1 = 17, menit 5 = 16; deteksi 32 ms GPU, klasifikasi 4 ms (sebelum #51) | 2026-11-30 |
| Latensi isyarat → suara | ≤ 2 dtk | – | – |
| Deteksi kalimat tanya dari wajah | ≥ 80% benar | – | – |
| SUS | ≥ 68 | – | – |

## Bug dan catatan

- 2026-12-19 (uji iPhone 13, versi #60): halaman memuat ulang terus + "Model deteksi tangan gagal dimuat". Penyebab: suara lokal
  melipatgandakan memori (650 MB → 1.402 MB). Suara lokal dimatikan di HP (DECISIONS #61). Perlu uji ulang di HP.
- 2026-12-19 (terbuka): "Tuli" di suara lokal kadang ditranskripsi "tulis", paling sering pada "Kamu Tuli?". Mengubah ejaan
  tidak membantu (DECISIONS #59). Perlu didengar langsung di HP sebelum diputuskan.
- 2026-12-17 (diperbaiki, DECISIONS #56): `api/*.ts` gagal dimuat di Node/Vercel karena impor tanpa ekstensi dan impor JSON
  tanpa atribut. Diuji di deploy: `/api/translate` dan `/api/tts` menjawab.
- 2026-12-17: Mode B tidak stabil. 8 dari 19 panggilan lewat Vercel dan 4 dari 8 lewat server lokal gagal, sebagian besar
  timeout 4 dtk dari Gemini → aplikasi jatuh ke Mode A. Bukan masalah deploy. Diperbaiki 2026-12-18 (DECISIONS #57).
- 2026-11-30 (uji iPhone 13, Chrome, build produksi lewat tunnel): FPS menit 1/5 = 17/16, deteksi 32 ms GPU, klasifikasi 4 ms → deteksi memenuhi target. Mode B sering timeout → fallback Mode A, latensi isyarat → suara rata-rata 8,2 dtk. Diperbaiki: model default `gemini-flash-lite-latest` (DECISIONS #50). Suara laki-laki tidak ada di iPhone (Web Speech id-ID hanya Damayanti). Keluhan berikutnya (kata diputuskan terlalu cepat, titik tangan tertinggal) → mode `pause` + frame 384 px (DECISIONS #51), belum diuji di HP.
- 2026-11-30 (uji HP, iPhone): lewat `https://192.168.18.171:5173` (sertifikat self-signed) muncul "Model deteksi tangan gagal dimuat"; aset terlayani 200 dari laptop. Lewat Cloudflare tunnel (#30) **jalan**. Kesimpulan: uji iPhone pakai tunnel, bukan IP LAN. Pesan error teknis kini tampil di bawah pesan gagal (`CameraView`) untuk laporan berikutnya.
- 2026-11-27 (uji HP kedua): masih sangat lag + suara hanya keluar lewat "Ucapkan ulang". Penyebab: GRU di TF.js 621 ms/prediksi di main thread; iOS memblokir suara yang tidak dipicu ketukan. Diperbaiki (DECISIONS #38): runner TypeScript 4,2 ms; `unlockSpeech()` saat Mulai. Perlu uji ulang di HP.
- 2026-11-27 (uji HP pertama, mode kata): chip lambat + salah kata; garis tangan tertinggal. Diperbaiki (DECISIONS #37): window disampel 15 fps (sebelumnya 31 FPS = setengah isyarat), jeda antar gloss 600 ms, top-3 di Mode debug, penghalusan lebih ringan. Perlu uji ulang di HP, termasuk mode abjad.
- 2026-11-27 (model kata): BERANGKAT tidak pernah benar di uji (recall 0, 7 dari 10 diprediksi CARI). Di kamera, BERANGKAT kemungkinan besar muncul sebagai CARI. Opsi: cek video WL-BISINDO kedua kata, tambah data, atau gabungkan bobot kelas. Belum diuji di HP.
- 2026-11-26 (uji HP): halaman Terjemah terasa terlalu penuh setelah StageBar ditambah (StageBar + teks hasil + toggle + 3 tombol + menu bawah). Ditunda pemilik; rapikan saat Fase 7 (mis. gabung toggle/tombol, StageBar lebih ringkas). **2026-11-30:** toggle + 3 tombol jadi satu baris (DECISIONS #45); StageBar tetap. Perlu dicek di HP 360 px.

- 2026-11-23 (Fase 3): dependency baru `vite-plugin-pwa` (dev); `cloudflared` 2026.11.1 dipasang lewat winget. 105 tes lolos. Belum diverifikasi di HP: suara `id-ID` di HP, install PWA, akurasi eja realtime.
- 2026-11-22: "Model deteksi tangan gagal dimuat" di HP — penyebab: membuka alamat lama `192.168.1.6` setelah laptop pindah Wi-Fi (IP baru `192.168.100.246`); aset worker tidak terunduh. Bukan bug kode.

- 2026-11-22: kit PRD v1.2 (`isyaratku-kit.zip`) diekstrak ke repo dan menimpa dokumen + data yang belum di-commit. Dipulihkan: DECISIONS #8–#23 (entri kit dinomori ulang #24–#28), PROGRESS, vocab/lexicon/rules/gloss_pairs WL-BISINDO (R9 wajah dari kit dipertahankan), `.gitignore`. **Commit sesudah perubahan besar** agar tidak terulang.
- 2026-11-21: model abjad dilatih di Colab (tf_keras 2.21, ekspor manual #23). Recall terendah: B dan Y (0,67), L/M/Q/U (0,75). Persentase foto terdeteksi MediaPipe belum dicatat.
- 2026-11-21 (uji HP, dev lokal): deteksi jari terasa lambat. Log: `HandLandmarker CPU delegate failed` saat kalibrasi (jatuh ke GPU), `Camera failed to open` sekali sebelum berhasil. Model HP dan angka FPS belum dicatat. Ditangani di Fase 7.
- Fitur dinormalisasi per tangan, jadi posisi antar-dua-tangan tidak terekam. Jika abjad dua tangan sering tertukar, pertimbangkan fitur posisi relatif (perlu keputusan + ubah PRD).
- 2026-11-20: laptop (Edge) 4 FPS dengan delegate GPU karena `Microsoft Basic Render Driver`; diperbaiki dengan kalibrasi GPU vs CPU (#12), worker (#13), penghalusan (#14).
