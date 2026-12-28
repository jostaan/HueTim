export type RhythmStyleId =
  | 'nhanh-gon'
  | 'song-dong'
  | 'am-va-cham'
  | 'vung-va-ro'
  | 'trang-trong-deu';

export interface RhythmProfile {
  id: RhythmStyleId;
  label: string;
  description: string;
  styleCue: string;
}

export const RHYTHM_PROFILES: Record<RhythmStyleId, RhythmProfile> = {
  'nhanh-gon': {
    id: 'nhanh-gon',
    label: 'Nhanh gọn',
    description: 'Nhịp dứt khoát, gọn ý, ít ngừng dài giữa các câu.',
    styleCue:
      'Brisk, crisp, concise delivery with clean sentence transitions and energetic clarity.',
  },
  'song-dong': {
    id: 'song-dong',
    label: 'Sống động',
    description: 'Nhịp linh hoạt, nhấn nhá giàu hình ảnh và gợi cảm hứng.',
    styleCue:
      'Lively, vivid storytelling cadence with expressive inflection and engaging pacing shifts.',
  },
  'am-va-cham': {
    id: 'am-va-cham',
    label: 'Ấm và chậm',
    description: 'Nhịp khoan thai, lắng đọng, gần gũi và giàu tình cảm.',
    styleCue:
      'Warm, slow, intimate pacing with gentle unhurried pauses and heartfelt resonance.',
  },
  'vung-va-ro': {
    id: 'vung-va-ro',
    label: 'Vững và rõ',
    description: 'Nhịp chắc chắn, mạch lạc, đều đặn cho phóng sự và chuyên đề.',
    styleCue:
      'Steady, articulate, balanced documentary cadence with firm vocal grounding and clear emphasis.',
  },
  'trang-trong-deu': {
    id: 'trang-trong-deu',
    label: 'Trang trọng đều',
    description: 'Nhịp chuẩn mực, trang nghiêm, đều đặn cho nghi thức và văn bản.',
    styleCue:
      'Formal, measured, dignified cadence with even tempo and respectful ceremonial poise.',
  },
};

export const GENRE_RHYTHM_MAP: Readonly<Record<string, RhythmStyleId>> = {
  'bc1-tin': 'nhanh-gon',
  'bc2-tuong-thuat-ghi-nhanh': 'song-dong',
  'bc3-phong-van': 'am-va-cham',
  'bc4-phong-su': 'vung-va-ro',
  'bc5-ky': 'am-va-cham',
  'bc6-binh-luan-nghi-luan': 'vung-va-ro',
  'tt1-thong-cao-bao-chi': 'trang-trong-deu',
  'tt2-keu-goi-quang-ba': 'song-dong',
  'tt3-chuc-mung-tri-an-tuong-niem': 'am-va-cham',
  'tt4-dien-van-loi-dan': 'trang-trong-deu',
  'gd1-cau-chuyen-duoi-co': 'song-dong',
  'gd2-huong-dan-thuc-hanh': 'nhanh-gon',
  'gd3-bai-chuyen-de': 'vung-va-ro',
  'hc1-thong-bao': 'trang-trong-deu',
  'hc2-thu': 'trang-trong-deu',
  'hc3-ke-hoach': 'vung-va-ro',
  'hc4-bao-cao': 'vung-va-ro',
  'hc5-bien-ban': 'trang-trong-deu',
};

export const DEFAULT_RHYTHM_STYLE_ID: RhythmStyleId = 'vung-va-ro';

export function resolveRhythmForGenre(genreId?: string): RhythmProfile {
  const clean = (genreId ?? '').trim();
  const styleId = GENRE_RHYTHM_MAP[clean] ?? DEFAULT_RHYTHM_STYLE_ID;
  return RHYTHM_PROFILES[styleId];
}
