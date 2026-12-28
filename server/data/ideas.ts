export interface IdeaGroupDefinition {
  id: string;
  name: string;
  order: number;
  colorIndex: 0 | 1 | 2;
}

export interface StaticIdeaDefinition {
  id: string;
  groupId: string;
  title: string;
  description: string;
  mainMessage: string;
  audience: string;
  genreIds: readonly string[];
  angle: string;
}

export const IDEA_GROUPS: readonly IdeaGroupDefinition[] = [
  {
    id: 'g01-lich-su-ban-sac',
    name: 'Lịch sử, truyền thống, bản sắc',
    order: 1,
    colorIndex: 0,
  },
  {
    id: 'g02-phuong-phap-chuong-trinh',
    name: 'Phương pháp Hướng đạo và Chương trình Trẻ',
    order: 2,
    colorIndex: 1,
  },
  {
    id: 'g03-sinh-hoat-thuc-dia',
    name: 'Sinh hoạt đơn vị và hoạt động thực địa',
    order: 3,
    colorIndex: 2,
  },
  {
    id: 'g04-ky-nang-thien-nhien',
    name: 'Kỹ năng, thiên nhiên, đời sống ngoài trời',
    order: 4,
    colorIndex: 0,
  },
  {
    id: 'g05-phung-su-cong-dong',
    name: 'Phụng sự cộng đồng',
    order: 5,
    colorIndex: 1,
  },
  {
    id: 'g06-thanh-thieu-nien',
    name: 'Thanh thiếu niên và xã hội đương đại',
    order: 6,
    colorIndex: 2,
  },
  {
    id: 'g07-an-toan-moi-truong',
    name: 'An toàn, sức khỏe, môi trường',
    order: 7,
    colorIndex: 0,
  },
  {
    id: 'g08-huynh-truong-huan-luyen',
    name: 'Huynh trưởng, lãnh đạo, huấn luyện',
    order: 8,
    colorIndex: 1,
  },
  {
    id: 'g09-to-chuc-quan-tri',
    name: 'Tổ chức, quản trị, phát triển Hướng đạo',
    order: 9,
    colorIndex: 2,
  },
  {
    id: 'g10-huong-dao-the-gioi',
    name: 'Hướng đạo thế giới và giao lưu quốc tế',
    order: 10,
    colorIndex: 0,
  },
] as const;

export const STATIC_IDEAS: readonly StaticIdeaDefinition[] = [
  // Nhóm 1: Lịch sử, truyền thống, bản sắc (8 đề tài)
  {
    id: 'idea-01-01',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Ý nghĩa chiếc khăn quàng và viền khăn từng ngành',
    description:
      'Giải thích biểu trưng màu khăn của các ngành Ấu, Thiếu, Kha, Tráng để đoàn sinh mới hiểu giá trị lời hứa gắn với chiếc khăn mình đeo.',
    mainMessage:
      'Khăn quàng không phải phụ kiện đồng phục mà là lời nhắc hằng ngày về trách nhiệm Hướng đạo.',
    audience: 'Đoàn sinh mới nhập đoàn và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'gd1-cau-chuyen-duoi-co'],
    angle:
      'Kể từ khoảnh khắc trao khăn trong lễ Nhập đoàn rồi liên hệ ý nghĩa màu viền khăn theo ngành.',
  },
  {
    id: 'idea-01-02',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Lễ Tuyên hứa dưới cờ: bước ngoặt tự chọn của đoàn sinh',
    description:
      'Ghi lại quá trình chuẩn bị và cảm nhận thật của đoàn sinh trước khi bước lên nói Lời hứa Hướng đạo lần đầu.',
    mainMessage:
      'Tuyên hứa là cam kết tự nguyện của người trẻ chứ không phải nghi thức hình thức.',
    audience: 'Đoàn sinh, Huynh trưởng và phụ huynh',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'bc5-ky'],
    angle:
      'Theo sát những giây phút hồi hộp trước lễ chào cờ và chi tiết giữ lời hứa trong sinh hoạt sau đó.',
  },
  {
    id: 'idea-01-03',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Bắt tay trái trong Hướng đạo có nguồn gốc và ý nghĩa gì',
    description:
      'Lý giải thói quen bắt tay bằng tay trái giữa các Hướng đạo sinh như biểu tượng của niềm tin và sự gần gũi.',
    mainMessage:
      'Cái bắt tay trái nhắc người Hướng đạo mở lòng chân thành với anh chị em cùng phong trào.',
    audience: 'Ấu sinh, Thiếu sinh và phụ huynh mới',
    genreIds: ['gd1-cau-chuyen-duoi-co', 'gd3-bai-chuyen-de'],
    angle:
      'Mở bằng một tình huống làm quen ở trại họp bạn rồi dẫn sang ý nghĩa truyền thống.',
  },
  {
    id: 'idea-01-04',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Giữ gìn tiếng Việt chuẩn mực trong tên gọi và nghi thức HĐVN',
    description:
      'Bàn về thói quen pha trộn từ ngữ nước ngoài hoặc vay mượn từ quân sự, học đường khi nói về sinh hoạt Hướng đạo.',
    mainMessage:
      'Gọi đúng tên ngành, đơn vị và nghi thức giúp giữ trọn bản sắc giáo dục của Hướng đạo Việt Nam.',
    audience: 'Huynh trưởng và người viết truyền thông đơn vị',
    genreIds: ['bc6-binh-luan-nghi-luan', 'gd3-bai-chuyen-de'],
    angle:
      'So sánh những cặp từ hay bị dùng nhầm trong bài viết thực tế của đơn vị để đề xuất cách viết thống nhất.',
  },
  {
    id: 'idea-01-05',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Tên rừng và truyền thống Hội đồng Rừng của đơn vị',
    description:
      'Tìm hiểu ý nghĩa của tên rừng (Totem) như sự ghi nhận tính cách và nỗ lực gắn bó thay cho biệt danh trêu chọc.',
    mainMessage:
      'Tên rừng khích lệ người trẻ nhận ra điểm mạnh riêng và trách nhiệm với tập thể.',
    audience: 'Thiếu sinh, Kha sinh và Tráng sinh',
    genreIds: ['gd3-bai-chuyen-de', 'bc5-ky'],
    angle:
      'Phân biệt rõ tên rừng trang trọng với biệt danh thường ngày và kể một câu chuyện gắn bó với tên rừng.',
  },
  {
    id: 'idea-01-06',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Câu chuyện dưới cờ về ba ngón tay chào Hướng đạo',
    description:
      'Bài nói ngắn giúp đoàn sinh nhớ ba phần của Lời hứa gắn với từng ngón tay đưa lên khi chào cờ.',
    mainMessage:
      'Mỗi lần đưa tay chào cờ là một lần tự soi lại Lời hứa trong ngày hôm nay.',
    audience: 'Ấu sinh và Thiếu sinh',
    genreIds: ['gd1-cau-chuyen-duoi-co'],
    angle:
      'Dùng nhịp hỏi đáp ngắn ngay trước khi giải thích ý nghĩa ba ngón tay và ngón cái khép vòng.',
  },
  {
    id: 'idea-01-07',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Đêm lửa trại không chỉ là ca hát mà là không gian gắn kết',
    description:
      'Nhìn lại cấu trúc truyền thống của một đêm lửa trại từ phần mở đầu sôi nổi đến phút lắng lại lúc tàn lửa.',
    mainMessage:
      'Lửa trại giúp đoàn sinh đi qua niềm vui tập thể để lắng nghe tiếng nói chân thành bên trong.',
    audience: 'Huynh trưởng và đoàn sinh',
    genreIds: ['bc5-ky', 'tt4-dien-van-loi-dan'],
    angle:
      'Mô tả chuyển biến nhịp điệu từ ánh lửa bùng lên đến lúc than hồng chỉ còn những lời tâm sự ngắn.',
  },
  {
    id: 'idea-01-08',
    groupId: 'g01-lich-su-ban-sac',
    title: 'Ký ức từ cuốn sổ tay sinh hoạt cũ của một Liên đoàn',
    description:
      'Lật lại những trang ghi chép mật thư, thực đơn trại và nét chữ tay qua nhiều thế hệ sinh hoạt tại đơn vị.',
    mainMessage:
      'Truyền thống đơn vị được tiếp nối bền bỉ qua những việc nhỏ mà lớp đi trước để lại.',
    audience: 'Cựu đoàn sinh, Huynh trưởng và phụ huynh',
    genreIds: ['bc5-ky', 'bc4-phong-su'],
    angle:
      'Chọn một cuốn sổ hoặc lá cờ Đội sờn mép làm điểm tựa dẫn câu chuyện qua các thế hệ.',
  },

  // Nhóm 2: Phương pháp Hướng đạo và Chương trình Trẻ (8 đề tài)
  {
    id: 'idea-02-01',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Hệ thống Hàng đội khác gì với chia nhóm làm bài tập',
    description:
      'Phân tích cơ chế tự quản của Đội, Đàn, Tuần, Toán để thấy vai trò bầu Đội trưởng, chia việc và tự đánh giá.',
    mainMessage:
      'Hàng đội là trường học lãnh đạo thu nhỏ nơi người trẻ tự quyết và chịu trách nhiệm cùng nhau.',
    audience: 'Huynh trưởng mới và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Đối chiếu một buổi dựng lều khi người lớn làm thay với khi Đội trưởng trực tiếp điều phối.',
  },
  {
    id: 'idea-02-02',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Học bằng thực hành: khi Huynh trưởng lùi lại một bước',
    description:
      'Kể lại khoảnh khắc người lớn nén tay không làm giùm để đoàn sinh tự xoay xở sửa bếp hay cột dây sai.',
    mainMessage:
      'Thử sai trong giới hạn an toàn mới giúp đoàn sinh thực sự làm chủ kỹ năng.',
    audience: 'Huynh trưởng và Phụ tá',
    genreIds: ['bc6-binh-luan-nghi-luan', 'bc5-ky'],
    angle:
      'Ghi lại một thất bại nhỏ có kiểm soát trong giờ sinh hoạt và cách đoàn sinh tự rút kinh nghiệm.',
  },
  {
    id: 'idea-02-03',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Thăng tiến cá nhân không phải cuộc đua chạy lấy chuyên hiệu',
    description:
      'Trao đổi về cách đồng hành cùng từng đoàn sinh đặt mục tiêu vừa sức thay vì so bì số lượng huy hiệu.',
    mainMessage:
      'Giá trị của Đẳng thứ và Chuyên hiệu nằm ở sự trưởng thành thật của từng em so với chính mình.',
    audience: 'Huynh trưởng, phụ huynh và đoàn sinh',
    genreIds: ['gd3-bai-chuyen-de', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Phân biệt giữa việc hoàn thành hình thức và quá trình tự rèn luyện qua nhiều tuần.',
  },
  {
    id: 'idea-02-04',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Khung cảnh biểu trưng của ngành Ấu: Sói con trong rừng già',
    description:
      'Giới thiệu lý do sinh hoạt Ấu đoàn lấy cảm hứng từ Sách Rừng để trẻ nhỏ học luật lệ tự nhiên qua trò chơi.',
    mainMessage:
      'Khung cảnh biểu trưng giúp trẻ tuổi Ấu tiếp nhận kỷ luật và lòng nhân ái bằng trí tưởng tượng.',
    audience: 'Phụ huynh có con nhỏ và Ấu trưởng',
    genreIds: ['gd3-bai-chuyen-de', 'tt2-keu-goi-quang-ba'],
    angle:
      'Giải thích gần gũi cho phụ huynh vì sao Ấu đoàn gọi là Đàn và có tiếng hú chào Akêla.',
  },
  {
    id: 'idea-02-05',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Lễ Lên đường: chia tay ngành cũ để bước vào thử thách mới',
    description:
      'Ghi nhận cảm xúc chuyển giao khi đoàn sinh rời Ấu đoàn lên Thiếu đoàn hoặc rời Kha đoàn bước sang Tráng.',
    mainMessage:
      'Mỗi bậc ngành có ngôn ngữ giáo dục riêng giúp người trẻ không bị chững lại ở vùng quen thuộc.',
    audience: 'Đoàn sinh chuyển ngành và phụ huynh',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'tt4-dien-van-loi-dan'],
    angle:
      'Chú ý vào cái bắt tay bàn giao giữa hai Trưởng ngành và ánh mắt bạn nhỏ khi bước qua vạch chuyển.',
  },
  {
    id: 'idea-02-06',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Trò chơi lớn không chỉ là chạy tìm mật thư thật nhanh',
    description:
      'Bàn về thiết kế trò chơi lớn có cốt truyện, thử thách phối hợp Hàng đội và bài học rút ra ở đích đến.',
    mainMessage:
      'Trò chơi lớn hay là trò chơi buộc cả Đội phải dùng đủ khả năng của từng thành viên.',
    audience: 'Huynh trưởng và Kha sinh, Tráng sinh',
    genreIds: ['gd3-bai-chuyen-de', 'gd2-huong-dan-thuc-hanh'],
    angle:
      'Nêu các bước cân chỉnh trạm chơi để bạn chạy chậm hay bạn mới vẫn có việc quan trọng trong Đội.',
  },
  {
    id: 'idea-02-07',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Người lớn yểm trợ trong ngành Kha và ngành Tráng',
    description:
      'Làm rõ ranh giới giữa người lớn điều hành trực tiếp ở ngành nhỏ với vai trò Bảo huynh, Bảo tỷ cố vấn ở ngành lớn.',
    mainMessage:
      'Càng lên ngành lớn, người trẻ càng cần quyền tự chủ đi kèm người lớn sẵn sàng lắng nghe.',
    audience: 'Huynh trưởng và Tráng trưởng, Kha trưởng',
    genreIds: ['gd3-bai-chuyen-de', 'bc3-phong-van'],
    angle:
      'Lắng nghe chia sẻ từ một Toán trưởng Tráng sinh về điều các bạn mong ở Huynh trưởng yểm trợ.',
  },
  {
    id: 'idea-02-08',
    groupId: 'g02-phuong-phap-chuong-trinh',
    title: 'Luật Hướng đạo trong một ngày sinh hoạt bình thường',
    description:
      'Đưa các điều Luật Hướng đạo ra khỏi khung chữ treo tường thành những hành động cụ thể ở sân sinh hoạt.',
    mainMessage:
      'Luật Hướng đạo chỉ sống động khi hiện diện trong cách đoàn sinh giữ vệ sinh, nói thật và chia sẻ.',
    audience: 'Đoàn sinh các ngành',
    genreIds: ['gd1-cau-chuyen-duoi-co', 'bc5-ky'],
    angle:
      'Chọn một tình huống rất nhỏ như nhặt mảnh rác hay trả lại đồ nhặt được để soi sáng điều Luật.',
  },

  // Nhóm 3: Sinh hoạt đơn vị và hoạt động thực địa (8 đề tài)
  {
    id: 'idea-03-01',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Một buổi họp Đội tự quản diễn ra trước giờ tập trung',
    description:
      'Quan sát cách Đội trưởng và Đội phó phân công chuẩn bị dây, sổ Đội, quỹ Đội trong những phút đầu giờ.',
    mainMessage:
      'Sức mạnh của một buổi sinh hoạt bắt đầu từ sự chủ động của chính các bạn nhỏ trong góc Đội.',
    audience: 'Thiếu sinh, Huynh trưởng và phụ huynh',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'bc4-phong-su'],
    angle:
      'Tả cận cảnh mười lăm phút góc Đội với bảng phân công và những lời nhắc nhau gọn ghẽ.',
  },
  {
    id: 'idea-03-02',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Bữa cơm trại đầu tiên tự nhóm lửa của các Tân sinh',
    description:
      'Ghi lại trải nghiệm nấu cơm bằng bếp củi ngoài trời khi nồi cơm có thể hơi khê nhưng cả Đội ăn ngon lành.',
    mainMessage:
      'Tự tay làm ra bữa ăn giúp đoàn sinh biết quý công sức lao động và hiểu giá trị đồng đội.',
    audience: 'Phụ huynh và đoàn sinh',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'bc5-ky'],
    angle:
      'Bắt đầu từ mùi khói cay mắt và phân công người giữ lửa, người vo gạo, người canh nước.',
  },
  {
    id: 'idea-03-03',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Cơn mưa bất chợt giữa giờ dựng lều và bài học sắp sẵn',
    description:
      'Tường thuật cách cả đoàn bình tĩnh bảo vệ hành lý, chỉnh rãnh thoát nước và căng lại cọc lều khi trời đổi gió.',
    mainMessage:
      'Thời tiết xấu là phép thử thật nhất cho tinh thần bình tĩnh và chuẩn bị chu đáo của đơn vị.',
    audience: 'Đoàn sinh, phụ huynh và cộng đồng Hướng đạo',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'bc1-tin'],
    angle:
      'Dùng nhịp câu nhanh gọn theo từng hành động ứng phó của các Đội tại bãi trại.',
  },
  {
    id: 'idea-03-04',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Đêm tĩnh tâm và viết thư gửi bản thân sau kỳ trại',
    description:
      'Kể về khoảng lặng quý giá cuối ngày trại giúp đoàn sinh nhìn lại điều mình làm được và điều muốn sửa.',
    mainMessage:
      'Hoạt động ngoài trời cần những khoảng lắng để trải nghiệm biến thành bài học sống.',
    audience: 'Thiếu sinh, Kha sinh và Tráng sinh',
    genreIds: ['bc5-ky', 'gd1-cau-chuyen-duoi-co'],
    angle:
      'Khắc họa không khí yên ắng bên ánh đèn lều và những dòng ghi chú ngắn trong sổ tay.',
  },
  {
    id: 'idea-03-05',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Ngày hội Gia đình Hướng đạo: cầu nối giữa phụ huynh và Liên đoàn',
    description:
      'Tường thuật hoặc mời gọi phụ huynh cùng tham gia góc trò chơi, nấu ăn và trò chuyện với Ban Huynh trưởng.',
    mainMessage:
      'Khi phụ huynh hiểu cách đơn vị giáo dục con em mình, sự đồng hành trở nên bền chặt hơn.',
    audience: 'Phụ huynh và toàn Liên đoàn',
    genreIds: ['tt2-keu-goi-quang-ba', 'bc2-tuong-thuat-ghi-nhanh'],
    angle:
      'Nhấn vào một hoạt động cha mẹ cùng làm với con theo hướng dẫn của chính Đội trưởng.',
  },
  {
    id: 'idea-03-06',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Chuyến đi bộ đường dài rèn sức bền và kỷ luật bước chân',
    description:
      'Theo chân một đoàn đi bộ đường dài để thấy cách các bạn giữ tốc độ theo người đi chậm nhất thay vì tách nhóm.',
    mainMessage:
      'Trong Hướng đạo, đi cùng nhau tới đích quan trọng hơn về đích một mình sớm nhất.',
    audience: 'Thiếu sinh, Kha sinh, Tráng sinh',
    genreIds: ['bc5-ky', 'bc4-phong-su'],
    angle:
      'Tập trung vào cách phân công người dẫn đầu, người khóa đuôi và nhịp nghỉ uống nước dọc đường.',
  },
  {
    id: 'idea-03-07',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Phỏng vấn một Đội trưởng vừa hoàn thành nhiệm kỳ đầu tiên',
    description:
      'Trò chuyện thẳng thắn về những lúng túng, áp lực và niềm vui khi lần đầu gánh vác trách nhiệm dẫn dắt Đội.',
    mainMessage:
      'Người trẻ trưởng thành nhanh nhất khi được tin tưởng giao việc thật và có nơi lắng nghe.',
    audience: 'Đoàn sinh và Huynh trưởng',
    genreIds: ['bc3-phong-van'],
    angle:
      'Đặt câu hỏi cụ thể về một lần bất đồng ý kiến trong Đội và cách giải quyết.',
  },
  {
    id: 'idea-03-08',
    groupId: 'g03-sinh-hoat-thuc-dia',
    title: 'Thư mời phụ huynh cho chuyến dã ngoại cuối tuần an toàn',
    description:
      'Mẫu thư rõ ràng đầy đủ giờ đi về, địa điểm, vật dụng cần mang, liên hệ khẩn cấp và hạn nộp phiếu đồng ý.',
    mainMessage:
      'Thông tin minh bạch và chuẩn bị chu đáo tạo sự an tâm cho gia đình trước mỗi chuyến đi.',
    audience: 'Phụ huynh đoàn sinh',
    genreIds: ['hc2-thu', 'hc1-thong-bao'],
    angle:
      'Trình bày mạch lạc từng mục để phụ huynh đọc một phút là nắm đủ việc cần chuẩn bị.',
  },

  // Nhóm 4: Kỹ năng, thiên nhiên, đời sống ngoài trời (8 đề tài)
  {
    id: 'idea-04-01',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Năm nút dây căn bản cần nhớ cho buổi cắm trại đầu tiên',
    description:
      'Hướng dẫn thực hành nút dẹt, nút thuyền chài, nút ghế đơn, nút kéo gỗ và nút thu dây gắn với từng công việc thật.',
    mainMessage:
      'Học nút dây để làm được việc ngoài trời chứ không chỉ để thi thuộc lòng tên nút.',
    audience: 'Tân sinh và Thiếu sinh',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Mỗi nút đi kèm một tình huống dùng cụ thể, cách kiểm tra nút đúng và dấu hiệu buộc sai.',
  },
  {
    id: 'idea-04-02',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Kỹ thuật ghép cây căn bản khi dựng cổng trại và bàn bếp',
    description:
      'Chỉ dẫn từng bước buộc chữ thập, buộc chéo và néo dây đúng chuẩn kỹ thuật đi kèm quy tắc an toàn công cụ.',
    mainMessage:
      'Công trình trại vững vàng nhờ khóa dây đúng cách và kiểm tra lực chịu tải trước khi dùng.',
    audience: 'Thiếu sinh, Kha sinh và Huynh trưởng',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Chia thành từng bước ngắn mở đầu bằng động từ hành động và lưu ý chỗ hay trượt dây.',
  },
  {
    id: 'idea-04-03',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Đọc bản đồ và sử dụng địa bàn trong hoạt động dò đường',
    description:
      'Giúp đoàn sinh nắm cách định hướng bản đồ theo thực địa, ước lượng cự ly và nhận biết địa hình cơ bản.',
    mainMessage:
      'Biết đọc bản đồ giúp người trẻ quan sát môi trường quanh mình chủ động và tỉnh táo hơn.',
    audience: 'Thiếu sinh và Kha sinh',
    genreIds: ['gd2-huong-dan-thuc-hanh', 'gd3-bai-chuyen-de'],
    angle:
      'Đi từ bài tập so sánh đường mòn trước mắt với ký hiệu bản đồ trước khi xoay vòng địa bàn.',
  },
  {
    id: 'idea-04-04',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Cách chọn đất dựng lều an toàn tránh gió lùa và nước chảy',
    description:
      'Hướng dẫn quan sát hướng gió, độ dốc nền đất, cành cây khô trên cao và dòng thoát nước trước khi hạ trại.',
    mainMessage:
      'Chọn đúng chỗ cắm trại giúp phòng tránh phần lớn rủi ro ban đêm ngoài thiên nhiên.',
    audience: 'Đoàn sinh và Huynh trưởng',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Đưa ra danh sách kiểm tra năm điểm trước khi đóng chiếc cọc lều đầu tiên.',
  },
  {
    id: 'idea-04-05',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Lắng nghe thiên nhiên qua trò chơi quan sát dấu vết và âm thanh',
    description:
      'Gợi ý chuỗi hoạt động nhẹ nhàng giúp đoàn sinh nhận biết chim, cây, hướng gió và dấu đi đường bằng sáu giác quan.',
    mainMessage:
      'Yêu thiên nhiên bắt đầu từ sự chú ý kiên nhẫn vào những sinh vật nhỏ quanh khu trại.',
    audience: 'Ấu sinh và Thiếu sinh',
    genreIds: ['gd2-huong-dan-thuc-hanh', 'bc5-ky'],
    angle:
      'Tổ chức thành thử thách giữ yên lặng năm phút lắng nghe và vẽ lại những gì nhận thấy.',
  },
  {
    id: 'idea-04-06',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Truyền tin bằng mật thư và Semaphore: rèn óc quan sát và phối hợp',
    description:
      'Giới thiệu ý nghĩa rèn tư duy logic và kỷ luật truyền tin chính xác qua các hình thức mật thư và cờ hiệu.',
    mainMessage:
      'Mật thư không phải để làm khó bạn chơi mà để rèn sự kiên nhẫn giải mã từng manh mối.',
    audience: 'Thiếu sinh và Kha sinh',
    genreIds: ['gd3-bai-chuyen-de', 'gd2-huong-dan-thuc-hanh'],
    angle:
      'Nhắc nguyên tắc đặt khóa rõ ràng và cách phân công trong Đội khi giải một bản mật thư dài.',
  },
  {
    id: 'idea-04-07',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'An toàn khi sử dụng dao, rìu và dụng cụ trại tại góc bếp',
    description:
      'Quy định vòng tròn an toàn, cách trao dao đúng chiều, bảo quản lưỡi bén và thu dọn sau khi chặt củi.',
    mainMessage:
      'Người thạo nghề trại luôn đặt nguyên tắc an toàn lên trước tốc độ hoàn thành công việc.',
    audience: 'Thiếu sinh, Kha sinh và Huynh trưởng',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Nhấn mạnh hai nguyên tắc vàng: không đưa lưỡi sắc hướng về người khác và cất bao ngay khi ngưng tay.',
  },
  {
    id: 'idea-04-08',
    groupId: 'g04-ky-nang-thien-nhien',
    title: 'Xếp ba lô gọn nhẹ và chống thấm nước cho chuyến dã ngoại',
    description:
      'Cách sắp xếp đồ nặng sát lưng, bọc túi chống nước theo từng bộ và loại bỏ vật dụng dư thừa trước khi lên đường.',
    mainMessage:
      'Chiếc ba lô gọn gàng giúp người đi đường giữ sức bền và tự chủ suốt hành trình.',
    audience: 'Đoàn sinh và phụ huynh',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Chia ba tầng đồ dùng trong ba lô và gợi ý mẹo kiểm tra dây đeo vai vừa vặn.',
  },

  // Nhóm 5: Phụng sự cộng đồng (8 đề tài)
  {
    id: 'idea-05-01',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Từ việc thiện nhỏ mỗi ngày đến dự án phụng sự của Toán Tráng sinh',
    description:
      'Phân tích bước chuyển từ hành động giúp ích cá nhân hằng ngày sang một dự án phục vụ có kế hoạch rõ ràng.',
    mainMessage:
      'Phụng sự cộng đồng hiệu quả cần xuất phát từ nhu cầu thật của địa phương chứ không từ phong trào nhất thời.',
    audience: 'Kha sinh, Tráng sinh và Huynh trưởng',
    genreIds: ['gd3-bai-chuyen-de', 'bc4-phong-su'],
    angle:
      'Đặt câu hỏi khảo sát nhu cầu thật trước khi lên kế hoạch quyên góp hay lao động.',
  },
  {
    id: 'idea-05-02',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Ngày cuối tuần dọn vệ sinh công viên cùng phụ huynh và đoàn sinh',
    description:
      'Ghi nhanh hoạt động nhặt rác, phân loại chai nhựa và trò chuyện giữ gìn không gian chung của một đơn vị.',
    mainMessage:
      'Giữ sạch nơi mình sinh hoạt là bước khởi đầu thiết thực nhất của tinh thần công dân tích cực.',
    audience: 'Toàn Liên đoàn, phụ huynh và cộng đồng địa phương',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'bc1-tin'],
    angle:
      'Nêu chi tiết cách các Đội phân khu vực, đeo găng tay bảo hộ và cân lượng rác tái chế thu được.',
  },
  {
    id: 'idea-05-03',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Phụng sự bằng tôn trọng phẩm giá người nhận giúp đỡ',
    description:
      'Bàn về quy tắc chụp ảnh, phát quà và giao tiếp khi đơn vị thực hiện các chuyến thăm hỏi cộng đồng khó khăn.',
    mainMessage:
      'Giúp đỡ đúng cách là đặt sự tôn trọng và quyền riêng tư của người nhận lên trên hình ảnh truyền thông.',
    audience: 'Huynh trưởng, Tráng sinh và đội truyền thông đơn vị',
    genreIds: ['bc6-binh-luan-nghi-luan', 'gd3-bai-chuyen-de'],
    angle:
      'Chỉ ra những góc ảnh không nên chụp và cách chia sẻ câu chuyện mà không khai thác nỗi đau.',
  },
  {
    id: 'idea-05-04',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Gây quỹ tự lực của đoàn sinh cho chuyến công tác xã hội',
    description:
      'Kể lại việc các bạn nhỏ tự làm đồ thủ công, dọn vườn hoặc bán bánh gây quỹ thay vì chỉ xin tiền cha mẹ.',
    mainMessage:
      'Đồng tiền tự kiếm bằng lao động giúp đoàn sinh trân trọng giá trị của từng phần quà trao đi.',
    audience: 'Đoàn sinh, phụ huynh',
    genreIds: ['bc4-phong-su', 'bc5-ky'],
    angle:
      'Theo sát khâu tính toán chi phí, phân công bán hàng và kiểm quỹ minh bạch của các bạn.',
  },
  {
    id: 'idea-05-05',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Tủ sách chia sẻ do Kha đoàn và Thiếu đoàn tự quản lý',
    description:
      'Giới thiệu mô hình gom sách cũ, bọc bìa và luân chuyển sách đọc cho trẻ em khu vực còn thiếu tài liệu.',
    mainMessage:
      'Một góc đọc nhỏ được duy trì đều đặn mang lại giá trị lâu dài hơn một buổi tặng quà ồn ào.',
    audience: 'Đoàn sinh, phụ huynh và bạn đọc cộng đồng',
    genreIds: ['bc4-phong-su', 'tt2-keu-goi-quang-ba'],
    angle:
      'Phỏng vấn bạn phụ trách ghi sổ mượn trả và cách chọn lọc đầu sách phù hợp lứa tuổi.',
  },
  {
    id: 'idea-05-06',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Phối hợp tình nguyện viên chuyên môn trong hoạt động y tế, cộng đồng',
    description:
      'Nhấn mạnh vai trò hỗ trợ hậu cần và kết nối chuyên gia khi đơn vị tổ chức các buổi hướng dẫn kỹ năng công cộng.',
    mainMessage:
      'Đơn vị biết mời đúng người có chuyên môn sẽ đảm bảo hoạt động phụng sự vừa an toàn vừa thiết thực.',
    audience: 'Huynh trưởng, Tình nguyện viên',
    genreIds: ['tt1-thong-cao-bao-chi', 'tt3-chuc-mung-tri-an-tuong-niem'],
    angle:
      'Ghi nhận sự đóng góp thầm lặng của phụ huynh làm bác sĩ, kỹ sư đồng hành cùng đơn vị.',
  },
  {
    id: 'idea-05-07',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Lời cảm ơn gửi quý phụ huynh và mạnh thường quân sau chiến dịch',
    description:
      'Soạn bài tri ân trang trọng, chân thành, có chi tiết cụ thể về kết quả sử dụng đóng góp mà không phô trương.',
    mainMessage:
      'Sự minh bạch và lời cảm ơn đúng mực nuôi dưỡng niềm tin lâu dài nơi cộng đồng.',
    audience: 'Phụ huynh và nhà hảo tâm',
    genreIds: ['tt3-chuc-mung-tri-an-tuong-niem', 'hc2-thu'],
    angle:
      'Nêu rõ hoạt động đã hoàn thành, sự tham gia của đoàn sinh và cam kết báo cáo thu chi.',
  },
  {
    id: 'idea-05-08',
    groupId: 'g05-phung-su-cong-dong',
    title: 'Kế hoạch tổ chức ngày hội phụng sự gắn với mục tiêu giáo dục ngành',
    description:
      'Khung kế hoạch giúp từng ngành Ấu, Thiếu, Kha, Tráng có phần việc phục vụ phù hợp độ tuổi và an toàn.',
    mainMessage:
      'Mỗi lứa tuổi đều có cách đóng góp vừa sức khi được người lớn thiết kế nhiệm vụ phù hợp.',
    audience: 'Ban Huynh trưởng Liên đoàn',
    genreIds: ['hc3-ke-hoach'],
    angle:
      'Chia bảng phân công theo từng ngành kèm đánh giá rủi ro và người phụ trách cụ thể.',
  },

  // Nhóm 6: Thanh thiếu niên và xã hội đương đại (8 đề tài)
  {
    id: 'idea-06-01',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Cuối tuần không màn hình: tìm lại niềm vui vận động ngoài trời',
    description:
      'Đặt câu chuyện thói quen dùng điện thoại kéo dài bên cạnh không khí sôi nổi của một buổi sinh hoạt bãi cỏ.',
    mainMessage:
      'Trẻ em không thiếu hứng thú vận động nếu có môi trường trò chơi tập thể đủ lôi cuốn.',
    audience: 'Phụ huynh và cộng đồng',
    genreIds: ['tt2-keu-goi-quang-ba', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Mở bằng hình ảnh so sánh quen thuộc sáng Chủ nhật ở nhà và ở sân sinh hoạt.',
  },
  {
    id: 'idea-06-02',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Kỹ năng kiểm chứng tin tức và ứng xử văn minh trên mạng xã hội',
    description:
      'Chuyên đề giúp Kha sinh và Tráng sinh rèn thói quen đọc kỹ nguồn tin trước khi chia sẻ hoặc bình luận.',
    mainMessage:
      'Giữ lời nói chân thật và tử tế trên không gian mạng cũng là thực hành Luật Hướng đạo.',
    audience: 'Kha sinh, Tráng sinh và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'gd1-cau-chuyen-duoi-co'],
    angle:
      'Dùng ba câu hỏi kiểm tra nhanh nguồn, ngữ cảnh và tác động trước khi bấm chia sẻ.',
  },
  {
    id: 'idea-06-03',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Áp lực học tập và khoảng thở từ buổi sinh hoạt cuối tuần',
    description:
      'Lắng nghe đoàn sinh chia sẻ cách cân bằng lịch học ở trường với niềm vui gặp gỡ Đội, Đàn mỗi tuần.',
    mainMessage:
      'Sinh hoạt Hướng đạo không cạnh tranh điểm số mà giúp người trẻ nạp lại năng lượng cân bằng.',
    audience: 'Phụ huynh và học sinh THCS, THPT',
    genreIds: ['bc3-phong-van', 'bc5-ky'],
    angle:
      'Trò chuyện với một Kha sinh về cách sắp xếp thời gian biểu để không bỏ dở sinh hoạt.',
  },
  {
    id: 'idea-06-04',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Khi bạn trẻ nhút nhát học cách lên tiếng trong Hội đồng Đội',
    description:
      'Theo dõi hành trình một bạn nhỏ ít nói dần dạn dĩ góp ý cho thực đơn trại nhờ môi trường lắng nghe tôn trọng.',
    mainMessage:
      'Không gian an toàn ở Hàng đội giúp cả những bạn hướng nội tìm thấy tiếng nói của mình.',
    audience: 'Phụ huynh và Huynh trưởng',
    genreIds: ['bc5-ky', 'gd1-cau-chuyen-duoi-co'],
    angle:
      'Tránh gắn nhãn "nhút nhát" hay "thay đổi ngoạn mục", chỉ kể một hành động nhỏ đánh dấu sự tự tin.',
  },
  {
    id: 'idea-06-05',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Tự lập từ những việc vặt: rửa chén, giặt đồ và giữ gìn góc trại',
    description:
      'Ghi nhận sự thay đổi thói quen sinh hoạt của đoàn sinh khi tham gia các kỳ trại ngắn ngày xa gia đình.',
    mainMessage:
      'Kỹ năng tự phục vụ là nền tảng đầu tiên của bản lĩnh tự chủ nơi người trẻ.',
    audience: 'Phụ huynh và đoàn sinh ngành Ấu, Thiếu',
    genreIds: ['bc4-phong-su', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Lấy góc nhìn hài hước nhẹ nhàng về những lần đầu tự gọt khoai, rửa nồi của đoàn sinh.',
  },
  {
    id: 'idea-06-06',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Hòa nhập và tôn trọng sự khác biệt trong một tập thể trẻ',
    description:
      'Bàn về cách tổ chức trò chơi và phân công việc để mọi đoàn sinh với thể lực, tính cách khác nhau đều tham gia trọn vẹn.',
    mainMessage:
      'Tập thể mạnh không phải là tập thể đồng nhất, mà là nơi mọi thành viên được tôn trọng đúng khả năng.',
    audience: 'Huynh trưởng và đoàn sinh lớn',
    genreIds: ['gd3-bai-chuyen-de', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Nêu ví dụ điều chỉnh trò chơi vận động để không ai bị đứng ngoài cổ vũ suốt buổi.',
  },
  {
    id: 'idea-06-07',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Gắn kết liên thế hệ: câu chuyện từ các Tráng sinh sắp ra trường',
    description:
      'Chia sẻ của những bạn trẻ trưởng thành từ ngành Ấu, Thiếu khi đứng trước lựa chọn nghề nghiệp và phụng sự tiếp nối.',
    mainMessage:
      'Hành trang Hướng đạo đồng hành cùng người trẻ trong cách làm việc nhóm và ứng xử ngoài đời.',
    audience: 'Tráng sinh, cựu đoàn sinh và phụ huynh',
    genreIds: ['bc3-phong-van', 'bc5-ky'],
    angle:
      'Hỏi về một thói quen từ đời trại mà các bạn vẫn giữ khi bước vào đại học hoặc công việc.',
  },
  {
    id: 'idea-06-08',
    groupId: 'g06-thanh-thieu-nien',
    title: 'Thư ngỏ giới thiệu sinh hoạt Hướng đạo tới phụ huynh khu dân cư',
    description:
      'Bức thư ngắn gọn, thân tình mời phụ huynh đưa con đến tham quan một buổi sinh hoạt thực tế của đơn vị.',
    mainMessage:
      'Trải nghiệm trực tiếp một buổi sinh hoạt giúp phụ huynh hiểu rõ nhất giá trị Hướng đạo.',
    audience: 'Phụ huynh mới quan tâm',
    genreIds: ['hc2-thu', 'tt2-keu-goi-quang-ba'],
    angle:
      'Cung cấp rõ độ tuổi từng ngành, giờ sinh hoạt, địa điểm và đầu mối Huynh trưởng đón tiếp.',
  },

  // Nhóm 7: An toàn, sức khỏe, môi trường (8 đề tài)
  {
    id: 'idea-07-01',
    groupId: 'g07-an-toan-moi-truong',
    title: 'An toàn khỏi nguy hại (Safe from Harm) trong từng buổi sinh hoạt',
    description:
      'Giải thích các nguyên tắc cốt lõi bảo vệ thể chất, tinh thần và quyền riêng tư của trẻ em cho phụ huynh và Phụ tá.',
    mainMessage:
      'An toàn của người trẻ luôn là điều kiện tiên quyết trước mọi hoạt động hấp dẫn.',
    audience: 'Huynh trưởng, Phụ tá, Tình nguyện viên và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'hc1-thong-bao'],
    angle:
      'Trình bày rõ quy tắc hai người lớn, quản lý hình ảnh trẻ em và kênh phản hồi khi có lo ngại.',
  },
  {
    id: 'idea-07-02',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Nguyên tắc trại xanh: không xả rác và hạn chế nhựa dùng một lần',
    description:
      'Gợi ý cách đơn vị chuẩn bị bình nước cá nhân, hộp cơm và phân loại rác ngay từ khâu lên kế hoạch trại.',
    mainMessage:
      'Bảo vệ môi trường không nằm ở khẩu hiệu mà ở việc thay đổi thói quen chuẩn bị đồ trại.',
    audience: 'Đoàn sinh, Huynh trưởng và phụ huynh',
    genreIds: ['gd2-huong-dan-thuc-hanh', 'hc1-thong-bao'],
    angle:
      'So sánh lượng rác phát sinh trước và sau khi các Đội mang theo bộ đồ ăn tái sử dụng.',
  },
  {
    id: 'idea-07-03',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Phòng tránh say nắng và bổ sung nước đúng cách khi hoạt động ngoài trời',
    description:
      'Nhắc nhở các dấu hiệu sớm của mất nước, kiệt sức vì nóng và quy trình cho đoàn sinh nghỉ mát theo chặng.',
    mainMessage:
      'Chủ động theo dõi sức khỏe đoàn sinh giúp buổi sinh hoạt ngoài trời luôn an toàn và vui trọn vẹn.',
    audience: 'Huynh trưởng, Đội trưởng và phụ huynh',
    genreIds: ['gd2-huong-dan-thuc-hanh', 'hc1-thong-bao'],
    angle:
      'Nêu các bước nhận biết sớm và lưu ý đối chiếu tài liệu sơ cứu chuẩn cho bước xử trí.',
  },
  {
    id: 'idea-07-04',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Quy định chụp ảnh và đăng tải hình ảnh đoàn sinh lên mạng xã hội',
    description:
      'Hướng dẫn ban truyền thông đơn vị xin phiếu đồng ý của phụ huynh và kiểm tra thông tin nhạy cảm trước khi đăng.',
    mainMessage:
      'Mỗi bức ảnh đăng tải phải bảo vệ được quyền riêng tư và phẩm giá của trẻ em trong khung hình.',
    audience: 'Huynh trưởng, đội truyền thông đơn vị',
    genreIds: ['gd3-bai-chuyen-de', 'hc1-thong-bao'],
    angle:
      'Lập danh sách năm bước rà soát nhanh trước khi bấm đăng bất kỳ ảnh trại nào.',
  },
  {
    id: 'idea-07-05',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Quản lý dị ứng thức ăn và thông tin y tế trong hồ sơ trại',
    description:
      'Tầm quan trọng của phiếu thông tin sức khỏe riêng tư khi Ban hậu cần lên thực đơn cho nhiều ngày trại.',
    mainMessage:
      'Thông tin y tế của đoàn sinh cần được thu thập đầy đủ nhưng phải giữ bảo mật tuyệt đối.',
    audience: 'Huynh trưởng hậu cần và phụ huynh',
    genreIds: ['hc3-ke-hoach', 'hc2-thu'],
    angle:
      'Nhấn mạnh nguyên tắc tách riêng phiếu y tế khỏi nhóm chat công khai của phụ huynh.',
  },
  {
    id: 'idea-07-06',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Kỹ năng phòng cháy và dập tắt hoàn toàn bếp lửa trại trước khi ngủ',
    description:
      'Quy trình chuẩn bị nước, cát dự phòng, khoảng cách an toàn quanh bếp lửa và kiểm tra tàn tro trước lúc rút lều.',
    mainMessage:
      'Ngọn lửa trại chỉ thực sự kết thúc khi nền tro đã nguội hoàn toàn và được kiểm tra lại.',
    audience: 'Thiếu sinh, Kha sinh, Tráng sinh và Huynh trưởng',
    genreIds: ['gd2-huong-dan-thuc-hanh'],
    angle:
      'Trình bày từng bước thu dọn bếp củi và quy định phân công ca trực đêm.',
  },
  {
    id: 'idea-07-07',
    groupId: 'g07-an-toan-moi-truong',
    title: 'Trồng cây và chăm sóc mảng xanh gắn với cam kết dài hạn của đơn vị',
    description:
      'Bàn về cách gắn việc trồng cây với lịch phân công tưới nước, theo dõi sinh trưởng suốt nhiều tháng sau lễ phát động.',
    mainMessage:
      'Giá trị của hoạt động môi trường nằm ở sự chăm sóc bền bỉ sau ngày đầu tiên.',
    audience: 'Đoàn sinh và cộng đồng',
    genreIds: ['bc4-phong-su', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Đặt câu hỏi theo dõi tỷ lệ cây sống sau một mùa nắng thay vì chỉ đếm số cây trồng ngày đầu.',
  },
  {
    id: 'idea-07-08',
    groupId: 'g07-an-toan-moi-truong',
    title: 'An toàn di chuyển và quy tắc qua đường khi đi bộ theo đoàn',
    description:
      'Cách sắp xếp đội hình hàng dọc bên lề đường, bố trí Trưởng khóa đầu khóa đuôi và áo phản quang khi trời tối.',
    mainMessage:
      'Kỷ luật đội hình trên đường đi là lớp bảo vệ thiết thực nhất cho cả đoàn.',
    audience: 'Huynh trưởng và đoàn sinh',
    genreIds: ['gd2-huong-dan-thuc-hanh', 'hc1-thong-bao'],
    angle:
      'Hướng dẫn rõ vai trò người dẫn đường, người điều tiết qua ngã tư và người chốt cuối.',
  },

  // Nhóm 8: Huynh trưởng, lãnh đạo, huấn luyện (8 đề tài)
  {
    id: 'idea-08-01',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Chân dung một Huynh trưởng thầm lặng chuẩn bị giáo cụ mỗi sáng sớm',
    description:
      'Khắc họa công việc ít ai thấy của người điều hành đơn vị qua những hành động chuẩn bị chu đáo trước giờ tập hợp.',
    mainMessage:
      'Tấm gương tận tụy và đúng giờ của Huynh trưởng là bài học không lời sâu sắc nhất cho đoàn sinh.',
    audience: 'Huynh trưởng, Phụ tá và phụ huynh',
    genreIds: ['bc5-ky'],
    angle:
      'Tránh liệt kê thành tích hay lời khen chung chung, chỉ kể ba việc cụ thể vị Trưởng làm trước buổi sinh hoạt.',
  },
  {
    id: 'idea-08-02',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Hành trình dự Khóa Căn bản và Khóa Dự bị Huy hiệu Rừng',
    description:
      'Ghi lại trải nghiệm của một khóa sinh khi lần đầu tự mình sống lại vai trò đoàn sinh trong Đội huấn luyện.',
    mainMessage:
      'Huynh trưởng muốn hướng dẫn tốt cần giữ tinh thần học hỏi suốt đời của người khóa sinh.',
    audience: 'Huynh trưởng trẻ, Phụ tá và Tráng sinh',
    genreIds: ['bc5-ky', 'bc3-phong-van'],
    angle:
      'Kể cảm giác khi chính Huynh trưởng cũng phải tự nấu ăn, họp Đội và nhận góp ý từ Toán Huấn luyện.',
  },
  {
    id: 'idea-08-03',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Phân biệt vai trò Huynh trưởng, Phụ tá và Tình nguyện viên trong đơn vị',
    description:
      'Làm rõ phạm vi trách nhiệm theo mô hình Người Lớn Trong Hướng Đạo để tránh dồn hết mọi việc lên một người.',
    mainMessage:
      'Chia đúng vai giúp mỗi người lớn phát huy sở trường và giữ sức bền lâu dài cùng đơn vị.',
    audience: 'Ban điều hành Liên đoàn và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Vẽ ra sơ đồ phối hợp gọn gàng giữa người điều hành chương trình và người lo hậu cần, hành chánh.',
  },
  {
    id: 'idea-08-04',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Cách Huynh trưởng góp ý riêng để giữ thể diện cho Đội trưởng trẻ',
    description:
      'Chia sẻ nghệ thuật phản hồi mang tính xây dựng: khen việc cụ thể trước tập thể và góp ý lỗi điều hành ở góc riêng.',
    mainMessage:
      'Giữ sự tự trọng cho người lãnh đạo trẻ giúp các bạn dám nhận lỗi và sửa đổi bền vững.',
    audience: 'Huynh trưởng và Phụ tá',
    genreIds: ['gd3-bai-chuyen-de', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Phân tích hai cách xử lý khác nhau khi một Đội trưởng lúng túng làm chậm nhịp trò chơi.',
  },
  {
    id: 'idea-08-05',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Ngăn ngừa kiệt sức cho Huynh trưởng trẻ vừa đi làm vừa giữ đoàn',
    description:
      'Bàn về áp lực cân bằng công việc cá nhân và trách nhiệm sinh hoạt cuối tuần của đội ngũ điều hành trẻ.',
    mainMessage:
      'Chăm lo sự hỗ trợ cho Huynh trưởng là cách giữ cho ngọn lửa đơn vị không bị hụt hơi.',
    audience: 'Ban Huynh trưởng và phụ huynh',
    genreIds: ['bc6-binh-luan-nghi-luan', 'bc3-phong-van'],
    angle:
      'Đề xuất cơ chế luân phiên phụ trách chương trình và chia sẻ công việc hành chánh.',
  },
  {
    id: 'idea-08-06',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Kế hoạch bồi dưỡng chuyên môn nội bộ cho Phụ tá mới tham gia',
    description:
      'Xây dựng lộ trình làm quen phương pháp, kỹ năng và quy tắc an toàn cho người lớn mới bước vào đơn vị.',
    mainMessage:
      'Hướng dẫn bài bản ngay từ đầu giúp Phụ tá tự tin đồng hành cùng đoàn sinh đúng tinh thần Hướng đạo.',
    audience: 'Liên đoàn trưởng và Trưởng ngành',
    genreIds: ['hc3-ke-hoach', 'gd3-bai-chuyen-de'],
    angle:
      'Thiết kế bốn buổi kèm cặp thực tế gắn với các mảng sinh hoạt hàng tuần.',
  },
  {
    id: 'idea-08-07',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Lời chúc mừng và tri ân nhân dịp trao Bằng Huy hiệu Rừng',
    description:
      'Bài viết trang trọng ghi nhận chặng đường tu nghiệp của Huynh trưởng vừa hoàn tất quá trình thực tập sau khóa.',
    mainMessage:
      'Huy hiệu Rừng là dấu mốc ghi nhận cam kết phục vụ sâu sắc hơn chứ không phải đích dừng.',
    audience: 'Huynh trưởng và toàn đơn vị',
    genreIds: ['tt3-chuc-mung-tri-an-tuong-niem', 'bc1-tin'],
    angle:
      'Giữ giọng trang trọng G8 pha ấm áp G3, tránh thổi phồng thành tích cá nhân.',
  },
  {
    id: 'idea-08-08',
    groupId: 'g08-huynh-truong-huan-luyen',
    title: 'Diễn văn khai mạc khóa huấn luyện kỹ năng Đội trưởng',
    description:
      'Bài phát biểu ngắn súc tích truyền cảm hứng tự quản và tinh thần phục vụ tới các Đội trưởng, Toán trưởng tham dự.',
    mainMessage:
      'Người dẫn đầu tốt bắt đầu từ khả năng lắng nghe và làm gương trong việc nhỏ.',
    audience: 'Đội trưởng, Đội phó và ban tổ chức khóa',
    genreIds: ['tt4-dien-van-loi-dan'],
    angle:
      'Giới hạn khoảng ba phút đọc thành tiếng, mở bằng hình ảnh thực tế tại sân trại.',
  },

  // Nhóm 9: Tổ chức, quản trị, phát triển Hướng đạo (8 đề tài)
  {
    id: 'idea-09-01',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Minh bạch tài chính và công khai báo cáo thu chi sau mỗi kỳ trại',
    description:
      'Quy trình lập dự trù, lưu hóa đơn và gửi báo cáo tài chính rõ ràng cho phụ huynh và Hội đồng Liên đoàn.',
    mainMessage:
      'Sự minh bạch tiền bạc bảo vệ uy tín của Huynh trưởng và giữ lòng tin lâu dài từ gia đình.',
    audience: 'Ban Huynh trưởng và phụ huynh',
    genreIds: ['hc4-bao-cao', 'bc6-binh-luan-nghi-luan'],
    angle:
      'Nêu mẫu bảng đối chiếu dự trù – thực chi kèm giải trình các khoản chênh lệch nếu có.',
  },
  {
    id: 'idea-09-02',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Tổ chức cuộc họp Hội đồng Liên đoàn gọn nhẹ và có biên bản rõ ràng',
    description:
      'Hướng dẫn điều hành cuộc họp định kỳ tập trung vào quyết định, biểu quyết và bảng phân công có hạn chót.',
    mainMessage:
      'Cuộc họp hiệu quả kết thúc bằng danh sách việc – người phụ trách – thời hạn rõ ràng.',
    audience: 'Liên đoàn trưởng, thư ký và các Trưởng ngành',
    genreIds: ['hc5-bien-ban', 'gd3-bai-chuyen-de'],
    angle:
      'Đề xuất khung biên bản chuẩn dễ theo dõi lại ở kỳ họp kế tiếp.',
  },
  {
    id: 'idea-09-03',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Báo cáo tổng kết năm sinh hoạt đặt cạnh chỉ tiêu kế hoạch đầu năm',
    description:
      'Cách viết báo cáo nhìn thẳng vào cả mặt đạt được lẫn hạn chế chưa làm xong để rút kinh nghiệm cho năm mới.',
    mainMessage:
      'Báo cáo trung thực giúp đơn vị nhận ra nút thắt thật thay vì chỉ lặp lại lời khen.',
    audience: 'Hội đồng Liên đoàn và cấp Đạo, Châu',
    genreIds: ['hc4-bao-cao'],
    angle:
      'Đối chiếu từng chỉ tiêu hoạt động, số buổi sinh hoạt, chuyển ngành và bài học cải thiện.',
  },
  {
    id: 'idea-09-04',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Chiêu sinh đầu năm học: giới thiệu đơn vị bằng hoạt động thật',
    description:
      'Chiến dịch truyền thông gọn ghẽ mời phụ huynh và trẻ em tham gia buổi trải nghiệm thử trước khi ghi danh chính thức.',
    mainMessage:
      'Sự rõ ràng về độ tuổi, lịch sinh hoạt và triết lý giáo dục thu hút đúng gia đình đồng điệu.',
    audience: 'Phụ huynh khu vực lân cận',
    genreIds: ['tt2-keu-goi-quang-ba', 'tt1-thong-cao-bao-chi'],
    angle:
      'Đưa đầy đủ điều kiện tham gia, chi phí dự kiến và thông tin liên hệ một đầu mối.',
  },
  {
    id: 'idea-09-05',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Thông báo điều chỉnh lịch và địa điểm sinh hoạt định kỳ',
    description:
      'Văn bản thông báo ngắn gọn đảm bảo phụ huynh và đoàn sinh nắm chính xác thay đổi giờ giấc và người liên hệ.',
    mainMessage:
      'Thông báo hành chánh tốt cần đọc một lần là biết rõ việc gì, khi nào và ở đâu.',
    audience: 'Phụ huynh và đoàn sinh trong đơn vị',
    genreIds: ['hc1-thong-bao'],
    angle:
      'Trình bày trích yếu rõ ngay dòng đầu, chia mục thời gian – địa điểm – lưu ý.',
  },
  {
    id: 'idea-09-06',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Xây dựng đội ngũ truyền thông nội bộ biết kể chuyện bằng sự thật',
    description:
      'Chia sẻ cách phân công Kha sinh, Tráng sinh cùng Huynh trưởng ghi chép, chụp ảnh an toàn và viết bản tin đơn vị.',
    mainMessage:
      'Truyền thông đơn vị là ghi chép trung thực đời sống sinh hoạt chứ không phải đánh bóng hình ảnh.',
    audience: 'Huynh trưởng và nhóm truyền thông đơn vị',
    genreIds: ['gd3-bai-chuyen-de', 'hc3-ke-hoach'],
    angle:
      'Nêu quy trình ba bước: chọn chi tiết thật – kiểm duyệt an toàn – xin duyệt trước khi đăng.',
  },
  {
    id: 'idea-09-07',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Bảo quản kho lều bạt, dây thừng và tài sản dùng chung của Liên đoàn',
    description:
      'Kế hoạch kiểm kê, phơi khô lều sau mưa và phân công Đội luân phiên trực kho để giảm hư hỏng lãng phí.',
    mainMessage:
      'Giữ gìn dụng cụ chung là bài học thực tế về tinh thần trách nhiệm với tài sản tập thể.',
    audience: 'Ban Huynh trưởng và Đội trưởng các ngành',
    genreIds: ['hc1-thong-bao', 'gd2-huong-dan-thuc-hanh'],
    angle:
      'Lập danh sách kiểm tra trả đồ sau trại kèm quy trình báo hỏng ngay khi phát hiện.',
  },
  {
    id: 'idea-09-08',
    groupId: 'g09-to-chuc-quan-tri',
    title: 'Lời ngỏ đặc san kỷ niệm hành trình sinh hoạt của đơn vị',
    description:
      'Bài mở đầu súc tích cho tập san nội bộ, nối quá khứ dựng xây với hiện tại của các thế hệ đoàn sinh.',
    mainMessage:
      'Đặc san là nơi lưu giữ ký ức chung để lớp sau nhìn thấy chặng đường lớp trước đã đi.',
    audience: 'Thành viên, cựu thành viên và phụ huynh',
    genreIds: ['bc6-binh-luan-nghi-luan', 'tt3-chuc-mung-tri-an-tuong-niem'],
    angle:
      'Giữ độ dài vừa phải 300–500 chữ với giọng ấm áp, chừng mực.',
  },

  // Nhóm 10: Hướng đạo thế giới và giao lưu quốc tế (8 đề tài)
  {
    id: 'idea-10-01',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Họp bạn trên Internet (JOTA-JOTI): kết nối bạn bè năm châu ngay tại sân đơn vị',
    description:
      'Giới thiệu hoạt động giao lưu trực tuyến và vô tuyến toàn cầu giúp đoàn sinh thực hành ngoại ngữ và tìm hiểu văn hóa.',
    mainMessage:
      'Công nghệ trở nên có ích khi giúp người trẻ mở rộng tình bạn quốc tế trong môi trường an toàn.',
    audience: 'Đoàn sinh, Huynh trưởng và phụ huynh',
    genreIds: ['gd3-bai-chuyen-de', 'bc2-tuong-thuat-ghi-nhanh'],
    angle:
      'Ghi lại một cuộc trò chuyện qua kết nối trực tuyến kèm lưu ý an toàn không chia sẻ thông tin riêng tư.',
  },
  {
    id: 'idea-10-02',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Vị trí của Hướng đạo Việt Nam trong Phong trào Hướng đạo Thế giới (WOSM)',
    description:
      'Giải thích rành mạch mối quan hệ đồng hành giữa tổ chức Hướng đạo quốc gia và mạng lưới Hướng đạo toàn cầu.',
    mainMessage:
      'Hướng đạo Việt Nam vừa gắn kết với giá trị chung thế giới vừa giữ bản sắc văn hóa dân tộc.',
    audience: 'Huynh trưởng, Tráng sinh và phụ huynh quan tâm',
    genreIds: ['gd3-bai-chuyen-de'],
    angle:
      'Phân biệt rõ quy định hiện hành của HĐVN với tài liệu tham khảo chung của WOSM.',
  },
  {
    id: 'idea-10-03',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Chuẩn bị hành trang văn hóa Việt Nam khi tham dự Trại họp bạn quốc tế',
    description:
      'Chia sẻ kinh nghiệm chuẩn bị tiết mục dân gian, ẩm thực, quà lưu niệm nhỏ và thái độ giao lưu tự tin.',
    mainMessage:
      'Hiểu sâu văn hóa quê hương giúp đoàn sinh tự tin giới thiệu Việt Nam với bạn bè quốc tế.',
    audience: 'Đoàn sinh chuẩn bị giao lưu và phụ huynh',
    genreIds: ['bc3-phong-van', 'gd2-huong-dan-thuc-hanh'],
    angle:
      'Hỏi một bạn từng đi trại quốc tế về món đồ Việt Nam giản dị mà bạn bè nước ngoài thích nhất.',
  },
  {
    id: 'idea-10-04',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Sứ giả Hòa bình: cách các dự án địa phương nối vào sáng kiến toàn cầu',
    description:
      'Giới thiệu cách ghi nhận những việc làm phụng sự cộng đồng của đơn vị như một phần của sáng kiến hòa bình chung.',
    mainMessage:
      'Hòa bình bắt đầu từ việc biết đối thoại, lắng nghe và phục vụ ngay trong cộng đồng mình sống.',
    audience: 'Kha sinh, Tráng sinh và Huynh trưởng',
    genreIds: ['gd3-bai-chuyen-de', 'bc4-phong-su'],
    angle:
      'Nối một hoạt động giải quyết vấn đề địa phương với thông điệp tôn trọng và chung sống hòa bình.',
  },
  {
    id: 'idea-10-05',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Đón tiếp đoàn Hướng đạo bạn đến giao lưu cùng Liên đoàn',
    description:
      'Kế hoạch và bản tin tường thuật buổi sinh hoạt chung, trao đổi huy hiệu và trò chơi văn hóa giữa hai đơn vị.',
    mainMessage:
      'Sự hiếu khách mộc mạc và tinh thần đồng đội vượt qua rào cản khác biệt ngôn ngữ.',
    audience: 'Toàn Liên đoàn và cộng đồng',
    genreIds: ['bc2-tuong-thuat-ghi-nhanh', 'tt1-thong-cao-bao-chi'],
    angle:
      'Chú ý vào cách các Đội chủ nhà chuẩn bị góc trò chơi không cần nhiều lời nói vẫn chơi chung vui vẻ.',
  },
  {
    id: 'idea-10-06',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Trao đổi khăn quàng và huy hiệu: câu chuyện sau mỗi kỷ vật nhỏ',
    description:
      'Kể về ý nghĩa của nét văn hóa trao đổi huy hiệu đơn vị tại các kỳ trại họp bạn lớn.',
    mainMessage:
      'Mỗi chiếc huy hiệu trao đi lưu giữ kỷ niệm một tình bạn mới được kết nối qua Hướng đạo.',
    audience: 'Đoàn sinh các ngành',
    genreIds: ['bc5-ky', 'gd1-cau-chuyen-duoi-co'],
    angle:
      'Chọn một chiếc huy hiệu sờn màu để kể lại bối cảnh gặp gỡ người bạn đã tặng nó.',
  },
  {
    id: 'idea-10-07',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Dịch và sử dụng thuật ngữ WOSM sao cho đúng tinh thần tiếng Việt',
    description:
      'Giải thích nguyên tắc ưu tiên thuật ngữ chính thức của HĐVN và giữ nguyên tiếng Anh kèm chú thích khi chưa có từ chuẩn.',
    mainMessage:
      'Không tự đặt bản dịch tùy tiện giúp các đơn vị trong nước hiểu thống nhất cùng một khái niệm.',
    audience: 'Huynh trưởng biên soạn tài liệu',
    genreIds: ['bc6-binh-luan-nghi-luan', 'gd3-bai-chuyen-de'],
    angle:
      'Nêu ví dụ cụ thể về các khái niệm Chương trình Trẻ, An toàn khỏi nguy hại và Cách dùng chuẩn.',
  },
  {
    id: 'idea-10-08',
    groupId: 'g10-huong-dao-the-gioi',
    title: 'Thông cáo báo chí giới thiệu đoàn đại biểu tham gia sự kiện quốc tế',
    description:
      'Cung cấp thông tin chính thức về mục tiêu học hỏi, thành phần tham gia và hoạt động chia sẻ sau khi trở về.',
    mainMessage:
      'Chuyến giao lưu quốc tế mang lại kinh nghiệm thực tế để đóng góp ngược lại cho đơn vị tại nhà.',
    audience: 'Báo chí, đối tác và cộng đồng Hướng đạo',
    genreIds: ['tt1-thong-cao-bao-chi'],
    angle:
      'Đặt đầy đủ dòng tiêu đề Thông cáo báo chí, thông tin nền chính xác và đầu mối liên hệ.',
  },
];

