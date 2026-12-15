/* =====================================================================
 * COWAY CONTENT HUB — js/image-prompt.js
 * Bộ máy ghép ngữ cảnh thông minh (Smart Contextual Prompt Composer)
 *  - Tự đọc bài content đang mở: bối cảnh cốt lõi, vật thể chính, điều cấm kỵ
 *    (từ "Cách chụp ảnh thực tế" theo đúng Bản A/B/C đang chọn,
 *     hoặc từ trường "Prompt Ảnh gốc" nếu Admin nhập sẵn)
 *  - Tự chọn sẵn Định hướng / Đối tượng / Phong cách theo Chặng & nội dung
 *  - Ghép câu lệnh Tiếng Việt (Gemini/ChatGPT) hoặc Tiếng Anh (Midjourney/Imagen)
 *  - (Tùy chọn) Gọi Gemini API để "biến tấu" câu lệnh khi có API Key
 * ===================================================================== */
(function (root) {
  'use strict';

  var C = root.Common;
  var norm = C.norm;

  var IP = {};

  /* ---------------------------------------------------------------
   * 1. BỘ LỰA CHỌN
   * ------------------------------------------------------------- */
  IP.STYLES = [
    {
      key: 'phone', label: 'Chụp ĐT đời thường chân thực', hint: 'Khuyên dùng',
      vi: 'ảnh chụp bằng camera điện thoại, góc chụp tự nhiên như vừa chụp vội trong sinh hoạt hằng ngày, ánh sáng thật, màu sắc trung thực, có chút hạt nhiễu nhẹ, không bóng bẩy giả tạo như ảnh quảng cáo trên mạng',
      en: 'candid smartphone photo, natural handheld angle as if snapped quickly during everyday life, real ambient light, true-to-life colors, subtle grain, not glossy, not an advertisement'
    },
    {
      key: 'korean', label: 'Tối giản sáng sạch chuẩn Hàn', hint: '',
      vi: 'phong cách tối giản sáng sạch chuẩn Hàn Quốc, tông trắng – xanh dịu trong trẻo, bố cục gọn gàng thoáng đãng, ánh sáng ban mai mềm mại',
      en: 'clean bright Korean minimalist style, soft white and pale blue palette, tidy airy composition, soft morning light'
    },
    {
      key: 'warm', label: 'Ấm cúng cảm xúc gia đình', hint: '',
      vi: 'tông màu ấm áp gần gũi, ánh đèn vàng dịu, giàu chiều sâu tình cảm gia đình, khoảnh khắc chân thật không dàn dựng',
      en: 'warm cozy family atmosphere, soft golden lamp light, emotional depth, genuine unposed moment'
    },
    {
      key: 'b2b', label: 'Chuyên nghiệp B2B (Văn phòng / Trường học)', hint: '',
      vi: 'không gian công sở / phòng họp / lớp học sáng sủa, hiện đại, gọn gàng và chuyên nghiệp, ánh sáng trắng tự nhiên',
      en: 'bright modern office, meeting room or classroom, clean and professional look, natural daylight'
    },
    {
      key: 'macro', label: 'Góc cận cảnh trực quan', hint: '',
      vi: 'góc cận cảnh đặc tả chi tiết trực quan (tia nắng xiên thấy rõ bụi mịn lơ lửng, đáy ấm bám cặn trắng, làn nước tinh khiết…), độ sâu trường ảnh nông, chi tiết sắc nét',
      en: 'close-up detail shot (fine dust floating in a slanted sunbeam, white limescale at the bottom of a kettle, crystal clear water…), shallow depth of field, crisp detail'
    }
  ];

  IP.DIRECTIONS = [
    { key: 'zero', label: 'Phá băng - 0% Sản phẩm & Không Logo' },
    { key: 'life', label: 'Không gian sống khỏe & Nhẹ nhõm' },
    { key: 'device', label: 'Có thiết bị tinh tế trong không gian' }
  ];

  IP.AUDIENCES = [
    {
      key: 'mom', label: 'Mẹ bỉm & Gia đình con nhỏ',
      vi: 'gia đình trẻ Việt Nam có con nhỏ, đồ dùng em bé đời thường (bình sữa, khăn sữa, đồ chơi) xuất hiện tự nhiên',
      en: 'young Vietnamese family with a small child, everyday baby items (feeding bottle, burp cloth, toys) appear naturally'
    },
    {
      key: 'elder', label: 'Ông bà lớn tuổi & Gia đình 3 thế hệ',
      vi: 'gia đình Việt Nam ba thế hệ, ông bà lớn tuổi hiền hậu, không gian nhà ấm cúng có bàn trà, ấm chén quen thuộc',
      en: 'three-generation Vietnamese family, gentle elderly grandparents, cozy home with a familiar tea table and tea set'
    },
    {
      key: 'office', label: 'Dân văn phòng & Căn hộ trẻ',
      vi: 'người trẻ đi làm văn phòng sống trong căn hộ chung cư hiện đại ở thành phố lớn Việt Nam',
      en: 'young Vietnamese office worker living in a modern city apartment'
    },
    {
      key: 'b2b', label: 'Chủ doanh nghiệp / Văn phòng B2B',
      vi: 'văn phòng công ty, phòng khám, spa hoặc phòng gym tại Việt Nam, nhân sự trẻ trung lịch sự',
      en: 'Vietnamese company office, clinic, spa or gym, polite young staff'
    },
    {
      key: 'school', label: 'Phụ huynh & Trường học',
      vi: 'phụ huynh và trường học / lớp học / góc học tập của con tại Việt Nam, không gian sáng sủa an toàn',
      en: 'Vietnamese parents and a school, classroom or child study corner, bright and safe space'
    }
  ];

  IP.RATIOS = [
    { key: '4:5', label: '4:5 Dọc', hint: 'To đẹp nhất trên Facebook/Zalo', vi: 'khung dọc 4:5', en: 'vertical 4:5' },
    { key: '1:1', label: '1:1 Vuông', hint: '', vi: 'khung vuông 1:1', en: 'square 1:1' },
    { key: '9:16', label: '9:16 Story/TikTok', hint: '', vi: 'khung dọc 9:16 cho Story/TikTok', en: 'tall vertical 9:16 for stories' },
    { key: '16:9', label: '16:9 Ngang', hint: '', vi: 'khung ngang 16:9', en: 'horizontal 16:9' }
  ];

  IP.LANGS = [
    { key: 'vi', label: 'Tiếng Việt chi tiết', hint: 'Gemini / ChatGPT' },
    { key: 'en', label: 'Tiếng Anh nhiếp ảnh', hint: 'Midjourney / Imagen' }
  ];

  /* ---------------------------------------------------------------
   * 2. TỪ ĐIỂN NHẬN DIỆN BỐI CẢNH (Việt -> Anh) cho câu lệnh tiếng Anh
   * ------------------------------------------------------------- */
  var PLACE_DICT = [
    [/phong ngu|giuong ngu/, 'bedroom'],
    [/phong khach/, 'living room'],
    [/goc bep|ban bep|can bep|ke bep|trong bep|nha bep|\bbep\b/, 'home kitchen'],
    [/ban an/, 'dining table'],
    [/ban cong/, 'balcony'],
    [/phong hop|van phong|cong ty/, 'office'],
    [/lop hoc|giang duong|truong hoc|thu vien|mam non/, 'classroom'],
    [/phong gym|\bgym\b/, 'gym'],
    [/\bspa\b/, 'spa lounge'],
    [/phong kham/, 'clinic waiting area'],
    [/goc lam viec|ban lam viec|phong lam viec/, 'home workspace desk'],
    [/ban hoc|goc hoc/, 'child study desk'],
    [/phong tra|ban tra/, 'tea table'],
    [/bon rua|voi nuoc/, 'kitchen sink and faucet'],
    [/can ho|chung cu/, 'city apartment']
  ];

  var OBJECT_DICT = [
    [/binh sua/, 'a baby feeding bottle'],
    [/phich/, 'a traditional vacuum flask'],
    [/bat nuoc/, 'a bowl of water for cooling'],
    [/am sieu toc|am dun|cai am|chiec am/, 'an electric kettle'],
    [/can trang|lop can|cau can|cặn/, 'white limescale deposits'],
    [/coc su/, 'a ceramic mug'],
    [/lat chanh|chanh/, 'a lemon slice'],
    [/mat ong/, 'a honey jar'],
    [/binh thuy tinh/, 'a glass water jug'],
    [/ly nuoc|coc nuoc/, 'a glass of water'],
    [/am tra|chen tra|tra man|ly tra/, 'a teapot and small tea cups'],
    [/binh 20|binh up|20l|20 lit|cay nong lanh/, 'a 20-liter water jug on a dispenser'],
    [/chai nhua/, 'plastic water bottles'],
    [/tu lanh/, 'a refrigerator'],
    [/vien da|khay da/, 'ice cubes'],
    [/ca phe/, 'a cup of coffee'],
    [/tra sua/, 'a bubble tea cup'],
    [/chan|ga goi|ga giuong|nem|goi/, 'a bed with rumpled blanket and pillows'],
    [/rem/, 'curtains'],
    [/nang xien|tia nang|vet nang|khe nang|nang chieu/, 'a slanted sunbeam'],
    [/bui min|hat bui|bui vai|bui/, 'fine dust particles floating in the light'],
    [/khau trang/, 'a face mask'],
    [/dieu hoa/, 'an air conditioner'],
    [/thu cung|boss|cho meo|\bmeo\b|\bcho\b|long thu/, 'a pet cat or dog with loose pet hair'],
    [/phoi do|quan ao/, 'laundry drying indoors'],
    [/suong mu/, 'a hazy smoggy city view through the window'],
    [/xe may|cuoc xe/, 'a motorbike commute'],
    [/ke tivi|mat kinh|mat ban/, 'a dark tabletop surface'],
    [/quet|vet tay/, 'a fingertip wiping a line through dust'],
    [/robot hut bui/, 'a robot vacuum'],
    [/cay lau nha|choi lau/, 'a floor mop'],
    [/thuc an|mon an|bua com/, 'home-cooked Vietnamese food'],
    [/go moi|noi that moi|nha moi/, 'new wooden furniture'],
    [/khoi thuoc/, 'cigarette smoke drifting in'],
    [/via he|duong ong|dao duong/, 'street water-pipe repair works'],
    [/be nuoc|bon nuoc/, 'a water storage tank'],
    [/khan giay|sut sit|ho khan/, 'a box of tissues'],
    [/laptop|may tinh/, 'a laptop'],
    [/den ngu|den vang|den bep/, 'a warm yellow lamp'],
    [/ong ba|bo me gia|cac cu|nguoi gia/, 'elderly Vietnamese grandparents'],
    [/hoc sinh/, 'students\' desks'],
    [/may loc khong khi/, 'a white tower air purifier'],
    [/may loc nuoc/, 'a compact white water purifier']
  ];

  /* ---------------------------------------------------------------
   * 3. NHẬN DIỆN BÀI VIẾT
   * ------------------------------------------------------------- */
  function variantKey(label) {
    var n = norm(label);
    var m = n.match(/ban\s+([a-z0-9]{1,2})\b/);
    if (m) return m[1];
    m = n.match(/phien\s*ban\s*(\d+)/);
    return m ? m[1] : '';
  }

  function isNegativeItem(item) {
    var n = norm((item.label || '') + ' ' + (item.text || '').slice(0, 30));
    return /luu y|tranh|nguyen tac|tuyet doi khong|khong nen|chong bop/.test(n);
  }

  function splitSentences(s) {
    return (String(s || '').match(/[^.!?]+[.!?]*/g) || []).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /** Làm sạch câu hướng dẫn chụp thành mô tả bối cảnh */
  function cleanScene(text) {
    var out = splitSentences(text).filter(function (s) {
      return !/nguoi quen|tuong tac|cang tin|quay clip|clip ngan|khong can sap xep|tranh |khong lay anh/.test(norm(s));
    }).join(' ');
    out = out
      .replace(/\((với|cho)\s+B[aả]n[^)]*\)/gi, '')
      .replace(/,?\s*chụp vội bằng điện thoại( cảnh)?/gi, ', cảnh')
      .replace(/\bbằng (camera )?điện thoại\b/gi, '')
      .replace(/^(Đưa điện thoại |Dùng điện thoại |Cầm điện thoại )?(chụp|bấm chụp|quay)\s+/i, '')
      // Thay tên dòng máy bằng mô tả chung để AI không cố vẽ logo / chữ
      .replace(/(chiếc\s+|máy\s+)*(Coway\s+)?Neo\s*Plus(\s*\(?CHP-264L\)?)?/gi, 'chiếc máy lọc nước để bàn nhỏ gọn')
      .replace(/(chiếc\s+|máy\s+)*(Coway\s+)?Storm(\s*\(?AP-1516D\)?)?/gi, 'chiếc máy lọc không khí dạng tháp')
      .replace(/(chiếc\s+|máy\s+)*(Coway\s+)?(AP-1018F|Classic)/gi, 'chiếc máy lọc không khí nhỏ gọn')
      .replace(/\s+(của|hãng)\s+Coway\b/gi, '')
      .replace(/\bCoway\s+/gi, '')
      .replace(/\bCoway\b/gi, '')
      .replace(/\s+,/g, ',')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (out) out = out.charAt(0).toUpperCase() + out.slice(1);
    return out;
  }

  /** Lấy các lựa chọn dạng (1) … (2) … (3) … trong 1 dòng gợi ý */
  function splitOptions(text) {
    var parts = String(text || '').split(/\(\d\)\s*/).map(function (x) { return x.replace(/[;,.\s]+$/, '').trim(); }).filter(Boolean);
    return parts.length >= 2 ? parts : null;
  }

  /**
   * Bối cảnh cốt lõi cho bài & phiên bản đang chọn
   * Trả về { vi, source, label }
   */
  IP.sceneFor = function (article, vIndex) {
    if (!article) return { vi: '', source: 'none', label: '' };
    if (article.imagePrompt) return { vi: article.imagePrompt, source: 'admin', label: 'Prompt Ảnh gốc do Admin nhập' };
    var variants = article.variants || [];
    var v = variants[vIndex] || variants[0] || {};
    var key = variantKey(v.label);
    var guide = (article.photoGuide || []).filter(function (g) { return g && g.text; });
    var usable = guide.filter(function (g) { return !isNegativeItem(g) && !(!g.label && /:\s*$/.test(g.text)); });

    var pick = null, how = '';
    if (key) {
      var re = new RegExp('\\bban\\s*' + key + '\\b|phien ban\\s*' + key + '\\b');
      pick = usable.filter(function (g) { return re.test(norm(g.label + ' ' + g.text.slice(0, 40))); })[0];
      if (pick) how = 'Theo hướng dẫn chụp của ' + v.label;
    }
    if (!pick) {
      var opt = usable.filter(function (g) { return splitOptions(g.text); })[0];
      if (opt) {
        var opts = splitOptions(opt.text);
        var chosen = opts[(vIndex || 0) % opts.length];
        return { vi: cleanScene(chosen), source: 'guide', label: 'Theo "' + (opt.label || 'Chủ thể gợi ý') + '" (lựa chọn ' + (((vIndex || 0) % opts.length) + 1) + ')' };
      }
    }
    if (!pick) {
      pick = usable.filter(function (g) { return /goc chup|chu the|bo cuc|canh/.test(norm(g.label)); })[0] || usable[0];
      if (pick) how = 'Theo "' + (pick.label || 'Cách chụp ảnh thực tế') + '"';
    }
    if (pick) {
      var cleaned = cleanScene(pick.text);
      if (cleaned) return { vi: cleaned, source: 'guide', label: how };
    }
    return {
      vi: 'Khoảnh khắc sinh hoạt đời thường trong một gia đình Việt Nam, minh họa đúng tinh thần câu chuyện: "' + article.title + '"',
      source: 'title',
      label: 'Tự suy ra từ tên ý tưởng'
    };
  };

  /** Bài nói về nước hay không khí (để mô tả thiết bị đúng loại) */
  IP.productKind = function (article, vIndex) {
    var v = (article.variants || [])[vIndex] || {};
    var t = norm([article.title, article.productMentionRate, article.psychologicalLever, article.meta, v.text].join(' '));
    var air = (t.match(/khong khi|bui|loc khi|ap-1|storm|hat xi|khoi|mui|ho khan|phong ngu|haze/g) || []).length;
    var water = (t.match(/nuoc|chp-|neo plus|am dun|am sieu toc|binh sua|coc|phich|nong lanh/g) || []).length;
    if (/combo/.test(t) && air && water) return 'both';
    if (air > water * 1.3) return 'air';
    if (water > air * 1.3) return 'water';
    return air >= water ? 'air' : 'water';
  };

  var DEVICE = {
    water: {
      vi: 'một chiếc máy lọc nước nóng lạnh để bàn nhỏ gọn (bề ngang khoảng 26 cm), màu trắng, thiết kế tối giản sang trọng kiểu Hàn Quốc',
      en: 'a compact white countertop hot-and-cold water purifier (about 26 cm wide) with an elegant minimalist Korean design'
    },
    air: {
      vi: 'một chiếc máy lọc không khí dạng tháp đứng màu trắng, thiết kế tối giản sang trọng kiểu Hàn Quốc, đèn báo chất lượng không khí dịu nhẹ',
      en: 'a white tower-shaped air purifier with an elegant minimalist Korean design and a soft air-quality indicator light'
    },
    both: {
      vi: 'một chiếc máy lọc nước để bàn nhỏ gọn màu trắng trong góc bếp và một máy lọc không khí dạng tháp màu trắng, cả hai thiết kế tối giản kiểu Hàn Quốc',
      en: 'a compact white countertop water purifier in the kitchen and a white tower air purifier, both with minimalist Korean design'
    }
  };

  /** Mặc định thông minh theo Chặng / Tỷ lệ nhắc sản phẩm / đối tượng của bản đang chọn */
  IP.defaultsFor = function (article, vIndex) {
    var v = (article.variants || [])[vIndex] || {};
    var rateN = norm(article.productMentionRate);
    var direction = 'life';
    if (C.isZeroBrand(article)) direction = 'zero';
    else if (/neo|storm|chp|ap-|classic|core|giant|ais|may loc|loc khi|loc nuoc|combo|coway/.test(rateN)) direction = 'device';

    var aText = norm(v.audience || '');
    var tText = norm(article.title + ' ' + (article.psychologicalLever || ''));
    var gText = norm(article.group);
    function detect(t) {
      if (/truong|hoc sinh|phu huynh|mam non|lop hoc/.test(t)) return 'school';
      if (/van phong cong ty|doanh nghiep|cong ty|b2b|spa|gym|phong kham|hanh chinh|chu tiem|co so/.test(t)) return 'b2b';
      if (/ong ba|bo me gia|the he|bao hieu|nguoi gia|cac cu|lon tuoi|bo me hai ben/.test(t)) return 'elder';
      if (/con nho|me bim|bim sua|em be|pha sua|me bau|thai ky|nuoi con|\bbe\b/.test(t)) return 'mom';
      if (/van phong|doc than|can ho|vo chong tre|nguoi tre|di lam/.test(t)) return 'office';
      return '';
    }
    var audience = detect(aText) || detect(tText) || detect(gText) || 'office';
    var style = audience === 'b2b' || audience === 'school' && /truong|lop hoc|giang duong/.test(tText) ? 'b2b' : 'phone';
    return { style: style, direction: direction, audience: audience, ratio: '4:5', lang: 'vi' };
  };

  function lightingFor(text, lang) {
    var n = norm(text);
    if (/nua dem|ban dem|\bdem\b|2 gio sang|3 gio sang|den vang|buoi toi|\btoi\b/.test(n)) {
      return lang === 'en' ? 'late-night warm dim indoor light' : 'ánh sáng trong nhà ban đêm, đèn vàng dịu';
    }
    if (/nang chieu|chieu|nang xien|khe nang/.test(n)) {
      return lang === 'en' ? 'late-afternoon sunlight slanting through the window' : 'nắng chiều xiên qua cửa sổ';
    }
    if (/sang som|buoi sang|ban mai|\bsang\b/.test(n)) {
      return lang === 'en' ? 'soft early-morning natural light from a window' : 'ánh sáng tự nhiên buổi sáng sớm hắt từ cửa sổ';
    }
    return lang === 'en' ? 'soft natural daylight' : 'ánh sáng tự nhiên dịu nhẹ';
  }

  function englishSubjects(sceneVi, article) {
    var n = norm(sceneVi + ' ' + article.title);
    var places = [], objects = [];
    PLACE_DICT.forEach(function (p) { if (p[0].test(n) && places.indexOf(p[1]) < 0) places.push(p[1]); });
    OBJECT_DICT.forEach(function (o) { if (o[0].test(n) && objects.indexOf(o[1]) < 0) objects.push(o[1]); });
    return { places: places.slice(0, 2), objects: objects.slice(0, 7) };
  }

  function find(list, key) {
    return list.filter(function (x) { return x.key === key; })[0] || list[0];
  }

  /* ---------------------------------------------------------------
   * 4. GHÉP CÂU LỆNH
   * ------------------------------------------------------------- */
  /**
   * compose(article, vIndex, opts, sceneVi)
   * opts: { style, direction, audience, ratio, lang }
   */
  IP.compose = function (article, vIndex, opts, sceneVi) {
    if (!article) return '';
    opts = opts || IP.defaultsFor(article, vIndex);
    var scene = sceneVi != null ? sceneVi : IP.sceneFor(article, vIndex).vi;
    var style = find(IP.STYLES, opts.style);
    var aud = find(IP.AUDIENCES, opts.audience);
    var ratio = find(IP.RATIOS, opts.ratio);
    var kind = IP.productKind(article, vIndex);
    var lightBase = scene + ' ' + (article.bestPostingTime || '') + ' ' + article.title;
    var kidsRule = opts.audience === 'mom' || opts.audience === 'school';

    if (opts.lang === 'en') {
      var subj = englishSubjects(scene, article);
      var dirEn = {
        zero: 'Depict only the genuine everyday situation. Absolutely no water purifier, no air purifier, no branded appliance and no logos anywhere in the frame.',
        life: 'Focus on a feeling of relief and calm: fresh air, good sleep, a tidy airy home. Do not feature any product.',
        device: 'Include ' + DEVICE[kind].en + ' placed naturally in the space as a subtle part of the scene, not dominating the frame, no logo on it.'
      }[opts.direction];
      var parts = [];
      parts.push('Realistic lifestyle photograph set in a Vietnamese home' + (subj.places.length ? ' — ' + subj.places.join(', ') : '') + '.');
      if (subj.objects.length) parts.push('Key elements: ' + subj.objects.join(', ') + '.');
      parts.push('Mood: an authentic everyday moment that matches a social media story about daily household worries in Vietnam.');
      parts.push('People (if any): ' + aud.en + '; natural expressions, not posed' + (kidsRule ? '; children shown only from behind or hands, face not clearly visible' : '') + '.');
      parts.push('Style: ' + style.en + '.');
      parts.push(dirEn);
      parts.push('Lighting: ' + lightingFor(lightBase, 'en') + '. Framing: ' + ratio.en + ' aspect ratio.');
      parts.push('Strict rules: no text, no letters, no captions, no logos, no watermarks anywhere in the image.');
      return parts.join(' ') + '\n--ar ' + ratio.key + ' --style raw --no text, logo, watermark, letters';
    }

    var dirVi = {
      zero: 'Phá băng – chỉ khắc họa đúng tình huống sinh hoạt thật trong bài. TUYỆT ĐỐI KHÔNG xuất hiện máy lọc nước, máy lọc không khí, thiết bị điện tử có thương hiệu hay bất kỳ logo nào trong khung hình.',
      life: 'Tập trung vào cảm giác thư thái, nhẹ nhõm, dễ thở, ngủ ngon, góc nhà thoáng đãng sạch sẽ; không làm nổi bật bất kỳ sản phẩm nào.',
      device: 'Đặt hài hòa ' + DEVICE[kind].vi + ' trong không gian, thiết bị chỉ là một phần tự nhiên của khung cảnh, không chiếm trọn khung hình, không có logo hay chữ trên máy.'
    }[opts.direction];

    var rules = ['Không chèn bất kỳ chữ viết, văn bản, logo hay watermark nào lên ảnh'];
    if (opts.direction === 'zero') rules.push('không có máy lọc nước / máy lọc không khí hay thương hiệu nào');
    if (kidsRule) rules.push('nếu có trẻ em thì chỉ thấy dáng lưng hoặc bàn tay, không lộ rõ khuôn mặt');
    rules.push('không làm ảnh trông như ảnh quảng cáo hay ảnh stock');

    return [
      'Hãy đóng vai nhiếp ảnh gia đời sống và tạo giúp tôi 1 bức ảnh chân thực theo mô tả sau:',
      '',
      '• Bối cảnh bài viết: ' + scene.replace(/\s*\.?\s*$/, '') + '.',
      '• Tinh thần câu chuyện: "' + article.title + '".',
      '• Phong cách: ' + style.vi + '.',
      '• Định hướng hình ảnh: ' + dirVi,
      '• Đặc điểm đối tượng Việt Nam: ' + aud.vi + '; nội thất, đồ dùng mang đặc trưng nhà ở Việt Nam hiện nay; nếu có người xuất hiện thì là người Việt Nam, biểu cảm tự nhiên, không tạo dáng.',
      '• Ánh sáng & khung hình: ' + lightingFor(lightBase, 'vi') + '; ' + ratio.vi + '.',
      '• Quy tắc bắt buộc: ' + rules.join('; ') + '.'
    ].join('\n');
  };

  /* ---------------------------------------------------------------
   * 5. MỞ CÔNG CỤ AI VẼ ẢNH
   * ------------------------------------------------------------- */
  IP.openTarget = function (target, prompt) {
    var url = target === 'chatgpt'
      ? 'https://chatgpt.com/?q=' + encodeURIComponent(prompt)
      : 'https://gemini.google.com/app';
    var w = null;
    try { w = root.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
    if (!w) root.location.href = url;
  };

  /* ---------------------------------------------------------------
   * 6. (TÙY CHỌN) AI BIẾN TẤU CÂU LỆNH QUA GEMINI API
   * ------------------------------------------------------------- */
  IP.remix = function (prompt, apiKey, model) {
    model = (model || 'gemini-2.5-flash').trim();
    var instruction =
      'Bạn là chuyên gia viết câu lệnh (prompt) tạo ảnh AI cho mạng xã hội Việt Nam. ' +
      'Hãy viết lại câu lệnh dưới đây theo một góc máy / khoảnh khắc sáng tạo MỚI nhưng giữ nguyên: bối cảnh cốt lõi, tinh thần câu chuyện, ' +
      'đối tượng người Việt, phong cách, tỷ lệ khung hình và TOÀN BỘ quy tắc bắt buộc (không chữ, không logo, không watermark' +
      (/TUYỆT ĐỐI KHÔNG xuất hiện máy lọc|no water purifier/i.test(prompt) ? ', không xuất hiện máy lọc hay thương hiệu' : '') +
      '). Giữ cùng ngôn ngữ với câu lệnh gốc. Chỉ trả về đúng câu lệnh mới, không giải thích.\n\nCÂU LỆNH GỐC:\n' + prompt;
    return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: instruction }] }], generationConfig: { temperature: 1 } })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error((j && j.error && j.error.message) || ('Lỗi ' + r.status));
        var text = j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts &&
          j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('').trim();
        if (!text) throw new Error('Gemini không trả về nội dung');
        return text.replace(/^```[a-z]*\n?|```$/g, '').trim();
      });
    });
  };

  root.ImagePrompt = IP;
})(window);
