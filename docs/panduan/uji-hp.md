# Uji di HP — daftar periksa dan kalibrasi (Rakan)

Isi kolom **Hasil** saat menguji, lalu salin angka ke tabel "Hasil metrik" di `docs/PROGRESS.md`.

## Persiapan

1. `npm run build`
2. Terminal 1: `npm run preview:tunnel`. Terminal 2: `npm run tunnel`.
3. Buka URL `https://….trycloudflare.com` di HP. Muat ulang **2 kali** agar service worker memakai versi baru.
4. Pengaturan: nyalakan **Mode debug**. Catat model HP, versi OS, browser: ______________________

Selama tunnel menyala, siapa pun yang tahu URL-nya bisa membuka aplikasi. Matikan setelah selesai.

## 1. Gerak dan kata terkunci (DECISIONS #51)

Mode **Kata**, tekan **Mulai**.

| Langkah | Lulus jika | Hasil |
| --- | --- | --- |
| Tahan tangan diam di depan kamera | Baris `gerak` terbaca **diam**. Jika tidak, catat angkanya | |
| Gerakkan tangan pelan seperti berisyarat | Terbaca **bergerak** | |
| Peragakan `HALO`, lalu diam sejenak | Chip muncul **setelah** berhenti, bukan saat masih bergerak | |
| Peragakan 10 kata, jeda di antaranya | Catat: benar ___ / salah ___ / tidak muncul ___ | |
| Mundur ±1,5 m dari kamera | Tangan tetap terdeteksi | |

Jika tangan yang ditahan tetap terbaca "bergerak": naikkan `STILL_SPEED` di `src/lib/motion.ts`
(sekarang 0,25) ke sedikit di atas angka tertinggi yang terbaca saat diam. Jika chip muncul saat masih bergerak
pelan: turunkan. Jika terlalu cepat atau lambat terkunci: ubah `holdMs` (350) di `src/lib/segmenter.ts`.

## 2. Performa

| Metrik | Target | Cara ukur | Hasil |
| --- | --- | --- | --- |
| FPS menit 1 | ≥ 15 | HUD, setelah 1 menit berisyarat | |
| FPS menit 5 | ≥ 15 | HUD, setelah 5 menit berisyarat | |
| Baris kuning `hemat:` | tidak muncul | HUD | |
| Isyarat → suara, suara AI | – | rata-rata 5 kalimat | |
| Isyarat → suara, suara HP | ≤ 2 dtk | ganti sumber suara di Pengaturan, 5 kalimat | |

Catatan: angka latensi dihitung dari chip terakhir sampai suara mulai, termasuk jeda akhir kalimat. Menekan
**Jeda** di tengah kalimat merusak angka; muat ulang halaman sebelum mengukur.

## 3. Ekspresi wajah

| Langkah | Lulus jika | Hasil |
| --- | --- | --- |
| Terjemah › ketuk tahap Ekspresi › kalibrasi 2 dtk | Berhasil, bukan "Wajah tidak terlihat" | |
| Senyum, lalu wajah netral | Label berubah ≤ 0,5 dtk | |
| 10 kalimat dengan **alis naik** (mis. `DIA BAIK`) | Berakhir `?`: ___ / 10 (target ≥ 8) | |
| 10 kalimat wajah netral | Berakhir `.`: ___ / 10 | |

## 4. Penerjemah dan suara

| Langkah | Lulus jika | Hasil |
| --- | --- | --- |
| Pengaturan › Mode B, 5 kalimat, ketuk tahap Interpretasi | Tertulis "Mode B", bukan "Mode A — Mode B gagal" | |
| Kata yang ditambah penerjemah | Digaris bawah | |
| Suara AI, pilih laki-laki | Terdengar laki-laki | |
| Lebih dari 10 kalimat suara AI (kuota habis) | Pindah ke suara HP, tetap bersuara | |
| Mode pesawat setelah halaman termuat | Mode A + suara HP jalan | |

## 5. Utang uji Fase 1–3 dan 5

| Langkah | Lulus jika | Hasil |
| --- | --- | --- |
| Tolak izin kamera | Pesan jelas + "Coba lagi" | |
| Mode **Abjad**: eja nama | Huruf → chip → terucap | |
| Percakapan: tahan mikrofon, bicara | Teks muncul; izin ditolak → pesan | |
| Chrome Android: menu › Instal aplikasi | Terpasang dan terbuka | |
