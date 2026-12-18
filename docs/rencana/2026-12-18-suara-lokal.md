# Rancangan: suara lokal di HP (Supertonic 3), Voicebox hanya pembanding

Status: **rancangan, belum dikerjakan** (2026-12-18). Menunggu persetujuan pemilik, termasuk dependency baru.

## Masalah
Suara AI sekarang (Gemini TTS, DECISIONS #42/#52) butuh ±5 dtk per kalimat dan kuota gratis hanya 10 kalimat/hari.
Setelah itu aplikasi jatuh ke suara HP (Web Speech), yang di iPhone hanya punya suara perempuan.

## Hasil uji (2026-12-17/18, laptop RTX 2050 4 GB, 10 kalimat khas IsyaratKu)
Kejelasan = CER dari transkrip Whisper `whisper-large-v3-turbo`, lebih kecil lebih baik. "ke mana" vs "kemana" ikut dihitung
salah, jadi 0,5% praktis sempurna.

| Kandidat | Tempat jalan | Detik per kalimat (median) | CER terbaik | Catatan |
|---|---|---|---|---|
| ZONOS3-Mini (transformers) | GPU laptop | 4,3 | 0,9% (suara Arjun) | Tanpa suara Indonesia asli (logat Hindi/Portugis); GPU hanya terpakai 23% |
| Supertonic 3 fp32 (Python) | CPU laptop | 0,95 | 0,0% (M1) | 4 suara bawaan, 398 MB |
| Supertonic 3 fp32 (browser, WASM) | Chrome laptop | 2,6 | – | CPU diperlambat 4× (tiruan HP): 11,6 dtk, tidak layak |
| Supertonic 3 fp32 (browser, WebGPU) | Chrome laptop | 1,0 | 0,9% | |
| **Supertonic 3 fp16 (browser, WebGPU)** | Chrome laptop | **1,3** | **0,5%** | **201 MB** |
| Supertonic 3 int8 (browser, WASM) | Chrome laptop | 9,6 | – | Lebih kecil (102 MB) tetapi 3–4× lebih lambat |

Belum diuji: **HP sungguhan** (WebGPU di iPhone 13 / Android), ZONOS3 native `zonos3.cpp` (butuh CMake, Visual Studio C++,
Rust, CUDA Toolkit ±10 GB; tidak dipasang).

## Voicebox (jamiepine/voicebox 0.7.3, MIT): tidak dipakai sebagai suara utama
Dibaca dari kode, tidak dipasang:
- Tidak ada mesin yang membuka bahasa Indonesia. `LANGUAGE_PATTERN` di `backend/models.py` menolak `id`; ZONOS3-Mini
  (bisa Indonesia) hanya didaftarkan untuk 22 bahasa.
- Suara siap pakai di `POST /v1/audio/speech` hanya dari Kokoro dan Qwen CustomVoice (tanpa Indonesia). ZONOS3 butuh profil
  suara hasil kloning rekaman seseorang, dan bahasa profil divalidasi dengan pola yang sama.
- Aplikasi laptop (Python + PyTorch). Situs Vercel tidak bisa memanggilnya tanpa membuka API laptop ke internet.
- Kecepatan ZONOS3 di laptop ini 4,3 dtk per kalimat, tidak lebih baik dari Gemini TTS.

Jadi Voicebox butuh fork (tambah `id`) + rekaman suara orang yang setuju dikloning + laptop selalu menyala. Cukup dipakai
sebagai **pembanding di laporan**, bukan jalur suara aplikasi.

## Rancangan yang disarankan: pilihan suara "Suara lokal" (Supertonic 3 fp16 di browser)
1. **Pengaturan:** `speechProvider` mendapat nilai baru `'lokal'` di samping `'ai'` dan `'webspeech'` (F11). Bawaan tidak
   diubah sampai lolos uji HP.
2. **Unduh sekali, saat dipilih:** 201 MB dari Hugging Face (CORS terbuka, dicek 2026-12-18), revisi dipatok
   `huwaiza/supertonic-3-fp16-onnx@e79b16d2`. Disimpan di Cache Storage memakai aturan cache yang sama dengan `/models/*`
   (`src/lib/pwaCache.ts`). Tidak lewat Vercel (batas upload Hobby 100 MB).
3. **Jalan di Web Worker** dengan ONNX Runtime Web, `executionProviders: ['webgpu']`. Tanpa WebGPU → pilihan ini tidak
   ditawarkan (WASM terlalu lambat di HP).
4. **Emosi:** `prosody.json` `ratePct` → parameter `speed` Supertonic. Tidak ada pengatur nada; `pitchPct` diabaikan.
5. **Suara:** perempuan = `F1`, laki-laki = `M1` (`prosody.json`, kunci baru `supertonicVoices`).
6. **Cadangan:** gagal atau > 4 dtk → suara HP, sama seperti jalur `ai` sekarang.
7. **Privasi:** tidak ada data yang keluar dari HP; hanya unduhan model.

### Berkas yang berubah
`src/lib/speech.ts` (+ tes), `src/workers/tts.worker.ts` (baru), `src/store/settingsStore.ts`, `src/pages/SettingsPage.tsx`,
`src/data/prosody.json`, `src/lib/pwaCache.ts`, `vite.config.ts` (header COOP/COEP bila perlu untuk thread WASM),
`docs/DECISIONS.md`, `docs/PROGRESS.md`.

### Dependency baru (perlu persetujuan)
- `onnxruntime-web` (MIT): menjalankan ONNX di browser. TF.js yang sudah ada tidak bisa memuat model ONNX.
- Kode `helper.js` contoh web Supertonic (MIT) disalin ke `src/lib/supertonic/` dengan atribusi, bukan paket npm.

### Lisensi
Bobot Supertonic 3: **OpenRAIL-M** (bukan MIT): boleh dipakai, dengan larangan penggunaan tertentu (mis. menipu,
meniru orang). Wajib dicantumkan di halaman Pengaturan/Tentang dan di laporan.

### Uji terima
1. `npm test`, `npm run build`.
2. Di iPhone 13 dan satu HP Android: unduhan 201 MB selesai, 10 kalimat di atas ≤ 2 dtk per kalimat, tanpa tab crash.
3. Mode pesawat setelah unduhan: suara lokal tetap jalan.
4. HP tanpa WebGPU: pilihan "Suara lokal" tidak muncul.

### Risiko
- WebGPU di iPhone 13 belum dicoba; jika tidak tersedia atau lambat, rancangan ini gugur dan suara tetap Gemini + HP.
- 201 MB besar untuk kuota data; unduhan hanya atas pilihan pengguna, dengan peringatan ukuran.
- Model fp16 dibuat pihak ketiga (timbrereads). Alternatif: konversi sendiri dari bobot resmi.
