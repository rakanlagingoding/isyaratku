# Rencana (ditunda): LFM3 lokal lewat Ollama sebagai provider Mode B tambahan

Status: **disimpan untuk nanti** (2026-11-30), belum dikerjakan. Disetujui arahnya oleh pemilik:
provider tambahan, Gemini tetap default, Mode A tetap rule-based murni.

## Context
Mode B (gloss → kalimat) hanya Gemini (DECISIONS #40): butuh API key, kuota tier gratis, internet.
LFM3 (Liquid AI, blog 2026-10-27) mendukung teks bahasa Indonesia dan jalan lokal lewat Ollama.
Tidak relevan untuk tahap lain: video 2 fps dan tidak mengenal BISINDO (Tangan), suara bahasa Indonesia
tidak didukung (Suara, STT). Demo jalan dari laptop (`vite dev`/`preview` memasang `api/translate.ts`),
jadi HP → laptop → `localhost:11434`. Hanya gloss + emosi yang dikirim (aturan privasi aman).
Vercel produksi tidak menjangkau localhost → di sana tetap Gemini.

Model: nama dari `LLM_MODEL`. Coba LFM3-1.7B dulu (teks, ~1 GB 4-bit, IFEval 96,66); jika tidak ada di
Ollama → `lfm3-omni` (2,0 GB q4_K_M). Tidak ada benchmark terjemahan dari vendor; BLEU/chrF kita yang menilai.

## Prasyarat
1. `winget install Ollama.Ollama`; `ollama pull <model>`.
2. Tanpa dependency npm baru (`fetch`).

## Perubahan
- `src/lib/translator/llm.ts`: pecah `parseSentence(text)` dari `parseGeminiResponse`; tambah
  `buildOllamaRequest(input, model)` untuk `POST /api/chat` (`stream:false`, `format:'json'`, `keep_alive:'30m'`,
  `options.temperature 0.2`, pesan = `SYSTEM` + `FEW_SHOT` + `describe(input)` yang sama dengan Gemini);
  `parseOllamaResponse(json)` → `parseSentence(json.message.content)`.
- `api/translate.ts`: `callOllama` (base `LLM_BASE_URL || http://localhost:11434`, `LLM_MODEL` wajib, tanpa key),
  `callLlm` (`LLM_PROVIDER === 'ollama'` → Ollama, selain itu Gemini), cek 503 sadar provider.
- `eval/run_eval.mjs`: pakai `callLlm`, cetak provider/model, output `eval/results-ollama.csv` untuk Ollama,
  `LLM_EVAL_DELAY_MS=0` untuk lokal.
- Tes: `llm.test.ts` (request + parse), `api/translate.test.ts` (ollama sukses tanpa key, gagal → 502,
  tanpa `LLM_MODEL` → 503).
- Dokumen: `.env.example` (`LLM_PROVIDER`), DECISIONS (entri baru), CONTEXT §6 (pindah dari "ditunda"), PROGRESS.

## Risiko
- Klien `translateModeB` menyerah di 5 dtk; model dingin bisa lebih lambat → permintaan pertama jatuh ke Mode A.
  `keep_alive` menjaga model termuat; ukur latensi nyata sebelum menaikkan timeout.

## Verifikasi
`npm test`, `npm run build`; `ollama run <model> "halo"`; `.env` `LLM_PROVIDER=ollama`; `npm run eval` →
bandingkan `eval/results-ollama.csv` vs `eval/results.csv`; di HP pilih Mode B → kalimat tanpa tanda
"Mode A — Mode B gagal"; matikan Ollama → jatuh ke Mode A.
