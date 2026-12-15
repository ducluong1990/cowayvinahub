/* =====================================================================
 * COWAY CONTENT HUB — js/common.js
 * Tiện ích cốt lõi dùng chung cho toàn bộ website:
 *  - Chuẩn hóa / bỏ dấu tiếng Việt để tìm kiếm
 *  - Lưu trữ an toàn (localStorage có try/catch)
 *  - Hồ sơ HP (SĐT/Zalo, chữ ký, xưng hô, lời giới thiệu)
 *  - Trạng thái "Đã đăng" của từng bài
 *  - Phân tầng Nhóm / Chặng động (Dynamic Taxonomy Engine)
 *  - Bộ icon theo nhóm + chèn icon tại con trỏ
 *  - Copy an toàn cho mọi trình duyệt (kể cả Zalo / Messenger WebView)
 *  - Toast thông báo, escape HTML, tải thư viện CDN khi cần
 * ===================================================================== */
(function (root) {
  'use strict';

  var C = {};

  /* ---------------------------------------------------------------
   * 1. CHUỖI & TIẾNG VIỆT
   * ------------------------------------------------------------- */

  /** Bỏ dấu tiếng Việt, chuyển chữ thường, gộp khoảng trắng */
  C.norm = function (s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  };

  /** Escape HTML để chèn chuỗi an toàn vào giao diện */
  C.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  /** Escape rồi đổi xuống dòng thành <br> */
  C.escBr = function (s) {
    return C.esc(s).replace(/\n/g, '<br>');
  };

  /** Rút gọn chuỗi theo số ký tự */
  C.clip = function (s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
  };

  /** Tạo id ngắn ngẫu nhiên */
  C.uid = function () {
    return Math.random().toString(36).slice(2, 9);
  };

  /* ---------------------------------------------------------------
   * 2. LƯU TRỮ AN TOÀN
   * ------------------------------------------------------------- */
  C.store = {
    get: function (key, fallback) {
      try {
        var raw = root.localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        root.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove: function (key) {
      try {
        root.localStorage.removeItem(key);
      } catch (e) { /* bỏ qua */ }
    }
  };

  C.KEYS = {
    profile: 'coway_hp_profile_v1',
    posted: 'coway_posted_v1',
    view: 'coway_view_mode_v1',
    filters: 'coway_filters_v1',
    draft: 'coway_admin_draft_v1',
    adminCred: 'coway_admin_cred_v1',
    github: 'coway_github_v1',
    promptPrefs: 'coway_prompt_prefs_v1'
  };

  /* ---------------------------------------------------------------
   * 3. HỒ SƠ HP
   * ------------------------------------------------------------- */
  var PROFILE_DEFAULT = {
    name: '',
    phone: '',
    signatureTitle: 'Tư vấn viên Coway Vina chính hãng',
    pronoun: 'em',
    intro: '',
    myGroup: '',
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash'
  };

  C.getProfile = function () {
    var p = C.store.get(C.KEYS.profile, {});
    var out = {};
    Object.keys(PROFILE_DEFAULT).forEach(function (k) {
      out[k] = p && p[k] != null ? p[k] : PROFILE_DEFAULT[k];
    });
    return out;
  };

  C.saveProfile = function (p) {
    return C.store.set(C.KEYS.profile, p);
  };

  /** Khối chữ ký liên hệ gắn cuối bài */
  C.buildSignature = function (profile) {
    profile = profile || C.getProfile();
    var lines = [];
    if (profile.name && profile.signatureTitle) {
      lines.push('- ' + profile.name + ' — ' + profile.signatureTitle);
    } else if (profile.signatureTitle) {
      lines.push('- ' + profile.signatureTitle);
    } else if (profile.name) {
      lines.push('- ' + profile.name);
    }
    if (profile.phone) lines.push('- Điện thoại / Zalo: ' + profile.phone);
    return lines.join('\n');
  };

  /* ---------------------------------------------------------------
   * 4. TRẠNG THÁI "ĐÃ ĐĂNG"
   * ------------------------------------------------------------- */
  C.posted = {
    all: function () {
      return C.store.get(C.KEYS.posted, {}) || {};
    },
    is: function (id) {
      return !!C.posted.all()[id];
    },
    toggle: function (id) {
      var all = C.posted.all();
      if (all[id]) delete all[id];
      else all[id] = new Date().toISOString();
      C.store.set(C.KEYS.posted, all);
      return !!all[id];
    },
    date: function (id) {
      return C.posted.all()[id] || null;
    }
  };

  /* ---------------------------------------------------------------
   * 5. PHÂN TẦNG NHÓM / CHẶNG ĐỘNG (DYNAMIC TAXONOMY ENGINE)
   *    Không khóa cứng số lượng: Nhóm 06, 07... và Chặng 4, 5...
   *    đều được tự nhận diện từ dữ liệu bài viết.
   * ------------------------------------------------------------- */

  /** "Nhóm 04 (Chuyên đề ...)" -> "Nhóm 04" */
  C.groupCode = function (groupStr) {
    var m = String(groupStr || '').match(/nh[oó]m\s*0*(\d+)/i);
    if (m) return 'Nhóm ' + (m[1].length < 2 ? '0' + m[1] : m[1]);
    return String(groupStr || 'Khác').split('(')[0].trim() || 'Khác';
  };

  /** "Nhóm 04 (Chuyên đề Sản phẩm - Storm)" -> "Chuyên đề Sản phẩm - Storm" */
  C.groupSubtitle = function (groupStr) {
    var m = String(groupStr || '').match(/\(([^)]*)\)/);
    return m ? m[1].trim() : '';
  };

  /** "Chặng 2: Đánh thức ..." -> 2 (số) ; không có số -> 99 */
  C.stageNum = function (stageStr) {
    var m = String(stageStr || '').match(/ch[aặ]ng\s*0*(\d+)/i);
    return m ? parseInt(m[1], 10) : 99;
  };

  /** "Chặng 2: Đánh thức ..." -> "Đánh thức ..." */
  C.stageName = function (stageStr) {
    var s = String(stageStr || '');
    var i = s.indexOf(':');
    return i >= 0 ? s.slice(i + 1).trim() : s.trim();
  };

  /** Bảng màu tông Xanh Coway cấp phát tự động cho từng Nhóm */
  C.GROUP_PALETTE = [
    { main: '#0066B3', soft: '#EBF5FC' },
    { main: '#06A7E2', soft: '#E6F6FD' },
    { main: '#0E7490', soft: '#E7F5F8' },
    { main: '#1D4ED8', soft: '#EEF2FE' },
    { main: '#0891B2', soft: '#E6F6FA' },
    { main: '#2563EB', soft: '#EEF4FF' },
    { main: '#0369A1', soft: '#E8F3FA' },
    { main: '#0284C7', soft: '#E6F3FB' }
  ];

  /** Biểu tượng Lucide mặc định cho nhóm mới dựa theo từ khóa */
  C.guessGroupIcon = function (text) {
    var n = C.norm(text);
    if (/tuyen dung|doi ngu|su nghiep/.test(n)) return 'users';
    if (/b2b|doanh nghiep|van phong|truong hoc/.test(n)) return 'building-2';
    if (/khach cu|cham soc|gioi thieu|referral/.test(n)) return 'heart-handshake';
    if (/gia dinh|the he|bao hieu/.test(n)) return 'home';
    if (/san pham|storm|neo|chuyen de/.test(n)) return 'package';
    if (/moi|0-1/.test(n)) return 'sprout';
    return 'layers';
  };

  /**
   * Dựng phân tầng từ mảng bài viết + cấu hình mô tả nhóm (groupMeta).
   * Trả về mảng nhóm đã sắp xếp, mỗi nhóm có danh sách chặng.
   */
  C.buildTaxonomy = function (articles, groupMeta) {
    groupMeta = groupMeta || {};
    var map = {};
    (articles || []).forEach(function (a) {
      var code = C.groupCode(a.group);
      if (!map[code]) {
        map[code] = {
          code: code,
          num: parseInt((code.match(/\d+/) || ['99'])[0], 10),
          variants: {},
          stages: {},
          total: 0,
          ready: 0
        };
      }
      var g = map[code];
      g.total++;
      if (a.isReady) g.ready++;
      var sub = C.groupSubtitle(a.group);
      if (sub) g.variants[sub] = (g.variants[sub] || 0) + 1;
      var sn = C.stageNum(a.stage);
      var sk = String(sn) + '|' + C.stageName(a.stage);
      if (!g.stages[sk]) {
        g.stages[sk] = {
          key: sk,
          num: sn,
          label: a.stage,
          name: C.stageName(a.stage),
          goal: a.stageGoal || '',
          total: 0,
          ready: 0
        };
      }
      g.stages[sk].total++;
      if (a.isReady) g.stages[sk].ready++;
      if (!g.stages[sk].goal && a.stageGoal) g.stages[sk].goal = a.stageGoal;
    });

    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return a.num - b.num || a.code.localeCompare(b.code); });

    list.forEach(function (g, idx) {
      var meta = groupMeta[g.code] || {};
      var subs = Object.keys(g.variants);
      g.subtitles = subs;
      g.name = meta.name || (subs[0] || g.code);
      g.audience = meta.audience || ('Nhóm content mới được thêm từ file Master: ' + subs.join(' · '));
      g.path = meta.path || '';
      g.features = meta.features || '';
      g.icon = meta.icon || C.guessGroupIcon(g.code + ' ' + subs.join(' '));
      g.color = C.GROUP_PALETTE[idx % C.GROUP_PALETTE.length];
      g.isNew = !groupMeta[g.code];
      g.stageList = Object.keys(g.stages).map(function (k) { return g.stages[k]; })
        .sort(function (a, b) { return a.num - b.num || a.name.localeCompare(b.name); });
      delete g.stages;
      delete g.variants;
    });
    return list;
  };

  /** Phân loại "Tỷ lệ nhắc sản phẩm" thành 5 nhóm lọc dễ hiểu */
  C.RATE_CATEGORIES = [
    { key: 'zero', label: '0% – Không nhắc hãng' },
    { key: 'story', label: 'Kể chuyện / Nhắc nhẹ' },
    { key: 'direct', label: 'Trực diện sản phẩm / Gói thuê' },
    { key: 'b2b', label: 'Giải pháp B2B' },
    { key: 'career', label: 'Referral / Tuyển dụng' }
  ];

  C.rateCategory = function (rate) {
    var n = C.norm(rate);
    if (/^0\s*%/.test(n) && !/referral/.test(n)) return 'zero';
    if (/tuyen dung|referral|su nghiep|gioi thieu/.test(n)) return 'career';
    if (/b2b|van phong|core|giant|truong hoc|gym|spa/.test(n)) return 'b2b';
    if (/truc dien|cta|chot|goi thue|so sanh|bai toan|xu ly tu choi|uu dai|thue/.test(n)) return 'direct';
    return 'story';
  };

  C.isZeroBrand = function (article) {
    return C.rateCategory(article && article.productMentionRate) === 'zero';
  };

  /* ---------------------------------------------------------------
   * 6. BỘ ICON THEO NHÓM & CHÈN ICON TẠI CON TRỎ
   * ------------------------------------------------------------- */
  C.ICON_RULES = {
    'Nhóm 01': {
      rule: 'Tiết chế tối đa: 0 – 2 icon cảm xúc đời thường. Tuyệt đối không dùng icon bán hàng ở Chặng 1.',
      count: '0 – 2 icon',
      icons: ['😅', '💭', '🌿', '🥛', '😴', '🙏', '🤔', '☕'],
      avoid: ['💥', '🔥', '☎️', '📌']
    },
    'Nhóm 02': {
      rule: 'Tiết chế tối đa ở Chặng 1 (0 – 2 icon), để bài viết giống một dòng tâm sự thật của người dùng.',
      count: '0 – 2 icon',
      icons: ['😅', '💭', '🌿', '🥛', '😮‍💨', '🙈', '🤧', '☀️'],
      avoid: ['💥', '🔥', '☎️', '📌']
    },
    'Nhóm 03': {
      rule: 'Tối giản, điềm đạm: 1 – 2 icon ở cuối bài. Dùng gạch đầu dòng "-" thay vì icon đầu mỗi dòng.',
      count: '1 – 2 icon',
      icons: ['💧', '🍃', '☕', '🏡', '🤝', '📋'],
      avoid: ['💥', '🔥', '🤑', '📌']
    },
    'Nhóm 04': {
      rule: 'Ấm áp, giàu tình cảm gia đình: 2 – 3 icon nhẹ nhàng.',
      count: '2 – 3 icon',
      icons: ['🤍', '👨‍👩‍👧‍👦', '🍵', '🌙', '✨', '👵', '👶', '🏡'],
      avoid: ['💥', '🔥', '☎️']
    },
    'Nhóm 05': {
      rule: 'Trẻ trung, mang sắc thái thương hiệu Coway: 2 – 4 icon đặc trưng.',
      count: '2 – 4 icon',
      icons: ['💙', '✨', '🍃', '🏢', '🏫', '🛡️', '💧', '🌿'],
      avoid: ['💥', '🔥']
    }
  };

  /** Tab icon mở rộng dùng chung cho mọi nhóm */
  C.ICON_TABS = [
    { key: 'clean', label: 'Nước & Khí sạch', icons: ['💧', '🍃', '🌿', '🌬️', '☁️', '🫧', '🧊', '🥛', '🍋', '🌱'] },
    { key: 'family', label: 'Gia đình', icons: ['🤍', '👨‍👩‍👧‍👦', '👶', '👵', '👴', '🏡', '🍵', '🌙', '🧸', '🍼'] },
    { key: 'office', label: 'Công sở', icons: ['🏢', '🏫', '💼', '📋', '🤝', '✅', '🛡️', '📈', '🧾', '🗓️'] },
    { key: 'emotion', label: 'Cảm xúc', icons: ['😅', '😴', '🥲', '😌', '🙏', '💭', '🤔', '😮‍💨', '✨', '💙'] }
  ];

  /** Lấy cấu hình icon cho nhóm (nhóm mới tự gán mặc định thông minh) */
  C.iconConfigFor = function (groupStr) {
    var code = C.groupCode(groupStr);
    if (C.ICON_RULES[code]) return C.ICON_RULES[code];
    var n = C.norm(groupStr);
    if (/b2b|doanh nghiep|van phong|truong/.test(n)) {
      return { rule: 'Chuyên nghiệp, gọn gàng: 1 – 3 icon.', count: '1 – 3 icon', icons: ['🏢', '🤝', '✅', '💧', '🍃', '🛡️'], avoid: ['💥', '🔥'] };
    }
    if (/tuyen dung|doi ngu|su nghiep/.test(n)) {
      return { rule: 'Chân thành, truyền cảm hứng: 1 – 3 icon.', count: '1 – 3 icon', icons: ['🤝', '🌱', '💙', '✨', '📈', '☕'], avoid: ['💥', '🤑'] };
    }
    if (/gia dinh|the he|bao hieu|khach cu/.test(n)) {
      return { rule: 'Ấm áp, nhẹ nhàng: 2 – 3 icon.', count: '2 – 3 icon', icons: ['🤍', '🏡', '🍵', '🌙', '✨', '🙏'], avoid: ['💥', '🔥'] };
    }
    return { rule: 'Mặc định tối giản: 1 – 3 icon nhẹ nhàng, tránh icon bán hàng nổ đơn.', count: '1 – 3 icon', icons: ['💙', '🍃', '💧', '✨', '🤍', '☕'], avoid: ['💥', '🔥', '☎️'] };
  };

  /** Chèn chuỗi vào textarea đúng vị trí con trỏ (đã lưu) */
  C.insertAtCaret = function (textarea, text, caret) {
    if (!textarea) return;
    var value = textarea.value;
    var start = caret && caret.start != null ? caret.start : textarea.selectionStart;
    var end = caret && caret.end != null ? caret.end : textarea.selectionEnd;
    if (start == null || isNaN(start)) start = value.length;
    if (end == null || isNaN(end)) end = start;
    textarea.value = value.slice(0, start) + text + value.slice(end);
    var pos = start + text.length;
    try {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(pos, pos);
    } catch (e) { /* bỏ qua */ }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return pos;
  };

  /* ---------------------------------------------------------------
   * 7. COPY AN TOÀN (UNIVERSAL SAFE CLIPBOARD)
   * ------------------------------------------------------------- */

  /** Copy kiểu cũ đồng bộ — chạy được trong Zalo/Messenger WebView, iOS */
  C.legacyCopy = function (text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    var ok = false;
    try {
      var isIOS = /ipad|iphone|ipod/i.test(navigator.userAgent);
      if (isIOS) {
        ta.contentEditable = 'true';
        ta.readOnly = false;
        var range = document.createRange();
        range.selectNodeContents(ta);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        ta.setSelectionRange(0, text.length + 1);
      } else {
        ta.select();
        ta.setSelectionRange(0, text.length + 1);
      }
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  };

  /**
   * Copy văn bản: chạy đồng bộ cách cũ trước (giữ "cử chỉ người dùng" để
   * còn mở được tab mới ngay sau đó), đồng thời gọi Clipboard API hiện đại.
   * Trả về true nếu ít nhất một cách thành công.
   */
  C.copyText = function (text, successMsg) {
    text = String(text || '');
    if (!text.trim()) {
      C.toast('Chưa có nội dung để copy', 'warn');
      return false;
    }
    var ok = C.legacyCopy(text);
    try {
      if (navigator.clipboard && root.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () {
          if (!ok) C.toast(successMsg || 'Đã copy!', 'success');
        }).catch(function () {
          if (!ok) C.showManualCopy(text);
        });
        if (ok) C.toast(successMsg || 'Đã copy!', 'success');
        return true;
      }
    } catch (e) { /* bỏ qua */ }
    if (ok) C.toast(successMsg || 'Đã copy!', 'success');
    else C.showManualCopy(text);
    return ok;
  };

  /** Phương án cuối: hiện hộp chọn sẵn để người dùng nhấn giữ copy tay */
  C.showManualCopy = function (text) {
    var wrap = document.getElementById('manualCopy');
    if (!wrap) return C.toast('Không copy tự động được, hãy nhấn giữ để copy thủ công', 'error');
    var ta = wrap.querySelector('textarea');
    ta.value = text;
    wrap.hidden = false;
    setTimeout(function () { ta.focus(); ta.select(); }, 50);
  };

  /* ---------------------------------------------------------------
   * 8. TOAST THÔNG BÁO
   * ------------------------------------------------------------- */
  var toastTimer = null;
  C.toast = function (msg, type) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.className = 'toast show toast-' + (type || 'info');
    var icon = { success: 'check-circle-2', error: 'alert-circle', warn: 'alert-triangle', info: 'info' }[type || 'info'];
    el.innerHTML = '<i data-lucide="' + icon + '"></i><span>' + C.esc(msg) + '</span>';
    C.icons(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 2600);
  };

  /** Vẽ lại icon Lucide (an toàn khi CDN chưa tải xong / không có mạng) */
  C.icons = function (rootEl) {
    try {
      if (root.lucide && root.lucide.createIcons) {
        root.lucide.createIcons({ attrs: { 'stroke-width': 1.8 }, nameAttr: 'data-lucide', root: rootEl || document });
      }
    } catch (e) { /* bỏ qua */ }
  };

  /* ---------------------------------------------------------------
   * 9. TẢI THƯ VIỆN CDN KHI CẦN (chỉ Admin dùng SheetJS / Mammoth)
   * ------------------------------------------------------------- */
  var loaded = {};
  C.loadScript = function (url) {
    if (loaded[url]) return loaded[url];
    loaded[url] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () {
        delete loaded[url];
        reject(new Error('Không tải được thư viện: ' + url));
      };
      document.head.appendChild(s);
    });
    return loaded[url];
  };

  C.CDN = {
    xlsx: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    xlsxFallback: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
    mammoth: 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js'
  };

  /* ---------------------------------------------------------------
   * 10. SHA-256 (dùng crypto.subtle, có bản dự phòng thuần JS)
   * ------------------------------------------------------------- */
  function sha256Fallback(ascii) {
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var maxWord = Math.pow(2, 32);
    var result = '';
    var words = [];
    var asciiBitLength = ascii.length * 8;
    var hash = [];
    var k = [];
    var primeCounter = 0;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      var j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = (asciiBitLength);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16);
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (
            w[i - 16] +
            (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[i - 7] +
            (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  C.sha256 = function (text) {
    var utf8 = unescape(encodeURIComponent(String(text)));
    try {
      if (root.crypto && root.crypto.subtle && root.TextEncoder) {
        return root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))).then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (x) {
            return ('0' + x.toString(16)).slice(-2);
          }).join('');
        }).catch(function () { return sha256Fallback(utf8); });
      }
    } catch (e) { /* bỏ qua */ }
    return Promise.resolve(sha256Fallback(utf8));
  };

  /* ---------------------------------------------------------------
   * 11. TIỆN ÍCH KHÁC
   * ------------------------------------------------------------- */
  C.isMobile = function () {
    return root.matchMedia ? root.matchMedia('(max-width: 767px)').matches : root.innerWidth < 768;
  };

  C.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms || 150);
    };
  };

  C.formatDate = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return String(iso);
    function p(n) { return n < 10 ? '0' + n : n; }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  };

  /** Mã phiên bản dạng 2026.12.15-1030 */
  C.makeVersion = function () {
    var d = new Date();
    function p(n) { return n < 10 ? '0' + n : String(n); }
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  };

  /** Sao chép sâu đối tượng JSON */
  C.clone = function (obj) {
    return JSON.parse(JSON.stringify(obj));
  };

  root.Common = C;
})(typeof window !== 'undefined' ? window : this);
