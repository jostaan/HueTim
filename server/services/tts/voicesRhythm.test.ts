import test from 'node:test';
import assert from 'node:assert/strict';
import { GENRES } from '../../data/genres.ts';
import {
  GENRE_RHYTHM_MAP,
  RHYTHM_PROFILES,
  resolveRhythmForGenre,
} from './rhythm.ts';
import {
  DEFAULT_VOICE_PRESET_ID,
  PREBUILT_TTS_VOICES,
  TTS_VOICE_PRESETS,
  VOICE_STYLE_VERSION,
  buildCombinedTtsStylePrompt,
  resolveVoiceDeliveryMode,
  resolveVoicePreset,
} from './voices.ts';

test('TTS voice catalog has 10 regional presets with separated Voice Design & acting style (no API temperature)', () => {
  assert.equal(PREBUILT_TTS_VOICES.length, 30);
  assert.equal(TTS_VOICE_PRESETS.length, 10);
  assert.equal(TTS_VOICE_PRESETS[0].region, 'Sài Gòn');
  assert.equal(TTS_VOICE_PRESETS[0].id, DEFAULT_VOICE_PRESET_ID);
  assert.equal(DEFAULT_VOICE_PRESET_ID, 'van-son');
  assert.equal(VOICE_STYLE_VERSION, 'p10-v3');

  const byRegion = {
    'Sài Gòn': TTS_VOICE_PRESETS.filter((v) => v.region === 'Sài Gòn').length,
    'Huế': TTS_VOICE_PRESETS.filter((v) => v.region === 'Huế').length,
    'Miền Bắc': TTS_VOICE_PRESETS.filter((v) => v.region === 'Miền Bắc').length,
  };
  assert.deepEqual(byRegion, { 'Sài Gòn': 6, 'Huế': 2, 'Miền Bắc': 2 });

  const expectedIds = [
    'van-son',
    'hoai-linh',
    'thanh-loc',
    'dat-phi',
    'bich-ngoc',
    'kim-xuan',
    'hoang-phu-ngoc-tuong',
    'ton-nu-hy-khuong',
    'nguyen-ngoc-ngan',
    'kim-tien',
  ];
  assert.deepEqual(
    TTS_VOICE_PRESETS.map((v) => v.id),
    expectedIds
  );

  for (const voice of TTS_VOICE_PRESETS) {
    assert.equal(voice.verificationLabel, 'CHƯA NGHE');
    assert.equal(voice.styleVersion, VOICE_STYLE_VERSION);
    assert.ok(PREBUILT_TTS_VOICES.includes(voice.prebuiltVoice));
    assert.ok(voice.suggestedVoices.length >= 2);
    for (const sv of voice.suggestedVoices) {
      assert.ok(PREBUILT_TTS_VOICES.includes(sv));
    }
    assert.ok(voice.pitchTimbre.length > 0);
    assert.equal('referenceTempRange' in voice, false);
    assert.ok(voice.cadenceControlVi.length > 0);
    assert.ok(voice.inlineTagGuideVi.length > 0);
    assert.ok(voice.voiceDesignPrompt.length > 20);
    assert.ok(voice.deliveryStylePrompt.length > 20);
    assert.equal('temperature' in voice, false);
    assert.ok(voice.label.length > 0 && voice.description.length > 0);
  }

  // Deep-tuning checks per 10_Voices_e860dffd.md spec
  const byId = new Map(TTS_VOICE_PRESETS.map((v) => [v.id, v]));
  assert.deepEqual(byId.get('van-son')?.suggestedVoices, ['Zubenelgenubi', 'Puck']);
  assert.deepEqual(byId.get('hoai-linh')?.suggestedVoices, ['Algenib', 'Zubenelgenubi']);
  assert.ok(byId.get('hoai-linh')?.voiceDesignPrompt.includes('lightly grainy texture'));
  assert.deepEqual(byId.get('thanh-loc')?.suggestedVoices, ['Sadachbia', 'Algieba', 'Fenrir']);
  assert.equal(byId.get('thanh-loc')?.voiceDesignPrompt.includes('Baritone-Tenor'), false);
  assert.deepEqual(byId.get('dat-phi')?.suggestedVoices, ['Orus', 'Charon', 'Alnilam']);
  assert.equal(byId.get('bich-ngoc')?.prebuiltVoice, 'Erinome');
  assert.deepEqual(byId.get('bich-ngoc')?.suggestedVoices, ['Erinome', 'Aoede', 'Leda']);
  assert.equal(byId.get('hoang-phu-ngoc-tuong')?.prebuiltVoice, 'Charon');
  assert.deepEqual(byId.get('hoang-phu-ngoc-tuong')?.suggestedVoices, ['Charon', 'Enceladus']);
  assert.equal(byId.get('ton-nu-hy-khuong')?.prebuiltVoice, 'Vindemiatrix');
  assert.deepEqual(byId.get('ton-nu-hy-khuong')?.suggestedVoices, ['Vindemiatrix', 'Achernar']);
  assert.equal(byId.get('kim-tien')?.prebuiltVoice, 'Sulafat');
  assert.deepEqual(byId.get('kim-tien')?.suggestedVoices, ['Sulafat', 'Kore', 'Erinome']);
  assert.equal(byId.get('kim-tien')?.allowExpressiveTags, false);
  assert.ok(
    byId.get('kim-tien')?.deliveryStylePrompt.includes('disciplined broadcast delivery')
  );

  // Dual delivery modes for 6 characters
  assert.ok(byId.get('kim-xuan')?.alternateDeliveryStyle?.label.includes('Nghiêm nghị'));
  assert.ok(
    byId.get('kim-xuan')?.alternateDeliveryStyle?.stylePrompt.includes('do not growl')
  );
  assert.ok(byId.get('thanh-loc')?.alternateDeliveryStyle?.label.includes('Độc thoại nội tâm'));
  assert.ok(byId.get('dat-phi')?.alternateDeliveryStyle?.label.includes('Hào hùng'));
  assert.ok(byId.get('bich-ngoc')?.alternateDeliveryStyle?.label.includes('Thuyết minh HTV'));
  assert.ok(byId.get('ton-nu-hy-khuong')?.alternateDeliveryStyle?.label.includes('Trò chuyện ấm áp'));
  assert.ok(byId.get('nguyen-ngoc-ngan')?.alternateDeliveryStyle?.label.includes('Truyện hồi hộp'));
});

test('resolveVoicePreset and resolveVoiceDeliveryMode apply valid overrides safely', () => {
  const overridden = resolveVoicePreset('hoang-phu-ngoc-tuong', {
    'hoang-phu-ngoc-tuong': 'Enceladus',
  });
  assert.equal(overridden.prebuiltVoice, 'Enceladus');
  assert.equal(overridden.voiceName, 'Enceladus');

  const ignored = resolveVoicePreset('hoang-phu-ngoc-tuong', {
    'hoang-phu-ngoc-tuong': 'NotARealVoice',
  });
  assert.equal(ignored.prebuiltVoice, 'Charon');

  const fallback = resolveVoicePreset('unknown-id');
  assert.equal(fallback.id, DEFAULT_VOICE_PRESET_ID);

  const nnn = resolveVoicePreset('nguyen-ngoc-ngan');
  assert.equal(resolveVoiceDeliveryMode(nnn, 'alternate'), 'alternate');
  assert.equal(resolveVoiceDeliveryMode(fallback, 'alternate'), 'default');
});

test('GENRE_RHYTHM_MAP maps all 18 Scouting genres cleanly and buildCombinedTtsStylePrompt keeps style concise & non-contradictory', () => {
  assert.equal(GENRES.length, 18);
  assert.equal(Object.keys(RHYTHM_PROFILES).length, 5);

  for (const genre of GENRES) {
    const rhythmId = GENRE_RHYTHM_MAP[genre.id];
    assert.ok(rhythmId, `Missing rhythm mapping for genre ${genre.id}`);
    const resolved = resolveRhythmForGenre(genre.id);
    assert.equal(resolved.id, rhythmId);
    assert.ok(resolved.label.length > 0);
    assert.ok(resolved.styleCue.length > 0);
  }

  const combined = buildCombinedTtsStylePrompt(
    TTS_VOICE_PRESETS[0],
    resolveRhythmForGenre('bc1-tin')
  );
  assert.ok(combined.includes(TTS_VOICE_PRESETS[0].voiceDesignPrompt));
  assert.ok(combined.includes(TTS_VOICE_PRESETS[0].deliveryStylePrompt));
  assert.equal(combined.includes(TTS_VOICE_PRESETS[0].pitchTimbre), false);
  assert.ok(combined.includes('Genre pacing:'));

  // Omit Layer 1 identity when using stored Voice Design ID & inject emotionCue for part shifts
  const concisePart = buildCombinedTtsStylePrompt(
    TTS_VOICE_PRESETS[0],
    resolveRhythmForGenre('bc1-tin'),
    'default',
    { omitVoiceIdentity: true, emotionCue: 'quiet, hushed and intimate' }
  );
  assert.equal(concisePart.includes(TTS_VOICE_PRESETS[0].voiceDesignPrompt), false);
  assert.ok(concisePart.includes('Shift for this segment: quiet, hushed and intimate'));

  // Rule 8: Slow contemplative Hue voice skips contradictory brisk genre pacing
  const hpng = TTS_VOICE_PRESETS.find((v) => v.id === 'hoang-phu-ngoc-tuong')!;
  const hpngNews = buildCombinedTtsStylePrompt(hpng, resolveRhythmForGenre('bc1-tin'));
  assert.equal(hpngNews.includes('Genre pacing:'), false);

  const nnn = TTS_VOICE_PRESETS.find((v) => v.id === 'nguyen-ngoc-ngan')!;
  const suspensePrompt = buildCombinedTtsStylePrompt(
    nnn,
    resolveRhythmForGenre('gd1-cau-chuyen-duoi-co'),
    'alternate'
  );
  assert.ok(suspensePrompt.includes('Hushed, suspenseful and controlled'));
});
