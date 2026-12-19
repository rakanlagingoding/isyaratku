# DECISIONS — IsyaratKu

Catatan keputusan teknis. Format: tanggal, keputusan, alasan, alternatif yang ditolak.
Keputusan baru ditambahkan di bawah; yang lama tidak dihapus, cukup ditandai "diganti oleh #N".

---

### #1 — 2026-11-19 — BISINDO, bukan SIBI
**Alasan:** dipakai sehari-hari oleh komunitas Tuli; tata bahasanya berbeda dari bahasa Indonesia, sehingga tahap gloss → kalimat menjadi masalah penerjemahan sungguhan.
**Ditolak:** SIBI (mengikuti tata bahasa Indonesia, tahap penerjemahan nyaris tidak ada).

### #2 — 2026-11-19 — Inferensi isyarat di browser
**Alasan:** privasi (video tidak keluar dari HP), latensi rendah, tanpa biaya server.
**Ditolak:** inferensi di server (butuh upload video, mahal, lambat di jaringan seluler).

### #3 — 2026-11-19 — Fitur = koordinat landmark, bukan piksel
**Alasan:** model kecil dan cepat, dataset ringan (JSON), tidak bergantung warna kulit/latar.
**Ditolak:** CNN dari gambar/video (butuh data jauh lebih banyak dan GPU).

### #4 — 2026-11-19 — Dua mode penerjemah (A rule-based, B LLM)
**Alasan:** Mode A memenuhi dasar teori MT dan berjalan offline; Mode B untuk kualitas; keduanya dibandingkan di laporan.

### #5 — 2026-11-19 — Format gloss eja: `FS:<HURUF>`
**Contoh:** `FS:RAKAN`. Translator mengubahnya menjadi "Rakan".
**Alasan:** membedakan kata hasil eja dari gloss kosakata, dan lolos validasi `/api/translate` dengan pola `^FS:[A-Z]{1,20}$`.

### #6 — 2026-11-19 — Register santai (`kamu`)
**Alasan:** percakapan sehari-hari; paper *Beyond BLEU* (MDPI Digital 2026) menunjukkan LLM tidak konsisten memakai kamu/Anda tanpa instruksi eksplisit.

### #7 — 2026-11-19 — Evaluasi tidak hanya BLEU
**Alasan:** satu urutan gloss bisa punya banyak kalimat benar. Dipakai BLEU, chrF, dan rubrik morfosintaksis/semantik/pragmatik (skala 1–5).

### #8 — 2026-11-19 — Tailwind CSS v4 lewat `@tailwindcss/vite`
**Alasan:** versi terbaru; tanpa `tailwind.config.js` dan PostCSS, cukup `@import 'tailwindcss'` di `src/index.css`.
**Ditolak:** Tailwind v3 (butuh config + PostCSS tambahan).

### #9 — 2026-11-19 — MediaPipe WASM dan model tangan dari CDN (sementara) — diganti oleh #15
WASM dari `cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@<versi>/wasm`, model `hand_landmarker.task` (float16) dari `storage.googleapis.com/mediapipe-models`. Versi CDN dipatok sama dengan paket npm; unit test di `landmarks.test.ts` gagal jika berbeda.
**Alasan:** paling sederhana untuk Fase 1; WASM ~14 MB tidak perlu masuk repo.
**Ditinjau ulang di Fase 3 (F12):** cache lewat service worker atau self-host di `public/` agar offline.
**Ditolak:** menyalin WASM ke `public/` sekarang (menambah langkah build sebelum dibutuhkan).

### #10 — 2026-11-19 — Kiri/kanan = tangan asli pengguna; detektor menerima frame tidak dicerminkan
Frame kamera mentah (tidak dicerminkan) dikirim ke `HandLandmarker`. Dokumentasi `@mediapipe/tasks-vision` 1.2.3: label handedness = tangan subjek jika input tidak dicerminkan. Tampilan selfie dicerminkan hanya lewat CSS (`-scale-x-100`) pada `<video>` dan `<canvas>` sekaligus. `HandFrame.left` selalu tangan kiri asli pengguna, untuk perekam, training, dan inferensi.
**Cadangan:** opsi `swapHandedness` di `toHandFrame` jika uji di HP membuktikan label terbalik.
**Ditolak:** mencerminkan frame sebelum deteksi (label ikut terbalik, rawan bingung di dataset).

### #11 — 2026-11-19 — HTTPS dev lokal dengan `@vitejs/plugin-basic-ssl`
**Alasan:** kamera di HP butuh HTTPS saat membuka `vite --host` lewat IP LAN (disebut di PRD §13). Sertifikat self-signed, browser akan memberi peringatan sekali. `VITE_NO_SSL=1` untuk mematikan.

### #12 — 2026-11-20 — Delegate MediaPipe dipilih lewat pengukuran, bukan diasumsikan GPU
Saat start: buat landmarker GPU, ukur median `detectForVideo` (3 pemanasan + 8 ukur) di video asli. Jika GPU gagal atau > 30 ms, CPU juga diukur; yang lebih cepat dipakai, yang lain di-`close()`. Model diunduh sekali (`modelAssetBuffer`). Logika pilih di `src/lib/delegate.ts` (diuji).
**Bukti:** laptop pengembang (Edge, Windows) melaporkan delegate GPU berhasil tetapi deteksi 226 ms/frame → 4 FPS; iPhone 13 lancar. GPU lemah / WebGL software juga umum di Android murah.
**Biaya:** start lebih lama ~0,5–3 dtk di perangkat lambat.
**Ditolak:** GPU tetap dengan fallback hanya saat gagal dibuat (tidak menangkap GPU yang berhasil tapi lambat).

### #13 — 2026-11-20 — Deteksi tangan di Web Worker
`src/workers/handDetector.worker.ts` (module worker, `forVisionTasks(url, true)`) menjalankan HandLandmarker + kalibrasi delegate (#12). Main thread mengirim `ImageBitmap` frame terbaru, maksimal 1 frame dalam proses (tanpa antrean), lalu menggambar overlay tiap frame layar.
**Bukti:** di laptop (Edge, CPU 48–89 ms/deteksi) deteksi sinkron di main thread memblokir rAF, sehingga overlay hanya diperbarui ~11×/dtk dan penghalusan tidak bisa bekerja. Uji Chrome headless (kamera palsu): pipeline worker jalan di dev dan build produksi.
**Ditolak:** tetap di main thread (UI ikut tersendat di perangkat lambat).

### #14 — 2026-11-20 — Penghalusan titik: One Euro filter + tween tampilan
`src/lib/smoothing.ts`. One Euro (`minCutoff 0.5, beta 5, dCutoff 0.5`) di setiap hasil deteksi meredam getaran kamera murah; hasilnya juga yang dikirim ke `onFrame` (fitur/segmenter fase berikutnya). Tween (τ 45 ms) hanya untuk tampilan, agar gerak titik mulus walau deteksi 10–15 FPS.
**Parameter dipilih lewat simulasi:** di 15 FPS varians getaran turun ~70%, jeda gerak cepat ~0,02–0,03 lebar frame.
**Catatan:** jika model kata (Fase 5) terganggu oleh smoothing, `onFrame` bisa diberi data mentah.

### #15 — 2026-11-20 — Percepat loading: aset sendiri, start paralel, cache delegate, pemanasan GPU
- **Aset same-origin:** WASM (ES-module build) disalin dari `node_modules` ke `public/mediapipe/wasm/` oleh `scripts/copy-mediapipe.mjs` (`predev`/`prebuild`, di-gitignore, versi selalu cocok). Model `public/models/hand_landmarker.task` (float16, Apache-2.0) di-commit. Mengganti #9.
- **Start paralel:** worker dibuat saat komponen mount, jadi unduhan + pembuatan detektor berjalan bersamaan dengan pembukaan kamera.
- **Cache delegate** (`src/lib/delegateCache.ts`, `localStorage`): kunci = renderer WebGL + user agent; kunjungan berikutnya melewati benchmark. Kunci berubah jika driver/akselerasi/browser berubah → kalibrasi ulang.
- **Pemanasan:** satu deteksi pada `ImageData` kosong tepat setelah detektor dibuat, sebelum status "siap".
**Bukti (Chrome headless, AMD Radeon):** unduh CDN 68–114 dtk (curl) → same-origin 0,9 dtk. Run GPU pertama = kompilasi shader 8,9 dtk (dingin) / 0,6 dtk (shader cache Chrome). Deteksi pertama: dingin 10,5 dtk, hangat **1,5 dtk** (dari 1,6 tanpa cache delegate); kalibrasi 9,1 → 0,2 dtk.
**Sisa:** kunjungan pertama tetap ~10 dtk di GPU ini (biaya kompilasi WebGL). Opsi berikutnya bila perlu: mulai dengan CPU di worker kedua lalu pindah ke GPU setelah hangat.

### #16 — 2026-11-20 — Abjad jari mengikuti BISINDO: fitur dua tangan
Banyak abjad BISINDO diperagakan dengan dua tangan, sehingga 63 fitur satu tangan (PRD F2 `toLetterFeatures`, §11.2) tidak cukup. Diputuskan pemilik proyek: abjad memakai fitur yang sama dengan kata (126 = 2 tangan × 21 × 3, tangan tak terlihat = 0).
**Status:** disetujui pemilik 2026-11-21; diterapkan ke `src/types.ts`, `docs/examples/sample-letters.example.json`, dan kode. `toLetterFeatures` tidak dipakai. Perubahan teks PRD F2/§8/§11.2 dan glosarium CLAUDE.md perlu diterapkan ulang setelah kit v1.2.
**Perlu dicek:** apakah ada abjad BISINDO yang memakai gerakan (bukan pose statis); jika ada, model abjad 1 frame tidak cukup untuk huruf itu.

### #17 — 2026-11-21 — Dataset Roboflow BISINDO sebagai data tambahan abjad
> Diperbarui oleh #21: tidak ada rekaman sendiri; Roboflow menjadi tambahan opsional untuk dataset Kaggle, dan akurasi diukur pada split uji Kaggle.

Sumber: https://universe.roboflow.com/bisindo/bisindo-dataset (CC BY 4.0, "BISINDO", 2022). Object detection, 8.743 gambar, 22 huruf; **N, P, R, T tidak ada**, label `z` huruf kecil, kelas `BISINDO-Signs` bukan isyarat (dibuang). Bounding box tidak dipakai: gambar dijalankan ulang lewat MediaPipe Hands (Python, Colab) → landmark → format `Sample` dengan `recordedBy: "roboflow"`.
**Versi:** v3 (train 6.471 / valid 1.382 / test 1.373). Semua versi sudah grayscale + Isolate Objects + Stretch 244×244; tidak ada gambar mentah. v3 dipilih karena augmentasi 1×; augmentasi tetap di level landmark (PRD §11.2).
**Risiko:** stretch mengubah proporsi tangan; crop rapat bisa membuat palm detector gagal (catat persentase deteksi); latar dan peraga seragam → bias domain.
**Dependency:** `mediapipe` (Python) hanya di notebook, tidak masuk bundle web. Disetujui pemilik 2026-11-21. Atribusi wajib di laporan.

### #18 — 2026-11-21 — Deploy Vercel ditunda; demo lewat server lokal
Diputuskan pemilik: project disempurnakan dulu, deploy belakangan. Presentasi lewat `npm run dev` (HTTPS self-signed), dibuka di HP pada Wi-Fi yang sama (`https://<IP-laptop>:5173`) atau di laptop (`https://localhost:5173`). Target pemakaian tetap HP (laptop hanya server).
**Dampak:** PRD §5 (hosting Vercel) dan kriteria Fase 1 "via HTTPS Vercel" belum dipenuhi.
**Perlu diputuskan di Fase 6–7:** `api/translate.ts` dan `api/tts.ts` adalah serverless function Vercel dan **tidak dijalankan** oleh `vite dev`. Opsi: `vercel dev` (butuh Vercel CLI + login) atau middleware dev di Vite yang memanggil handler yang sama. Mode A dan Web Speech tetap jalan offline.

### #19 — 2026-11-21 — Fitur memakai satuan yang sama di sumbu x, y, z (koreksi rasio aspek)
Landmark MediaPipe: x = pecahan lebar gambar, y = pecahan tinggi, z ≈ skala x. Pada video 640×480 (laptop) dan 480×640 (HP potret), pose yang sama memberi fitur berbeda jika x dan y dipakai mentah. `toFeatures(frame, aspect)` mengalikan x dan z dengan `aspect = lebar / tinggi` sebelum normalisasi PRD F2. `CameraView` mengirim `aspect` lewat `onFrame(frame, aspect)`.
**Dampak:** format `Sample` dan ukuran fitur tidak berubah. Notebook memakai salinan Python (`normalize_hand`); kesamaan TS–Python dicek 2026-11-21 (selisih ≤ pembulatan 3 desimal).

### #20 — 2026-11-21 — TF.js dimuat lazy
`@tensorflow/tfjs` hanya diimpor (dynamic `import()`) oleh `src/lib/tfModel.ts` saat `model.json` benar-benar ada, sehingga mode mock tidak mengunduh ±220 kB gzip TF.js. Keberadaan model dicek dari isi JSON (`modelTopology`), bukan status HTTP, karena dev server dan rewrite Vercel menjawab file hilang dengan `index.html` (200).
> Bagian awal keputusan ini (IndexedDB lewat `idb` untuk menu Rekam) dibatalkan oleh #21; `idb` dan `fake-indexeddb` sudah di-uninstall.

### #21 — 2026-11-21 — Tanpa fitur rekam; model dilatih dari dataset publik
Diputuskan pemilik: aplikasi **tidak** punya fitur rekam data. Halaman Rekam, `storage.ts`, `recorder.ts`, `SampleCounts.tsx`, dan menu Rekam dihapus; `idb` dan `fake-indexeddb` di-uninstall.
**Abjad:** data utama Kaggle "Abjad Bahasa Isyarat Indonesia (BISINDO)" — Meisya Vira, 26 huruf × 25 foto, ODbL, sudah memuat dataset Achmad Noer (jangan ditambahkan lagi: duplikat bisa bocor ke data uji). Roboflow (#17) opsional, hanya data latih. Split 70/15/15 stratified.
**Kata:** WL-BISINDO (#22).
**Konsekuensi:** peraga sedikit dan dari dataset yang sama → akurasi uji cenderung optimistis untuk pengguna baru; dicatat sebagai keterbatasan di laporan. Tipe `Sample` dan `docs/examples/` tetap dipakai sebagai format hasil konversi di notebook (`recordedBy` = nama sumber).
**Hubungan dengan #28:** skrip `training/record_dataset.py` dari kit v1.2 **ditunda**; dipakai hanya jika nanti diputuskan merekam kata yang tidak ada di dataset publik.

### #22 — 2026-11-21 — Kosakata kamera = 32 gloss WL-BISINDO; gloss lama jadi `textOnly`
Tidak ada dataset publik untuk 16 dari 25 gloss lama. `vocab.signs` = 32 gloss WL-BISINDO (Kindy, Leonali & Lucky, Procedia CS 269, 2025; CC BY-NC 4.0; variasi Banten) dengan urutan label dataset (0–31) + `_IDLE`; "Di mana" → `MANA`, "Terima kasih" → `TERIMA-KASIH`. Gloss lama yang tidak ada di dataset dipindah ke `vocab.textOnly`: tetap ada di `lexicon.json`, korpus evaluasi, dan validasi `/api/translate`, tetapi tidak dikenali kamera (bisa dieja `FS:`).
**Alasan:** aturan Mode A (aspek, negasi, subjek default, R9 wajah) dan korpus terverifikasi tetap utuh, sementara kosakata kamera mengikuti data yang benar-benar ada.
**Perubahan data:** lexicon +23 entri (kategori baru `time`, `adv`; "Tuli" kapital); rules v2: R4 + `MENGAPA`, `BAGAIMANA`, R5 + `BERANGKAT`, `DATANG`; `reference_rules.py` membaca daftar R4/R5 dari `rules.json`; mustPass +3, korpus +19 pasangan (p041–p059). Acuan: mustPass 11/11, wajah 3/3, mudah 50/50, sulit 2/9.
**Fase 4 (catatan):** video (±30 fps) harus di-*resample* ke laju deteksi aplikasi (±10–15 fps di HP) sebelum dipotong 30 frame. `_IDLE` dari awal/akhir video + frame tanpa tangan. Pakai protokol signer-independent WL-BISINDO. Nama folder/label di Kaggle dicek saat konversi.
**Keterbatasan:** tanpa `KAMU`, `SUDAH`, `TIDAK`, `MAU` di kamera, aturan aspek/negasi hanya bisa didemokan lewat teks/eval atau ejaan.

### #23 — 2026-11-21 — Ekspor TF.js ditulis sendiri, tanpa paket `tensorflowjs`
Di Colab (Python 3.13, NumPy 2) `import tensorflowjs` gagal: `np.object` (dihapus di NumPy 1.24), lalu `distutils` (dihapus di Python 3.12) lewat `tensorflow_hub`. Notebook menulis format *layers-model* sendiri lewat `save_tfjs_layers_model()`: `modelTopology` = `model.to_json()` dari tf_keras (Keras 2), bobot float32 little-endian dalam satu `group1-shard1of1.bin`, nama bobot `<layer>/<kernel|bias>`.
**Verifikasi:** notebook membandingkan forward pass NumPy dari file ekspor dengan `model.predict` (selisih < 1e-4); `src/lib/tfModel.test.ts` memuat `model.json` bergaya tf_keras dan mencocokkan output dengan hitungan manual. Model abjad asli (2026-11-21) termuat di TF.js.
**Batas:** cukup untuk Dense/Dropout. Untuk GRU (`signs`) cek ulang nama bobot (`gru/kernel`, `gru/recurrent_kernel`, `gru/bias`) dan `reset_after`.

---

Entri #24–#28 berasal dari kit PRD v1.1–v1.2 (semula bernomor #8–#12 di kit; dinomori ulang 2026-11-22 agar tidak bentrok dengan #8–#23 yang sudah dirujuk kode).

### #24 — 2026-11-21 — Tambah deteksi ekspresi wajah (wajib, Fase 7)
**Inspirasi:** demo TikTok "AI sign language to voice" (bcho): Hand Tracking → Emotion Detection → LLM Interpretation → Voice Output. Lihat `docs/REFERENCE-VIDEO.md`.
**Alasan:** di BISINDO ekspresi wajah ikut menentukan makna, terutama kalimat tanya. `KAMU MAKAN SUDAH` + alis naik = "Kamu sudah makan?".
**Cara:** MediaPipe FaceLandmarker blendshapes + aturan ambang (`emotion.json`), bukan model terlatih. Wajah diproses tiap 3 frame demi FPS.
**Ditolak:** melatih classifier emosi sendiri (butuh dataset wajah, tidak sebanding dengan waktu).

### #25 — 2026-11-21 — Suara: Azure Speech F0 (gratis) + fallback Web Speech
**Alasan:** pemilik ingin suara gratis tapi bagus. Azure F0 memberi 0,5 juta karakter neural per bulan, suara `id-ID-GadisNeural` / `id-ID-ArdiNeural`, dan SSML `prosody` untuk nada per emosi. Web Speech tetap jadi cadangan offline.
**Ditolak:** ElevenLabs (berbayar), Piper `id_ID-news_tts-medium` (hanya satu suara netral, butuh hosting sendiri).

### #26 — 2026-11-21 — Tampilan 4 tahap di halaman Terjemah
**Alasan:** membuat alur mesin penerjemah terlihat saat demo ke dosen. Kata tambahan hasil interpretasi diberi garis bawah.

### #27 — 2026-11-21 — Halaman Belajar (F9) jadi opsional
**Alasan:** memberi ruang waktu untuk F13 di Fase 7 tanpa memundurkan jadwal.

### #28 — 2026-11-21 — Menu Rekam dihapus dari aplikasi
**Keputusan pemilik:** aplikasi tidak memiliki menu/halaman Rekam Data. Menu tersisa: Terjemah, Percakapan, Belajar (opsional), Pengaturan.
**Pengganti (kit v1.2):** skrip `training/record_dataset.py` di laptop. **Status 2026-11-22: ditunda** — pemilik memilih dataset publik (#21, #22). Jika skrip dibuat nanti, normalisasinya wajib identik dengan `features.ts` (126 fitur, koreksi aspek #19).

### #29 — 2026-11-22 — Dataset kata kedua: Mendeley `yzhzkzbnmw` (40 kata, landmark)
Disetujui pemilik. Sumber: "Indonesian Sign Language (BISINDO) Dataset: Landmark Extraction for capturing Non-Manual Markers" — Ramadhana, Ho, Luman, Sutoyo (Binus), Mendeley Data v3, doi:10.17632/yzhzkzbnmw.3, **CC BY 4.0**. 40 kata × 60 sampel = 2.400 file `.npy`, kamera konsumen 30 FPS, latar acak.
**Kosakata:** `vocab.signs` = 32 WL-BISINDO + 31 kata Mendeley yang belum ada + `_IDLE` = 64 kelas. KAMU, DIA, HALO, MINUM, BAIK pindah dari `textOnly` ke kamera; `textOnly` tinggal 11 gloss. Pemetaan nama folder → gloss di `vocab.datasetLabels` ("Dimana" → `MANA`, "Apa Kabar" → `APA-KABAR`, "Selamat Pagi" → `SELAMAT-PAGI`, dst.). Lexicon +26 entri; mustPass +2; korpus p060–p072. Acuan: mustPass 13/13, wajah 3/3, mudah 61/61, sulit 2/11.
**Format (diperiksa dari `Apa_001.npy`, header `'<f8'`, shape (30, 447)):** 149 titik × (x, y, z) per frame. Titik 0–32 = pose MediaPipe (33), 33–106 = 74 titik wajah pilihan, **107–127 = tangan kiri subjek, 128–148 = tangan kanan subjek** (sisi x sama dengan bahu kiri/kanan pose 11/12). Tangan tidak terlihat = 0. Dinormalisasi global: pusat = tengah bahu, skala = lebar bahu (bahu di x = ±0,5).
**Konversi ke fitur kita (Fase 4):** ambil blok tangan, lalu `normalize_hand(points, aspect)` per tangan — hasilnya setara `features.ts` karena normalisasi kita tidak terpengaruh geser/skala seragam. **`aspect` perlu ditaksir:** x dan y mereka tampak dalam satuan gambar mentah (hidung ±1 lebar bahu di atas bahu, panggul ±2,2 di bawah), konsisten dengan video landscape 16:9 → `aspect ≈ 16/9`; verifikasi di notebook (mis. panjang tulang tangan stabil saat tangan berputar).
**Catatan:** urutan kiri/kanan harus dicocokkan dengan aplikasi (#10 belum diverifikasi di HP; augmentasi mirror mengurangi dampaknya). Data sudah 30 frame per isyarat (*temporal standardization*), jadi kecepatan gerak perlu disamakan dengan window aplikasi (sama seperti #22). Titik wajah/pose (NMS) belum dipakai; bisa jadi bahan F13 nanti.
**Ditolak (sementara):** Kaggle `bisindo-40-kata-mp4` (daftar kata tidak tercantum), Talkee (hanya 7 kata), Mendeley `f33k9w86wr` (frame JPG, kelas tidak tercantum).

### #30 — 2026-11-23 — Fase 3: PWA lewat Cloudflare quick tunnel; akhir kalimat eja 2,5 detik
**Uji PWA di HP:** Chrome menolak service worker pada sertifikat self-signed, jadi jalur `https://<IP-laptop>:5173` tidak bisa
untuk install. Dipilih pemilik: **Cloudflare quick tunnel** (`cloudflared`, tanpa akun) — `npm run build`,
`npm run preview:tunnel` (`vite preview --mode tunnel`, HTTP di 4173, SSL dimatikan untuk mode `tunnel`), `npm run tunnel`.
Vite mengizinkan host `.trycloudflare.com`. Diverifikasi 2026-11-23: lewat URL tunnel `isSecureContext = true`, service
worker `activated`, manifest 3 ikon. **Risiko:** URL publik selama tunnel menyala; URL berganti tiap kali.
**Ditolak:** USB port forwarding (butuh kabel + USB debugging), deploy Vercel (#18 ditunda).
**Cache:** `vite-plugin-pwa` (disetujui pemilik) mem-precache app shell (±1,2 MB: JS, CSS, HTML, ikon). Aset besar di-cache
saat dipakai (`src/lib/pwaCache.ts`, dites): `/models/*` **NetworkFirst** (`isyaratku-models`, timeout 4 dtk) — model hasil
latih ulang bernama sama, jadi harus divalidasi ulang tiap buka (murah lewat ETag/304), cache jadi cadangan offline;
`/mediapipe/*` **CacheFirst** dalam cache bernama versi paket (`isyaratku-mediapipe-1.2.3`) agar upgrade tidak mencampur
WASM lama dengan JS baru. Keduanya hanya menyimpan respons 200 non-HTML (`keepOnlyRealFiles`): server menjawab file hilang
(mis. `models/signs/model.json`) dengan `index.html` 200, yang jika ter-cache akan mengunci mode mock. Pola dicocokkan ke
URL lengkap (perilaku Workbox). Diverifikasi lewat tunnel 2026-11-23. Akibat: setelah sekali dibuka online, deteksi tangan
+ model abjad jalan offline.
**Ikon:** sementara, dibuat `scripts/make-icons.mjs` (Node bawaan, tanpa dependency); maskable menjaga isi di zona aman 80%.
**Segmenter mode eja:** huruf diterima bila label sama + confidence ≥ 0,8 selama 500 ms; huruf sama berulang butuh "lepas"
yang stabil — tangan hilang ≥ 200 ms atau huruf lain yakin ≥ 200 ms (satu frame salah tebak / hilang tidak melepas);
**Jeda** membuang kata yang belum selesai, chip tetap ada dan ikut terucap setelah **Mulai** lagi (`Segmenter.resume`); jeda 1000 ms menutup kata → `FS:<HURUF>` (maks 20); **akhir kalimat = 2500 ms tanpa
tangan** setelah ada gloss. PRD F4 memakai 1000 ms untuk keduanya, yang bentrok di mode eja — **usulan perubahan PRD F4,
belum diterapkan**.
**Teks diucapkan (sementara):** `glossesToText` (`FS:RAKAN` → "Rakan", kapital awal, titik), diganti Mode A di Fase 6.
Kalimat diambil dari chip yang tersisa (`takeSentence`), jadi chip yang dihapus tidak ikut terucap.

### #31 — 2026-11-26 — Fase 4: notebook `train_signs.ipynb` (WL-BISINDO + Mendeley → GRU 64 kelas)
**Pengecekan dataset (2026-11-26):** tidak ada dataset kata BISINDO baru yang layak; tetap WL-BISINDO + Mendeley. Label WL
dari metadata repo (`signer{S}_label{L}_sample{N}.mp4`, 1.600 video, peraga 0–4) cocok 32/32 dengan `vocab.datasetLabels`.
Mendeley bisa diunduh sebagai satu zip tanpa login (`public-api/zip/yzhzkzbnmw/download/3`).
**Konversi:** video WL di-*resample* ke `TARGET_FPS = 15` (perkiraan laju deteksi HP) → HandLandmarker VIDEO mode → 126 fitur;
segmen isyarat = frame pertama s.d. terakhir yang ada tangannya, di-resample ke 30 frame (seperti *temporal standardization*
Mendeley). Mendeley: blok tangan kolom 107–148, aspek ditaksir dari data (aspek yang membuat panjang tulang tangan paling
stabil; uji 1 sampel: 1,45, lebih baik dari 1,0), lalu `normalize_hand`.
**`_IDLE`:** frame sebelum/sesudah isyarat di video WL + window tanpa tangan (nol). Belum mencakup "tangan terlihat tapi diam".
**Split:** uji = WL peraga 4 (*signer-independent*, protokol paper) + 15% Mendeley stratified; validasi 15% sisa.
**Augmentasi:** PRD §11.2 (rotasi, skala, noise, mirror) + **time-warp ×0,75–1,33** karena laju deteksi HP berbeda dari video.
**Model:** PRD §11.2 dengan `GRU(reset_after=False)` — TF.js menjalankan persamaan Keras untuk mode ini (dicek
`tfModel.test.ts`, termasuk uji mutasi urutan gate); kelas diberi bobot *balanced*. Ekspor manual (#23) + cek forward pass
NumPy GRU di notebook.
**Belum diverifikasi:** notebook belum dijalankan di Colab (lokal tanpa TensorFlow/MediaPipe); hanya bagian NumPy yang dites pada
sampel Mendeley asli.

### #32 — 2026-11-26 — Mode A (`ruleBased.ts`) dibuktikan identik dengan spesifikasi Python
`eval/reference_rules.py --dump` menulis `eval/reference_outputs.json` (output Python per id pasangan). `ruleBased.test.ts`
membandingkan **seluruh** 72 pasangan dengan file itu — termasuk 11 pasangan "sulit" yang memang tidak sama dengan referensi
manusia — plus 13 mustPass dan 3 mustPassWithFace (R9). Uji mutasi (R5 "ke" → "di") membuat 3 tes merah.
**Perilaku tambahan:** gloss di luar `lexicon.json` melempar error (spesifikasi Python juga gagal), dijaga tes bahwa semua gloss
`vocab.signs` + `textOnly` dikenal; daftar gloss kosong → string kosong.
**Integrasi:** `sessionStore.takeSentence()` memakai Mode A; formatter sementara `glossesToText` (DECISIONS #30) dihapus.
Jika `rules.json`/`lexicon.json`/korpus berubah, jalankan ulang `python eval/reference_rules.py --dump`.

### #33 — 2026-11-27 — Terapkan Modern Web Guidance (Chrome/Edge/Firefox/MDN)
`npx modern-web-guidance legacy-scan .` (termasuk tes): 1 temuan → `median()` memakai `toSorted()`; `tsconfig.app.json` lib naik
ke **ES2023** (Chrome 110+, Safari 16+, Firefox 115+). Panduan `form-factor-adaptation`, `accessibility`, `motion`,
`responsive-design` dicocokkan ke kode: safe-area atas di app shell (`viewport-fit=cover`), BottomNav `grid-cols-4` (sisa
kolom menu Rekam), `ConfidenceHint` bukan live region (berubah tiap frame), opsi "Kata" memakai `aria-disabled` (tetap bisa
difokus, alasan terbaca), `text-wrap: balance/pretty` dan `overflow-wrap: break-word`. Sudah sesuai: `h-dvh`, safe-area bawah,
focus ring, tidak ada animasi. Legacy-scan hanya mencakup ±20% korpus panduan.

### #34 — 2026-11-27 — Audit Modern Web Guidance penuh (210 panduan)
`legacy-scan` otomatis hanya mencakup 38 panduan (0 temuan setelah #33). Sisanya dipilah manual dari `list` (210):
- **Tidak berlaku (±181)** — fitur tidak ada di IsyaratKu: passkey/autentikasi, form alamat/pembayaran/OTP, Web Components,
  tanggal & zona waktu, carousel, drag/swipe, dialog/menu/tooltip/popover, efek scroll, tabel, analitik/A-B test, WebGL/3D,
  C++/WASM, WebMCP, kriptografi, on-device AI (Prompt/Translator API — fitur baru, bukan modernisasi).
- **Sudah sesuai**: `navbar` (NavLink `aria-current`), `icons` (SVG `aria-hidden`), `checkbox`/`brand-consistent-forms`
  (`accent-color`), `html` (`lang="id"`, landmark, heading), `css`, `color` (kontras dicek), `js` (tidak ada error re-throw
  berbasis string), `performance`/`break-up-long-tasks` (deteksi di Web Worker; prediksi per frame kecil), `single-line-overflow`.
- **Diterapkan**: `typography` (font nav `px` → `rem`), `switch` (toggle debug = `<input type="checkbox" switch>`, dites),
  `spinner` (overlay loading `role="status"`), `privacy` (alasan & konteks sebelum izin kamera: video tidak dikirim),
  `natural-interactions` (umpan balik tekan `active:` pada tombol), `respect-os-text-scale` (`<meta name="text-scale">`;
  root font-size memang tidak diset).
- **Ditunda**: `security`/`privacy`/`restrict-outbound-connections` (CSP + Permissions-Policy) — header CSP memutus HMR dev
  server, diterapkan saat deploy (#18) lewat `vercel.json`; `content-first-noise-reduction` (layout Terjemah terlalu penuh,
  ditunda pemilik); `dark-mode` (aplikasi sengaja gelap, toggle di F11); `install-web-app` (API install baru = fitur, bukan
  modernisasi); `efficient-background-processing`/`detect-initial-visibility-state` (rAF sudah berhenti saat tab tersembunyi).


### #35 — 2026-11-27 — Segmenter mode kata (`WordSegmenter`)
Kelas terpisah dari `Segmenter` (abjad) di `src/lib/segmenter.ts`, berbagi `Emitter` dan antarmuka `GlossSegmenter`
(`on('gloss'|'sentenceEnd')`, `push`, `reset`, `resume`) yang dipakai halaman Terjemah. Aturan PRD F4 apa adanya, plus:
- Frame tanpa tangan tetap masuk window tetapi **tidak** diprediksi; jeda diukur dari waktu (`lastActiveT`).
- Prediksi `_IDLE` (berapa pun confidence-nya) = jeda: mereset streak dan mengizinkan gloss yang sama lagi.
- Confidence < ambang mereset streak; streak juga direset saat akhir kalimat (bug tertangkap tes "SAYA lagi di kalimat baru").
- Akhir kalimat mode kata 1000 ms (PRD F4); mode abjad tetap 2500 ms (#30) karena jeda antar kata eja sudah 1000 ms.
- `_IDLE` diambil dari `vocab.signs.at(-1)` (aturan: label hanya dari `vocab.json`), tidak ditulis ulang.
- Ganti mode saat berjalan: segmenter baru + `resume(chip yang ada)`; `setMode` mengosongkan `wordBuffer` dan `active`.

### #36 — 2026-11-27 — Ekspresi wajah (F13) di worker yang sama dengan tangan
- FaceLandmarker (`public/models/face_landmarker.task`, float16 Google, Apache-2.0, ±3,7 MB) dimuat di
  `handDetector.worker.ts` **setelah** tangan siap, memakai fileset dan delegate yang sama, `numFaces: 1`,
  `outputFaceBlendshapes: true`. Jalan tiap `emotion.json.runEveryNFrames` (3) frame. Worker hanya mengirim skor
  blendshapes (angka), tidak ada gambar. Gagal dimuat → tangan tetap jalan tanpa ekspresi.
- Tidak ada `face.ts` terpisah (PRD F13 menyebutnya): pemanggilan MediaPipe sudah di worker; `face.ts` hanya akan
  membungkus satu fungsi. Logika murni ada di `src/lib/emotion.ts`.
- Ringkasan kalimat (`FaceTracker`): emosi non-netral terbanyak jika ≥ 30% frame wajah, selain itu netral;
  `isQuestion` jika `browInnerUp` ≥ ambang `bertanya` di ≥ 30% frame wajah 1 detik terakhir. Frame tanpa wajah
  tidak dihitung. Memori terbatas: hitungan per emosi + daftar 1 detik terakhir.
- Akhir kalimat: `takeSentence({emotion, isQuestion})` → Mode A R9; emosi → nada `speak`; disimpan untuk "Ucapkan ulang".
- Tahap Ekspresi tidak pernah "aktif" di StageBar (berjalan bersamaan dengan Tangan); statusnya di detail tahap.
- Ditunda: kalibrasi wajah netral (F11), `EmotionBadge` (F7).

### #37 — 2026-11-27 — Mode kata: window 15 fps, jeda antar gloss 600 ms, penghalusan lebih ringan
Uji HP pertama (iPhone, 31 FPS deteksi): chip lambat muncul dan salah kata ("Saya marah berangkat air apa air?").
- **Akar masalah:** model dilatih dengan 30 frame = satu isyarat utuh pada `TARGET_FPS` 15 (±2 dtk), tetapi
  `WordSegmenter` memakai 30 frame kamera terakhir; di 31 FPS itu hanya ±1 dtk (setengah isyarat). Model ragu dan
  menebak kelas lemah (BERANGKAT, AIR). **Perbaikan:** opsi `fps` (15) — frame kamera disampel berdasarkan waktu
  ke 15 fps sebelum masuk window. `fps` wajib sama dengan `TARGET_FPS` notebook.
- **Kata salah saat transisi:** gloss baru butuh ≥ `minGlossGapMs` (600 ms) sejak gloss sebelumnya. Syarat stabil
  diubah ke `streak >= 3` agar isyarat yang tetap stabil melewati jeda tetap diterima.
- **Debug:** `Prediction.top` (3 label teratas); di Mode debug tampil di bawah petunjuk confidence, untuk
  mencocokkan peragaan dengan dataset.
- **Garis tangan tertinggal:** One Euro `minCutoff` 0,5 → 1,0 dan tween τ 45 → 20 ms (#14 disetel untuk 10–15 FPS).
  Fitur ke segmenter ikut sedikit kurang halus; mode abjad perlu dicek ulang di HP.
- Ditunda: latih ulang kelas lemah (BERANGKAT 0,00; AIR, HIJAU, BAGAIMANA).

### #38 — 2026-11-27 — Model dijalankan tanpa TF.js (`nativeModel.ts`); suara dibuka saat "Mulai"
- **Masalah:** uji HP kedua — deteksi tetap terasa sangat lag di mode Kata. Diukur: model kata (GRU 30×126) di TF.js
  backend CPU **621 ms** per prediksi (huruf 0,3 ms). TF.js memecah GRU 30 langkah jadi ratusan op kecil + `dataSync()`
  di main thread, ±7× per detik → layar dan garis tangan tersendat. WebGL di HP tidak bisa diukur dari laptop.
- **Keputusan:** `src/lib/nativeModel.ts` menghitung InputLayer, Dense, Dropout, GRU (`reset_after=False`) langsung
  dengan `Float32Array`, membaca `model.json` + bobot yang sama. Diukur: **4,2 ms** (kata), 0,05 ms (huruf). Tes
  membandingkan output dengan TF.js pada kedua model asli (selisih < 1e-4). Lapisan lain → error → classifier memakai
  TF.js (lazy) sebagai cadangan, jadi bundel TF.js tidak diunduh untuk model sekarang. Tanpa dependency baru.
- **Suara tidak keluar otomatis (iOS):** Safari/WebKit memblokir `speechSynthesis` sampai satu ucapan dimulai dari
  ketukan; ucapan akhir kalimat berasal dari loop kamera. `unlockSpeech()` mengucapkan spasi bervolume 0 di handler
  tombol "Mulai".

### #39 — 2026-11-27 — Ekspresi wajah ditunda ("segera hadir")
Diputuskan pemilik. `emotion.json` → `"enabled": false`: worker tidak mengunduh/menjalankan FaceLandmarker (hemat ±3,7 MB
dan beban tiap 3 frame di HP), tahap Ekspresi di StageBar bertanda "Segera" dan detailnya "Segera hadir". Tanpa wajah,
`FaceTracker` memberi `netral` + `isQuestion: false`, jadi kalimat tanya tanpa kata tanya tidak mendapat `?` (R9 tidak
terpicu) dan suara bernada netral. Kode F13 (`emotion.ts` + tes, worker, store) tetap ada; menyalakan lagi cukup
`"enabled": true`. Tugas `EmotionBadge` (Gilang) dan skenario uji alis naik (Radja) ikut ditunda.

### #40 — 2026-11-27 — Mode B: Google Gemini lewat `/api/translate`
- **Provider:** Google Gemini (dipilih pemilik), REST `models/{model}:generateContent`, tanpa dependency baru (`fetch`).
  Model dari `LLM_MODEL` (default `gemini-3.1-flash-lite`, punya tier gratis); key `LLM_API_KEY` hanya di `.env` server,
  dikirim lewat header `x-goog-api-key` (tidak di URL).
- **Batas kepercayaan:** `validateTranslateInput` (src/lib/translator/llm.ts) hanya menerima gloss yang ada di
  `vocab.json` (`signs` tanpa `_IDLE`, `textOnly`) atau `FS:[A-Z]{1,20}`, maks 20 gloss, emosi dari `emotion.json`,
  `isQuestion` boolean. Teks bebas tidak pernah sampai ke LLM (juga menutup prompt injection). Jawaban harus JSON
  `{"sentence"}` ≤ 300 karakter. Rate limit 30/menit per IP (memori proses; cukup untuk demo).
- **Prompt:** instruksi tata bahasa BISINDO + 4 contoh few-shot yang **dicek tes tidak ada di `eval/gloss_pairs.json`**
  agar BLEU/chrF Mode B tidak bocor.
- **Fallback:** klien `translateModeB` (timeout 5 dtk > timeout server 4 dtk) memakai Mode A bila HTTP gagal, offline,
  key kosong (503), kuota (502) atau jawaban rusak; R9 tetap berlaku. UI menandai "Mode A — Mode B gagal".
- **Jalan lokal:** plugin di `vite.config.ts` memasang handler yang sama di `vite dev` dan `vite preview` (menjawab #18
  tanpa Vercel CLI); hanya variabel `LLM_*` yang dibaca, tidak masuk bundel klien.
- **Async di UI:** `beginTranslation` mengambil chip (isyarat baru selama menunggu masuk kalimat berikutnya),
  `endTranslation` menampilkan hasil. Pilihan Mode A/B di Pengaturan (`settingsStore.translator`, default Mode A).
- **Evaluasi:** `npm run eval` memanggil Gemini untuk 72 pasangan (jeda `LLM_EVAL_DELAY_MS`, coba ulang 3×). Satu
  pasangan gagal → skor Mode B dikosongkan untuk semua subset (A dan B harus dinilai pada kalimat yang sama).

### #41 — 2026-11-27 — Suara Azure lewat `/api/tts` (REST, tanpa SDK)
- **Server (`api/tts.ts`):** REST `POST https://{region}.tts.speech.microsoft.com/cognitiveservices/v1` dengan SSML,
  output `audio-24khz-48kbitrate-mono-mp3`. Tanpa SDK Azure, jadi **tanpa dependency baru**. Pitch/rate per emosi dari
  `prosody.json`. Teks di-escape XML (tidak bisa menyisipkan tag SSML). Input dibatasi: `text` ≤ 300 karakter,
  `emotion` dari `prosody.json`, `voice` hanya dari `azureVoices` (default `AZURE_TTS_VOICE`). Timeout 3 dtk, rate
  limit 30/menit per IP (limiter dipindah ke `api/_rateLimit.ts`, dipakai bersama `/api/translate`).
- **Klien (`speech.ts`):** `speak()` tetap sinkron dan signature-nya sama. Azure dipakai bila online. Web Speech dipakai
  bila HTTP gagal, timeout 3 dtk, atau `play()` ditolak. **503 (key kosong) → Azure dilewati sampai halaman dimuat
  ulang**, agar tanpa key tidak ada request sia-sia tiap kalimat. Ucapan yang dibatalkan (kalimat baru / Hapus) tidak
  memicu fallback dan tidak memanggil `onEnd`.
- **iOS:** satu elemen `Audio` dipakai bersama. `unlockSpeech()` (dipanggil saat "Mulai") memutar WAV senyap 1 sampel
  di elemen itu, supaya `play()` dari loop kamera tidak diblokir.
- **Dev:** plugin di `vite.config.ts` kini memasang `/api/translate` dan `/api/tts`, membaca `LLM_*` dan `AZURE_*`, dan
  menulis body sebagai biner (sebelumnya `.text()`, yang merusak MP3).
- **Belum:** pilihan suara/provider di Pengaturan (F11), cache audio.

### #42 — 2026-11-28 — Suara AI utama: Gemini TTS; suara pria/wanita dipilih di Pengaturan
**Alasan:** akun Azure tidak bisa dibuat (AADSTS50020: akun pribadi tanpa langganan Azure). Gemini TTS memakai
`LLM_API_KEY` yang sudah dipakai Mode B, jadi tidak ada akun/key baru. Bahasa Indonesia didukung; free tier "Free of
charge" (RPM/RPD dicek di AI Studio).
- **Provider di `/api/tts`:** `LLM_API_KEY` ada → Gemini (`POST {LLM_BASE_URL}/interactions`, model `TTS_MODEL`,
  default `gemini-3.8-flash-tts`, jawaban WAV 24 kHz utuh). Hanya `AZURE_SPEECH_KEY` → Azure (#41). Keduanya kosong →
  503 → klien pakai Web Speech.
- **Emosi:** Gemini memakai teks gaya (`prosody.json` `emotions.*.style`) sebagai anotasi `speech_metadata`, bukan
  awalan "Say cheerfully:" (model 3.x bisa ikut membacanya). Azure tetap memakai pitch/rate persen.
- **Suara:** klien mengirim jenis suara `perempuan | laki-laki` (Pengaturan, `settingsStore.voice`); server memetakan
  ke `geminiVoices` (Kore/Charon) atau `azureVoices` (Gadis/Ardi). Nama suara provider tidak diterima dari klien.
  Kore/Charon dipilih dari pengetahuan umum (tabel resmi tidak memberi label gender); ganti di `prosody.json` jika
  hasil dengar tidak cocok.
- **Ditolak: tebak gender dari wajah.** Risiko salah tebak (mempermalukan pengguna di depan lawan bicara), butuh model
  + dependency baru dan beban FPS, dan di luar PRD (F11 sudah meminta pilihan manual Gadis/Ardi).
- **Belum:** Web Speech tidak memilih suara pria/wanita (API browser tidak memberi label gender).

### #43 — 2026-11-28 — Batas tunggu suara AI 8 dtk (server) / 9 dtk (klien)
**Alasan:** uji dengan key asli: Gemini TTS butuh 4,6–5,7 dtk per kalimat pendek (`gemini-3.8-flash-tts` dan
`-flash-lite-tts` hampir sama). Dengan batas 3 dtk (PRD F6) suara AI tidak pernah sempat terdengar. Server memakai
`TTS_TIMEOUT_MS` (default 8000), klien `AI_VOICE_TIMEOUT_MS` = 9000 (lebih lama dari server, pola sama dengan Mode B).
**Konsekuensi:** latensi isyarat → suara (target PRD ≤ 2 dtk) tidak tercapai dengan suara AI; Web Speech tetap
seketika. Usulan: pilihan provider "Suara AI / Suara HP" di Pengaturan (PRD F11) agar pengguna bisa memilih cepat vs
bagus.

### #44 — 2026-11-28 — Suara utama = suara HP (Web Speech) dengan pemilihan suara terbaik; suara AI opsional
**Alasan:** uji key asli: Gemini TTS free tier hanya **10 request/hari** (HTTP 429 "limit: 10 requests per day on
Free Tier") dan ~5 dtk per kalimat (#43); target PRD isyarat → suara ≤ 2 dtk. Web Speech langsung (0 dtk) dan
offline. Kualitasnya bergantung pada suara yang dipilih, jadi `pickVoice` kini memberi skor: jenis suara cocok +4,
kata kualitas ("Natural", "Online", ...) +2, suara network +1, `id-ID` persis +1. Kata kunci ada di `prosody.json`
`webSpeechVoices` agar bisa ditambah tanpa ubah kode. Di Edge ini memilih suara neural Microsoft gratis
"Gadis/Ardi Online (Natural)".
- **Pengaturan:** sumber suara `settingsStore.speechProvider` = `webspeech` (default) | `ai` (`/api/tts`, Gemini atau
  Azure, tetap fallback ke suara HP). Halaman Pengaturan menampilkan nama suara HP yang terpilih.
- **Ditolak:** Google Cloud WaveNet (butuh billing/kartu), Piper di browser (dependency + unduh ±60 MB, satu suara),
  hapus Web Speech (pengguna Tuli bisa kehilangan suara saat offline/kuota habis).

### #45 — 2026-11-30 — Laju deteksi dibatasi 20 fps, 5 fps tanpa tangan, berhenti saat tab tersembunyi
**Masalah:** `CameraView` mengirim frame ke worker setiap kali worker bebas (iPhone 31 FPS), padahal model kata hanya
memakai 15 fps (#37). Separuh kerja GPU/CPU terbuang → HP panas → throttling termal (lag yang muncul setelah
beberapa menit). Deteksi juga tetap penuh saat tidak ada tangan, dan kamera tetap menyala saat tab disembunyikan.
- **Laju:** `src/lib/detectRate.ts` — `DETECT_FPS` 20 (di atas 15 agar jitter rAF tidak membuat window kata kekurangan
  frame), `IDLE_FPS` 5 setelah `IDLE_AFTER_MS` 1,5 dtk tanpa tangan (lebih lama dari jeda kalimat kata 1 dtk; semua jeda
  segmenter berbasis waktu, jadi laju lebih rendah tidak mengubah logikanya). Kalibrasi delegate (#12) tidak dibatasi.
- **Tab tersembunyi:** `visibilitychange` → rAF berhenti dan track video `enabled = false`; worker + model tetap
  dimuat sehingga kembali ke tab langsung jalan.
- **Debug:** HUD menampilkan target laju (20/5); di bawah kamera tampil ms klasifikasi rata-rata.
- **Ditunda:** memperkecil frame sebelum dikirim (`createImageBitmap` `resizeWidth` 320) — baru dicoba jika angka HP
  setelah perubahan ini masih < 15 FPS (risiko akurasi tangan jauh, dukungan Safari lama).
- **Ditolak:** `numHands: 1` (abjad BISINDO dua tangan, #16); model tangan lebih kecil (MediaPipe Tasks hanya punya satu).
- **UI 360 px (bug 2026-11-26):** pilihan Abjad/Kata dan tombol Mulai/Ulang/Hapus digabung jadi satu baris (semua ≥ 48 px).
  StageBar tetap 4 tahap (CLAUDE.md), tidak diubah.

### #46 — 2026-11-30 — F8 Percakapan, `TranslationText` (addedWords), ambang keyakinan di Pengaturan
- **Pipeline isyarat dibagi:** logika `TranslatePage` dipindah apa adanya ke `src/hooks/useSignTranslation.ts`
  (tambahan: `onSentence` untuk riwayat chat, ambang dari Pengaturan, ms klasifikasi untuk debug). Overlay kamera
  (`SignOverlay`), `ModeToggle`, `RunButton` dipakai Terjemah dan Percakapan, jadi tidak ada markup ganda.
- **STT di file sendiri** `src/lib/stt.ts`, bukan di `speech.ts` (pohon file PRD menaruh keduanya di `speech.ts`):
  `speech.ts` sudah ±230 baris TTS. Web Speech `SpeechRecognition` `id-ID`, `interimResults`, `continuous = false`
  (mode continuous menggandakan hasil di Chrome Android; satu ucapan per tahan cukup). Hasil final dipanggil sekali
  dari `onend`. Error dipetakan ke 3 pesan (izin ditolak, butuh internet, gagal); `no-speech`/`aborted` diam.
  Mikrofon berhenti saat tombol dilepas, `pointercancel`/`pointerleave`, dan saat halaman ditinggalkan; suara HP
  dihentikan saat mikrofon mulai agar tidak ikut terekam. Kode kita tidak mengirim audio; recognizer Chrome sendiri
  memakai layanan Google (disebut di PRD). Safari/Firefox tanpa API → tombol nonaktif dengan alasan.
- **Riwayat** `chatStore` (Zustand, tidak di-persist): bertahan saat pindah halaman, hilang saat reload ("selama sesi").
- **addedWords** (`src/lib/translator/addedWords.ts`, PRD §F5 baris "dihitung di klien"): kata di kalimat yang bukan
  kata `lexicon.json` dari gloss input (FS: → nama). Urutan berubah bukan tambahan; bentuk kata berubah (mis. LLM
  "meminum") dihitung tambahan. `sessionStore.sentenceGlosses` menyimpan gloss sumber kalimat terakhir (Mode A dan B).
  Garis bawah + keterangan kecil hanya muncul jika ada kata tambahan. `translateRuleBased` tidak diubah (#32 tetap).
- **Ambang keyakinan** `settingsStore.threshold` (default 0,8, dibatasi 0,5–0,95, NaN → default), slider langkah 0,05.
  Mengubah ambang membuat ulang segmenter; chip yang sudah ada tetap bagian kalimat terbuka.
- **Tidak dibuat:** tangan dominan (fitur dua tangan tidak memakai handedness, jadi tidak akan berefek), mode gelap
  (aplikasi selalu gelap), ekspresi on/off + kalibrasi wajah (ditunda #39), `EmotionBadge` (#39).

### #47 — 2026-11-30 — Ekspresi wajah aktif lagi (mengganti #39) + kotak/label emosi + kalibrasi wajah netral
Pemilik ingin tahap **Emotion Detection** seperti video acuan (`docs/REFERENCE-VIDEO.md`): kotak di wajah dengan label
emosi, alis naik menjadikan kalimat tanya (R9), nada suara mengikuti emosi.
- **Aktif secara bawaan** (`emotion.json` `enabled: true` = nilai awal `settingsStore.faceEnabled`), dengan sakelar
  **Pengaturan › Ekspresi wajah** untuk HP lemah. Worker menerima `face` di pesan `init` (bukan cek statis lagi);
  mengubah sakelar membuat ulang worker. Beban: wajah tiap 3 deteksi, dan deteksi sudah dibatasi 20/5 fps (#45).
- **Kotak + label** (`EmotionBadge` PRD F7): worker menghitung kotak dari landmark wajah (`faceBoxOf`, angka 0–1 saja,
  tidak ada gambar keluar dari worker) dan `CameraView` menggambarnya dengan `drawFaceBox`. Kanvas dicerminkan CSS,
  jadi label digambar dengan `scale(-1, 1)` agar terbaca. Label = emosi live; diperbarui walau belum menekan Mulai,
  tetapi `FaceTracker` (ringkasan kalimat) tetap hanya mengumpulkan saat berjalan.
- **Kalibrasi wajah netral** (PRD F13): di Terjemah › ketuk tahap Ekspresi › tombol. 2 dtk (`CALIBRATION_MS`) blendshape
  mentah dikumpulkan; `calibrateFace` = rata-rata tiap blendshape yang dipakai aturan (min. 5 frame wajah, kalau kurang
  → "Wajah tidak terlihat"). Disimpan di `settingsStore.faceBaseline` (persist), bisa dihapus di Pengaturan.
  Skor dinormalisasi `clamp((v − base) / (1 − base))` sebelum dibandingkan dengan ambang `emotion.json`; tanpa baseline
  hasilnya identik dengan sebelumnya (tes lama tetap lulus). Tujuannya: wajah istirahat yang tampak sedikit tersenyum
  atau beralis naik tidak lagi terbaca senang/bertanya terus.
- **StageBar:** `comingSoon`/"Segera" diganti `inactive`/"Mati" (wajah dimatikan pengguna, bukan fitur yang belum ada).
- **Ditolak:** menggeser ambang (`gte + base`) — bisa melewati 1 untuk wajah istirahat yang tinggi; normalisasi tetap
  dalam 0–1.

### #48 — 2026-11-30 — Pedoman perilaku agen Karpathy ditambahkan ke CLAUDE.md
Isi `CLAUDE.md` dari `multica-ai/andrej-karpathy-skills` (MIT) diunduh dengan `curl` lalu ditempel di akhir
`CLAUDE.md`, di bawah judul "Pedoman perilaku agen (Karpathy)". Judul diturunkan satu tingkat dan isinya tidak diubah.
- **Alasan:** mengurangi asumsi diam-diam, abstraksi berlebihan, dan diff di luar permintaan saat agen AI bekerja.
- **Prioritas:** jika ada yang bertentangan, aturan IsyaratKu di bagian atas `CLAUDE.md` yang menang.
- **Ditolak:** memasang lewat `/plugin` Claude Code. Cara itu hanya berlaku di mesin masing-masing, tidak ikut repo,
  sehingga anggota tim lain tidak mendapatkannya.

### #49 — 2026-11-30 — Mode hemat otomatis (PRD §10) + alat ukur FPS dan latensi di Mode debug
**Masalah:** PRD §10 meminta penurunan beban bertahap jika FPS < 12, tetapi resolusi kamera dan laju wajah tetap.
Kolom FPS dan latensi di tabel metrik PROGRESS kosong karena tidak ada angka yang bisa dibaca saat uji HP.
- **Mode hemat** (`src/lib/lowFps.ts`, `LowFpsGuard`): FPS deteksi < 12 selama 3 dtk → kamera `applyConstraints`
  480×360 (`LOW_VIDEO_CONSTRAINTS`, tetap 4:3). Masih < 12 selama 3 dtk berikutnya → wajah tiap 5 deteksi (pesan
  worker `faceEvery`). Laju idle 5 fps tanpa tangan (#45) tidak dihitung. Langkah tidak dibatalkan dalam satu sesi,
  supaya HP yang kepayahan tidak bolak-balik naik-turun; membuka ulang halaman mengembalikan ke normal.
- **FPS menit 1 vs menit 5** (`MinuteFps` di `src/lib/fps.ts`): rata-rata FPS hanya saat laju aktif (ada tangan),
  dihitung sejak detektor siap. Turun jauh di menit 5 = throttling termal.
- **Latensi isyarat → suara:** dari chip terakhir kalimat ditambahkan sampai suara benar-benar mulai (`onStart` baru
  di `speak`: `utterance.onstart` atau `audio.play()` selesai). Termasuk jeda akhir kalimat (kata 1 dtk, abjad 2,5 dtk),
  penerjemahan, dan TTS. Itulah waktu yang dirasakan pengguna. Tampil di Mode debug: terakhir, rata-rata, jumlah.
- **Risiko:** pada wajah tiap 5 deteksi dan FPS < 12, kalibrasi wajah 2 dtk bisa mendapat < 5 sampel
  (`MIN_CALIBRATION_SAMPLES`) → "Wajah tidak terlihat". Perbaiki jika terjadi di HP.

### #50 — 2026-11-30 — Model Mode B default diganti ke `gemini-flash-lite-latest` (timeout di HP)
**Gejala (uji iPhone 13, build produksi lewat tunnel):** Mode B dipilih tetapi kalimat terasa seperti Mode A; latensi
isyarat → suara rata-rata 8,2 dtk. Log server: `Gemini request failed The operation was aborted due to timeout`.
**Akar masalah:** `gemini-3.1-flash-lite` (tier gratis) lambat dan tidak stabil: 8 request langsung → median 2,4–2,9 dtk,
maks 5,4 dtk, request macet > 15 dtk, dan 503 "high demand". Request yang lewat `LLM_TIMEOUT_MS` 4 dtk jatuh ke Mode A,
jadi pengguna menunggu 4 dtk lalu tetap mendapat Mode A. Thinking bukan penyebab (`thoughtsTokenCount` 0).
- **Perbaikan:** `DEFAULT_MODEL` di `api/translate.ts` = `gemini-flash-lite-latest`: median 0,7 dtk, maks 1,4 dtk
  (langsung); lewat tunnel 8/8 sukses 1,0–1,9 dtk. Kualitas pada 8 contoh setara. `LLM_MODEL` di `.env` tetap bisa menimpa.
- **Risiko:** `-latest` adalah alias; Google bisa memindahkannya ke model lain. Angka BLEU/chrF Mode B di PROGRESS
  diukur dengan `gemini-3.1-flash-lite` → jalankan ulang `npm run eval` sebelum laporan.
- **Ditolak:** menaikkan `LLM_TIMEOUT_MS` (menambah latensi, target PRD ≤ 2 dtk); `gemini-2.5-flash-lite` (404, tidak
  tersedia untuk pengguna baru).

### #51 — 2026-11-30 — Kata dikunci saat tangan berhenti (mode `pause`) + frame deteksi diperkecil
**Keluhan pemilik (uji iPhone 13):** keputusan kata terlalu cepat dan sering salah; sistem harus memahami gerakan utuh,
dan peraga memang berhenti sejenak di antara kata. Titik tangan juga terasa tertinggal.
- **Mode `pause`** (`WordSegmenter` `commitOn: 'pause'`, dipakai aplikasi; `'stable'` lama tetap ada untuk tes/kembali):
  setiap prediksi ≥ ambang menjadi **suara**. Kata diputuskan saat tangan **diam ≥ 350 ms** (`holdMs`), hilang dari
  kamera, atau terbaca `_IDLE`. Pemenang butuh ≥ 3 suara (`minVotes`) dan ≥ 60% (`minShare`); suara terbelah → tidak
  ada chip (lebih baik diam daripada salah). Suara baru dihitung setelah 12 frame window (±0,8 dtk) gerakan baru
  (`minMoveFrames`), agar ujung isyarat sebelumnya yang masih ada di window 2 dtk tidak ikut. Kata yang sama dua kali
  boleh asal dipisah jeda. `minGlossGapMs`/`stableCount` tidak dipakai di mode ini.
- **Gerak** (`src/lib/motion.ts`, `HandMotion`): rata-rata perpindahan 21 titik landmark mentah per detik (satuan tinggi
  gambar, x dikali rasio aspek), tangan tercepat. Fitur model dinormalisasi per tangan, jadi tidak bisa dipakai.
  `STILL_SPEED` 0,25 masih tebakan → Mode debug menampilkan `gerak X · diam/bergerak` untuk kalibrasi di HP.
- **Frame deteksi** (`CameraView`): sisi terpanjang 384 px (`createImageBitmap` `resizeWidth/Height`, `resizeQuality: 'low'`)
  sebelum dikirim ke worker; jika browser menolak opsi resize → kirim ukuran penuh. Koordinat landmark tetap 0–1. HUD
  menulis `480×640 → 384`. Ini mengganti "Ditunda" di #45.
- **Konsekuensi:** chip muncul setelah jeda (±0,35 dtk setelah tangan berhenti), bukan di tengah gerakan; isyarat
  pendek (< 0,8 dtk gerakan) tidak akan terkunci. **Belum diuji di HP:** nilai `STILL_SPEED`, akurasi tangan jauh pada 384 px.
- **Tidak diubah:** penghalusan One Euro (`minCutoff` 1,0); ubah hanya jika titik tangan masih tertinggal setelah ini.

### #52 — 2026-12-01 — Suara AI jadi bawaan (mengganti bawaan #44) + petunjuk mode jeda
**Diputuskan pemilik** (demo harus ekspresif dan bisa laki-laki; iPhone hanya punya suara Indonesia perempuan).
- `speechProvider` bawaan `ai`. Pengaturan tersimpan versi 1 dipindah ke `ai` **satu kali** (`persist` versi 2);
  pilihan "Suara HP" sesudahnya dihormati.
- **Kuota:** jika penyedia membalas 429, `/api/tts` meneruskan 429 (bukan 502) dan klien memakai suara HP selama
  60 dtk sebelum mencoba AI lagi, agar kalimat berikutnya tidak menunggu request yang pasti gagal.
- **Konsekuensi:** latensi isyarat → suara ±5 dtk lebih lama (target PRD ≤ 2 dtk hanya tercapai dengan suara HP);
  kuota gratis Gemini TTS 10 kalimat/hari. Diuji 2026-12-01: satu request asli → 200, WAV, suara laki-laki, 4,7 dtk.
- **Petunjuk keyakinan** mode Kata: "MAKAN 92% — berhenti sejenak" / "58% — peragakan lebih jelas"; petunjuk hilang
  saat chip terkunci. Mode Abjad tetap "58% — tahan lebih stabil" (PRD F7).

### #53 — 2026-12-01 — Perbaikan hasil review kode
- **Mode jeda** (melengkapi #51): satu frame tangan hilang atau tebakan `_IDLE` ragu bukan jeda; tangan diam
  memutuskan hanya setelah ≥ 3 suara (keyakinan yang baru muncul saat jeda tidak terbuang); gerakan awal isyarat saat
  model masih menebak `_IDLE` tetap dihitung.
- Balasan Mode B yang datang setelah **Hapus** atau setelah pindah halaman dibuang.
- Percakapan: selama mikrofon mendengarkan, kalimat ditampilkan tetapi **tidak diucapkan**; menekan mikrofon juga
  mematikan status "berbicara".
- Kalibrasi wajah menunggu sampai 6 dtk jika 2 dtk memberi < 5 sampel (tanpa tangan, deteksi hanya 5 fps).
- Mode hemat: jeda sampel > 1 dtk (tab tersembunyi) tidak dihitung sebagai FPS rendah.
- Latensi debug dihitung dari gerakan terakhir (Kata) atau huruf terakhir (Abjad), bukan dari waktu chip muncul.
- Ejaan setengah jadi dihapus saat segmenter dibuat ulang (pindah halaman/mode).

### #54 — 2026-12-01 — Folder dirapikan
`docs/superpowers/` → `docs/rencana/`; `docs/PROMPTS.md` → `docs/arsip/prompt-per-fase.md`; `docs/CONTEXT.md` →
`docs/arsip/konteks-perencanaan.md`. File sisa di root (halaman uji wajah, zip kit dan model, `graphify-out/`) dipindah
ke folder `Isyaratku-arsip` di luar repo, tidak dihapus. `.vscode/`, `graphify-out/`, `skills-lock.json` masuk
`.gitignore`. Nama file kode dan `PRD.md` tidak diubah. Deploy tetap ditunda (#18).

### #55 — 2026-12-16 — Halaman Belajar (F9): avatar yang memutar ulang landmark dataset
**Disetujui pemilik.** Ide awal: video buatan AI (Wan 2.2). Wan-Animate menggambar ulang gerakan sehingga jari bisa
salah, butuh GPU ≥ 24 GB, dan 31 dari 63 kata tidak punya video. Avatar dibuat dulu; Wan diuji terpisah pada 3 kata.
- **Data:** `public/learn/signs.json` (63 kata, 700 KB, ±250 KB gzip), dibuat `training/make_learn_avatar.py`. 40 kata dari
  Mendeley, 23 kata dari video WL-BISINDO (HandLandmarker + PoseLandmarker full). Satuan = lebar bahu, 15 fps.
- **Satu rekaman per kata = medoid** (paling mirip rekaman lain, dengan penalti tangan tak terdeteksi), bukan rata-rata:
  rata-rata menghasilkan bentuk jari yang tidak pernah diperagakan.
- **Mendeley tampaknya berisi 3 peraga berurutan** (sampel 1–20, 21–40, 41–60; pola tangan terdeteksi berbeda jelas). Dipakai
  41–60 karena paling lengkap. Ini dugaan dari data, bukan dari README. Bisa dipakai untuk split *signer-independent*
  saat latih ulang; akurasi uji 92,7% sekarang memuat peraga Mendeley yang sama dengan data latih.
- **Gambar:** `src/lib/avatar.ts` (kanvas, interpolasi antar-frame), tanpa dependency baru. Wajah selalu netral.
- **Cache:** `/learn/*` memakai aturan NetworkFirst yang sama dengan `/models/*`.
- **Lisensi:** sumber + lisensi tampil di bawah avatar; 23 kata WL-BISINDO non-komersial (CC BY-NC 4.0).
- **Batas:** bentuk tangan saat tidak terdeteksi diisi dari frame terdekat (terbanyak: TIDUR 40%, RAMAH 37%, SENANG dan
  TINGGI 32%). Kecepatan kata Mendeley perkiraan, karena dataset menyamakan semua isyarat menjadi 30 frame. Perlu
  ditinjau pengguna BISINDO.
- **Belum dibuat dari F9:** abjad, deskripsi teks cara memperagakan, mode latihan.

### #56 — 2026-12-17 — `api/` siap dijalankan Vercel
**Disetujui pemilik** (menggantikan penundaan #18). **Alasan:** URL tetap untuk
uji HP. DNS Cloudflare quick tunnel baru terbit setelah lebih dari 2 menit pada 2026-12-17, dan URL-nya berganti tiap kali.
- **Bug terbukti:** kedua fungsi gagal dimuat di Node ESM (`ERR_MODULE_NOT_FOUND`, `ERR_IMPORT_ATTRIBUTE_MISSING`). Impor relatif
  di `api/` dan `src/lib/translator/llm.ts` kini berekstensi `.js`, impor JSON memakai `with { type: 'json' }`.
- **Pengaman:** `tsconfig.api.json` (`nodenext`) ikut `tsc -b`, jadi impor yang salah menggagalkan `npm run build`.
- **`.vercelignore`:** `api/*.test.ts` dikecualikan, karena Vercel menjadikannya endpoint publik.
- **Diverifikasi:** `vercel build` lokal pada salinan repo; kedua fungsi termuat dan menjawab 503 tanpa key. Lalu di deploy
  https://isyaratku-ecru.vercel.app: halaman, model, `/api/translate`, dan `/api/tts` jalan. Belum diuji di HP.
- **Cara deploy:** `npx vercel deploy --prod` dari laptop. Repo GitHub belum dihubungkan, jadi push tidak men-deploy otomatis.
- **Belum dikerjakan:** header CSP + Permissions-Policy di `vercel.json`, yang ditunda sampai deploy.

### #57 — 2026-12-18 — Mode B: `gemini-3.1-flash-lite` + panggilan cadangan (mengganti model #50)
**Disetujui pemilik.** **Akar masalah:** risiko alias di #50 terjadi. `gemini-flash-lite-latest` kini menunjuk
`gemini-3.5-flash-lite`, yang pada 2026-12-17 hanya menjawab < 4 dtk pada 5 dari 16 panggilan (3.1: 15 dari 22).
- **Model dipatok** (bukan alias). `LLM_MODEL` tetap bisa menimpa.
- **Cadangan:** jika Gemini belum menjawab dalam 1,5 dtk atau gagal, `gpt-oss-120b` (open-weight, Groq) ikut dipanggil; kalimat
  valid pertama dipakai, panggilan lain dibatalkan. Tanpa `GROQ_API_KEY`, cadangannya Gemini sekali lagi. `LLM_TIMEOUT_MS`
  (4 dtk) berlaku untuk keseluruhan, jadi klien (5 dtk) tetap sempat jatuh ke Mode A.
- **Data ke Groq** sama dengan Gemini: gloss, label emosi, penanda tanya. Tanpa dependency baru.
- **Terukur 2026-12-18 dini hari, tanpa Groq:** 20/20 berhasil, 0,5–2,6 dtk; model lama di alat uji yang sama 2/10. Beban Gemini
  berubah menurut jam, jadi ukur ulang di jam demo.
- **Groq diuji 2026-12-18** pada 24 pasangan (11 sulit + 13 mudah): semua berhasil, 0,4–1,8 dtk; kuota 100 permintaan/hari.
  BLEU sulit: `120b` 63,32, `20b` 57,89, Gemini 69,00 → dipilih `120b`, Gemini tetap utama.
- **Aturan `TULI`:** kedua model Groq tidak mengenal gloss `TULI` ("Saya menulis", "Dia marah"). Aturan "tulis Tuli" ditambahkan ke
  prompt **hanya jika gloss memuat `TULI`**: dipasang di semua prompt, Gemini memburuk di kalimat lain (p057, p060, p063 pada
  5 dari 5 ulangan). Sesudahnya Gemini 5/5 "Tuli", Groq 5/5 benar makna tetapi 2 kali huruf kecil.
- **Skor** (72 pasangan, Gemini): semua 85,33 / 92,93 · mudah 89,60 / 95,38 · sulit 69,00 / 83,17 (BLEU / chrF).
  `npm run eval` hanya menilai Gemini; Groq dinilai lengkap di Tahap 3.

### #58 — 2026-12-18 — "Suara lokal": Supertonic 3 di HP lewat WebGPU (pilihan ketiga, bawaan tetap suara AI)
**Disetujui pemilik**, termasuk dependency baru `onnxruntime-web` 1.31.1 (MIT; TF.js tidak bisa memuat ONNX). Rancangan dan
hasil uji kandidat: `docs/rencana/2026-12-18-suara-lokal.md`.
- **Model:** `huwaiza/supertonic-3-fp16-onnx`, revisi dipatok `e79b16d2`, 8 berkas = 202 MB (hanya suara F1 dan M1). Lisensi
  bobot OpenRAIL-M, dicantumkan di Pengaturan. `helper.js` contoh web Supertonic (MIT) disalin ke `src/lib/supertonic/`.
- **Unduhan** hanya saat pengguna menekan "Unduh", langsung dari Hugging Face ke Cache Storage (`isyaratku-voice-e79b16d2`),
  dialirkan tanpa ditahan di memori. Tiap berkas dicek ukurannya; berkas terpotong dibuang dan "Coba lagi" melanjutkan.
  Tidak lewat Vercel (batas 100 MB). Tidak ada data pengguna yang keluar dari HP.
- **Jalan di Web Worker** (`src/workers/tts.worker.ts`), hanya WebGPU, 1 thread WASM (tanpa header COOP/COEP). Tanpa WebGPU
  pilihan ini disembunyikan. Model dimuat saat dipilih di Pengaturan atau saat "Mulai"; selama memuat, kalimat memakai suara HP.
- **Emosi:** `speed = 1,05 × (1 + ratePct/100)` dari `prosody.json`; Supertonic tidak punya pengatur nada, jadi `pitchPct`
  diabaikan. **Batas waktu 6 dtk** (rancangan menyebut 4 dtk): terukur 0,8 dtk di laptop, tetapi HP belum diukur; batas ini
  hanya menangkap HP yang macet, lalu jatuh ke suara HP.
- **Offline:** wasm ONNX Runtime (29 MB, nama berhash) disimpan service worker di cache `isyaratku-ort` (CacheFirst), tidak
  di-precache, jadi pengguna lain tidak ikut mengunduhnya.
- **Diverifikasi 2026-12-18, Chrome laptop (RTX 2050):** build produksi: unduh + muat 40 dtk; dibuka ulang offline siap dalam
  9 dtk. Per kalimat median 0,8 dtk (maks 1,5), `speak()` sampai suara terdengar 1,3 dtk. **Belum diuji di HP.**
- **Kejelasan (Whisper, 10 kalimat, hasil browser):** F1 CER 2,3%, 7/10 sempurna. Salah: "Nama saya" → "Namasai", dan **"Saya Tuli."
  → "Saya tulis."**: kata terpenting aplikasi ini, perlu didengar sendiri di HP. M1 belum dinilai (transkripsi Groq gagal setelah
  klip ke-2; audionya ada, durasi sama dengan F1).

### #59 — 2026-12-19 — Folder dirapikan lagi; ejaan khusus untuk "Tuli" tidak dipakai
**Diminta pemilik** (merapikan dan menghapus file yang tidak berguna).
- **Dihapus dari repo** (masih bisa dibuka lewat `git show 6e0808d:<path>`): empat rencana yang sudah selesai dikerjakan,
  yaitu `docs/rencana/2026-11-22-fase-3.md`, `2026-11-22-fase-3-rancangan.md`, `2026-11-26-evaluasi-mode-a.md`, dan
  `2026-11-29-f8-percakapan.md`. Keputusannya sudah ada di dokumen ini.
- **Dihapus dari laptop** (tidak pernah masuk git): `.superpowers/`, `.claude/` (isinya satu symlink rusak),
  `skills-lock.json`, `eval/__pycache__/`.
- **`README.md` ditulis ulang**: sebelumnya masih petunjuk "starter kit", kini menjelaskan aplikasi, perintah, dan folder.
- **Kode tidak dipindah.** Pemindaian `knip` tidak menemukan file atau dependency yang tidak terpakai (`helper.d.ts` hanya
  tipe untuk `helper.js`, memang diperlukan). Tunnel Cloudflare tetap ada untuk menguji versi yang belum di-deploy.
- **"Tuli" di suara lokal:** mengirim ejaan `tu-li` ke Supertonic diuji dan **ditolak**. Suara F1, "Saya Tuli." ejaan biasa
  terdengar benar oleh Whisper 7 dari 8 kali; `tu-li` juga masih menjadi "tulis" pada "Kamu Tuli?" (2 dari 2, sama dengan
  ejaan biasa) dan pada suara M1 (2 dari 3). Hasil berubah tiap kali karena Supertonic memakai derau acak. Whisper juga bisa
  condong ke kata yang lebih umum, jadi penilaian akhir memakai telinga manusia (`docs/panduan/uji-hp.md` bagian 5).
- **Suara laki-laki tetap M1** (dipilih pemilik 2026-12-19 setelah mendengar M1–M5 dengan teks yang sama). Whisper menangkap
  semua kata dengan benar di kelima suara, termasuk setiap "Tuli" (satu teks, satu kali per suara).

### #60 — 2026-12-19 — Suara lokal jadi bawaan dan terpasang sendiri; suara AI dihapus
**Diminta pemilik.** Mengganti #41–#43 dan #52 (suara AI), serta bagian "pilihan ketiga" dan "unduh saat ditekan" di #58.
- **Suara AI (Gemini TTS / Azure) dihapus:** `api/tts.ts`, jalur klien di `speech.ts`, variabel `TTS_*`/`AZURE_*`. Alasan:
  ±5 dtk per kalimat dan hanya 10 kalimat/hari. Tidak ada lagi kalimat yang dikirim ke server untuk disuarakan.
- **Bawaan `speechProvider: 'lokal'`.** Pengaturan versi 3 memindahkan semua pengguna lama sekali ke suara lokal. Pilihan
  kedua: Suara HP (Web Speech), yang juga dipakai sampai model siap, saat gagal, dan di browser tanpa WebGPU.
- **Unduhan otomatis (202 MB, sekali)** mulai setelah frame kamera pertama, supaya model tangan selesai lebih dulu, atau saat
  Pengaturan dibuka. Memilih Suara HP menghentikannya; berkas yang sudah selesai disimpan dan unduhan bisa dilanjutkan.
  "Hapus unduhan" ikut memindahkan ke Suara HP, kalau tidak model akan terunduh lagi.
- **Pengaman crash:** HP yang kekurangan memori menutup halaman saat model dimuat. Karena pemuatan kini otomatis, aplikasi
  bisa crash di setiap kunjungan. `localStorage` menghitung pemuatan yang tidak pernah selesai; setelah 2 kali, aplikasi
  memakai suara HP sampai pengguna menekan "Coba lagi".
- **Batasan:** iPhone tidak memberi tahu web apakah sedang memakai data seluler, jadi unduhan juga berjalan di data seluler.
  **Belum diuji di HP.**
- **Perbaikan keamanan:** `.vercelignore` menggantikan `.gitignore` saat upload, sehingga `.env` ikut terunggah ke sumber
  deploy lama (tidak bisa dibuka publik, terlihat oleh anggota tim Vercel). Kini `.env` dikecualikan.

### #61 — 2026-12-19 — Suara lokal dimatikan di HP: iPhone 13 memuat ulang terus
**Laporan pemilik** (iPhone 13, versi #60): halaman memuat ulang berulang kali dan muncul "Model deteksi tangan gagal dimuat".
- **Penyebab:** memori. Terukur di Chrome laptop, kamera + model tangan + wajah: puncak 650 MB; ditambah suara lokal: 1.402 MB.
  Laporan WebKit menyebut batas sekitar 1,5 GB per halaman di iPhone. Kesimpulan dari pengukuran laptop dan waktu
  munculnya masalah; memori di iPhone sendiri tidak diukur.
- **Pengaman #60 tidak cukup:** hitungannya dihapus saat model "Siap", jadi crash sesudah itu tidak pernah terhitung.
- **Perbaikan:** di HP dan tablet suara lokal tidak dimuat; sisa unduhan 202 MB dihapus; suara HP dipakai. Laptop tidak berubah.

### #62 — 2026-12-19 — Di HP, suara Supertonic dibuat di server kita (tanpa unduhan)
**Disetujui pemilik**, termasuk dependency baru dan pengiriman teks kalimat. Melengkapi #61: HP tidak kuat memuat model.
- **`api/speak.ts`** (fungsi Vercel): `POST {text, voice, speed}` → WAV, `GET` = memanaskan model. Model dan suara sama dengan
  laptop (F1/M1, 8 langkah), diunduh server dari Hugging Face saat start dingin, ukuran tiap berkas dicek.
- **Dependency baru `onnxruntime-node` 1.31.1** (MIT): menjalankan model di CPU server. Hanya biner linux/x64 yang ikut ke fungsi
  (`vercel.json`); `ONNXRUNTIME_NODE_INSTALL=skip` mencegah unduhan CUDA.
- **Region pindah ke Singapura (`sin1`)**, berlaku juga untuk Mode B. Terukur dari laptop pemilik, termasuk jaringan:
  Amerika 2,3 dtk, Singapura **1,4–1,6 dtk** per kalimat pendek; 2,5 dtk untuk 8 kata; start dingin 5,5 dtk.
- **Start dingin disembunyikan:** server dipanaskan saat kamera siap dan saat "Mulai"; sampai siap, suara HP yang bicara. Setelah
  4 menit tanpa kalimat server dianggap dingin lagi. Offline, gagal, atau lebih dari 6 dtk: suara HP.
- **Privasi:** teks kalimat kini dikirim ke server kita. Tidak dicatat, tidak disimpan, tidak diteruskan ke layanan lain; tertulis di
  Pengaturan. Video, gambar, dan landmark tetap tidak pernah dikirim. Pilihan "Suara HP" mematikannya.
- **Batasan:** 30 kalimat/menit per IP; kuota gratis Vercel belum diukur untuk pemakaian panjang. **Belum diuji di iPhone.**

### #63 — 2026-12-19 — Tampilan gaya iOS dan sosok "Boneka lembut"
**Diminta pemilik**, yang memilih mockup 1 dari 3.
- **Tema terang iOS:** token warna di `src/index.css` (`@theme`), kartu putih, satu warna biru, tab bar kaca melayang, daftar
  berkelompok di Pengaturan. Tidak ada mode gelap. Tanpa dependency baru.
- **Kaca buram tidak dipakai di atas kamera:** memburamkan video setiap frame berat untuk HP.
- **Gerak seperlunya:** tombol mengecil saat ditekan, konten baru (chip, gelembung, kalimat, detail tahap) masuk 240 ms. Pindah tab
  tidak dianimasikan karena sering dilakukan. "Kurangi gerakan" di HP dihormati.
- **Avatar:** gerakan tetap dari rekaman dataset, dihaluskan dengan Catmull-Rom (15 → 60 fps), dan menyambung saat mengulang atau
  ganti kata. Ekspresi Netral/Senang/Bertanya dipilih pengguna, **bukan** bagian dari rekaman.

### #64 — 2026-12-19 — Perbaikan hasil perburuan bug
**Disetujui pemilik.** Panduan Claude-BugHunter (dibaca, tidak dipasang) dan audit `/impeccable`.
- **Suara M1 berganti ke suara HP:** kalimat baru membatalkan kalimat lama, dan pembatalan itu dihitung sebagai server gagal. Kini
  hanya kegagalan atau timeout yang menandai server dingin.
- **Batas tunggu suara server 6 → 10 dtk** (laptop tetap 6 dtk). Terukur 4,4 dtk untuk 12 kata dan 6,4 dtk untuk 20 kata.
- **Situs lain ditolak (403):** `/api/translate` dan `/api/speak` memeriksa `Sec-Fetch-Site` dan mewajibkan JSON, supaya halaman
  lain tidak memakai kuota kita. Skrip di luar browser tetap bisa memanggil; itu dibatasi oleh batas laju.
- **Header:** `frame-ancestors 'none'` dan `nosniff` untuk semua halaman (`vercel.json`).
- **UI:** konfirmasi sebelum "Hapus riwayat", pilihan Abjad/Kata dan Ekspresi memakai radio asli (tombol panah), teks 10 px jadi 12 px.
- **Belajar:** 63 kata dikelompokkan per kategori `lexicon.json` (6 bagian, judul menempel saat digulir), bukan satu daftar abjad.
- **Chip dan petunjuk:** menghapus chip tidak mengulang animasi chip lain; petunjuk kosong mengikuti mode Abjad/Kata.
- **Tidak diperbaiki:** batas 30/menit dihitung per server, jadi bisa terlampaui (71 dari 120 lolos). Batas ketat butuh
  penyimpanan bersama. Sisa 4 peringatan sedang `npm audit` ada di alat build; perbaikannya menurunkan `vite-plugin-pwa`.
