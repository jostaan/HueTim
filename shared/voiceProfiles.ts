export type VoiceRegion = 'Sài Gòn' | 'Huế' | 'Miền Bắc';
export type VoiceDeliveryMode = 'default' | 'alternate';

export interface VoiceCatalogSummary {
  id: string;
  label: string;
  region: VoiceRegion;
  gender: 'male' | 'female';
  defaultModeLabel?: string;
  alternateModeLabel?: string;
  summaryVi: string;
  bestForVi: string;
}

export const VOICE_CATALOG_SUMMARIES: readonly VoiceCatalogSummary[] = [
  {
    id: 'van-son',
    label: 'Vân Sơn',
    region: 'Sài Gòn',
    gender: 'male',
    summaryVi: 'Nam trưởng thành miền Nam, thân mật, hóm hỉnh, nhịp kể chuyện hài tự nhiên và đặt punchline gọn.',
    bestForVi: 'Chuyện lửa trại vui tươi, đối đáp hóm hỉnh, mở đầu thân tình, sinh hoạt Đội/Đàn.',
  },
  {
    id: 'hoai-linh',
    label: 'Hoài Linh',
    region: 'Sài Gòn',
    gender: 'male',
    summaryVi: 'Nam miền Nam mộc mạc, hơi khàn nhẹ, chuyển mượt giữa hóm hỉnh đời thường và chân tình lắng đọng.',
    bestForVi: 'Tâm tình đời sống, chuyện dân dã Nam Bộ, tiểu phẩm vừa hài vừa thấm thía.',
  },
  {
    id: 'thanh-loc',
    label: 'Thành Lộc',
    region: 'Sài Gòn',
    gender: 'male',
    defaultModeLabel: 'Diễn xuất sân khấu (mặc định)',
    alternateModeLabel: 'Độc thoại nội tâm / Lắng đọng',
    summaryVi: 'Nam diễn viên sân khấu miền Nam, đài từ sáng rõ, tương phản nhịp kịch tính hoặc độc thoại sâu lắng.',
    bestForVi: 'Kịch phát thanh, chuyện kể giàu kịch tính, lời dẫn đa sắc thái hoặc độc thoại nội tâm.',
  },
  {
    id: 'dat-phi',
    label: 'Đạt Phi',
    region: 'Sài Gòn',
    gender: 'male',
    defaultModeLabel: 'Kể chuyện trầm ấm (mặc định)',
    alternateModeLabel: 'Hào hùng / Uy quyền',
    summaryVi: 'Nam lồng tiếng miền Nam trung trầm, chắc, ấm và thuyết phục; có chế độ hào hùng uy quyền.',
    bestForVi: 'Phóng sự chuyên đề, lịch sử Hướng đạo, bài bình luận chính luận, lời dẫn trang trọng mà gần gũi.',
  },
  {
    id: 'bich-ngoc',
    label: 'Bích Ngọc',
    region: 'Sài Gòn',
    gender: 'female',
    defaultModeLabel: 'Lồng tiếng biểu cảm (mặc định)',
    alternateModeLabel: 'Thuyết minh HTV / Sắc sảo',
    summaryVi: 'Nữ lồng tiếng miền Nam sáng rõ, giàu biến hóa cảm xúc; hoặc thuyết minh sắc sảo rành mạch.',
    bestForVi: 'Nhân vật nữ năng động/cảm xúc, phỏng vấn trẻ trung, thuyết minh phóng sự.',
  },
  {
    id: 'kim-xuan',
    label: 'Kim Xuân',
    region: 'Sài Gòn',
    gender: 'female',
    defaultModeLabel: 'Ấm áp từng trải (mặc định)',
    alternateModeLabel: 'Nghiêm nghị / Điềm tĩnh sắc bén',
    summaryVi: 'Nữ trưởng thành miền Nam ấm áp, bao dung từng trải; hoặc điềm tĩnh sắc bén đầy uy nghiêm.',
    bestForVi: 'Lời khuyên Huynh trưởng kỳ cựu, bài tri ân, nhân vật người mẹ/người chị cả, vai nghiêm nghị.',
  },
  {
    id: 'hoang-phu-ngoc-tuong',
    label: 'Hoàng Phủ Ngọc Tường',
    region: 'Huế',
    gender: 'male',
    summaryVi: 'Nam lớn tuổi xứ Huế, trầm tư, khoan thai, giàu chất văn chương và suy tưởng sâu lắng.',
    bestForVi: 'Bút ký, tản văn, tùy bút thiên nhiên Cố Đô, bài chiêm nghiệm sâu sắc.',
  },
  {
    id: 'ton-nu-hy-khuong',
    label: 'Tôn Nữ Hỷ Khương',
    region: 'Huế',
    gender: 'female',
    defaultModeLabel: 'Đọc thơ khoan thai (mặc định)',
    alternateModeLabel: 'Trò chuyện ấm áp',
    summaryVi: 'Nữ Huế thanh nhã, dịu nhẹ; đọc thơ khoan thai hoặc trò chuyện ấm áp thân mật.',
    bestForVi: 'Thơ, hồi ức văn hóa, lời tâm tình nhẹ nhàng, tri ân và tưởng niệm.',
  },
  {
    id: 'nguyen-ngoc-ngan',
    label: 'Nguyễn Ngọc Ngạn',
    region: 'Miền Bắc',
    gender: 'male',
    defaultModeLabel: 'Dẫn chuyện điềm đạm (mặc định)',
    alternateModeLabel: 'Truyện hồi hộp / Lửa trại',
    summaryVi: 'Nam lớn tuổi Bắc Bộ/giọng Bắc xưa điềm đạm, sắc sảo, hóm hỉnh tiết chế; hoặc hồi hộp kể chuyện đêm khuya.',
    bestForVi: 'Dẫn chương trình lịch lãm, chuyện kể có nút thắt bất ngờ, chuyện hồi hộp bên lửa trại.',
  },
  {
    id: 'kim-tien',
    label: 'Kim Tiến',
    region: 'Miền Bắc',
    gender: 'female',
    summaryVi: 'Nữ phát thanh viên miền Bắc chuẩn mực, ấm áp, truyền cảm và kỷ luật thanh điệu tuyệt đối.',
    bestForVi: 'Bản tin nhanh, thông báo chính thức, thông cáo báo chí, văn bản hành chính và diễn văn chuẩn mực.',
  },
] as const;

export const VALID_VOICE_PRESET_IDS: readonly string[] = VOICE_CATALOG_SUMMARIES.map(
  (v) => v.id
);

export function getVoiceSummaryById(id: string): VoiceCatalogSummary | undefined {
  return VOICE_CATALOG_SUMMARIES.find((v) => v.id === id);
}
