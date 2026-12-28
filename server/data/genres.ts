export interface GenreDefinition {
  id: string;
  groupId: 'bao-chi' | 'truyen-thong' | 'giao-duc' | 'hanh-chanh';
  groupName: string;
  name: string;
  colorIndex: 0 | 1 | 2;
  purpose: string;
  structure: string[];
  lengthGuide: string;
  toneGuide: string;
  forbidden: string[];
  shortExample: string;
}

export const GENRES: readonly GenreDefinition[] = [
  {
    id: 'bc1-tin',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Tin',
    colorIndex: 0,
    purpose: 'Thông báo nhanh, gọn, chính xác một sự việc vừa xảy ra để người đọc nắm trong 10 giây.',
    structure: [
      'Tiêu đề: câu có chủ ngữ và động từ, nói thẳng sự việc.',
      'Câu đầu: trả lời 2–3 câu hỏi quan trọng nhất (ai, làm gì, khi nào, ở đâu, vì sao, thế nào).',
      'Các câu sau: mỗi câu thêm một thông tin mới theo thứ tự giảm dần mức quan trọng.',
      'Câu cuối: một thông tin bổ sung có giá trị (mốc tiếp theo, con số, nơi xem thêm).',
    ],
    lengthGuide: 'Điểm tin 50–120 chữ; tin ngắn 120–250 chữ; bản tin tổng hợp mỗi mục 40–80 chữ.',
    toneGuide: 'G1 (Điềm tĩnh – khách quan). Điểm tin mạng xã hội có thể pha nhẹ G2 ở câu đầu. Tránh G4, G5, G6.',
    forbidden: [
      'Không có cảm xúc của người viết, không có lời khen hay câu cảm thán.',
      'Không mở bằng thời tiết, không khí ("Trong không khí…").',
      'Không nhồi danh sách khách mời lên đầu hoặc kể theo giờ kiểu tường thuật.',
      'Câu đầu không dài quá 35 tiếng.',
    ],
    shortExample:
      'Tối 22/11, sáu bạn Thiếu sinh của Liên đoàn Sóng Xanh làm lễ Tuyên hứa tại đất trại [CẦN BỔ SUNG: địa điểm]. Thiếu đoàn hiện có 24 Thiếu sinh, chia thành 4 Đội.',
  },
  {
    id: 'bc2-tuong-thuat-ghi-nhanh',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Tường thuật – Ghi nhanh',
    colorIndex: 1,
    purpose: 'Kể trọn một sự kiện người viết chứng kiến theo dòng thời gian (Tường thuật) hoặc bắt lấy một lát cắt khoảnh khắc ngay tại chỗ (Ghi nhanh).',
    structure: [
      'Tường thuật: Mở bằng thời điểm đáng chú ý → Định vị sự kiện → Các chặng chính theo thời gian (mỗi chặng một chi tiết cụ thể) → Chậm nhịp ở bước ngoặt → Kết quả và điều còn lại.',
      'Ghi nhanh: Một hình ảnh/âm thanh nổi bật → Diễn biến ngắn quanh chi tiết đó → Vài câu bối cảnh → Một hình ảnh hoặc nhận xét chốt.',
    ],
    lengthGuide: 'Tường thuật 350–800 chữ; Ghi nhanh 150–400 chữ.',
    toneGuide: 'Tường thuật: G1 hoặc G2 chủ đạo, pha G3/G4; tránh G7. Ghi nhanh: G2 chủ đạo, pha G3/G4/G6; tránh G8.',
    forbidden: [
      'Không kể liệt kê theo giờ kiểu chương trình in sẵn ("8 giờ… 9 giờ…").',
      'Không viết "các bạn rất vui" chung chung hay liệt kê toàn bộ khách mời.',
      'Không kết bằng bài học đạo đức; ghi nhanh không ôm trọn cả sự kiện.',
    ],
    shortExample:
      'Mưa quất rát mặt. Bốn bạn Đội Hải Âu ghì bốn góc bạt, Đội trưởng hô từng nhịp đóng cọc. Hai mươi lăm phút sau, căn lều đứng vững giữa bãi cỏ.',
  },
  {
    id: 'bc3-phong-van',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Phỏng vấn',
    colorIndex: 2,
    purpose: 'Đặt nhân vật vào trung tâm để người đọc nghe trực tiếp quan điểm, trải nghiệm và cách nói thật của họ.',
    structure: [
      'Giới thiệu ngắn 2–4 câu: nhân vật là ai, vì sao đáng nghe lúc này.',
      'Hỏi – đáp hoặc Phỏng vấn kể chuyện: câu hỏi ngắn, xếp theo lớp (dễ trước, sâu sau; cụ thể trước, khái quát sau).',
      'Kết bằng một câu trả lời mở hướng tương lai hoặc một chi tiết khép lại cuộc trò chuyện.',
    ],
    lengthGuide: '500–1.200 chữ.',
    toneGuide: 'G3 hoặc G10 chủ đạo; chủ đề chuyên môn dùng G1, có thể pha G7. Tránh G5.',
    forbidden: [
      'Không bịa hoặc ghép nhiều câu nói rời rạc thành câu trả lời mới.',
      'Nếu không có câu trả lời thật thì không viết hỏi – đáp (chỉ đề xuất bộ câu hỏi).',
      'Câu hỏi không dài hơn câu trả lời, không gợi ý sẵn đáp án.',
      'Không kết bằng lời khen nhân vật của người viết.',
    ],
    shortExample:
      'Hỏi: Điều gì khiến Đội quyết định chia lại việc bếp ở ngày trại thứ hai? – Đáp: Tối đầu cơm sống vì ai cũng nhảy vào thổi lửa mà không ai canh nước.',
  },
  {
    id: 'bc4-phong-su',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Phóng sự',
    colorIndex: 0,
    purpose: 'Đi tìm điều nằm sau bề mặt của sự kiện, con người hoặc vấn đề có thật qua nhiều nguồn, nhân vật và cảnh.',
    structure: [
      'Mở bằng một cảnh, một nhân vật đang làm việc cụ thể.',
      'Đoạn nêu vấn đề ngay trong 2–3 đoạn đầu: câu chuyện thực chất nói về điều gì.',
      'Triển khai qua các lớp: nhân vật, diễn biến, số liệu, các góc nhìn khác nhau; xen kẽ cảnh và thông tin nền.',
      'Lớp sâu: nguyên nhân, trở ngại, lựa chọn, thay đổi và ý nghĩa rộng hơn.',
      'Kết bằng một cảnh, một hành động hoặc câu nói có sức gợi.',
    ],
    lengthGuide: '800–1.800 chữ.',
    toneGuide: 'G2 chủ đạo, G3 làm phụ; phóng sự vấn đề dùng G1 hoặc G7 chủ đạo, tránh G4 khi vấn đề nghiêm.',
    forbidden: [
      'Không suy diễn suy nghĩ, cảm giác của nhân vật nếu chưa ghi nhận.',
      'Không suy từ một trường hợp ra tình trạng chung; không dùng lời bình lấn át sự việc.',
      'Vấn đề kỷ luật, tranh chấp, sự cố nhạy cảm không đưa lên kênh công khai.',
    ],
    shortExample:
      '5 giờ sáng, khu bếp dã ngoại còn đặc sương. Ba bạn Tráng sinh lúi húi nhóm lò củi khô, chuẩn bị 80 suất cháo nóng cho đoàn đi bộ đường dài.',
  },
  {
    id: 'bc5-ky',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Ký',
    colorIndex: 1,
    purpose: 'Kể lại sự thật qua cái nhìn riêng của người viết: Ký sự (hành trình), Chân dung (một con người qua hành động), hoặc Tản văn (liên tưởng từ một tứ).',
    structure: [
      'Ký sự: Khoảnh khắc trên đường → Lý do xuất phát → Các chặng (mỗi chặng một cảnh, một người, một điều học được) → Điều người kể mang về.',
      'Chân dung: Hành động/chi tiết tính cách → Nhân vật là ai → 2–3 chuyện cho thấy phẩm chất lẫn giới hạn → Chi tiết đọng lại.',
      'Tản văn: Hình ảnh/ký ức mở đầu → Các liên tưởng tỏa ra → Quay về hình ảnh ban đầu với nghĩa sâu hơn.',
    ],
    lengthGuide: 'Ký sự 800–2.000 chữ; Chân dung 600–1.500 chữ; Tản văn 500–1.200 chữ.',
    toneGuide: 'Ký sự: G11 (pha G2, G3, G4; tránh G8). Chân dung: G3 (pha G6/G4; tránh G5, G7). Tản văn: G6 (pha G3/G4; tránh G1, G9).',
    forbidden: [
      'Chân dung không biến thành bài tuyên dương hay liệt kê bảng thành tích.',
      'Tản văn không triết lý suông, không dùng từ cổ hay ẩn dụ dồn dập.',
      'Không xưng "phóng viên" hoặc tự bịa chi tiết nội tâm nhân vật.',
    ],
    shortExample:
      'Chiếc khăn quàng sờn mép treo trên góc lều đã theo Đội Sơn Ca qua bốn mùa trại, từ những ngày đầu còn loay hoay chưa buộc nổi nút thuyền chài.',
  },
  {
    id: 'bc6-binh-luan-nghi-luan',
    groupId: 'bao-chi',
    groupName: 'Báo chí',
    name: 'Bình luận – Nghị luận',
    colorIndex: 2,
    purpose: 'Trình bày một luận đề rõ ràng được bảo vệ bằng lý lẽ, chứng cứ và phản biện (bao gồm xã luận và lời ngỏ đặc san).',
    structure: [
      'Đặt vấn đề: một sự việc, nghịch lý hoặc câu hỏi có thật.',
      'Luận đề: một câu khẳng định có thể tranh luận được.',
      'Giải thích khái niệm và phạm vi (nếu cần).',
      '2–4 luận điểm, mỗi luận điểm có chứng cứ cụ thể.',
      'Phản biện: nêu ý kiến trái chiều mạnh nhất và trả lời.',
      'Kết luận: khẳng định lại luận đề ở mức cao hơn hoặc nêu việc cần làm.',
    ],
    lengthGuide: '600–1.500 chữ; xã luận / lời ngỏ đặc san 300–600 chữ.',
    toneGuide: 'G7 chủ đạo, G1 làm phụ; lời ngỏ đặc san dùng G3 hoặc G5. Tránh G4.',
    forbidden: [
      'Không đặt luận đề chung chung không ai phản đối được ("Hướng đạo rất bổ ích").',
      'Không công kích cá nhân, suy diễn động cơ hay lên giọng dạy đời.',
      'Không trình bày ý kiến cá nhân như quan điểm chính thức của HĐVN.',
    ],
    shortExample:
      'Làm nhanh trong buổi sinh hoạt không phải nhờ một Đội trưởng giỏi làm hết mọi việc, mà nhờ cả Đội biết giữ đúng phần việc của mình.',
  },
  {
    id: 'tt1-thong-cao-bao-chi',
    groupId: 'truyen-thong',
    groupName: 'Truyền thông tổ chức',
    name: 'Thông cáo báo chí',
    colorIndex: 0,
    purpose: 'Đơn vị cung cấp thông tin chính thức, có hệ thống để báo chí, đối tác và công chúng sử dụng ngay.',
    structure: [
      'Dòng "THÔNG CÁO BÁO CHÍ", tên đơn vị phát hành, ngày phát hành.',
      'Tiêu đề nêu sự kiện chính.',
      'Đoạn đầu: sự kiện gì, ai tổ chức, khi nào, ở đâu, quy mô.',
      'Các đoạn triển khai: mục tiêu, hoạt động chính, con số, điểm mới.',
      '1–2 trích dẫn đã được xác nhận của người có thẩm quyền.',
      'Thông tin nền về đơn vị và HĐVN (3–5 câu) + Đầu mối liên hệ truyền thông.',
    ],
    lengthGuide: '300–600 chữ.',
    toneGuide: 'G1 chủ đạo; G8 cho thông cáo tuyên bố chính thức. Tránh G4, G6.',
    forbidden: [
      'Không đưa phần giới thiệu đơn vị lên đầu bài.',
      'Không viết như quảng cáo hoặc dùng tính từ "hoành tráng", "lớn nhất" thiếu số liệu.',
      'Không tự nhận bảo trợ của cơ quan/WOSM/HĐVN khi không có căn cứ.',
    ],
    shortExample:
      'THÔNG CÁO BÁO CHÍ – Liên đoàn [CẦN BỔ SUNG: tên đơn vị] công bố lịch tổ chức Ngày hội Gia đình Hướng đạo vào ngày [CẦN BỔ SUNG: ngày].',
  },
  {
    id: 'tt2-keu-goi-quang-ba',
    groupId: 'truyen-thong',
    groupName: 'Truyền thông tổ chức',
    name: 'Bài kêu gọi – quảng bá',
    colorIndex: 1,
    purpose: 'Dẫn người đọc từ chú ý đến hành động (chiêu sinh, kêu gọi đóng góp, tình nguyện viên, giới thiệu sự kiện) bằng hoạt động thật.',
    structure: [
      'Chạm vào nhu cầu thật của đúng người đọc (một hình ảnh, câu hỏi hoặc tình huống quen thuộc).',
      'Đơn vị đáp ứng nhu cầu đó bằng hoạt động cụ thể nào.',
      'Chứng cứ: con số thật, ảnh/nhận xét thật đã được cho phép dùng.',
      'Thông tin để hành động: độ tuổi, thời gian, địa điểm, chi phí (nếu có), hạn và cách đăng ký, liên hệ.',
      'Một lời mời hành động duy nhất, rõ ràng.',
    ],
    lengthGuide: '120–400 chữ.',
    toneGuide: 'G5 hoặc G10 chủ đạo; có thể pha G11 (sự kiện), G4 (chiêu sinh ngành nhỏ), G3 (cứu trợ — tuyệt đối không G4).',
    forbidden: [
      'Không hứa kết quả không kiểm soát được ("tự tin ngay sau ba buổi").',
      'Không so sánh hạ thấp tổ chức, hoạt động khác.',
      'Không đưa nhiều lời mời hành động cùng lúc hoặc quên thông tin đăng ký.',
    ],
    shortExample:
      'Cuối tuần này con làm gì thay vì ngồi trước màn hình? Sáng Chủ nhật, Ấu đoàn đón các bạn 7–11 tuổi làm quen trò chơi ngoài trời tại [CẦN BỔ SUNG: địa điểm].',
  },
  {
    id: 'tt3-chuc-mung-tri-an-tuong-niem',
    groupId: 'truyen-thong',
    groupName: 'Truyền thông tổ chức',
    name: 'Bài chúc mừng – tri ân – tưởng niệm',
    colorIndex: 2,
    purpose: 'Bày tỏ lời chúc mừng, cảm ơn hoặc tưởng niệm đúng dịp, đúng người, đúng mực cảm xúc với chi tiết cụ thể.',
    structure: [
      'Lý do: dịp gì, ai.',
      'Điều cụ thể đáng ghi nhận (1–2 chi tiết thật).',
      'Lời chúc, lời cảm ơn hoặc lời tưởng nhớ đúng chuẩn.',
      'Chữ ký của đơn vị.',
    ],
    lengthGuide: '50–250 chữ.',
    toneGuide: 'Chúc mừng: G3 hoặc G5 (ngành nhỏ pha G4); Cảm ơn: G3; Tưởng niệm: G8 hoặc G6 (không bao giờ G4, G5).',
    forbidden: [
      'Không dùng một khuôn chúc chung cho mọi người hoặc liệt kê danh sách cảm ơn dài dằng dặc.',
      'Tưởng niệm: không đăng khi gia đình chưa đồng ý, không nêu nguyên nhân qua đời/bệnh tật nếu gia đình không công bố, không dùng emoji.',
      'Cảm ơn nhà tài trợ: không biến thành quảng cáo thương mại.',
    ],
    shortExample:
      'Liên đoàn trân trọng cảm ơn Quý phụ huynh đã đồng hành chuẩn bị hậu cần cho hai ngày trại của Thiếu đoàn tại [CẦN BỔ SUNG: địa điểm].',
  },
  {
    id: 'tt4-dien-van-loi-dan',
    groupId: 'truyen-thong',
    groupName: 'Truyền thông tổ chức',
    name: 'Diễn văn – Phát biểu – Lời dẫn chương trình',
    colorIndex: 0,
    purpose: 'Văn viết để nói trước tập thể, nghe một lần là hiểu ngay (diễn văn khai/bế mạc, lời dẫn chương trình, đêm lửa trại).',
    structure: [
      'Diễn văn: Lời chào theo nghi thức → Lý do và bối cảnh (2–3 câu) → Một ý chính về chủ đề → Điều mong ở đoàn sinh hoặc điều đã làm được → Cảm ơn ngắn → Tuyên bố khai/bế mạc.',
      'Lời dẫn: Mỗi lượt 20–60 giây, nối tiết mục trước với tiết mục sau, nêu rõ ai trình bày và tiết mục gì.',
    ],
    lengthGuide: 'Diễn văn 250–500 chữ (2–4 phút đọc thành tiếng); mỗi lời dẫn 20–60 giây.',
    toneGuide: 'Diễn văn: G8 làm nền, pha G5. Lời dẫn: G5 hoặc G4 tùy không khí; phần tàn lửa: G6. Tránh G7.',
    forbidden: [
      'Không chào quá dài hoặc kể lại lịch sử Hướng đạo từ năm 1907.',
      'Không tự sáng tác lời nghi thức (khai lửa, đốt lửa, tàn lửa); thiếu văn bản thì đánh dấu [THEO NGHI THỨC HĐVN].',
      'Không viết câu nhiều mệnh đề dài khiến người đọc bị vấp hoặc hụt hơi.',
    ],
    shortExample:
      'Ba ngày trại vừa qua, các Đội đã tự dựng bếp, tự giữ giờ giấc dưới nắng gió. Xin tuyên bố bế mạc Trại [CẦN BỔ SUNG: tên trại].',
  },
  {
    id: 'gd1-cau-chuyen-duoi-co',
    groupId: 'giao-duc',
    groupName: 'Giáo dục Hướng đạo',
    name: 'Câu chuyện dưới cờ',
    colorIndex: 1,
    purpose: 'Bài nói ngắn của Huynh trưởng sau lễ chào cờ hoặc trước hoạt động giúp đoàn sinh nhớ câu chuyện, hiểu một giá trị và làm một việc cụ thể trong ngày.',
    structure: [
      'Nhịp 1 – Gợi tò mò (15–20 giây đầu): câu hỏi, vật hoặc tình huống.',
      'Nhịp 2 – Kể: bối cảnh, nhân vật, hành động, chi tiết đắt.',
      'Nhịp 3 – Lật lại: chậm nhịp, mở ra cách nhìn mới.',
      'Nhịp 4 – Nối với một giá trị Hướng đạo (Luật, Lời hứa, châm ngôn, Hàng đội…).',
      'Nhịp 5 – Nối với việc cụ thể hôm nay.',
      'Nhịp 6 – Chốt bằng một câu ngắn mọc ra từ câu chuyện.',
    ],
    lengthGuide: 'Nhi ~1 phút; Ấu 1–2 phút; Thiếu 2–3 phút; Kha 3–4 phút; Tráng 3–5 phút (khoảng 110–130 chữ/phút, có đánh dấu (dừng)).',
    toneGuide: 'G3, G4, G11 hoặc G6 tùy câu chuyện; G5 ở nhịp chốt. Tránh G7, G8.',
    forbidden: [
      'Không mở bằng lời khuyên, khẩu hiệu, định nghĩa.',
      'Không kể chuyện hư cấu như chuyện có thật hay gán giai thoại không rõ nguồn cho B.-P.',
      'Không khai thác bi kịch, nỗi đau để lấy nước mắt; không nhồi nhiều giá trị cùng lúc.',
    ],
    shortExample:
      'Một cái lều bốn góc cần mấy cây cọc? (dừng) Bốn. Ai cũng biết. Giờ thử hình dung một Đội chỉ đóng ba cây vì trời đang đẹp…',
  },
  {
    id: 'gd2-huong-dan-thuc-hanh',
    groupId: 'giao-duc',
    groupName: 'Giáo dục Hướng đạo',
    name: 'Hướng dẫn thực hành',
    colorIndex: 2,
    purpose: 'Chỉ dẫn kỹ năng hoặc tổ chức hoạt động sao cho người học đọc xong là thực hành được đúng chuẩn và an toàn.',
    structure: [
      'Làm xong đạt được gì (1 câu).',
      'Dùng khi nào, vì sao cần (2–3 câu).',
      'Chuẩn bị: dụng cụ, điều kiện, thời gian.',
      'Các bước đánh số: mỗi bước mở đầu bằng một động từ và chứa một hành động.',
      'Cách kiểm tra làm đúng, lỗi hay gặp và cách sửa.',
      'An toàn (bắt buộc với lửa, dao, rìu, dây, nước, độ cao, đi đêm) + Thử thách luyện tập theo Đội.',
    ],
    lengthGuide: 'Theo số bước; mỗi bước 1–3 câu ngắn rõ.',
    toneGuide: 'G9 chủ đạo; G4 làm phụ cho Ấu/Thiếu; G11 cho kỹ năng ngoài trời. Tránh G6.',
    forbidden: [
      'Không mở đầu bằng lịch sử kỹ năng; không gộp ba hành động vào một bước.',
      'Sơ cứu, y tế: tuyệt đối không viết từ trí nhớ (phải dẫn nguồn chuẩn hoặc ghi [CẦN ĐỐI CHIẾU: tài liệu sơ cứu chuẩn]).',
      'Bước nào chữ không tả đủ phải đánh dấu [CẦN HÌNH MINH HỌA: …].',
    ],
    shortExample:
      'Bước 1: Vòng đầu dây ngắn qua cọc từ trái sang phải. Bước 2: Vắt chéo dây ngắn lên trên dây chính tạo thành chữ X.',
  },
  {
    id: 'gd3-bai-chuyen-de',
    groupId: 'giao-duc',
    groupName: 'Giáo dục Hướng đạo',
    name: 'Bài chuyên đề',
    colorIndex: 0,
    purpose: 'Giúp Huynh trưởng, phụ huynh hoặc đoàn sinh lớn nắm một mô hình rõ ràng về khái niệm, phương pháp hoặc chính sách Hướng đạo.',
    structure: [
      'Câu hỏi lớn của bài và câu trả lời ngắn gọn.',
      'Khái niệm và phạm vi theo đúng thuật ngữ HĐVN.',
      'Nguồn gốc, bối cảnh (vừa đủ).',
      'Phân tích từng khía cạnh dưới các tiêu đề phụ.',
      'Áp dụng vào thực tế đơn vị + Điều còn giới hạn/tranh luận.',
      'Tóm tắt thành mô hình dễ nhớ (bảng, sơ đồ hoặc 3 ý).',
    ],
    lengthGuide: '800–2.500 chữ, chia mục rõ ràng.',
    toneGuide: 'G9 hoặc G1 chủ đạo; pha G11 khi viết cho đoàn sinh. Tránh G4.',
    forbidden: [
      'Không trộn lẫn 4 lớp nguồn (quy định HĐVN, hướng dẫn WOSM, kinh nghiệm đơn vị, ý kiến cá nhân).',
      'Không tự đặt bản dịch cho thuật ngữ WOSM chưa có cách gọi chính thức của HĐVN.',
      'Không dùng Phương pháp, Chương trình, Hoạt động, Kỹ năng như từ đồng nghĩa.',
    ],
    shortExample:
      'Hệ thống Hàng đội không chỉ là chia nhóm làm bài tập, mà là đơn vị tự quản từ 5–8 đoàn sinh nơi các bạn tự bầu Đội trưởng và tự chia việc.',
  },
  {
    id: 'hc1-thong-bao',
    groupId: 'hanh-chanh',
    groupName: 'Văn bản hành chánh',
    name: 'Thông báo',
    colorIndex: 1,
    purpose: 'Truyền đạt quyết định, kế hoạch, thay đổi hoặc yêu cầu để người nhận biết chính xác ai làm gì trước hạn nào.',
    structure: [
      'Tiêu đề đơn vị và trích yếu: đọc trích yếu là biết thông báo về việc gì.',
      'Căn cứ, lý do (1–2 câu nếu cần).',
      'Nội dung chia mục: việc chính, thời gian, địa điểm, đối tượng, chuẩn bị, quy định, hạn chót.',
      'Đầu mối liên hệ (Huynh trưởng phụ trách) + Chức danh/người ký.',
    ],
    lengthGuide: 'Càng ngắn càng tốt, thường dưới 1 trang.',
    toneGuide: 'G8 nhẹ hoặc G1. Tránh G2, G4, G5, G6, G11.',
    forbidden: [
      'Không thêm quốc hiệu, tiêu ngữ, con dấu nhà nước.',
      'Không dùng từ mơ hồ ("sớm nhất có thể", "chu đáo"); không tự đặt số văn bản hay tên người ký.',
      'Không trộn lời động viên, emoji hay hashtag vào bản chính thức.',
    ],
    shortExample:
      'THÔNG BÁO V/v lịch sinh hoạt và đóng đoàn phí quý I: Các Đội trưởng tổng hợp danh sách gửi Thiếu trưởng trước 20:00 thứ Năm ngày [CẦN BỔ SUNG].',
  },
  {
    id: 'hc2-thu',
    groupId: 'hanh-chanh',
    groupName: 'Văn bản hành chánh',
    name: 'Thư',
    colorIndex: 2,
    purpose: 'Soạn thư mời, thư gửi phụ huynh, thư ngỏ hoặc thư cảm ơn rõ người gửi – người nhận – lý do – đề nghị – hạn xác nhận.',
    structure: [
      'Người gửi, người nhận ("Kính gửi: …") đúng xưng hô.',
      'Lý do viết thư (1 câu).',
      'Nội dung chính (với thư phụ huynh: thời gian đi/về, địa điểm, Huynh trưởng phụ trách, chi phí, đồ dùng, an toàn/y tế, liên hệ khẩn cấp, hạn nộp phiếu đồng ý riêng).',
      'Đề nghị cụ thể kèm thời hạn + Lời chào, người ký.',
    ],
    lengthGuide: '1 trang trở xuống.',
    toneGuide: 'Thư mời: G8 hoặc G3; Thư phụ huynh: G10 pha G1; Thư cảm ơn: G3.',
    forbidden: [
      'Thư gửi phụ huynh không được thiếu số liên hệ khẩn cấp hoặc hạn nộp phiếu đồng ý.',
      'Không gộp phiếu đồng ý (chứa thông tin sức khỏe) để đăng công khai lên nhóm chung.',
      'Không lẫn lộn cách xưng hô trong cùng một bức thư.',
    ],
    shortExample:
      'Kính gửi Quý phụ huynh Thiếu đoàn, Liên đoàn tổ chức buổi dã ngoại ngày Chủ nhật [CẦN BỔ SUNG]. Kính đề nghị Quý phụ huynh gửi lại phiếu đồng ý trước 20:00 thứ Năm.',
  },
  {
    id: 'hc3-ke-hoach',
    groupId: 'hanh-chanh',
    groupName: 'Văn bản hành chánh',
    name: 'Kế hoạch',
    colorIndex: 0,
    purpose: 'Hoạch định hoạt động, trại hoặc năm sinh hoạt kèm mục tiêu đo được, phân công, dự trù kinh phí và phương án Safe from Harm.',
    structure: [
      'Mục đích, yêu cầu (kết quả đo được, gắn mục tiêu giáo dục ngành).',
      'Thời gian, địa điểm, thành phần, số lượng dự kiến.',
      'Nội dung chương trình (bảng thời gian).',
      'Phân công: việc – người phụ trách – thời hạn.',
      'Dự trù kinh phí thu – chi.',
      'An toàn và Safe from Harm (tỷ lệ Huynh trưởng, y tế, thời tiết, khẩn cấp, chỗ ngủ/giám sát).',
      'Tiến độ chuẩn bị + Đầu mối liên hệ.',
    ],
    lengthGuide: 'Đầy đủ các mục theo quy mô hoạt động; nếu xin duyệt thì kèm tờ trình 1 trang.',
    toneGuide: 'G1 tuyệt đối.',
    forbidden: [
      'Không viết mục đích chung chung ("rèn luyện kỹ năng") mà không đo được.',
      'Không được thiếu mục An toàn và Safe from Harm.',
      'Không phân công chung chung mà thiếu tên người phụ trách và thời hạn.',
    ],
    shortExample:
      'Phân công hậu cần: Trưởng [CẦN BỔ SUNG] kiểm tra danh sách dị ứng thức ăn của toàn đoàn và hoàn tất trước 18:00 ngày [CẦN BỔ SUNG].',
  },
  {
    id: 'hc4-bao-cao',
    groupId: 'hanh-chanh',
    groupName: 'Văn bản hành chánh',
    name: 'Báo cáo',
    colorIndex: 1,
    purpose: 'Tổng kết hoạt động, sơ kết hoặc tổng kết năm dựa trên số liệu thật đặt cạnh chỉ tiêu kế hoạch.',
    structure: [
      'Tình hình chung (ngắn gọn).',
      'Kết quả: số liệu đặt cạnh chỉ tiêu trong kế hoạch.',
      'Hạn chế và nguyên nhân (nói thẳng, có căn cứ).',
      'Bài học kinh nghiệm dùng lại được.',
      'Kiến nghị (gửi ai, đề nghị gì) và phương hướng tiếp theo.',
    ],
    lengthGuide: 'Gọn, số liệu khớp nhau toàn văn bản.',
    toneGuide: 'G1 tuyệt đối.',
    forbidden: [
      'Không liệt kê việc đã làm mà không đối chiếu kết quả với chỉ tiêu.',
      'Không tô hồng hay viết phần hạn chế một câu cho có.',
      'Báo cáo sự cố an toàn hoặc Safe from Harm là báo cáo nội bộ, KHÔNG viết ở đây và KHÔNG đăng ở bất kỳ kênh nào.',
    ],
    shortExample:
      'Chỉ tiêu dự kiến 32 Thiếu sinh tham dự; thực tế có 29 bạn tham gia (3 bạn báo vắng có phép). Hạn chế chính: khâu tập kết dụng cụ chậm 25 phút.',
  },
  {
    id: 'hc5-bien-ban',
    groupId: 'hanh-chanh',
    groupName: 'Văn bản hành chánh',
    name: 'Biên bản',
    colorIndex: 2,
    purpose: 'Ghi nhận trung thực diễn biến, ý kiến chính, biểu quyết và phân công trong cuộc họp nội bộ đơn vị.',
    structure: [
      'Tên cuộc họp, thời gian bắt đầu, địa điểm.',
      'Thành phần: có mặt, vắng mặt (có/không lý do), chủ tọa, thư ký.',
      'Nội dung từng vấn đề theo trình tự, ý kiến chính, kết quả biểu quyết.',
      'Kết luận và phân công: việc – người – hạn.',
      'Thời gian kết thúc, chữ ký chủ tọa và thư ký.',
    ],
    lengthGuide: 'Đúng thực tế cuộc họp.',
    toneGuide: 'G1 tuyệt đối.',
    forbidden: [
      'Không bình luận, không sửa ý người phát biểu, không viết như tường thuật.',
      'Không thiếu phần kết luận và phân công cụ thể.',
      'Biên bản là tài liệu nội bộ, không đăng công khai.',
    ],
    shortExample:
      'Kết luận mục 2: Hội đồng Liên đoàn thống nhất tổ chức lễ Tuyên hứa vào tối 22/11 (7/7 phiếu tán thành). Giao Thiếu trưởng chuẩn bị danh sách trước 15/11.',
  },
] as const;
