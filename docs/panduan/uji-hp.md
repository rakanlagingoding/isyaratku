# Uji di HP — daftar periksa dan kalibrasi (Rakan)

Isi kolom **Hasil** saat menguji, lalu salin angka ke tabel "Hasil metrik" di `docs/PROGRESS.md`.

## Persiapan

1. Buka **https://isyaratku-ecru.vercel.app** di HP (iPhone: Safari atau Chrome; Android: Chrome).
2. Muat ulang **2 kali** agar service worker memakai versi terbaru.
3. Pengaturan: nyalakan **Mode debug**. Catat model HP, versi OS, browser: ______________________
4. Pakai **Wi-Fi**: suara lokal (202 MB) terunduh sendiri setelah kamera menyala.

Kalau waktu terbatas, kerjakan bagian **5** dan **2** dulu: suara lokal adalah suara bawaan dan belum pernah diuji di HP.

Menguji perubahan yang belum di-deploy: pakai tunnel, lihat `README.md` bagian "Deploy dan uji di HP".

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
| Isyarat → suara, suara HP | ≤ 2 dtk | ganti sumber suara di Pengaturan, 5 kalimat | |
| Isyarat → suara, suara lokal | ≤ 2 dtk | setelah bagian 5 selesai, 5 kalimat | |
| Isyarat → suara, Mode A + suara HP | ≤ 2 dtk | pembanding tanpa internet, 5 kalimat | |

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
| Ucapkan kalimat sebelum suara lokal siap | Suara HP yang keluar, tetap bersuara | |
| Mode pesawat setelah halaman termuat | Mode A + suara jalan | |

## 5. Suara lokal (DECISIONS #58, #60)

Sudah terpilih dan terunduh sendiri; kemajuannya di Pengaturan › Suara. Uji di iPhone 13 **dan** satu HP Android.

| Langkah | Lulus jika | iPhone 13 | Android |
| --- | --- | --- | --- |
| Buka Pengaturan | Pilihan "Suara lokal" ada. Jika tidak ada, HP tidak mendukung WebGPU: catat, lalu lewati bagian ini | | |
| Buka Terjemah, izinkan kamera, tunggu tanpa menekan apa pun | Pengaturan menampilkan "Siap", halaman tidak tertutup atau memuat ulang sendiri. Lama: ___ dtk | | |
| Ucapkan 5 kalimat di Terjemah | Suara lokal yang keluar, bukan suara HP | | |
| Tekan **Ucapkan ulang** 5 kali, hitung sampai suara terdengar | ≤ 2 dtk per kalimat | | |
| Ucapkan `SAYA` `TULI` 5 kali, perempuan lalu laki-laki | Terdengar "Tuli", bukan "tulis": ___ / 5 dan ___ / 5 | | |
| Berisyarat 5 menit dengan suara lokal | FPS tetap ≥ 15, tab tidak tertutup | | |
| Pilih **Suara HP**, lalu kembali ke **Suara lokal** | Keduanya bersuara | | |
| Mode pesawat, tutup lalu buka lagi aplikasi | Suara lokal tetap jalan | | |

## 6. Utang uji Fase 1–3 dan 5

| Langkah | Lulus jika | Hasil |
| --- | --- | --- |
| Tolak izin kamera | Pesan jelas + "Coba lagi" | |
| Mode **Abjad**: eja nama | Huruf → chip → terucap | |
| Percakapan: tahan mikrofon, bicara | Teks muncul; izin ditolak → pesan | |
| Chrome Android: menu › Instal aplikasi | Terpasang dan terbuka | |
