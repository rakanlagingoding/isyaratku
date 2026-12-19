# Ringkasan sesi — 30 November s.d. 1 Desember 2026

Catatan serah terima untuk sesi Claude Code baru. Jika ada pertentangan dengan `PRD.md`, `CLAUDE.md`,
`docs/PROGRESS.md` atau `docs/DECISIONS.md`, dokumen-dokumen itu yang berlaku.

## Cara memulai sesi baru

Kirim perintah ini:

```
Baca CLAUDE.md, docs/PROGRESS.md, docs/DECISIONS.md (#47–#54), docs/TEAM.md, dan
docs/arsip/ringkasan-sesi-2026-12-01.md. Saya Rakan. Jelaskan kondisi terakhir dan apa yang tersisa
sebelum mengubah apa pun.
```

## Kondisi saat sesi ditutup

- Branch `rakan/ekspresi-wajah`, tiga commit sesi ini sudah di-push:
  - `a82b31c` chore: folder docs dirapikan + pedoman agen di `CLAUDE.md`
  - `acb696a` feat: kata dikunci saat jeda, mode hemat FPS, suara AI bawaan, perbaikan review
  - `032b2e9` docs: DECISIONS #48–#54, daftar periksa uji HP, skenario demo, hasil eval baru
- PR terbuka, semuanya milik Rakan, **belum di-merge**: #4 (`rakan/azure-tts` → `main`), #5
  (`rakan/optimasi-hp` → #4), #6 (`rakan/ekspresi-wajah` → #5). Urutan merge: #4 → #5 → #6, ganti base ke
  `main` setiap kali PR sebelumnya masuk. Belum ada PR dari Gilang atau Radja.
- Verifikasi terakhir sebelum commit: `npm test` 333 lulus, `npm run lint` bersih, `npm run build` OK.
- File ringkasan ini belum di-commit.
- Server preview (port 4173) dan `cloudflared` **sudah dimatikan** (1 Des). URL tunnel lama tidak berlaku lagi;
  menjalankan ulang tunnel memberi URL baru, jadi pengaturan di HP mulai dari bawaan.

## Yang dikerjakan

| Topik | Hasil |
| --- | --- |
| Repo `multica-ai/multica` | Dianalisis: platform orkestrasi agen, bukan library. Dibatalkan, tidak ada yang masuk repo |
| Repo `multica-ai/andrej-karpathy-skills` | Pedomannya diunduh dengan `curl` dan ditambahkan di akhir `CLAUDE.md` (#48) |
| Mode hemat PRD §10 + alat ukur | FPS < 12 → kamera 480×360, lalu wajah tiap 5 deteksi; Mode debug menampilkan FPS menit 1/5 dan latensi (#49) |
| Mode B terasa seperti Mode A | Akar masalah: `gemini-3.1-flash-lite` sering timeout. Model bawaan kini `gemini-flash-lite-latest` (#50) |
| Kata diputuskan terlalu cepat | Mode `pause`: kata dikunci saat tangan berhenti; frame deteksi 384 px (#51) |
| Suara | Suara AI jadi bawaan, pengaturan lama dipindah sekali; kuota habis (429) → suara HP 60 dtk (#52) |
| Review kode | Diperbaiki: jeda palsu di mode `pause`, balasan Mode B basi, mikrofon merekam suara aplikasi, kalibrasi wajah tanpa tangan, mode hemat sesudah tab tersembunyi, hitungan latensi, ejaan tersisa (#53) |
| Folder | `docs/superpowers/` → `docs/rencana/`; prompt dan konteks → `docs/arsip/`; file sisa dipindah ke `c:\Kuliah\Semester 5\MP\Isyaratku-arsip\` (#54) |
| Panduan | `docs/panduan/uji-hp.md`, `docs/panduan/video-demo.md` |

## Angka terukur

**Uji iPhone 13, Chrome (30 Nov, sebelum #51):** FPS menit 1 = 17, menit 5 = 16; deteksi 32 ms (GPU);
klasifikasi 4 ms; isyarat → suara rata-rata 8,2 dtk (sebelum Mode B diperbaiki).

**`npm run eval`, 72 pasangan (1 Des, BLEU / chrF):**

| Subset | Mode A | Mode B |
| --- | --- | --- |
| semua | 89,83 / 94,46 | 85,99 / 92,23 |
| mudah | 100 / 100 | 91,00 / 95,03 |
| sulit | 45,37 / 72,01 | 66,00 / 81,03 |

Target PRD "Mode B > Mode A" belum tercapai secara keseluruhan; referensi kalimat mudah sama persis dengan
keluaran aturan. Laporkan per subset.

**Suara AI:** satu request asli → 200, WAV, 4,7 dtk. Kuota gratis 10 kalimat per hari.

## Yang tersisa (bagian Rakan)

1. **Uji HP** mengikuti `docs/panduan/uji-hp.md`. Semua perubahan sesi ini belum diuji di HP. Mulai dari
   kalibrasi `STILL_SPEED` (`src/lib/motion.ts`, 0,25 masih tebakan) dan `holdMs` (350,
   `src/lib/segmenter.ts`).
2. Isi tabel metrik di `docs/PROGRESS.md`: latensi isyarat → suara, deteksi kalimat tanya, FPS sesudah #51.
3. Merge PR #4 → #5 → #6 setelah uji HP.
4. Fase 8: rekam video demo (`docs/panduan/video-demo.md`), perbaiki bug dari uji pengguna.
5. Review PR Gilang dan Radja saat ada.

## Menunggu keputusan pemilik

- Usulan ubah `PRD.md` (belum diubah): F4 — kata dikunci saat tangan berhenti, bukan setelah 3 prediksi
  stabil; F6/F11 — suara AI sebagai bawaan.
- Deploy Vercel: **ditunda** (#18). Sebelum deploy, cek `api/*.ts`: kemungkinan gagal dimuat (impor relatif
  tanpa ekstensi, impor JSON tanpa `with { type: 'json' }`). Belum diuji.
- Mode B lokal lewat Ollama/LFM3: rencana tersimpan di `docs/rencana/2026-11-30-mode-b-ollama.md`, belum
  dibangun.
- Graph `graphify` (kini di folder arsip): dokumen belum terhubung ke node kode.

## Risiko dan catatan

- Perbaikan di `src/hooks/useSignTranslation.ts` belum punya unit test.
- Dengan suara AI, latensi bertambah ±5 dtk; target ≤ 2 dtk hanya mungkin dengan suara HP.
- iPhone hanya punya suara Indonesia perempuan (Damayanti); suara laki-laki hanya lewat suara AI.
- Isyarat dengan gerakan < 0,8 dtk tidak terkunci di mode `pause`.
- Kata lemah di model: BERANGKAT, AIR, HIJAU, CARI, APA (tugas Radja).
- `README.md` masih berisi teks "starter kit" lama.

## Referensi yang ditemukan (belum dipakai)

- [2nd_place_GISLR](https://github.com/ffs333/2nd_place_GISLR): arsitektur 1D CNN + transformer di atas landmark (untuk Radja).
- [sign-language-processing/segmentation](https://github.com/sign-language-processing/segmentation): model batas kata, jika aturan jeda kurang.
- [BISINDO Video Dataset](https://data.mendeley.com/datasets/f33k9w86wr): tambahan data kata.
- [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx): TTS di browser; suara Indonesia belum terkonfirmasi.
- NVIDIA NeMo Speech: tidak cocok (TTS tanpa bahasa Indonesia, ASR butuh GPU server).

## Cara menjalankan uji di HP

```
npm run build
npm run preview:tunnel    # terminal 1
npm run tunnel            # terminal 2, salin URL https://….trycloudflare.com
```

Muat ulang halaman 2 kali di HP agar service worker memakai versi baru.

## Preferensi kerja pemilik

Chat dan dokumen dalam bahasa Indonesia, kode dalam bahasa Inggris; jelaskan apa, mengapa, dan bagaimana di
setiap langkah.
