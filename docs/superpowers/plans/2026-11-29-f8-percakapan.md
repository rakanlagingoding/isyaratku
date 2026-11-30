# Rencana Implementasi F8 Percakapan

> **Untuk agent pelaksana:** WAJIB memakai sub-skill superpowers:subagent-driven-development (disarankan) atau superpowers:executing-plans untuk menjalankan rencana ini per tugas. Langkah memakai checkbox (`- [ ]`) untuk dilacak.

**Tujuan:** Mengganti placeholder Percakapan dengan halaman dua arah: isyarat → kalimat bersuara (pipeline yang sama dengan Terjemah) dan suara tahan-untuk-bicara → teks besar, plus riwayat chat selama sesi.

**Arsitektur:** Pipeline isyarat di `TranslatePage` dipindah ke satu hook `useSignTranslation` agar dipakai kedua halaman tanpa mengubah perilaku. Tambah modul STT murni TypeScript `src/lib/stt.ts` (Web Speech `SpeechRecognition`, env bisa disuntik seperti `speech.ts`) dan store Zustand `chatStore` di memori. Halaman tersusun dari `CameraView` + `CaptionBar` (atas), `ChatHistory` + teks STT besar (tengah), `MicButton` + tombol kontrol (bawah).

**Teknologi:** React 18, TypeScript strict, Zustand 5, Tailwind 4, Vitest + Testing Library. Tanpa dependency baru.

**Spesifikasi:** `PRD.md` §9 F6 (butir STT: `startListening(onPartial, onFinal)` / `stopListening()`, `lang = 'id-ID'`, `interimResults = true`, tidak didukung → tombol mikrofon nonaktif dengan penjelasan, teks final ≤ 1 dtk setelah selesai bicara) dan §9 F8 (layar terbagi; mikrofon tahan-untuk-bicara; riwayat `ChatMessage[]` selama sesi; tombol **Hapus riwayat**). Tipe `ChatMessage` sudah ada di `src/types.ts:43`.

## Konteks

Fase 7 mencatat "F8 Percakapan" belum dikerjakan (`docs/PROGRESS.md`). `src/pages/ConversationPage.tsx` masih `PlaceholderPage`. Arah 2 (suara → teks) belum punya kode; TTS (`speak`, `unlockSpeech`, `stopSpeaking` di `src/lib/speech.ts`) dan alur lengkap isyarat → kalimat → suara hanya ada di dalam `src/pages/TranslatePage.tsx:27-166`.

## Batasan Global

- Teks UI bahasa Indonesia; nama file/variabel/komentar kode bahasa Inggris (CLAUDE.md).
- Target sentuh ≥ 48 px (`min-h-12` ke atas), teks hasil ≥ 24 px (`text-2xl` ke atas), cek tata letak di lebar 360 px.
- Modul `src/lib/`: TypeScript murni tanpa React, dengan `*.test.ts` di sebelahnya.
- State global di Zustand dalam `src/store/`.
- Kode kita tidak mengirim audio/video ke mana pun. (STT Chrome memakai layanan Google; itu bawaan browser dan sudah disebut di PRD.)
- Tanpa dependency baru. `npm test` dan `npm run build` wajib lolos setiap tugas; `npm run lint` bersih.
- Jangan sentuh `api/translate.test.ts` yang belum di-commit milik pemilik. Kerjakan di branch baru `rakan/percakapan`.

## Fokus Review

1. **Browser tanpa `SpeechRecognition`** (Safari iOS, Firefox): tombol mikrofon nonaktif tapi tetap bisa difokus, alasan tampil, tidak crash. → Tugas 1 tes `isListeningSupported false`, Tugas 4 tes `unsupported mic`.
2. **Izin mikrofon ditolak** (`error: 'not-allowed'`): pesan "Izin mikrofon ditolak…", tombol bisa dipakai lagi (tidak macet di status mendengarkan). → Tugas 1 tes `maps errors`, Tugas 5 uji manual.
3. **Dilepas tanpa bicara / final kosong**: tidak ada bubble kosong. → Tugas 1 tes `no final when nothing heard`, Tugas 2 tes `ignores blank`.
4. **Jari bergeser keluar tombol / ada telepon masuk** (`pointerleave`, `pointercancel`): berhenti mendengarkan; mikrofon tidak pernah macet menyala. Meninggalkan halaman saat ditahan juga menghentikannya. → Tugas 4 tes `pointercancel stops`, Tugas 5 `stopListening()` saat unmount.
5. **Offline** (STT Chrome butuh internet, `error: 'network'`): pesan "Pengenalan suara butuh internet." → Tugas 1 tes `maps errors`.

---

### Task 1: Modul STT `src/lib/stt.ts`

**File:**
- Buat: `src/lib/stt.ts`, `src/lib/stt.test.ts`

**Antarmuka:**
- Menghasilkan:
  ```ts
  export type SttError = 'not-allowed' | 'network' | 'failed';
  export type SttEnv = { Recognition?: new () => RecognitionLike };
  export function isListeningSupported(env?: SttEnv): boolean;
  export function startListening(
    onPartial: (text: string) => void,
    onFinal: (text: string) => void,
    opts?: { onError?: (e: SttError) => void; onEnd?: () => void },
    env?: SttEnv,
  ): boolean; // false = tidak didukung atau start() melempar error
  export function stopListening(env?: SttEnv): void;
  ```
  `RecognitionLike` = tipe lokal minimal (`lang`, `interimResults`, `continuous`, `start`, `stop`, `abort`, `onresult`, `onerror`, `onend`); `lib.dom` TS tidak punya `webkitSpeechRecognition`. Env default: `window.SpeechRecognition ?? window.webkitSpeechRecognition`, di-cache seperti `browserEnv()` di `speech.ts`. Simpan instance aktif di state modul per env (`WeakMap<SttEnv, RecognitionLike>` atau field `state` di env, meniru `SpeechEnv.state`).

Perilaku yang dikunci tes:
- `lang = 'id-ID'`, `interimResults = true`, `continuous = false` (Chrome Android menggandakan hasil di mode continuous; satu ucapan per tahan sudah cukup).
- Setiap event `result`, susun ulang dari **seluruh** `event.results` (bukan dari `resultIndex`): `final` = gabungan transcript yang `isFinal`, `interim` = sisanya; panggil `onPartial((final + ' ' + interim).trim())` jika tidak kosong.
- `onFinal(final.trim())` dipanggil **sekali**, dari `onend`, hanya jika tidak kosong. Lalu `onEnd()` (selalu, termasuk setelah error).
- Kode error: `not-allowed`, `service-not-allowed` → `'not-allowed'`; `network` → `'network'`; `no-speech`, `aborted` → tanpa `onError`; lainnya → `'failed'`.
- `startListening` saat masih ada sesi aktif: `abort()` sesi lama (handler-nya dilepas dulu, jadi tidak ada `onFinal`/`onEnd` darinya), lalu mulai sesi baru.
- `start()` melempar error → `onError('failed')`, kembalikan `false`.
- `stopListening` memanggil `stop()` (agar hasil final tetap datang); tidak melakukan apa-apa jika tidak sedang mendengarkan.

- [ ] **Langkah 1: Tulis tes yang gagal** di `src/lib/stt.test.ts` dengan kelas `FakeRecognition` (mencatat panggilan `start/stop/abort`, menyediakan `emitResult(results: Array<[transcript, isFinal]>)`, `emitError(code)`, `emitEnd()`):
  - `isListeningSupported`: `false` untuk `{}`, `true` dengan `{ Recognition: FakeRecognition }`.
  - `configures id-ID with interim results`: setelah start, `lang === 'id-ID'`, `interimResults === true`.
  - `partial then final`: emit `[['saya', false]]` → `onPartial('saya')`; emit `[['saya mau', true]]` → `onPartial('saya mau')`; `onFinal` belum dipanggil; `emitEnd()` → `onFinal('saya mau')` sekali, `onEnd` sekali.
  - `no final when nothing heard`: `emitError('no-speech')`, `emitEnd()` → `onFinal` tidak dipanggil, `onError` tidak dipanggil, `onEnd` dipanggil.
  - `maps errors`: tabel `not-allowed→'not-allowed'`, `service-not-allowed→'not-allowed'`, `network→'network'`, `audio-capture→'failed'`.
  - `restart aborts the previous session`: start A, start B → `abort` A dipanggil; `emitEnd()` di A tidak memicu handler A.
  - `start throws`: Recognition yang `start`-nya melempar → kembali `false`, `onError('failed')`.
  - `stopListening calls stop`, dan tidak melakukan apa-apa sebelum ada start.
- [ ] **Langkah 2:** `npx vitest run src/lib/stt.test.ts` → GAGAL (modul belum ada).
- [ ] **Langkah 3:** Implementasikan `src/lib/stt.ts` sesuai antarmuka di atas.
- [ ] **Langkah 4:** `npx vitest run src/lib/stt.test.ts` → LOLOS.
- [ ] **Langkah 5:** Commit `feat(stt): Web Speech recognition id-ID with partial/final (F6)`.

### Task 2: Store riwayat chat `src/store/chatStore.ts`

**File:**
- Buat: `src/store/chatStore.ts`, `src/store/chatStore.test.ts`

**Antarmuka:**
- Memakai: `ChatMessage` dari `src/types.ts`.
- Menghasilkan:
  ```ts
  export const useChatStore: UseBoundStore<StoreApi<{
    messages: ChatMessage[];
    add: (from: ChatMessage['from'], text: string) => void;
    clear: () => void;
  }>>;
  ```
  Tidak di-persist (PRD: "selama sesi"; bertahan saat pindah halaman, hilang saat reload). `id` = `crypto.randomUUID()`, `createdAt` = `new Date().toISOString()`, `text` di-trim.

- [ ] **Langkah 1: Tes yang gagal** (reset dengan `useChatStore.setState({ messages: [] })` di `beforeEach`, seperti `sessionStore.test.ts`):
  - `adds messages in order`: `add('signer','Saya sudah makan.')`, `add('speaker','oke')` → `messages.map(m => [m.from, m.text])` sama dengan `[['signer','Saya sudah makan.'],['speaker','oke']]`; id berbeda; `createdAt` bisa di-parse sebagai tanggal.
  - `ignores blank`: `add('speaker','   ')` → `messages.length === 0`.
  - `clear empties history`.
- [ ] **Langkah 2:** `npx vitest run src/store/chatStore.test.ts` → GAGAL.
- [ ] **Langkah 3:** Implementasikan.
- [ ] **Langkah 4:** Perintah yang sama → LOLOS.
- [ ] **Langkah 5:** Commit `feat(chat): session chat history store (F8)`.

### Task 3: Bagi pipeline isyarat — hook `useSignTranslation` + `ModeToggle`

Refactor murni `TranslatePage`; perilaku Terjemah harus sama persis.

**File:**
- Buat: `src/hooks/useSignTranslation.ts`, `src/components/ModeToggle.tsx`, `src/components/ModeToggle.test.tsx`
- Ubah: `src/pages/TranslatePage.tsx` (pindahkan baris ±27-139 serta radiogroup mode ±222-246 + `radioClass` keluar)

**Antarmuka:**
- Memakai: semua yang di-import `TranslatePage` sekarang (`loadModels`, `Segmenter`, `WordSegmenter`, `FaceTracker`, `toEmotion`, `speak`, `stopSpeaking`, `unlockSpeech`, `isSpeechSupported`, `translateModeB`, `useSessionStore`, `useSettingsStore`).
- Menghasilkan:
  ```ts
  export const SIGN_THRESHOLD = 0.8; // pindahan dari THRESHOLD di TranslatePage
  export function useSignTranslation(opts?: { onSentence?: (text: string) => void }): {
    classifier: Classifier | null;
    onFrame: (frame: HandFrame, aspect: number) => void;
    onFace: (blendshapes: Blendshapes | null, t: number) => void;
    toggleRunning: () => void;
    clearAll: () => void;
    say: (text: string, emotion: Emotion) => void;
    speechOk: boolean;
    mock: boolean;       // classifier?.status(mode) === 'mock'
    signsReady: boolean; // classifier?.status('signs') === 'model'
  };
  // ModeToggle.tsx
  export default function ModeToggle(props: {
    mode: RecognitionMode; signsReady: boolean; onChange: (m: RecognitionMode) => void;
  }): JSX.Element;
  ```
  `onSentence` dipanggil dengan teks kalimat selesai tepat sebelum `say(...)`, baik di cabang Mode A (`takeSentence`) maupun Mode B (`endTranslation`). Simpan di ref agar mengganti callback tidak menjalankan ulang effect segmenter.

- [ ] **Langkah 1: Tes yang gagal** `ModeToggle.test.tsx`:
  - `switches mode`: render dengan `mode='letters'`, `signsReady`; `radio 'Abjad'` ber-`aria-checked=true`; klik `radio 'Kata'` → `onChange('signs')`.
  - `Kata unavailable without model`: `signsReady=false` → `radio 'Kata'` ber-`aria-disabled=true`, teks "Model kata belum ada" ada, klik tidak memanggil `onChange`.
- [ ] **Langkah 2:** `npx vitest run src/components/ModeToggle.test.tsx` → GAGAL.
- [ ] **Langkah 3:** Buat `ModeToggle` (markup disalin dari `TranslatePage.tsx:222-246`), buat hook (logika dipindah apa adanya + `onSentence`), lalu `TranslatePage` memakai keduanya. `stageDetail` dan layout JSX tetap di halaman.
- [ ] **Langkah 4:** `npm test` (semua lolos, termasuk tes `sessionStore`/`StageBar` yang sudah ada) dan `npm run build` → LOLOS.
- [ ] **Langkah 5:** Commit `refactor(translate): share sign pipeline via useSignTranslation`.

### Task 4: Komponen `MicButton` dan `ChatHistory`

**File:**
- Buat: `src/components/MicButton.tsx`, `src/components/MicButton.test.tsx`, `src/components/ChatHistory.tsx`, `src/components/ChatHistory.test.tsx`

**Antarmuka:**
- Memakai: `ChatMessage`.
- Menghasilkan:
  ```ts
  // MicButton.tsx
  export default function MicButton(props: {
    supported: boolean; listening: boolean; onStart: () => void; onStop: () => void;
  }): JSX.Element;
  // ChatHistory.tsx
  export default function ChatHistory(props: { messages: ChatMessage[] }): JSX.Element;
  ```

Aturan MicButton: `pointerdown` → `onStart` (`preventDefault`, `setPointerCapture` jika ada); `pointerup` / `pointercancel` / `pointerleave` → `onStop` hanya saat `listening`; `contextmenu` dicegah (tekan lama di Android); tahan lewat keyboard: `keydown` Spasi/Enter (abaikan `repeat`) → `onStart`, `keyup` → `onStop`. Class berisi `touch-none select-none min-h-14`. `aria-pressed={listening}`. Label: diam "Tahan untuk bicara", mendengarkan "Mendengarkan…". Tidak didukung: `aria-disabled`, handler tidak jalan, alasan di bawahnya: "Browser ini tidak mendukung pengenalan suara. Pakai Chrome di Android."

Aturan ChatHistory: `role="log"`, `aria-live="polite"`; bubble isyarat rata kanan (`bg-sky-600`), suara rata kiri (`bg-slate-700`), teks `text-2xl`; tiap bubble punya label kecil "Isyarat" / "Suara"; kosong → "Belum ada percakapan."; bubble terakhir `scrollIntoView?.({ block: 'end' })` saat ada pesan baru (optional chaining: jsdom tidak punya fungsi itu).

- [ ] **Langkah 1: Tes yang gagal**
  - MicButton `hold to talk`: `pointerDown` → `onStart` sekali; rerender `listening` → nama "Mendengarkan…"; `pointerUp` → `onStop`.
  - MicButton `pointercancel stops`: listening + `pointerCancel` → `onStop`; juga `pointerLeave` → `onStop`.
  - MicButton `release while idle does nothing`: tidak listening + `pointerUp` → `onStop` tidak dipanggil.
  - MicButton `keyboard hold`: `keyDown(' ')` → `onStart`; `keyDown(' ', {repeat:true})` → tidak ada panggilan kedua; `keyUp(' ')` (listening) → `onStop`.
  - MicButton `unsupported mic`: `supported=false` → `aria-disabled=true`, teks alasan tampil, `pointerDown` tidak memanggil `onStart`.
  - ChatHistory `renders bubbles by speaker`: dua pesan → `getByText('Saya sudah makan.')` dan `getByText('oke')` ada dengan label "Isyarat" dan "Suara"; `role="log"` ada.
  - ChatHistory `empty state`: `[]` → "Belum ada percakapan.".
- [ ] **Langkah 2:** `npx vitest run src/components/MicButton.test.tsx src/components/ChatHistory.test.tsx` → GAGAL.
- [ ] **Langkah 3:** Implementasikan keduanya.
- [ ] **Langkah 4:** Perintah yang sama → LOLOS.
- [ ] **Langkah 5:** Commit `feat(conversation): MicButton hold-to-talk and ChatHistory bubbles (F8)`.

### Task 5: Rakit `ConversationPage` + dokumen

**File:**
- Ubah: `src/pages/ConversationPage.tsx` (ganti placeholder), `docs/PROGRESS.md`, `docs/DECISIONS.md`

**Antarmuka:**
- Memakai: `useSignTranslation({ onSentence: (t) => useChatStore.getState().add('signer', t) })`, `ModeToggle`, `CameraView`, `GlossChips`, `ConfidenceHint`, `CaptionBar`, `ChatHistory`, `MicButton`, `useChatStore`, `isListeningSupported`/`startListening`/`stopListening`, `stopSpeaking`.

State halaman: `listening: boolean`, `partial: string`, `sttError: SttError | null` (`useState` lokal).
- Mulai mikrofon: `stopSpeaking()` (suara HP jangan sampai masuk mikrofon), kosongkan error dan partial, `startListening(setPartial, (t) => add('speaker', t), { onError: setSttError, onEnd: () => { setListening(false); setPartial(''); } })`; set `listening` dari nilai kembaliannya.
- Berhenti: `stopListening()`. Effect unmount: `stopListening()`.
- Teks error: `not-allowed` → "Izin mikrofon ditolak. Izinkan mikrofon di pengaturan browser."; `network` → "Pengenalan suara butuh internet."; `failed` → "Pengenalan suara gagal. Coba lagi."

Tata letak (kolom, mengisi `main`, cek di 360 × 640):
1. Blok kamera `relative h-[38%] shrink-0`: `CameraView` + overlay `GlossChips` (atas) + `ConfidenceHint` / "Model belum dimuat" (bawah), markup overlay sama dengan Terjemah.
2. `CaptionBar text={sentence} spelling={wordBuffer}` (hasil isyarat).
3. `ChatHistory` di `min-h-0 flex-1 overflow-y-auto`.
4. Baris STT besar `text-3xl font-bold` `aria-live="polite"`: `partial` saat mendengarkan, selain itu kosong (hasil final masuk riwayat); teks error `text-amber-300` di bawahnya.
5. `ModeToggle`, lalu baris 3 kolom: Mulai/Jeda (class sama dengan Terjemah), `MicButton`, "Hapus riwayat" (`useChatStore.clear`).

Entri DECISIONS (nomor berikutnya setelah #44): STT di file sendiri `src/lib/stt.ts`, bukan `speech.ts` (pohon file PRD), karena `speech.ts` sudah 230 baris TTS; `continuous = false` karena bug hasil ganda di Android; pipeline isyarat dibagi lewat hook `useSignTranslation`.

- [ ] **Langkah 1:** Implementasikan halaman.
- [ ] **Langkah 2:** `npm test`, `npm run lint`, `npm run build` → semua LOLOS.
- [ ] **Langkah 3:** `npm run dev`, buka `/percakapan` di devtools Chrome ukuran 360 × 640: tidak ada overflow, tombol ≥ 48 px, mikrofon bisa ditahan/dilepas, Hapus riwayat mengosongkan daftar. Cek Terjemah masih jalan (regresi dari Tugas 3).
- [ ] **Langkah 4:** Perbarui `docs/PROGRESS.md` (centang F8, catat "belum diuji di HP"), tambah entri DECISIONS.
- [ ] **Langkah 5:** Commit `feat(conversation): Percakapan page with sign→voice and hold-to-talk STT (F8)`.

## Verifikasi (ujung ke ujung, di HP)

1. `npm run dev`, buka URL HTTPS LAN di Chrome Android → Percakapan.
2. Tekan Mulai, eja nama → chip → kalimat di `CaptionBar`, terucap, dan bubble "Isyarat" rata kanan muncul.
3. Tahan mikrofon, ucapkan "apa kabar" → teks sementara bertambah selama bicara; lepas → bubble "Suara" rata kiri dalam ±1 dtk (PRD F6).
4. Tolak izin mikrofon sekali → pesan kuning, tombol kembali "Tahan untuk bicara".
5. Mode pesawat → "Pengenalan suara butuh internet."
6. Pindah ke Terjemah lalu kembali → riwayat tetap; reload → riwayat hilang; Hapus riwayat → tampilan kosong.
7. Safari iOS (jika ada) → mikrofon nonaktif dengan alasan, sisi kamera tetap jalan.
