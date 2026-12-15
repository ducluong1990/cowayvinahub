/* =====================================================================
 * COWAY CONTENT HUB — js/app.js
 * Điều phối giao diện:
 *  - Nạp dữ liệu (data.js hoặc bản nháp Admin trên máy Admin)
 *  - Tổng quan Nhóm/Chặng động, Hướng dẫn, Khung giờ vàng, Quy tắc icon
 *  - Kho content: tìm kiếm không dấu, bộ lọc kết hợp, chế độ Thẻ/Bảng
 *  - Cửa sổ chi tiết: Studio cá nhân hóa (Bản A/B/C, Hook, biến [...],
 *    content riêng, SĐT & chữ ký, chèn icon tại con trỏ, thay từ nhanh)
 *    + Prompt ảnh AI + Kịch bản trả lời bình luận
 *  - Chia 2 cột 58/42 trên PC, toàn màn hình + thanh nút neo đáy trên Mobile
 * ===================================================================== */
(function (root) {
  'use strict';

  var C = root.Common;
  var IP = root.ImagePrompt;
  var P = root.CowayDocParser;
  var esc = C.esc;

  var S = {
    base: null,          // dữ liệu gốc từ data.js
    data: null,          // dữ liệu đang hiển thị (gốc hoặc bản nháp)
    draft: false,
    taxonomy: [],
    hay: {},             // chuỗi tìm kiếm đã bỏ dấu theo id
    filters: { q: '', group: '', stage: '', rate: '', status: '', posted: '' },
    view: 'grid',
    detail: null,
    lastFocus: null
  };

  var $ = function (id) { return document.getElementById(id); };

  /* =================================================================
   * 1. NẠP DỮ LIỆU
   * =============================================================== */
  function normalizeData(d) {
    d = d || {};
    d.version = d.version || '0';
    d.config = d.config || {};
    d.articles = (d.articles || []).filter(function (a) { return a && a.id; });
    d.articles.forEach(function (a) {
      a.variants = a.variants || [];
      a.alternativeHooks = a.alternativeHooks || [];
      a.photoGuide = a.photoGuide || [];
      a.personalizationTips = a.personalizationTips || [];
      a.commentReplies = a.commentReplies || [];
      a.psychProfile = a.psychProfile || [];
      a.isReady = !!a.isReady && a.variants.length > 0;
    });
    return d;
  }

  function loadData() {
    S.base = normalizeData(C.clone(root.COWAY_DATA || { articles: [] }));
    var draft = C.store.get(C.KEYS.draft, null);
    if (draft && draft.data && draft.data.articles) {
      S.data = normalizeData(draft.data);
      S.draft = true;
    } else {
      S.data = S.base;
      S.draft = false;
    }
    rebuildIndex();
  }

  function rebuildIndex() {
    S.taxonomy = C.buildTaxonomy(S.data.articles, S.data.config.groupMeta);
    S.hay = {};
    S.data.articles.forEach(function (a) {
      S.hay[a.id] = C.norm([
        a.id, a.title, a.group, a.stage, a.psychologicalLever, a.productMentionRate, a.stageGoal, a.meta,
        a.variants.map(function (v) { return v.label + ' ' + v.audience + ' ' + v.text; }).join(' '),
        a.alternativeHooks.join(' ')
      ].join(' '));
    });
  }

  function groupInfo(code) {
    return S.taxonomy.filter(function (g) { return g.code === code; })[0];
  }

  function articleById(id) {
    return S.data.articles.filter(function (a) { return a.id === id; })[0];
  }

  /* =================================================================
   * 2. API CHO ADMIN
   * =============================================================== */
  var App = {
    getData: function () { return S.data; },
    isDraft: function () { return S.draft; },
    taxonomy: function () { return S.taxonomy; },
    applyData: function (data, isDraft) {
      S.data = normalizeData(C.clone(data));
      S.draft = !!isDraft;
      if (isDraft) {
        var ok = C.store.set(C.KEYS.draft, { savedAt: new Date().toISOString(), baseVersion: S.base.version, data: S.data });
        if (!ok) C.toast('Trình duyệt không lưu được bản nháp (bộ nhớ đầy). Hãy xuất bản ngay.', 'warn');
      }
      rebuildIndex();
      renderAll();
    },
    discardDraft: function () {
      C.store.remove(C.KEYS.draft);
      S.data = S.base;
      S.draft = false;
      rebuildIndex();
      renderAll();
    },
    openArticle: function (id) { openDetail(id); }
  };
  root.App = App;

  /* =================================================================
   * 3. HEADER, HERO, TỔNG QUAN
   * =============================================================== */
  function renderProfileLabel() {
    var p = C.getProfile();
    $('profileLabel').textContent = p.phone ? p.phone : (C.isMobile() ? 'Hồ sơ' : 'Hồ sơ của tôi');
    $('btnProfile').classList.toggle('has-phone', !!p.phone);
  }

  function renderHero() {
    var arts = S.data.articles;
    var ready = arts.filter(function (a) { return a.isReady; }).length;
    var stages = S.taxonomy.reduce(function (n, g) { return n + g.stageList.length; }, 0);
    var posted = Object.keys(C.posted.all()).filter(function (id) { return articleById(id); }).length;
    var stats = [
      ['layers', S.taxonomy.length, 'Nhóm đối tượng'],
      ['route', stages, 'Chặng lộ trình'],
      ['file-check-2', ready, 'Bài sẵn sàng đăng'],
      ['hourglass', arts.length - ready, 'Ý tưởng chờ lên bài'],
      ['badge-check', posted, 'Bài bạn đã đăng']
    ];
    $('heroStats').innerHTML = stats.map(function (s) {
      return '<div class="stat"><i data-lucide="' + s[0] + '"></i><b>' + s[1] + '</b><span>' + s[2] + '</span></div>';
    }).join('');
    $('versionLabel').textContent = 'Phiên bản dữ liệu ' + S.data.version + (S.draft ? ' (bản nháp)' : '') + ' · cập nhật ' + C.formatDate(S.data.updatedAt);
    $('draftBanner').hidden = !S.draft;
  }

  function renderGroupCards() {
    var myGroup = C.getProfile().myGroup;
    $('groupCards').innerHTML = S.taxonomy.map(function (g) {
      var pct = g.total ? Math.round(g.ready / g.total * 100) : 0;
      return '<article class="group-card' + (myGroup === g.code ? ' is-mine' : '') + '" style="--g:' + g.color.main + ';--gs:' + g.color.soft + '">' +
        '<div class="gc-head">' +
        '<span class="gc-icon"><i data-lucide="' + esc(g.icon) + '"></i></span>' +
        '<div><span class="gc-code">' + esc(g.code) + (g.isNew ? ' <em class="tag tag-new">Mới</em>' : '') + (myGroup === g.code ? ' <em class="tag tag-mine">Nhóm của tôi</em>' : '') + '</span>' +
        '<h3>' + esc(g.name) + '</h3></div>' +
        '</div>' +
        '<p class="gc-aud"><b>Đối tượng:</b> ' + esc(g.audience) + '</p>' +
        (g.features ? '<p class="gc-feat">' + esc(g.features) + '</p>' : '') +
        (g.subtitles.length > 1 ? '<p class="gc-subs">' + g.subtitles.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</p>' : '') +
        '<div class="gc-stages">' + g.stageList.map(function (s) {
          return '<button type="button" class="gc-stage" data-goto-group="' + esc(g.code) + '" data-goto-stage="' + s.num + '" title="' + esc(s.goal || s.label) + '">' +
            '<span class="gc-stage-num">C' + (s.num === 99 ? '?' : s.num) + '</span>' +
            '<span class="gc-stage-name">' + esc(s.name) + '</span>' +
            '<span class="gc-stage-count">' + s.ready + '/' + s.total + '</span></button>';
        }).join('') + '</div>' +
        '<div class="gc-foot">' +
        '<div class="progress" title="' + g.ready + ' bài sẵn sàng / ' + g.total + ' ý tưởng"><span style="width:' + pct + '%"></span></div>' +
        '<span class="gc-count"><b>' + g.ready + '</b> bài sẵn sàng · ' + g.total + ' ý tưởng</span>' +
        '<button type="button" class="btn btn-sm btn-primary" data-goto-group="' + esc(g.code) + '">Xem kho bài <i data-lucide="arrow-right"></i></button>' +
        '</div></article>';
    }).join('');
  }

  /* =================================================================
   * 4. HƯỚNG DẪN, KHUNG GIỜ, ICON
   * =============================================================== */
  var HOUR_TOKENS = [
    /\b(6|7|8)\s*h|0?7:|0?8:|sang som|buoi sang/,
    /\b(11|12)\s*h|11:|12:|nghi trua|buoi trua/,
    /\b(19|20)\s*h|19:|20:|buoi toi|toi/,
    /\b(21|22)\s*h|21:|22:|truoc khi ngu|dem/
  ];

  function renderGuide() {
    var steps = S.data.config.steps || [];
    $('stepsBox').innerHTML = steps.map(function (s, i) {
      return '<div class="step"><span class="step-num">' + (i + 1) + '</span><div><h4>' + esc(s.title) + '</h4><p>' + esc(s.text) + '</p></div></div>';
    }).join('');

    var hours = S.data.config.goldenHours || [];
    $('hoursBox').innerHTML = hours.map(function (h, i) {
      var re = HOUR_TOKENS[i] || /$^/;
      var sug = S.data.articles.filter(function (a) { return a.isReady && re.test(C.norm(a.bestPostingTime)); }).slice(0, 4);
      return '<div class="hour-card">' +
        '<div class="hour-top"><span class="hour-icon"><i data-lucide="' + esc(h.icon || 'clock') + '"></i></span>' +
        '<div><b class="hour-time">' + esc(h.time) + '</b><span class="hour-label">' + esc(h.label) + '</span></div></div>' +
        '<p class="hour-who"><i data-lucide="users"></i> ' + esc(h.who) + '</p>' +
        '<p class="hour-fit"><b>Hợp nhất cho bài:</b> ' + esc(h.fit) + '</p>' +
        (sug.length ? '<div class="hour-sug">' + sug.map(function (a) {
          return '<button type="button" class="mini-link" data-open="' + esc(a.id) + '">' + esc(a.id) + ' · ' + esc(C.clip(a.title, 38)) + '</button>';
        }).join('') + '</div>' : '') +
        '</div>';
    }).join('');

    $('iconRulesBox').innerHTML = S.taxonomy.map(function (g) {
      var cfg = C.iconConfigFor(g.code + ' ' + g.subtitles.join(' '));
      return '<div class="icon-rule" style="--g:' + g.color.main + ';--gs:' + g.color.soft + '">' +
        '<div class="ir-head"><b>' + esc(g.code) + '</b><span>' + esc(g.name) + '</span><em class="tag">' + esc(cfg.count) + '</em></div>' +
        '<p>' + esc(cfg.rule) + '</p>' +
        '<div class="ir-icons">' + cfg.icons.map(function (ic) {
          return '<button type="button" class="emoji-btn" data-copy-icon="' + esc(ic) + '" aria-label="Copy icon ' + esc(ic) + '">' + ic + '</button>';
        }).join('') + '</div>' +
        '<div class="ir-foot"><span class="ir-avoid">Tránh: ' + cfg.avoid.join(' ') + '</span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-copy-icon="' + esc(cfg.icons.join(' ')) + '"><i data-lucide="copy"></i> Copy cả bộ</button></div>' +
        '</div>';
    }).join('');
  }

  /* =================================================================
   * 5. BỘ LỌC & KHO CONTENT
   * =============================================================== */
  function saveFilters() {
    C.store.set(C.KEYS.filters, { group: S.filters.group, stage: S.filters.stage, rate: S.filters.rate, status: S.filters.status, posted: S.filters.posted });
  }

  function renderFilterControls() {
    var f = S.filters;
    var counts = {};
    S.data.articles.forEach(function (a) { var c = C.groupCode(a.group); counts[c] = (counts[c] || 0) + 1; });
    $('groupChips').innerHTML = '<span class="chip-label">Nhóm</span>' +
      '<button type="button" class="chip ' + (!f.group ? 'active' : '') + '" data-group="">Tất cả <small>' + S.data.articles.length + '</small></button>' +
      S.taxonomy.map(function (g) {
        return '<button type="button" class="chip ' + (f.group === g.code ? 'active' : '') + '" data-group="' + esc(g.code) + '" style="--g:' + g.color.main + '">' +
          esc(g.code) + ' <small>' + (counts[g.code] || 0) + '</small></button>';
      }).join('');

    var stageOpts;
    if (f.group) {
      var g = groupInfo(f.group);
      stageOpts = (g ? g.stageList : []).map(function (s) { return { num: s.num, label: 'Chặng ' + s.num + ': ' + s.name, count: s.total, title: s.goal }; });
    } else {
      var nums = {};
      S.taxonomy.forEach(function (g2) { g2.stageList.forEach(function (s) { nums[s.num] = (nums[s.num] || 0) + s.total; }); });
      stageOpts = Object.keys(nums).map(Number).sort(function (a, b) { return a - b; }).map(function (n) { return { num: n, label: 'Chặng ' + n, count: nums[n], title: '' }; });
    }
    $('stageChips').innerHTML = '<span class="chip-label">Chặng</span>' +
      '<button type="button" class="chip chip-soft ' + (!f.stage ? 'active' : '') + '" data-stage="">Tất cả chặng</button>' +
      stageOpts.map(function (s) {
        return '<button type="button" class="chip chip-soft ' + (String(f.stage) === String(s.num) ? 'active' : '') + '" data-stage="' + s.num + '" title="' + esc(s.title || s.label) + '">' +
          esc(C.clip(s.label, 56)) + ' <small>' + s.count + '</small></button>';
      }).join('');

    $('rateFilter').innerHTML = '<option value="">Tất cả</option>' + C.RATE_CATEGORIES.map(function (r) {
      return '<option value="' + r.key + '"' + (f.rate === r.key ? ' selected' : '') + '>' + esc(r.label) + '</option>';
    }).join('');
    $('statusFilter').value = f.status;
    $('postedFilter').value = f.posted;
    if ($('searchInput').value !== f.q) $('searchInput').value = f.q;

    var n = [f.rate, f.status, f.posted].filter(Boolean).length;
    $('filterCount').hidden = !n;
    $('filterCount').textContent = n;
    C.icons($('filterBar'));
  }

  function filteredArticles() {
    var f = S.filters;
    var q = C.norm(f.q);
    var words = q ? q.split(' ') : [];
    var posted = C.posted.all();
    var list = S.data.articles.filter(function (a) {
      if (f.group && C.groupCode(a.group) !== f.group) return false;
      if (f.stage && String(C.stageNum(a.stage)) !== String(f.stage)) return false;
      if (f.rate && C.rateCategory(a.productMentionRate) !== f.rate) return false;
      if (f.status === 'ready' && !a.isReady) return false;
      if (f.status === 'pending' && a.isReady) return false;
      if (f.posted === 'done' && !posted[a.id]) return false;
      if (f.posted === 'todo' && (posted[a.id] || !a.isReady)) return false;
      if (words.length) {
        var h = S.hay[a.id] || '';
        for (var i = 0; i < words.length; i++) if (h.indexOf(words[i]) < 0) return false;
      }
      return true;
    });
    if (!q) return list;
    // Xếp hạng: khớp mã bài > khớp cụm từ trong tiêu đề > khớp cụm từ trong nội dung > khớp từng từ
    var score = function (a) {
      var s = 0;
      if (C.norm(a.id).indexOf(q) >= 0) s += 400;
      var t = C.norm(a.title);
      if (t.indexOf(q) >= 0) s += 200;
      if ((S.hay[a.id] || '').indexOf(q) >= 0) s += 100;
      words.forEach(function (w) { if (w.length > 1 && t.indexOf(w) >= 0) s += 10; });
      return s;
    };
    var order = {};
    list.forEach(function (a, i) { order[a.id] = i; });
    return list.map(function (a) { return { a: a, s: score(a) }; })
      .sort(function (x, y) { return y.s - x.s || order[x.a.id] - order[y.a.id]; })
      .map(function (x) { return x.a; });
  }

  function rateTag(a) {
    var cat = C.rateCategory(a.productMentionRate);
    var cls = { zero: 'tag-zero', story: 'tag-story', direct: 'tag-direct', b2b: 'tag-b2b', career: 'tag-career' }[cat];
    var short = cat === 'zero' ? '0% nhắc hãng' : C.clip(a.productMentionRate || '—', 44);
    return '<span class="tag ' + cls + '" title="' + esc(a.productMentionRate) + '">' + esc(short) + '</span>';
  }

  function statusTag(a) {
    return a.isReady
      ? '<span class="tag tag-ok"><i data-lucide="check"></i> Sẵn sàng đăng</span>'
      : '<span class="tag tag-wait"><i data-lucide="hourglass"></i> Đang chờ lên bài</span>';
  }

  function renderList() {
    var list = filteredArticles();
    var posted = C.posted.all();
    var total = S.data.articles.length;
    var f = S.filters;
    var desc = [];
    if (f.group) desc.push(f.group);
    if (f.stage) desc.push('Chặng ' + f.stage);
    if (f.q) desc.push('“' + f.q + '”');
    $('resultMeta').innerHTML = '<span><b>' + list.length + '</b> / ' + total + ' bài' + (desc.length ? ' · ' + esc(desc.join(' · ')) : '') + '</span>' +
      (list.length && f.posted !== 'done' ? '<span class="muted">Bấm vào bài để mở Studio cá nhân hóa</span>' : '');

    if (!list.length) {
      $('articleList').innerHTML = '<div class="empty"><i data-lucide="search-x"></i><b>Không tìm thấy bài phù hợp</b><p>Thử bỏ bớt bộ lọc hoặc gõ từ khóa khác (không cần dấu).</p>' +
        '<button type="button" class="btn btn-ghost" id="emptyReset"><i data-lucide="rotate-ccw"></i> Xóa bộ lọc</button></div>';
      C.icons($('articleList'));
      return;
    }

    var useTable = S.view === 'table' && !C.isMobile();
    $('articleList').className = 'article-list ' + (useTable ? 'is-table' : 'is-grid');

    if (useTable) {
      $('articleList').innerHTML = '<div class="table-wrap"><table class="a-table"><thead><tr>' +
        '<th>Mã</th><th>Tên ý tưởng content</th><th>Nhóm</th><th>Chặng</th><th>Nhắc sản phẩm</th><th>Trạng thái</th><th>Đã đăng</th></tr></thead><tbody>' +
        list.map(function (a) {
          var g = groupInfo(C.groupCode(a.group));
          return '<tr data-open="' + esc(a.id) + '" tabindex="0">' +
            '<td><span class="id-badge" style="--g:' + (g ? g.color.main : '#0066B3') + '">' + esc(a.id) + '</span></td>' +
            '<td class="t-title"><b>' + esc(a.title) + '</b></td>' +
            '<td>' + esc(C.groupCode(a.group)) + '</td>' +
            '<td>Chặng ' + C.stageNum(a.stage) + '</td>' +
            '<td>' + rateTag(a) + '</td>' +
            '<td>' + statusTag(a) + '</td>' +
            '<td>' + (posted[a.id] ? '<span class="posted-pill"><i data-lucide="badge-check"></i> ' + esc(C.formatDate(posted[a.id]).split(' ')[0]) + '</span>' : '<span class="muted">—</span>') + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>';
    } else {
      $('articleList').innerHTML = list.map(function (a) {
        var g = groupInfo(C.groupCode(a.group));
        var color = g ? g.color.main : '#0066B3';
        return '<article class="a-card' + (a.isReady ? '' : ' is-pending') + (posted[a.id] ? ' is-posted' : '') + '" data-open="' + esc(a.id) + '" tabindex="0" role="button" aria-label="Mở bài ' + esc(a.id) + '" style="--g:' + color + '">' +
          '<div class="a-card-top"><span class="id-badge">' + esc(a.id) + '</span>' + statusTag(a) + '</div>' +
          '<h3>' + esc(a.title) + '</h3>' +
          '<p class="a-meta">' + esc(C.groupCode(a.group)) + ' · ' + esc(C.clip(a.stage, 60)) + '</p>' +
          (a.psychologicalLever ? '<p class="a-lever">' + esc(C.clip(a.psychologicalLever, 130)) + '</p>' : '') +
          '<div class="a-card-foot">' + rateTag(a) +
          (posted[a.id] ? '<span class="posted-pill"><i data-lucide="badge-check"></i> Đã đăng</span>' :
            (a.isReady && a.variants.length ? '<span class="a-variants">' + a.variants.length + ' bản</span>' : '')) +
          '</div></article>';
      }).join('');
    }
    C.icons($('articleList'));
  }

  function renderLibrary() {
    renderFilterControls();
    renderList();
  }

  function setFilter(key, value) {
    S.filters[key] = value;
    if (key === 'group') S.filters.stage = '';
    saveFilters();
    renderLibrary();
  }

  function gotoLibrary(group, stage) {
    S.filters.group = group || '';
    S.filters.stage = stage ? String(stage) : '';
    saveFilters();
    renderLibrary();
    var top = $('library').getBoundingClientRect().top + root.pageYOffset - ($('topbar').offsetHeight + 4);
    root.scrollTo({ top: top, behavior: 'smooth' });
  }

  /* =================================================================
   * 6. CỬA SỔ CHI TIẾT BÀI VIẾT
   * =============================================================== */
  var PHONE_RE_SRC = '((?:Điện thoại|Số điện thoại|SĐT|Zalo|Hotline)[^\\n:]{0,24}:\\s*)';
  var DOTS = '........................';

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function editor() { return $('postEditor'); }

  function openDetail(id, opts) {
    var a = articleById(id);
    if (!a) { C.toast('Không tìm thấy bài ' + id, 'warn'); return; }
    S.lastFocus = document.activeElement;
    var profile = C.getProfile();
    var prefs = C.store.get(C.KEYS.promptPrefs, {}) || {};
    S.detail = {
      id: id,
      vIndex: 0,
      hookIndex: 0,
      origFirst: '',
      headInsert: '',
      vars: {},
      caret: null,
      dirty: false,
      phoneOn: false,
      phoneApplied: null,
      prefs: { ratio: prefs.ratio || '4:5', lang: prefs.lang || 'vi' },
      p: null,
      scene: '',
      profile: profile
    };
    renderDetailShell(a);
    loadVariant(0, true);
    var m = $('detailModal');
    m.hidden = false;
    document.documentElement.classList.add('no-scroll');
    document.body.classList.add('no-scroll');
    try { root.history.replaceState(null, '', '#bai-' + id); } catch (e) { /* bỏ qua */ }
    // Tính lại chiều cao khung soạn sau khi cửa sổ đã hiển thị
    root.requestAnimationFrame(function () { updateCounters(); autoGrowPrompt(); });
    setTimeout(function () {
      var close = m.querySelector('.detail-close');
      if (close && !C.isMobile()) close.focus({ preventScroll: true });
    }, 30);
    if (opts && opts.section) jumpTo(opts.section);
  }

  function closeDetail() {
    if ($('detailModal').hidden) return;
    $('detailModal').hidden = true;
    document.documentElement.classList.remove('no-scroll');
    document.body.classList.remove('no-scroll');
    S.detail = null;
    try { root.history.replaceState(null, '', '#library'); } catch (e) { /* bỏ qua */ }
    renderList();
    renderHero();
    if (S.lastFocus && S.lastFocus.focus) { try { S.lastFocus.focus({ preventScroll: true }); } catch (e) { /* bỏ qua */ } }
  }

  function recommendedHours(a) {
    var hours = S.data.config.goldenHours || [];
    var aud = IP.defaultsFor(a, S.detail ? S.detail.vIndex : 0).audience;
    var map = { mom: [0, 3], elder: [2], office: [1, 3], b2b: [1], school: [2] };
    var idx = map[aud] || [3];
    var t = C.norm(a.bestPostingTime);
    HOUR_TOKENS.forEach(function (re, i) { if (t && re.test(t) && idx.indexOf(i) < 0) idx.push(i); });
    return idx.filter(function (i) { return hours[i]; }).map(function (i) { return hours[i]; });
  }

  function renderDetailShell(a) {
    var g = groupInfo(C.groupCode(a.group));
    var color = g ? g.color.main : '#0066B3';
    var posted = C.posted.is(a.id);
    var iconCfg = C.iconConfigFor(a.group);
    var hasContent = a.isReady && a.variants.length;

    var html = '';
    html += '<div class="detail-head" style="--g:' + color + '">' +
      '<div class="dh-main">' +
      '<div class="dh-tags"><span class="id-badge">' + esc(a.id) + '</span>' + rateTag(a) + statusTag(a) + '</div>' +
      '<h2 id="detailTitle">' + esc(a.title) + '</h2>' +
      '<p class="dh-sub">' + esc(C.groupCode(a.group)) + (C.groupSubtitle(a.group) ? ' (' + esc(C.groupSubtitle(a.group)) + ')' : '') + ' · ' + esc(a.stage) + '</p>' +
      '</div>' +
      '<div class="dh-actions">' +
      (hasContent ? '<button type="button" class="btn btn-sm ' + (posted ? 'btn-success' : 'btn-ghost') + ' desktop-only" id="btnPostedTop"><i data-lucide="' + (posted ? 'badge-check' : 'circle') + '"></i> ' + (posted ? 'Đã đăng' : 'Đánh dấu đã đăng') + '</button>' : '') +
      '<button type="button" class="btn-icon detail-close" data-close="detail" aria-label="Đóng (Esc)"><i data-lucide="x"></i></button>' +
      '</div></div>';

    html += '<nav class="detail-tabs" aria-label="Chuyển mục nhanh">' +
      '<button type="button" data-jump="secEditor" class="active"><i data-lucide="pen-line"></i> 1. Sửa Bài Đăng</button>' +
      '<button type="button" data-jump="secPrompt"><i data-lucide="image"></i> 2. Prompt Ảnh AI</button>' +
      '<button type="button" data-jump="secReplies"><i data-lucide="messages-square"></i> 3. Trả Lời Cmt</button>' +
      '</nav>';

    html += '<div class="detail-body" id="detailBody"><div class="col-left" id="colLeft">';

    /* ---- Studio cá nhân hóa ---- */
    html += '<section class="panel" id="secEditor">';
    if (hasContent) {
      html += '<div class="panel-head"><h3><i data-lucide="pen-line"></i> Studio cá nhân hóa bài đăng</h3></div>' +
        '<div class="seg" role="tablist" id="variantTabs">' + a.variants.map(function (v, i) {
          return '<button type="button" role="tab" data-variant="' + i + '" class="' + (i === 0 ? 'active' : '') + '"><b>' + esc(v.label) + '</b>' +
            (v.audience ? '<small>' + esc(C.clip(v.audience, 64)) + '</small>' : '') + '</button>';
        }).join('') + '</div>' +
        (a.variantNote ? '<p class="note-line"><i data-lucide="info"></i> ' + esc(a.variantNote) + '</p>' : '') +
        '<p class="variant-aud" id="variantAud"></p>' +
        '<div class="tool-row">' +
        '<button type="button" class="btn btn-soft" id="btnHook"' + (a.alternativeHooks.length ? '' : ' disabled title="Bài này chưa có câu Hook thay thế"') + '><i data-lucide="shuffle"></i> Đảo câu mở đầu (Hook) <span class="hook-count" id="hookCount"></span></button>' +
        '<button type="button" class="btn btn-ghost" id="btnReset"><i data-lucide="rotate-ccw"></i> Khôi phục bản gốc</button>' +
        '</div>' +
        '<div class="vars-box" id="varsBox" hidden></div>' +

        '<div class="icon-bar" id="iconBar">' +
        '<div class="icon-bar-head"><span><i data-lucide="smile-plus"></i> <b>Thêm icon</b> — đặt con trỏ vào bài rồi bấm icon</span><em class="tag">' + esc(iconCfg.count) + '</em></div>' +
        '<div class="icon-tabs scroll-x" id="iconTabs">' +
        '<button type="button" class="chip chip-xs active" data-icontab="group">Nhóm bài này</button>' +
        C.ICON_TABS.map(function (t) { return '<button type="button" class="chip chip-xs" data-icontab="' + t.key + '">' + esc(t.label) + '</button>'; }).join('') +
        '</div>' +
        '<div class="icon-strip scroll-x" id="iconStrip"></div>' +
        '<p class="icon-rule-line" id="iconRuleLine">' + esc(iconCfg.rule) + ' <span class="ir-avoid">Tránh: ' + iconCfg.avoid.join(' ') + '</span></p>' +
        '</div>' +

        '<label class="editor-label" for="postEditor"><span>Nội dung bài đăng <small>(gõ sửa trực tiếp ở bất kỳ dòng nào)</small></span><span class="char-count" id="charCount"></span></label>' +
        '<textarea id="postEditor" class="post-editor" spellcheck="false"></textarea>' +
        '<div class="pronoun-tip" id="pronounTip" hidden></div>' +

        '<div class="addons">' +
        '<details class="addon" open id="addonOwn"><summary><i data-lucide="message-square-plus"></i> Thêm lời nhắn / câu chuyện riêng của tôi vào bài</summary>' +
        '<div class="addon-body">' +
        '<textarea id="ownText" rows="3" placeholder="VD: Nhà mình cũng từng như thế, bé Bơ đêm nào cũng dậy 2 lần…"></textarea>' +
        '<div class="addon-row">' +
        '<div class="seg seg-sm" role="radiogroup" id="ownPos"><button type="button" data-pos="head">Chèn đầu bài</button><button type="button" data-pos="tail" class="active">Chèn cuối bài</button></div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnInsertOwn"><i data-lucide="corner-down-left"></i> Chèn vào bài</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="btnInsertIntro"><i data-lucide="user-round"></i> Chèn lời giới thiệu của tôi</button>' +
        '</div></div></details>' +

        '<details class="addon" open id="addonPhone"><summary><i data-lucide="phone"></i> Số điện thoại / Zalo & chữ ký cuối bài</summary>' +
        '<div class="addon-body">' +
        '<label class="switch-row"><span class="switch"><input type="checkbox" id="phoneToggle"><span class="slider"></span></span>' +
        '<span><b>Đính kèm SĐT & chữ ký cuối bài</b><small id="phoneHint"></small></span></label>' +
        '<div class="form-grid compact">' +
        '<label class="field"><span>SĐT / Zalo của tôi</span><input id="phoneInput" type="tel" inputmode="tel" autocomplete="tel" placeholder="VD: 0912 345 678"></label>' +
        '<label class="field"><span>Chữ ký liên hệ</span><input id="sigInput" placeholder="Tư vấn viên Coway Vina chính hãng"></label>' +
        '</div></div></details>' +

        '<details class="addon" id="addonReplace"><summary><i data-lucide="replace"></i> Thay nhanh từ ngữ (VD: "con" → "bé Bơ")</summary>' +
        '<div class="addon-body"><div class="addon-row">' +
        '<input id="findText" placeholder="Từ cần thay"><input id="replaceText" placeholder="Thay bằng">' +
        '<button type="button" class="btn btn-ghost btn-sm" id="btnReplace"><i data-lucide="replace-all"></i> Thay tất cả</button>' +
        '</div></div></details>' +
        '</div>' +

        '<div class="editor-actions desktop-flex">' +
        '<button type="button" class="btn btn-primary btn-lg" data-action="copyPost"><i data-lucide="copy"></i> Copy Bài Đăng Hoàn Chỉnh</button>' +
        '<button type="button" class="btn btn-lg ' + (posted ? 'btn-success' : 'btn-ghost') + '" id="btnPosted"><i data-lucide="' + (posted ? 'badge-check' : 'circle') + '"></i> ' + (posted ? 'Đã đăng' : 'Đánh dấu Đã Đăng') + '</button>' +
        '</div>';
    } else {
      html += '<div class="pending-box"><i data-lucide="hourglass"></i><div><h3>Bài này đang chờ sản xuất nội dung</h3>' +
        '<p>Ý tưởng đã có trong bảng Master nhưng chưa có file bài viết. Bạn có thể tham khảo đòn bẩy tâm lý bên cạnh và quay lại sau khi Admin cập nhật.</p>' +
        (a.docFileName ? '<p class="muted">Ghi chú quản lý: ' + esc(a.docFileName) + '</p>' : '') + '</div></div>';
    }
    html += '</section>';

    /* ---- Prompt ảnh AI ---- */
    html += '<section class="panel panel-prompt" id="secPrompt">' +
      '<div class="panel-head"><h3><i data-lucide="image"></i> Tạo Prompt ảnh AI phù hợp với bài content này</h3></div>' +
      '<div class="scene-box"><div class="scene-head"><span><i data-lucide="scan-eye"></i> <b>Bối cảnh tự nhận diện</b> <small id="sceneSource"></small></span></div>' +
      '<textarea id="sceneInput" rows="2" aria-label="Bối cảnh ảnh"></textarea></div>' +
      '<div class="opt-group"><span class="opt-label">1. Phong cách</span><div class="chip-row scroll-x" id="optStyle"></div></div>' +
      '<div class="opt-group"><span class="opt-label">2. Định hướng hình ảnh</span><div class="chip-row scroll-x" id="optDirection"></div></div>' +
      '<div class="opt-group"><span class="opt-label">3. Đối tượng hướng tới</span><div class="chip-row scroll-x" id="optAudience"></div></div>' +
      '<div class="opt-2col">' +
      '<div class="opt-group"><span class="opt-label">4. Khung hình</span><div class="chip-row scroll-x" id="optRatio"></div></div>' +
      '<div class="opt-group"><span class="opt-label">Ngôn ngữ câu lệnh</span><div class="chip-row scroll-x" id="optLang"></div></div>' +
      '</div>' +
      '<label class="editor-label" for="promptOut"><span>Câu lệnh hoàn chỉnh <small>(có thể sửa thêm chữ)</small></span><span class="muted" id="promptHint"></span></label>' +
      '<textarea id="promptOut" class="prompt-out" spellcheck="false"></textarea>' +
      '<div class="prompt-actions">' +
      '<button type="button" class="btn btn-cyan btn-lg" data-action="copyPrompt"><i data-lucide="copy"></i> Copy Prompt Tạo Ảnh</button>' +
      '<button type="button" class="btn btn-ghost" data-action="openGemini"><i data-lucide="sparkles"></i> Copy & Mở Gemini tạo ảnh</button>' +
      '<button type="button" class="btn btn-ghost" data-action="openChatGPT"><i data-lucide="message-circle"></i> Copy & Mở ChatGPT</button>' +
      '<button type="button" class="btn btn-ghost" data-action="remix" id="btnRemix" hidden><i data-lucide="wand-sparkles"></i> AI Biến Tấu Câu Lệnh Mới</button>' +
      '</div>' +
      '<p class="hint" id="remixHint">Có Gemini API Key? <button type="button" class="link-btn" data-action="openProfile">Bật nút AI biến tấu trong Hồ sơ</button> (không bắt buộc).</p>' +
      '</section>';

    html += '</div>'; // col-left

    /* ---- Cột phải ---- */
    var recHours = recommendedHours(a);
    html += '<aside class="col-right" id="colRight">';
    html += '<section class="panel side-panel"><h4><i data-lucide="clock-3"></i> Khung giờ đăng của bài</h4>' +
      (a.bestPostingTime ? '<p class="time-main">' + esc(a.bestPostingTime) + '</p>' : '<p class="muted">File bài chưa ghi giờ riêng — dùng khung giờ vàng gợi ý dưới đây.</p>') +
      '<div class="time-chips">' + recHours.map(function (h) {
        return '<span class="time-chip"><i data-lucide="' + esc(h.icon || 'clock') + '"></i> <b>' + esc(h.time) + '</b> ' + esc(h.label) + '</span>';
      }).join('') + '</div></section>';

    if (a.photoGuide.length) {
      html += '<section class="panel side-panel"><h4><i data-lucide="camera"></i> Hướng dẫn chụp ảnh thật 10 giây</h4><ul class="guide-list">' +
        a.photoGuide.map(function (p) {
          var neg = /luu y|tranh|nguyen tac|tuyet doi/.test(C.norm(p.label));
          return '<li class="' + (neg ? 'is-warn' : '') + '">' + (p.label ? '<b>' + esc(p.label) + ':</b> ' : '') + esc(p.text) + '</li>';
        }).join('') + '</ul></section>';
    }

    html += '<section class="panel side-panel"><h4><i data-lucide="brain"></i> Hồ sơ đòn bẩy tâm lý</h4><dl class="profile-dl">' +
      (a.psychologicalLever ? '<dt>Đòn bẩy & cầu nối giải pháp</dt><dd>' + esc(a.psychologicalLever) + '</dd>' : '') +
      (a.productMentionRate ? '<dt>Tỷ lệ nhắc sản phẩm</dt><dd>' + esc(a.productMentionRate) + '</dd>' : '') +
      (a.stageGoal ? '<dt>Mục tiêu tâm lý của chặng</dt><dd>' + esc(a.stageGoal) + '</dd>' : '') +
      (a.meta ? '<dt>Thông tin bài</dt><dd>' + esc(a.meta) + '</dd>' : '') +
      a.psychProfile.map(function (p) { return (p.label ? '<dt>' + esc(p.label) + '</dt>' : '') + '<dd>' + esc(p.value) + '</dd>'; }).join('') +
      '</dl></section>';

    html += '<section class="panel side-panel" id="secReplies"><h4><i data-lucide="messages-square"></i> Kịch bản trả lời bình luận</h4>';
    if (a.commentReplies.length) {
      html += '<div class="reply-list">' + a.commentReplies.map(function (r, i) {
        return '<div class="reply-card">' +
          '<p class="reply-q"><span>Khách bình luận</span>' + esc(r.situation) + '</p>' +
          '<p class="reply-a"><span>Bạn đáp lại</span>' + C.escBr(r.reply) + '</p>' +
          (r.note ? '<p class="reply-note"><i data-lucide="sticky-note"></i> ' + esc(r.note) + '</p>' : '') +
          '<button type="button" class="btn btn-ghost btn-sm" data-copy-reply="' + i + '"><i data-lucide="copy"></i> Copy câu trả lời</button>' +
          '</div>';
      }).join('') + '</div>';
    } else {
      html += '<p class="muted">Chưa có kịch bản bình luận cho bài này.</p>';
    }
    html += '</section>';

    if (a.personalizationTips.length) {
      html += '<section class="panel side-panel"><h4><i data-lucide="lightbulb"></i> Gợi ý cá nhân hóa nhanh (sửa 20%)</h4><ul class="guide-list">' +
        a.personalizationTips.map(function (t) { return '<li>' + (t.label ? '<b>' + esc(t.label) + ':</b> ' : '') + C.escBr(t.text) + '</li>'; }).join('') +
        '</ul></section>';
    }
    if (a.alternativeHooks.length) {
      html += '<section class="panel side-panel"><h4><i data-lucide="sparkle"></i> Câu mở đầu (Hook) thay thế</h4><ol class="hook-list">' +
        a.alternativeHooks.map(function (h, i) { return '<li><span>' + esc(h) + '</span><button type="button" class="btn btn-ghost btn-xs" data-use-hook="' + (i + 1) + '">Dùng câu này</button></li>'; }).join('') +
        '</ol></section>';
    }
    html += '</aside></div>';

    html += '<div class="detail-footer">' +
      (hasContent ? '<button type="button" class="btn btn-primary btn-lg" data-action="copyPost"><i data-lucide="copy"></i> Copy Bài Đăng</button>' : '') +
      '<button type="button" class="btn btn-outline-cyan btn-lg" data-action="copyPrompt"><i data-lucide="image"></i> Copy Prompt Ảnh</button>' +
      '</div>';

    $('detailShell').innerHTML = html;
    bindDetail(a);
    C.icons($('detailShell'));
  }

  /* ---------- 6.1 Nạp một phiên bản vào trình soạn ---------- */
  function loadVariant(i, initial) {
    var a = articleById(S.detail.id);
    var d = S.detail;
    d.vIndex = i;
    if (a.isReady && a.variants.length) {
      var v = a.variants[i];
      var ed = editor();
      ed.value = v.text;
      d.origFirst = v.text.split(/\n\s*\n/)[0];
      d.hookIndex = 0;
      d.headInsert = '';
      d.phoneApplied = null;
      d.dirty = false;
      d.caret = null;
      document.querySelectorAll('#variantTabs [data-variant]').forEach(function (b) {
        b.classList.toggle('active', +b.getAttribute('data-variant') === i);
      });
      $('variantAud').innerHTML = v.audience ? '<i data-lucide="target"></i> ' + esc(v.audience) : '';
      renderVars(v.text);
      d.phoneOn = !C.isZeroBrand(a);
      $('phoneToggle').checked = d.phoneOn;
      updatePhoneHint(a);
      if (d.phoneOn) applyPhone();
      updateHookCount();
      updateCounters();
      updatePronounTip();
      C.icons($('secEditor'));
    }
    // Prompt ảnh: đặt mặc định theo phiên bản
    var def = IP.defaultsFor(a, i);
    d.p = { style: def.style, direction: def.direction, audience: def.audience, ratio: d.prefs.ratio, lang: d.prefs.lang };
    var sc = IP.sceneFor(a, i);
    d.scene = sc.vi;
    $('sceneInput').value = sc.vi;
    $('sceneSource').textContent = '· ' + sc.label;
    renderPromptOptions();
    composePrompt();
  }

  function updateHookCount() {
    var a = articleById(S.detail.id);
    var n = a.alternativeHooks.length;
    var el = $('hookCount');
    if (el) el.textContent = n ? (S.detail.hookIndex === 0 ? 'Gốc' : S.detail.hookIndex) + '/' + n : '';
  }

  function updateCounters() {
    var ed = editor();
    if (!ed) return;
    var t = ed.value;
    $('charCount').textContent = t.length + ' ký tự · ' + (t ? t.split('\n').length : 0) + ' dòng';
    autoGrow(ed);
  }

  function autoGrow(ed) {
    if (!ed) return;
    ed.style.height = 'auto';
    var max = C.isMobile() ? 9999 : 640;
    ed.style.height = Math.min(Math.max(ed.scrollHeight + 2, 220), max) + 'px';
  }

  /* ---------- 6.2 Biến ngữ cảnh [...] ---------- */
  function renderVars(text) {
    var box = $('varsBox');
    var seen = {};
    var tokens = [];
    var re = /\[([^\[\]\n]{2,80})\]/g, m;
    while ((m = re.exec(text))) {
      if (!seen[m[1]]) { seen[m[1]] = 1; tokens.push(m[1]); }
    }
    S.detail.vars = {};
    if (!tokens.length) { box.hidden = true; box.innerHTML = ''; return; }
    tokens.forEach(function (t) { S.detail.vars[t] = '[' + t + ']'; });
    box.hidden = false;
    box.innerHTML = '<div class="vars-head"><i data-lucide="brackets"></i> <b>Điền nhanh biến ngữ cảnh</b> <small>Thay đồng loạt vào bài</small></div>' +
      '<div class="vars-grid">' + tokens.map(function (t, i) {
        var opts = t.split('/').map(function (x) { return x.trim(); }).filter(Boolean);
        return '<label class="field"><span>[' + esc(t) + ']</span>' +
          '<input data-var="' + i + '" list="varList' + i + '" placeholder="' + esc(opts[0] || t) + '">' +
          '<datalist id="varList' + i + '">' + opts.map(function (o) { return '<option value="' + esc(o) + '">'; }).join('') + '</datalist></label>';
      }).join('') + '</div>';
    box.querySelectorAll('[data-var]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var token = tokens[+inp.getAttribute('data-var')];
        var oldVal = S.detail.vars[token];
        var newVal = inp.value.trim() || '[' + token + ']';
        var ed = editor();
        if (oldVal && ed.value.indexOf(oldVal) >= 0) ed.value = ed.value.split(oldVal).join(newVal);
        S.detail.vars[token] = newVal;
        updateCounters();
      });
    });
  }

  /* ---------- 6.3 Hook ---------- */
  function setHook(index) {
    var a = articleById(S.detail.id);
    var hooks = a.alternativeHooks;
    if (!hooks.length) return;
    var d = S.detail;
    var ed = editor();
    var text = ed.value;
    var prefix = '';
    if (d.headInsert && text.indexOf(d.headInsert + '\n\n') === 0) {
      prefix = d.headInsert + '\n\n';
      text = text.slice(prefix.length);
    }
    var parts = text.split(/\n\s*\n/);
    var current = parts[0];
    var next = index === 0 ? d.origFirst : hooks[index - 1];
    if (text.indexOf(current) === 0) text = next + text.slice(current.length);
    else text = next + '\n\n' + text;
    ed.value = prefix + text;
    d.hookIndex = index;
    updateHookCount();
    updateCounters();
    C.toast(index === 0 ? 'Đã trả về câu mở đầu gốc' : 'Đã đổi câu mở đầu (Hook ' + index + '/' + hooks.length + ')', 'info');
  }

  /* ---------- 6.4 SĐT & chữ ký ---------- */
  function currentContact() {
    return {
      phone: ($('phoneInput') && $('phoneInput').value.trim()) || '',
      signatureTitle: ($('sigInput') && $('sigInput').value.trim()) || '',
      name: S.detail.profile.name
    };
  }

  function applyPhone() {
    var ed = editor();
    var c = currentContact();
    var text = ed.value;
    var re = new RegExp(PHONE_RE_SRC + '[.…·_]{3,}', 'i');
    if (re.test(text)) {
      if (c.phone) {
        ed.value = text.replace(new RegExp(PHONE_RE_SRC + '[.…·_]{3,}[.…·_ ]*', 'gi'), '$1' + c.phone);
        S.detail.phoneApplied = { mode: 'placeholder', phone: c.phone };
      } else {
        S.detail.phoneApplied = null;
      }
    } else {
      var block = C.buildSignature({ name: c.name, phone: c.phone, signatureTitle: c.signatureTitle });
      if (block) {
        ed.value = text.replace(/\s+$/, '') + '\n\n' + block;
        S.detail.phoneApplied = { mode: 'sig', block: block };
      }
    }
    updateCounters();
  }

  function removePhone() {
    var ed = editor();
    var pa = S.detail.phoneApplied;
    if (!pa) return;
    if (pa.mode === 'placeholder') {
      ed.value = ed.value.replace(new RegExp(PHONE_RE_SRC + escRe(pa.phone), 'gi'), '$1' + DOTS);
    } else if (pa.mode === 'sig') {
      var idx = ed.value.lastIndexOf(pa.block);
      if (idx >= 0) ed.value = (ed.value.slice(0, idx).replace(/\s+$/, '') + ed.value.slice(idx + pa.block.length)).replace(/\s+$/, '');
    }
    S.detail.phoneApplied = null;
    updateCounters();
  }

  function updatePhoneHint(a) {
    var hint = $('phoneHint');
    var c = currentContact();
    if (C.isZeroBrand(a)) {
      hint.innerHTML = '<i data-lucide="info"></i> Bài phá băng 0% nhắc hãng: nên ẩn SĐT để kéo bình luận tự nhiên. Bạn vẫn có thể tự gạt BẬT nếu muốn.';
      hint.className = 'hint-zero';
    } else if (!c.phone) {
      hint.innerHTML = 'Bài giới thiệu giải pháp: tự BẬT. Nhập SĐT bên dưới để web điền vào đúng chỗ.';
      hint.className = 'hint-warn';
    } else {
      hint.textContent = 'Bài giới thiệu giải pháp: đã tự BẬT và điền SĐT của bạn vào đúng vị trí.';
      hint.className = 'hint-ok';
    }
    C.icons(hint);
  }

  /* ---------- 6.5 Xưng hô ---------- */
  var PRONOUN_RE = /(^|[\s,.!?(“"'])em(?=[\s,.!?)”"':;]|$)/g;
  function updatePronounTip() {
    var tip = $('pronounTip');
    if (!tip) return;
    var pr = (S.detail.profile.pronoun || 'em').trim();
    var t = editor().value;
    var count = (t.match(PRONOUN_RE) || []).length;
    if (pr && pr !== 'em' && count) {
      tip.hidden = false;
      tip.innerHTML = '<i data-lucide="user-round-pen"></i> Bài đang xưng "em" (' + count + ' chỗ). <button type="button" class="link-btn" id="btnPronoun">Đổi sang "' + esc(pr) + '"</button>';
      C.icons(tip);
      $('btnPronoun').onclick = function () {
        var ed = editor();
        ed.value = ed.value.replace(PRONOUN_RE, function (m0, pre) { return pre + pr; }).replace(/(^|[.!?]\s+|\n)em(?=\s)/g, function (m0, pre) { return pre + pr.charAt(0).toUpperCase() + pr.slice(1); });
        updateCounters();
        updatePronounTip();
        C.toast('Đã đổi xưng hô sang "' + pr + '"', 'success');
      };
    } else {
      tip.hidden = true;
    }
  }

  /* ---------- 6.6 Prompt ảnh ---------- */
  function chipsHtml(list, current, key) {
    return list.map(function (o) {
      return '<button type="button" class="chip chip-opt ' + (o.key === current ? 'active' : '') + '" data-opt="' + key + '" data-val="' + o.key + '">' +
        esc(o.label) + (o.hint ? ' <small>' + esc(o.hint) + '</small>' : '') + '</button>';
    }).join('');
  }

  function renderPromptOptions() {
    var p = S.detail.p;
    $('optStyle').innerHTML = chipsHtml(IP.STYLES, p.style, 'style');
    $('optDirection').innerHTML = chipsHtml(IP.DIRECTIONS, p.direction, 'direction');
    $('optAudience').innerHTML = chipsHtml(IP.AUDIENCES, p.audience, 'audience');
    $('optRatio').innerHTML = chipsHtml(IP.RATIOS, p.ratio, 'ratio');
    $('optLang').innerHTML = chipsHtml(IP.LANGS, p.lang, 'lang');
    var prof = C.getProfile();
    $('btnRemix').hidden = !prof.geminiKey;
    $('remixHint').hidden = !!prof.geminiKey;
  }

  function composePrompt() {
    var a = articleById(S.detail.id);
    var out = IP.compose(a, S.detail.vIndex, S.detail.p, $('sceneInput').value);
    $('promptOut').value = out;
    $('promptHint').textContent = S.detail.p.lang === 'en' ? 'Dòng "--ar" dành cho Midjourney' : 'Dán vào Gemini / ChatGPT';
    autoGrowPrompt();
  }

  function autoGrowPrompt() {
    var el = $('promptOut');
    el.style.height = 'auto';
    el.style.height = Math.min(Math.max(el.scrollHeight + 2, 180), C.isMobile() ? 9999 : 520) + 'px';
  }

  function jumpTo(secId) {
    var target = $(secId);
    if (!target) return;
    var body = $('detailBody');
    document.querySelectorAll('.detail-tabs [data-jump]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-jump') === secId);
    });
    if (C.isMobile()) {
      var head = document.querySelector('.detail-head').offsetHeight + document.querySelector('.detail-tabs').offsetHeight;
      body.scrollTo({ top: target.offsetTop - head + 2 - 8, behavior: 'smooth' });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      target.classList.add('flash');
      setTimeout(function () { target.classList.remove('flash'); }, 900);
    }
  }

  function togglePosted(a) {
    var on = C.posted.toggle(a.id);
    C.toast(on ? 'Đã đánh dấu bài ' + a.id + ' là ĐÃ ĐĂNG' : 'Đã bỏ đánh dấu đã đăng', on ? 'success' : 'info');
    ['btnPosted', 'btnPostedTop'].forEach(function (bid) {
      var b = $(bid);
      if (!b) return;
      b.className = b.className.replace(/\bbtn-(success|ghost)\b/g, '') + (on ? ' btn-success' : ' btn-ghost');
      b.innerHTML = '<i data-lucide="' + (on ? 'badge-check' : 'circle') + '"></i> ' + (on ? 'Đã đăng' : (bid === 'btnPosted' ? 'Đánh dấu Đã Đăng' : 'Đánh dấu đã đăng'));
      C.icons(b);
    });
  }

  /* ---------- 6.7 Gắn sự kiện trong cửa sổ chi tiết ---------- */
  function bindDetail(a) {
    var shell = $('detailShell');
    var profile = S.detail.profile;

    shell.querySelectorAll('[data-jump]').forEach(function (b) {
      b.addEventListener('click', function () { jumpTo(b.getAttribute('data-jump')); });
    });

    // Nút hành động chung (có ở cả cột trái và thanh neo đáy)
    shell.addEventListener('click', function (e) {
      var act = e.target.closest('[data-action]');
      if (act) {
        var action = act.getAttribute('data-action');
        var prompt = $('promptOut').value;
        if (action === 'copyPost') {
          C.copyText(editor().value, 'Đã copy bài đăng! Sẵn sàng dán lên Facebook/Zalo');
        } else if (action === 'copyPrompt') {
          C.copyText(prompt, 'Đã copy Prompt ảnh! Dán vào Gemini / ChatGPT để tạo ảnh');
        } else if (action === 'openGemini') {
          C.copyText(prompt, 'Đã copy Prompt — đang mở Gemini, chỉ cần dán vào ô chat');
          IP.openTarget('gemini', prompt);
        } else if (action === 'openChatGPT') {
          C.copyText(prompt, 'Đã copy Prompt — đang mở ChatGPT');
          IP.openTarget('chatgpt', prompt);
        } else if (action === 'remix') {
          var prof = C.getProfile();
          if (!prof.geminiKey) return;
          act.disabled = true;
          act.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Đang biến tấu…';
          C.icons(act);
          IP.remix(prompt, prof.geminiKey, prof.geminiModel).then(function (txt) {
            $('promptOut').value = txt;
            autoGrowPrompt();
            C.toast('AI đã viết câu lệnh mới', 'success');
          }).catch(function (err) {
            C.toast('Chưa biến tấu được (' + C.clip(err.message, 60) + '). Câu lệnh gốc vẫn dùng bình thường.', 'warn');
          }).then(function () {
            act.disabled = false;
            act.innerHTML = '<i data-lucide="wand-sparkles"></i> AI Biến Tấu Câu Lệnh Mới';
            C.icons(act);
          });
        } else if (action === 'openProfile') {
          openProfile(true);
        }
        return;
      }
      var cr = e.target.closest('[data-copy-reply]');
      if (cr) {
        var r = a.commentReplies[+cr.getAttribute('data-copy-reply')];
        if (r) C.copyText(r.reply, 'Đã copy câu trả lời bình luận');
        return;
      }
      var uh = e.target.closest('[data-use-hook]');
      if (uh && editor()) {
        setHook(+uh.getAttribute('data-use-hook'));
        jumpTo('secEditor');
        return;
      }
      var opt = e.target.closest('[data-opt]');
      if (opt) {
        var key = opt.getAttribute('data-opt');
        S.detail.p[key] = opt.getAttribute('data-val');
        if (key === 'ratio' || key === 'lang') {
          S.detail.prefs[key] = S.detail.p[key];
          C.store.set(C.KEYS.promptPrefs, S.detail.prefs);
        }
        renderPromptOptions();
        composePrompt();
      }
    });

    $('sceneInput').addEventListener('input', C.debounce(composePrompt, 200));

    if (!(a.isReady && a.variants.length)) return;

    var ed = editor();

    shell.querySelectorAll('[data-variant]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.getAttribute('data-variant');
        if (i === S.detail.vIndex) return;
        if (S.detail.dirty && !confirm('Chuyển sang ' + a.variants[i].label + ' sẽ thay nội dung bạn đã sửa. Tiếp tục?')) return;
        loadVariant(i);
        C.toast('Đã chuyển sang ' + a.variants[i].label, 'info');
      });
    });

    $('btnHook').addEventListener('click', function () {
      var n = a.alternativeHooks.length;
      if (!n) return;
      setHook((S.detail.hookIndex + 1) % (n + 1));
    });

    $('btnReset').addEventListener('click', function () {
      if (S.detail.dirty && !confirm('Khôi phục nội dung gốc của ' + a.variants[S.detail.vIndex].label + '?')) return;
      loadVariant(S.detail.vIndex);
      C.toast('Đã khôi phục bản gốc', 'info');
    });

    // Ghi nhớ vị trí con trỏ để chèn icon đúng chỗ (kể cả trên điện thoại)
    var saveCaret = function () { if (S.detail) S.detail.caret = { start: ed.selectionStart, end: ed.selectionEnd }; };
    ['keyup', 'click', 'select', 'blur', 'touchend'].forEach(function (ev) { ed.addEventListener(ev, saveCaret); });
    ed.addEventListener('input', function (e) {
      if (!S.detail) return;
      if (e.isTrusted) S.detail.dirty = true;
      saveCaret();
      updateCounters();
    });

    // Icon
    var iconTab = 'group';
    function drawIcons() {
      var list = iconTab === 'group' ? C.iconConfigFor(a.group).icons : (C.ICON_TABS.filter(function (t) { return t.key === iconTab; })[0] || {}).icons || [];
      $('iconStrip').innerHTML = list.map(function (ic) {
        return '<button type="button" class="emoji-btn" data-insert-icon="' + esc(ic) + '" aria-label="Chèn ' + esc(ic) + '">' + ic + '</button>';
      }).join('');
    }
    drawIcons();
    $('iconTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-icontab]');
      if (!b) return;
      iconTab = b.getAttribute('data-icontab');
      $('iconTabs').querySelectorAll('[data-icontab]').forEach(function (x) { x.classList.toggle('active', x === b); });
      drawIcons();
    });
    // mousedown chặn mất focus của khung soạn trên máy tính
    $('iconStrip').addEventListener('mousedown', function (e) { if (e.target.closest('[data-insert-icon]')) e.preventDefault(); });
    $('iconStrip').addEventListener('click', function (e) {
      var b = e.target.closest('[data-insert-icon]');
      if (!b) return;
      var pos = C.insertAtCaret(ed, b.getAttribute('data-insert-icon'), S.detail.caret);
      S.detail.caret = { start: pos, end: pos };
      S.detail.dirty = true;
    });

    // Content riêng
    var ownPos = 'tail';
    $('ownPos').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pos]');
      if (!b) return;
      ownPos = b.getAttribute('data-pos');
      $('ownPos').querySelectorAll('[data-pos]').forEach(function (x) { x.classList.toggle('active', x === b); });
    });
    function insertBlock(text) {
      text = String(text || '').trim();
      if (!text) return false;
      var val = ed.value;
      if (ownPos === 'head') {
        ed.value = text + '\n\n' + val;
        S.detail.headInsert = text;
      } else {
        var pa = S.detail.phoneApplied;
        if (pa && pa.mode === 'sig' && val.lastIndexOf(pa.block) >= 0) {
          var idx = val.lastIndexOf(pa.block);
          ed.value = val.slice(0, idx).replace(/\s+$/, '') + '\n\n' + text + '\n\n' + val.slice(idx);
        } else {
          ed.value = val.replace(/\s+$/, '') + '\n\n' + text;
        }
      }
      S.detail.dirty = true;
      updateCounters();
      return true;
    }
    $('btnInsertOwn').addEventListener('click', function () {
      if (insertBlock($('ownText').value)) {
        $('ownText').value = '';
        C.toast(ownPos === 'head' ? 'Đã chèn vào đầu bài' : 'Đã chèn vào cuối bài', 'success');
      } else C.toast('Hãy gõ lời nhắn / câu chuyện riêng trước', 'warn');
    });
    $('btnInsertIntro').addEventListener('click', function () {
      var intro = C.getProfile().intro;
      if (!intro) { C.toast('Bạn chưa lưu lời giới thiệu trong Hồ sơ', 'warn'); openProfile(true, 'intro'); return; }
      insertBlock(intro);
      C.toast('Đã chèn lời giới thiệu của bạn', 'success');
    });

    // SĐT & chữ ký
    $('phoneInput').value = profile.phone || '';
    $('sigInput').value = profile.signatureTitle || '';
    if (S.detail.phoneOn && !S.detail.phoneApplied) applyPhone();
    $('phoneToggle').addEventListener('change', function () {
      S.detail.phoneOn = this.checked;
      if (this.checked) {
        applyPhone();
        if (!currentContact().phone) C.toast('Nhập SĐT/Zalo để điền vào bài', 'warn');
      } else removePhone();
    });
    var onContactChange = C.debounce(function () {
      var prof = C.getProfile();
      prof.phone = $('phoneInput').value.trim();
      prof.signatureTitle = $('sigInput').value.trim();
      C.saveProfile(prof);
      S.detail.profile = prof;
      renderProfileLabel();
      if (S.detail.phoneOn) { removePhone(); applyPhone(); }
      updatePhoneHint(a);
    }, 350);
    $('phoneInput').addEventListener('input', onContactChange);
    $('sigInput').addEventListener('input', onContactChange);

    // Thay nhanh từ ngữ
    $('btnReplace').addEventListener('click', function () {
      var f = $('findText').value;
      var r = $('replaceText').value;
      if (!f) { C.toast('Nhập từ cần thay', 'warn'); return; }
      var count = ed.value.split(f).length - 1;
      if (!count) { C.toast('Không tìm thấy "' + f + '" trong bài', 'warn'); return; }
      ed.value = ed.value.split(f).join(r);
      S.detail.dirty = true;
      updateCounters();
      C.toast('Đã thay ' + count + ' chỗ', 'success');
    });

    // Đã đăng
    $('btnPosted').addEventListener('click', function () { togglePosted(a); });
    var top = $('btnPostedTop');
    if (top) top.addEventListener('click', function () { togglePosted(a); });

    // Cập nhật tab đang xem khi cuộn trên mobile
    var body = $('detailBody');
    body.addEventListener('scroll', C.debounce(function () {
      if (!C.isMobile()) return;
      var ids = ['secEditor', 'secPrompt', 'secReplies'];
      var headH = document.querySelector('.detail-head').offsetHeight + document.querySelector('.detail-tabs').offsetHeight;
      var cur = ids[0];
      ids.forEach(function (id) {
        var el = $(id);
        if (el && el.offsetTop - headH - 60 <= body.scrollTop) cur = id;
      });
      document.querySelectorAll('.detail-tabs [data-jump]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-jump') === cur);
      });
    }, 80));
  }

  /* =================================================================
   * 7. HỒ SƠ HP
   * =============================================================== */
  function openProfile(fromDetail, focusField) {
    var p = C.getProfile();
    var f = $('profileForm');
    $('profileGroupSelect').innerHTML = '<option value="">— Chưa chọn —</option>' + S.taxonomy.map(function (g) {
      return '<option value="' + esc(g.code) + '">' + esc(g.code + ' — ' + g.name) + '</option>';
    }).join('');
    ['name', 'phone', 'signatureTitle', 'pronoun', 'intro', 'myGroup', 'geminiKey', 'geminiModel'].forEach(function (k) {
      if (f[k]) f[k].value = p[k] || '';
    });
    if (!f.pronoun.value) f.pronoun.value = 'em';
    $('profileModal').hidden = false;
    $('profileModal').dataset.fromDetail = fromDetail ? '1' : '';
    document.body.classList.add('no-scroll');
    setTimeout(function () {
      var el = f[focusField || 'name'];
      if (el && !C.isMobile()) el.focus();
      if (focusField === 'geminiKey') f.querySelector('details').open = true;
    }, 50);
  }

  function closeProfile() {
    $('profileModal').hidden = true;
    if ($('detailModal').hidden && $('adminModal').hidden) document.body.classList.remove('no-scroll');
  }

  function bindProfileForm() {
    $('profileForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var p = C.getProfile();
      ['name', 'phone', 'signatureTitle', 'pronoun', 'intro', 'myGroup', 'geminiKey', 'geminiModel'].forEach(function (k) {
        if (f[k]) p[k] = String(f[k].value || '').trim();
      });
      if (!p.geminiModel) p.geminiModel = 'gemini-2.5-flash';
      C.saveProfile(p);
      closeProfile();
      renderProfileLabel();
      renderGroupCards();
      C.icons($('groupCards'));
      C.toast('Đã lưu hồ sơ HP trên máy này', 'success');
      if (S.detail) {
        S.detail.profile = p;
        if ($('phoneInput')) {
          $('phoneInput').value = p.phone;
          $('sigInput').value = p.signatureTitle;
          if (S.detail.phoneOn) { removePhone(); applyPhone(); }
          updatePhoneHint(articleById(S.detail.id));
          updatePronounTip();
        }
        renderPromptOptions();
      } else if (p.myGroup && !S.filters.group) {
        setFilter('group', p.myGroup);
      }
    });
  }

  /* =================================================================
   * 8. RENDER TỔNG & SỰ KIỆN TOÀN CỤC
   * =============================================================== */
  function renderAll() {
    renderProfileLabel();
    renderHero();
    renderGroupCards();
    renderGuide();
    renderLibrary();
    C.icons(document);
  }

  function bindGlobal() {
    // Tìm kiếm
    $('searchInput').addEventListener('input', C.debounce(function () {
      S.filters.q = $('searchInput').value;
      renderList();
    }, 120));

    $('groupChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-group]');
      if (b) setFilter('group', b.getAttribute('data-group'));
    });
    $('stageChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-stage]');
      if (b) setFilter('stage', b.getAttribute('data-stage'));
    });
    $('rateFilter').addEventListener('change', function () { setFilter('rate', this.value); });
    $('statusFilter').addEventListener('change', function () { setFilter('status', this.value); });
    $('postedFilter').addEventListener('change', function () { setFilter('posted', this.value); });
    $('resetFilters').addEventListener('click', resetFilters);
    $('btnToggleFilters').addEventListener('click', function () {
      var open = $('filterBar').classList.toggle('show-more');
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    document.querySelectorAll('[data-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.view = b.getAttribute('data-view');
        C.store.set(C.KEYS.view, S.view);
        document.querySelectorAll('[data-view]').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderList();
      });
    });

    // Mở bài & điều hướng (ủy quyền sự kiện)
    document.addEventListener('click', function (e) {
      var er = e.target.closest('#emptyReset');
      if (er) { resetFilters(); return; }
      var gt = e.target.closest('[data-goto-group]');
      if (gt) { gotoLibrary(gt.getAttribute('data-goto-group'), gt.getAttribute('data-goto-stage')); return; }
      var op = e.target.closest('[data-open]');
      if (op && !e.target.closest('#detailShell')) { openDetail(op.getAttribute('data-open')); return; }
      var ci = e.target.closest('[data-copy-icon]');
      if (ci) { C.copyText(ci.getAttribute('data-copy-icon'), 'Đã copy icon ' + ci.getAttribute('data-copy-icon')); return; }
      var cl = e.target.closest('[data-close]');
      if (cl) {
        var which = cl.getAttribute('data-close');
        if (which === 'detail') closeDetail();
        else if (which === 'profile') closeProfile();
        else if (which === 'admin' && root.Admin) root.Admin.close();
      }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        if (!$('detailModal').hidden) closeDetail();
        var top = $('library').getBoundingClientRect().top + root.pageYOffset - ($('topbar').offsetHeight + 4);
        root.scrollTo({ top: top, behavior: 'smooth' });
        setTimeout(function () { $('searchInput').focus(); $('searchInput').select(); }, 250);
        return;
      }
      if (e.key === 'Escape') {
        if (!$('manualCopy').hidden) { $('manualCopy').hidden = true; return; }
        if (!$('profileModal').hidden) { closeProfile(); return; }
        if (!$('adminModal').hidden && root.Admin) { root.Admin.close(); return; }
        if (!$('detailModal').hidden) { closeDetail(); return; }
      }
      if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('[data-open]')) {
        openDetail(e.target.getAttribute('data-open'));
      }
    });

    $('btnProfile').addEventListener('click', function () { openProfile(false); });
    $('heroProfile').addEventListener('click', function () { openProfile(false); });
    $('btnAdmin').addEventListener('click', function () {
      if (root.Admin) root.Admin.open();
      else C.toast('Không tải được cổng Admin trên trình duyệt này', 'error');
    });
    $('draftOpenAdmin').addEventListener('click', function () { if (root.Admin) { root.Admin.tab = 'publish'; root.Admin.open(); } });
    $('draftDiscard').addEventListener('click', function () {
      if (confirm('Bỏ bản nháp Admin trên máy này và xem lại bản đang chạy?')) { App.discardDraft(); C.toast('Đã quay về bản đang chạy', 'info'); }
    });

    // Đánh dấu menu đang xem
    var sections = ['overview', 'library', 'guide'];
    var onScroll = C.debounce(function () {
      var y = root.pageYOffset + $('topbar').offsetHeight + 80;
      var cur = sections[0];
      sections.forEach(function (id) { if ($(id).offsetTop <= y) cur = id; });
      document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === cur); });
      $('topbar').classList.toggle('scrolled', root.pageYOffset > 8);
    }, 60);
    root.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // Cuộn mượt có trừ chiều cao header
    document.querySelectorAll('a[href^="#"]').forEach(function (aEl) {
      aEl.addEventListener('click', function (e) {
        var id = aEl.getAttribute('href').slice(1);
        var t = id && $(id);
        if (!t) return;
        e.preventDefault();
        var top = t.getBoundingClientRect().top + root.pageYOffset - ($('topbar').offsetHeight + (id === 'overview' ? 60 : 4));
        root.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        try { root.history.replaceState(null, '', '#' + id); } catch (err) { /* bỏ qua */ }
      });
    });

    var reflow = C.debounce(function () {
      if (S.detail) { updateCounters(); autoGrowPrompt(); }
      renderProfileLabel();
      renderList();
    }, 200);
    root.addEventListener('resize', reflow);
    root.addEventListener('load', function () { C.icons(document); });
  }

  function resetFilters() {
    S.filters = { q: '', group: '', stage: '', rate: '', status: '', posted: '' };
    saveFilters();
    renderLibrary();
  }

  /** Thu gọn các khối hướng dẫn trên điện thoại để trang không quá dài */
  function setupAccordions() {
    if (C.isMobile()) {
      document.querySelectorAll('details.acc').forEach(function (d) { d.open = false; });
    }
  }

  function init() {
    loadData();
    var saved = C.store.get(C.KEYS.filters, null);
    if (saved) {
      ['group', 'stage', 'rate', 'status', 'posted'].forEach(function (k) { S.filters[k] = saved[k] || ''; });
      if (S.filters.group && !groupInfo(S.filters.group)) { S.filters.group = ''; S.filters.stage = ''; }
    } else {
      var p = C.getProfile();
      if (p.myGroup && groupInfo(p.myGroup)) S.filters.group = p.myGroup;
    }
    S.view = C.store.get(C.KEYS.view, 'grid') === 'table' ? 'table' : 'grid';
    document.querySelectorAll('[data-view]').forEach(function (x) { x.classList.toggle('active', x.getAttribute('data-view') === S.view); });
    bindGlobal();
    bindProfileForm();
    setupAccordions();
    renderAll();

    // Mở thẳng bài qua đường dẫn #bai-N1-C1-01 (gửi link bài cho đồng đội)
    var m = (root.location.hash || '').match(/^#bai-(.+)$/);
    if (m && articleById(decodeURIComponent(m[1]))) openDetail(decodeURIComponent(m[1]));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
