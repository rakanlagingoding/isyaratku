import { beforeEach, describe, expect, it } from 'vitest';
import { currentStage, useSessionStore } from './sessionStore';

const store = () => useSessionStore.getState();

beforeEach(() => {
  store().clear();
  store().setMode('letters');
});

describe('sessionStore', () => {
  it('removes a gloss by index', () => {
    store().addGloss('FS:RAKAN');
    store().addGloss('FS:ADI');
    store().removeGloss(0);
    expect(store().glosses).toEqual(['FS:ADI']);
  });

  it('finishing a sentence keeps the text and clears the chips', () => {
    store().addGloss('FS:RAKAN');
    store().setWordBuffer('AD');
    store().finishSentence('Rakan.');
    expect(store().sentence).toBe('Rakan.');
    expect(store().glosses).toEqual([]);
    expect(store().wordBuffer).toBe('');
  });

  it('clear() resets the session and stops it, but keeps the mode', () => {
    store().setMode('signs');
    store().start();
    store().addGloss('FS:RAKAN');
    store().setActive({ label: 'R', confidence: 0.9 });
    store().finishSentence('Rakan.');
    store().clear();
    expect(store()).toMatchObject({
      running: false,
      mode: 'signs',
      glosses: [],
      sentence: '',
      active: null,
    });
  });

  it('takeSentence speaks only the chips that are still there', () => {
    store().addGloss('FS:RAKAN');
    store().addGloss('FS:XQ');
    store().addGloss('FS:ADI');
    store().removeGloss(1);
    expect(store().takeSentence()).toBe('Rakan Adi.');
    expect(store().sentence).toBe('Rakan Adi.');
    expect(store().glosses).toEqual([]);
  });

  it('takeSentence translates the chips with Mode A (gloss order -> Indonesian order)', () => {
    store().addGloss('SAYA');
    store().addGloss('MAKAN');
    store().addGloss('SUDAH');
    expect(store().takeSentence()).toBe('Saya sudah makan.');
  });

  it('takeSentence uses the face: raised brows make a question, the emotion is kept for replay', () => {
    store().addGloss('KAMU');
    store().addGloss('MAKAN');
    store().addGloss('SUDAH');
    expect(store().takeSentence({ emotion: 'senang', isQuestion: true })).toBe('Kamu sudah makan?');
    expect(store().sentenceFace).toEqual({ emotion: 'senang', isQuestion: true });
  });

  it('setEmotion stores the live face emotion; clear() resets it', () => {
    store().setEmotion('marah');
    expect(store().emotion).toBe('marah');
    store().clear();
    expect(store().emotion).toBeNull();
    expect(store().sentenceFace).toEqual({ emotion: 'netral', isQuestion: false });
  });

  it('takeSentence returns an empty string when every chip was removed', () => {
    store().addGloss('FS:XQ');
    store().removeGloss(0);
    expect(store().takeSentence()).toBe('');
    expect(store().sentence).toBe('');
  });

  it('setMode drops the half-spelled word and the active hint but keeps the chips', () => {
    store().addGloss('FS:RAKAN');
    store().setWordBuffer('AD');
    store().setActive({ label: 'D', confidence: 0.9 });
    store().setMode('signs');
    expect(store().mode).toBe('signs');
    expect(store().wordBuffer).toBe('');
    expect(store().active).toBeNull();
    expect(store().glosses).toEqual(['FS:RAKAN']);
  });

  it('pause drops the half-spelled word but keeps the chips', () => {
    store().start();
    store().addGloss('FS:RAKAN');
    store().setWordBuffer('AD');
    store().pause();
    expect(store().wordBuffer).toBe('');
    expect(store().glosses).toEqual(['FS:RAKAN']);
  });

  it('currentStage follows the pipeline: hands -> interpretation -> voice', () => {
    const base = { running: true, speaking: false, wordBuffer: '', glosses: [] as string[] };
    expect(currentStage({ ...base, running: false })).toBeNull();
    expect(currentStage(base)).toBe('tangan');
    expect(currentStage({ ...base, wordBuffer: 'RA' })).toBe('tangan');
    expect(currentStage({ ...base, glosses: ['FS:RAKAN'] })).toBe('interpretasi');
    expect(currentStage({ ...base, glosses: ['FS:RAKAN'], wordBuffer: 'A' })).toBe('tangan');
    expect(currentStage({ ...base, running: false, speaking: true })).toBe('suara');
  });

  it('currentStage shows Interpretasi while Mode B is translating', () => {
    const base = { running: true, speaking: false, wordBuffer: '', glosses: [] as string[] };
    expect(currentStage({ ...base, translating: true })).toBe('interpretasi');
    expect(currentStage({ ...base, running: false, translating: true })).toBe('interpretasi');
  });

  it('Mode B: beginTranslation hands over the chips, endTranslation shows the result', () => {
    store().addGloss('SAYA');
    store().addGloss('MAKAN');
    expect(store().beginTranslation()).toEqual(['SAYA', 'MAKAN']);
    expect(store().glosses).toEqual([]);
    expect(store().translating).toBe(true);
    store().addGloss('MINUM'); // a sign made while waiting belongs to the next sentence
    store().endTranslation('Saya makan.', { emotion: 'netral', isQuestion: false }, true);
    expect(store()).toMatchObject({
      sentence: 'Saya makan.',
      translating: false,
      sentenceFallback: true,
      glosses: ['MINUM'],
    });
  });

  it('keeps the glosses of the last sentence for the added-word underline (F7)', () => {
    store().addGloss('SAYA');
    store().addGloss('MAKAN');
    store().takeSentence();
    expect(store().sentenceGlosses).toEqual(['SAYA', 'MAKAN']);
    const glosses = store().beginTranslation();
    store().endTranslation('Saya makan.', { emotion: 'netral', isQuestion: false }, false, [
      'KAMU',
      ...glosses,
    ]);
    expect(store().sentenceGlosses).toEqual(['KAMU']);
    store().clear();
    expect(store().sentenceGlosses).toEqual([]);
  });

  it('clear() also stops the speaking flag', () => {
    store().setSpeaking(true);
    store().clear();
    expect(store().speaking).toBe(false);
  });

  it('start and pause toggle running', () => {
    store().start();
    expect(store().running).toBe(true);
    store().pause();
    expect(store().running).toBe(false);
  });
});
