# IsyaratKu

PWA mobile-first yang menerjemahkan isyarat tangan **BISINDO** menjadi suara bahasa Indonesia secara realtime, plus arah
balik suara → teks. Proyek mata kuliah **Mesin Penerjemah**.

**Coba:** https://isyaratku-ecru.vercel.app (butuh izin kamera)

## Cara kerja

| Tahap | Yang terjadi | Teknologi |
| --- | --- | --- |
| 1. Tangan | Kamera → titik tangan → gloss, mis. `SAYA MAKAN SUDAH` | MediaPipe, TF.js |
| 2. Ekspresi | Wajah → emosi atau kalimat tanya | MediaPipe blendshapes |
| 3. Interpretasi | Gloss + emosi → "Saya sudah makan." | Mode A (aturan, offline) atau Mode B (LLM) |
| 4. Suara | Kalimat → suara sesuai emosi | Suara AI, suara lokal (Supertonic 3), atau suara HP |

Pengenalan isyarat dan wajah berjalan di browser. **Video kamera tidak pernah dikirim ke server.**

## Menjalankan

Butuh [Node.js](https://nodejs.org) 22 LTS atau lebih baru.

```
npm install
npm run dev
```

Buka alamat `https://…` yang muncul dan abaikan peringatan sertifikat lokal. Mode B dan suara AI butuh API key: salin
`.env.example` menjadi `.env`, lalu isi. Tanpa key, aplikasi tetap jalan dengan Mode A dan suara HP.
**Jangan mengisi key di `.env.example`**, karena file itu ikut ter-commit.

| Perintah | Fungsi |
| --- | --- |
| `npm test` | Unit test (Vitest) |
| `npm run lint` | ESLint |
| `npm run format` | Merapikan format kode (Prettier) |
| `npm run build` | Cek tipe + build produksi ke `dist/` |
| `npm run eval` | Nilai BLEU dan chrF Mode A vs Mode B → `eval/results.csv` |

## Struktur folder

| Folder | Isi |
| --- | --- |
| `src/pages/`, `src/components/`, `src/hooks/` | Tampilan React |
| `src/lib/` | Logika inti tanpa React, dengan tes di sebelahnya |
| `src/workers/` | Deteksi tangan/wajah dan suara lokal di Web Worker |
| `src/store/` | State global (Zustand) |
| `src/data/` | Kosakata, leksikon, aturan Mode A, ambang emosi, nada suara |
| `api/` | Fungsi server Vercel: `translate` (Mode B) dan `tts` (suara AI) |
| `eval/` | Korpus uji dan evaluasi penerjemah |
| `training/` | Notebook pelatihan model dan pembuat data avatar |
| `public/` | Model, ikon, dan data avatar |
| `scripts/` | Skrip bantu build |
| `docs/` | Dokumentasi |

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [PRD.md](PRD.md) | Spesifikasi fitur F1–F13 dan kriteria terima |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Status tiap fase, hasil metrik, bug |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Keputusan teknis dan alasannya |
| [docs/TEAM.md](docs/TEAM.md) | Pembagian tugas dan alur Git |
| [docs/panduan/](docs/panduan/) | Panduan Git, panduan anggota, uji HP, video demo |
| [docs/rencana/](docs/rencana/) | Rancangan yang masih berlaku |
| [docs/arsip/](docs/arsip/) | Catatan perencanaan dan ringkasan sesi lama |
| [training/README.md](training/README.md) | Cara melatih model, sumber dataset |
| [CLAUDE.md](CLAUDE.md) | Aturan proyek untuk agent AI dan anggota |

## Deploy dan uji di HP

- **Produksi:** `npx vercel deploy --prod`. Push ke GitHub tidak otomatis men-deploy.
- **Uji di HP:** buka URL di atas, lalu ikuti [docs/panduan/uji-hp.md](docs/panduan/uji-hp.md).
- **Uji versi lokal di HP tanpa deploy:** `npm run build`, lalu `npm run preview:tunnel` dan `npm run tunnel` di dua
  terminal (butuh `cloudflared`). Siapa pun yang tahu URL-nya bisa membuka aplikasi, jadi matikan setelah selesai.

## Tim

Rakan, Radja, Gilang.
