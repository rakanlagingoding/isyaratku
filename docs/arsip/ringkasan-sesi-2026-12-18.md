# Ringkasan sesi 2026-12-17 s.d. 2026-12-18 (untuk melanjutkan nanti)

Ringkasan ini adalah potret saat sesi berakhir. Keadaan terbaru tetap ada di `git log`, `docs/PROGRESS.md`, dan
`docs/DECISIONS.md`.

## Posisi kode
- **Branch:** `rakan/ekspresi-wajah`, sudah di-push. Commit terakhir: `6e0808d feat: on-device voice with Supertonic 3 on WebGPU`.
- **`main` belum diubah** dan tertinggal dari branch ini. PR terbuka dan berantai: #4 → #5 → #6 (branch ini).
- **Status:** tes 362 lolos, lint bersih, build lolos.
- **Masalah lama:** `src/lib/nativeModel.test.ts` gagal `prettier --check` sejak sebelum sesi ini; belum disentuh.

## Situs online (Vercel)
- **URL tetap:** https://isyaratku-ecru.vercel.app (project `isyaratku`, team `rakan-2cb6`).
- **Isinya:** versi `6e0808d`, termasuk suara lokal.
- **Cara deploy ulang:** jalankan `npx vercel deploy --prod` dari folder proyek.
- **GitHub belum dihubungkan ke Vercel,** jadi push tidak otomatis men-deploy. Ini disengaja: `main` masih versi lama, dan push
  ke `main` akan menimpa situs.
- **Environment Variables (Secret):** `LLM_API_KEY` dan `GROQ_API_KEY`, untuk Production dan Preview.
- **Key hanya ada di `.env` (tidak ikut git) dan di Vercel.** `.env.example` ikut ter-commit, jadi **jangan pernah** mengisi key
  di file itu. Ini sempat terjadi; key Groq sudah dipindahkan dan tidak pernah masuk riwayat git.
- **Belum dipasang:** header keamanan CSP dan Permissions-Policy di `vercel.json`.
- **Tunnel Cloudflare sudah tidak dipakai.** Penyebab gagal sebelumnya: DNS `trycloudflare.com` baru terbit setelah lebih dari
  2 menit, dan URL berganti setiap kali tunnel dijalankan ulang.

## Yang dikerjakan di sesi ini (urut)
1. **Diagnosis Cloudflare.** Server lokal sehat dan tunnel tersambung, tetapi DNS lambat terbit (lihat di atas).
2. **Perbaikan `api/` untuk Vercel (DECISIONS #56).**
   - Impor relatif kini memakai `.js`, impor JSON memakai `with { type: 'json' }`.
   - `tsconfig.api.json` (nodenext) membuat `npm run build` gagal kalau impor yang salah muncul lagi.
   - `.vercelignore` mengecualikan `api/*.test.ts`, supaya tidak menjadi endpoint publik.
3. **Deploy Vercel pertama**, setelah pemilik login lewat device code.
4. **Mode B distabilkan (DECISIONS #57).**
   - Model dipatok ke `gemini-3.1-flash-lite`. Alias `-latest` sempat berpindah ke 3.5 yang lambat.
   - Panggilan cadangan ke Groq `openai/gpt-oss-120b`: dikirim setelah 1,5 dtk atau saat Gemini gagal. Jawaban valid pertama
     dipakai. Batas total 4 dtk, lalu jatuh ke Mode A.
   - Aturan "tulis Tuli" dikirim hanya jika gloss memuat `TULI`. Dipasang di semua prompt, aturan itu merusak kalimat lain.
   - Terukur di situs: 20/20 lalu 10/10 berhasil, 1–2,6 dtk.
5. **Analisis Voicebox (jamiepine/voicebox).**
   - Tidak ada mesinnya yang membuka bahasa Indonesia (`LANGUAGE_PATTERN` menolak `id`).
   - ZONOS3 di dalamnya butuh profil suara hasil kloning.
   - **Keputusan:** Voicebox hanya pembanding di laporan, bukan jalur suara aplikasi.
6. **Uji kandidat suara lokal.**
   - ZONOS3-Mini (GPU laptop): 4,3 dtk per kalimat, terlalu lambat.
   - **Supertonic 3 fp16 di browser dengan WebGPU: dipilih.**
   - ZONOS3 native tidak dicoba, karena butuh instalasi sekitar 10 GB.
   - Rincian: `docs/rencana/2026-12-18-suara-lokal.md`.
7. **Suara lokal dibangun dan di-deploy (DECISIONS #58).** Rinciannya di bagian berikut.

## Suara lokal: cara kerja dan berkasnya
- **Pengaturan > Suara** punya pilihan ketiga, "Suara lokal", dengan tombol Unduh, progres, Hapus unduhan, Coba lagi, dan
  baris lisensi.
- **Model:** `huwaiza/supertonic-3-fp16-onnx`, revisi dipatok `e79b16d2`. Delapan berkas, total 202 MB, hanya suara F1 dan M1.
  Lisensi bobot OpenRAIL-M.
- **Unduhan** hanya saat pengguna menekan Unduh, langsung dari Hugging Face ke Cache Storage `isyaratku-voice-e79b16d2`.
  Tiap berkas dicek ukurannya, dan unduhan yang putus bisa dilanjutkan.
- **Worker** `src/workers/tts.worker.ts`: hanya WebGPU, 1 thread, warm-up "Halo." setelah model dimuat.
- **Tanpa WebGPU,** pilihan ini disembunyikan.
- **Fallback ke suara HP:** selama model dimuat, saat gagal, atau setelah lebih dari 6 dtk.
- **Emosi:** `speed = 1,05 × (1 + ratePct/100)`. Nada (`pitchPct`) diabaikan.
- **Offline:** wasm ONNX Runtime (29 MB) disimpan service worker di cache `isyaratku-ort`.
- **Berkas:**
  - Baru: `src/lib/localVoice.ts` (+ tes), `src/workers/tts.worker.ts`, `src/lib/supertonic/` (`helper.js` salinan MIT,
    `helper.d.ts`, `LICENSE`).
  - Diubah: `src/lib/speech.ts` (provider `'lokal'`, jalur audio bersama), `SettingsPage.tsx`, `prosody.json`
    (`supertonicVoices`), `pwaCache.ts`, `useSignTranslation.ts`, `.prettierignore`.
- **Dependency baru:** `onnxruntime-web` 1.31.1, disetujui pemilik.

## Angka terukur
**Mode B** (BLEU / chrF, 72 pasangan):

| Penerjemah | Semua | Mudah | Sulit |
|---|---|---|---|
| Mode B | 85,33 / 92,93 | 89,60 / 95,38 | 69,00 / 83,17 |
| Mode A | 89,83 / 94,46 | 100 / 100 | 45,37 / 72,01 |

**Cadangan Groq** (24 pasangan): semua berhasil. BLEU sulit: `120b` 63,32, `20b` 57,89.

**Suara lokal** (Chrome laptop, RTX 2050):

| Yang diukur | Hasil |
|---|---|
| Unduh + muat model | 40 dtk |
| Siap lagi setelah dibuka ulang offline | 9 dtk |
| Waktu per kalimat | Median 0,8 dtk (maks 1,5) |
| `speak()` sampai suara terdengar | 1,3 dtk |
| Kejelasan F1 | CER 2,3%, 7/10 sempurna |

- **Salah ucap F1 yang penting:** "Saya Tuli." terdengar sebagai **"Saya tulis."**
- **M1 belum dinilai:** transkripsi Groq gagal mulai klip ke-3.

## Yang belum dikerjakan (prioritas)
1. **Uji suara lokal di HP**, di iPhone 13 dan satu Android:
   - Apakah WebGPU tersedia.
   - Kecepatan per kalimat, targetnya ≤ 2 dtk.
   - Tab tidak crash saat memuat 202 MB.
   - Tetap jalan di mode pesawat.
   - Ucapan "Tuli" terdengar benar.
2. **Hasil uji HP dicatat** di `docs/PROGRESS.md` (tabel metrik) dan, kalau ada keputusan baru, di DECISIONS.
3. **Nilai kejelasan suara M1** (transkripsi ulang saat kuota Groq pulih, atau dengarkan sendiri).
4. **Uji Mode B di jam demo.** Beban Gemini berubah menurut jam.
5. **Tahap 2–3 rencana Mode B:** bandingkan dengan model open-source lokal (SEA-LION, LFM3) untuk laporan. Pengingat LFM3 ada
   di memori.
6. **Header CSP dan Permissions-Policy** di `vercel.json`.
7. **Gabungkan ke `main`** (PR), lalu putuskan apakah GitHub dihubungkan ke Vercel.
8. **Utang lama:** uji HP Fase 1–3 dan 5, sesuai `docs/PROGRESS.md`.

## Catatan kerja
- Aturan proyek tetap berlaku: rencana dulu sebelum kode, `npm test` + `npm run build` sebelum menyatakan selesai, satu fase per
  permintaan, dan dependency baru harus disetujui.
- **Kuota Groq gratis:** 100 permintaan chat per hari untuk `gpt-oss`. Sesi ini memakai sekitar 70 permintaan chat dan sekitar
  190 transkripsi Whisper.
- **Contoh suara hasil uji** (folder sementara, bisa hilang saat laptop dibersihkan):
  `C:\Users\Asus\AppData\Local\Temp\claude\s\514959386292\scratchpad\lv\out\`
