# Skenario video demo (Fase 8)

Durasi 60–90 detik. Rekam layar HP, ditambah satu kamera yang memperlihatkan peraga.

## Sebelum merekam

- Selesaikan `uji-hp.md` bagian 1–5 dulu; pakai hanya kata yang terbukti dikenali.
- Pengaturan: **Mode B**, **Suara lokal** berstatus "Siap", jenis suara sesuai peraga, Mode debug **mati**.
- Hindari kata yang masih lemah di model: BERANGKAT, AIR, HIJAU, CARI, APA (lihat `docs/PROGRESS.md`).
- Kalibrasi wajah netral dulu.

## Urutan adegan

| # | Isyarat | Wajah | Yang diperlihatkan |
| --- | --- | --- | --- |
| 1 | `HALO` `APA-KABAR` | senyum | 4 tahap menyala berurutan, suara keluar |
| 2 | `SAYA` `DATANG` `RUMAH` `TEMAN` | netral | Chip satu per satu setelah jeda; kata tambahan "ke" digaris bawah |
| 3 | `DIA` `BAIK` | netral | Kalimat pernyataan: "Dia baik." |
| 4 | `DIA` `BAIK` | alis naik | Gloss sama, jadi pertanyaan: "Dia baik?" |
| 5 | `TERIMA-KASIH` | senyum | Penutup |

Adegan 3 dan 4 adalah pesan utama: ekspresi wajah mengubah makna kalimat.

## Yang disebutkan di narasi

- Pengenalan isyarat dan wajah berjalan di HP; video kamera tidak dikirim ke mana pun.
- Mode A (aturan, offline) dibandingkan dengan Mode B (LLM) memakai BLEU dan chrF.
