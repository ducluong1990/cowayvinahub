/* =====================================================================
 * COWAY CONTENT HUB — js/admin.js
 * PHẦN A: Bộ đọc tài liệu (CowayDocParser) — thuần logic, không phụ thuộc giao diện
 *   - Chuyển HTML (từ file Word qua Mammoth) hoặc Markdown/TXT thành các khối
 *   - Bóc tách: Bản A/B/C, 3 câu Hook, Cách chụp ảnh, Khung giờ đăng,
 *     Gợi ý cá nhân hóa, Bảng trả lời bình luận, Hồ sơ tâm lý
 *   - Đọc bảng Master (Excel/CSV) và gộp vào dữ liệu hiện có
 * PHẦN B: Cổng Admin (giao diện) — đăng nhập SHA-256, upload hàng ngày,
 *   thêm/sửa bài, xuất data.js, đẩy thẳng lên GitHub
 * ===================================================================== */
(function (root) {
  'use strict';

  /* ===================================================================
   * PHẦN A — BỘ ĐỌC TÀI LIỆU
   * ================================================================= */
  var P = {};

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }
  P.norm = norm;

  /** Làm sạch văn bản: khoảng trắng đặc biệt, dòng trống thừa */
  function cleanText(s) {
    return String(s || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** Bỏ ngoặc kép bao ngoài câu */
  function stripQuotes(s) {
    s = String(s || '').trim();
    var m = s.match(/^["“”'‘](.*)["“”'’]$/s);
    return m ? m[1].trim() : s;
  }
  P.stripQuotes = stripQuotes;

  /* ---------- A1. HTML -> KHỐI ---------- */

  function nodeText(node) {
    var out = '';
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.nodeType === 3) {
        out += ch.nodeValue;
      } else if (ch.nodeType === 1) {
        var tag = ch.tagName.toLowerCase();
        if (tag === 'br') out += '\n';
        else if (tag === 'p' || tag === 'div' || /^h\d$/.test(tag)) {
          var t = nodeText(ch);
          if (out && !/\n$/.test(out)) out += '\n';
          out += t + '\n';
        } else if (tag === 'li') {
          if (out && !/\n$/.test(out)) out += '\n';
          out += '- ' + nodeText(ch).trim() + '\n';
        } else if (tag === 'ul' || tag === 'ol') {
          out += nodeText(ch);
        } else {
          out += nodeText(ch);
        }
      }
    }
    return out;
  }

  /** Lấy phần chữ in đậm đứng đầu khối (VD: "Góc chụp tự nhiên nhất:") */
  function leadBold(el) {
    var kids = el.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.nodeType === 3) {
        if (ch.nodeValue.replace(/\u00a0/g, ' ').trim()) return '';
        continue;
      }
      if (ch.nodeType === 1) {
        var tag = ch.tagName.toLowerCase();
        if (tag === 'strong' || tag === 'b') return cleanText(nodeText(ch));
        if (tag === 'a' || tag === 'span' || tag === 'em' || tag === 'i') {
          var inner = leadBold(ch);
          if (inner) return inner;
          if (cleanText(nodeText(ch))) return '';
        }
        return '';
      }
    }
    return '';
  }

  function liOwnText(li) {
    var out = '';
    var kids = li.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.nodeType === 1 && /^(ul|ol)$/i.test(ch.tagName)) continue;
      if (ch.nodeType === 3) out += ch.nodeValue;
      else if (ch.nodeType === 1) {
        if (ch.tagName.toLowerCase() === 'br') out += '\n';
        else out += nodeText(ch);
      }
    }
    return cleanText(out);
  }

  function walkHtml(el, blocks) {
    var kids = el.children || [];
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      var tag = ch.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        var ht = cleanText(nodeText(ch));
        if (ht) blocks.push({ t: 'h', level: Math.min(parseInt(tag.charAt(1), 10), 3), text: ht });
      } else if (tag === 'p') {
        var pt = cleanText(nodeText(ch));
        if (pt) blocks.push({ t: 'p', text: pt, lead: leadBold(ch) });
      } else if (tag === 'ul' || tag === 'ol') {
        walkList(ch, blocks, tag === 'ol', 0);
      } else if (tag === 'table') {
        var rows = [];
        var trs = ch.querySelectorAll('tr');
        for (var r = 0; r < trs.length; r++) {
          var cells = [];
          var tds = trs[r].children;
          for (var c = 0; c < tds.length; c++) {
            if (/^t[dh]$/i.test(tds[c].tagName)) cells.push(cleanText(nodeText(tds[c])));
          }
          if (cells.some(function (x) { return x; })) rows.push(cells);
        }
        if (rows.length) blocks.push({ t: 'table', rows: rows });
      } else {
        walkHtml(ch, blocks);
      }
    }
  }

  function walkList(listEl, blocks, ordered, depth) {
    var items = listEl.children || [];
    for (var i = 0; i < items.length; i++) {
      var li = items[i];
      if (li.tagName.toLowerCase() !== 'li') continue;
      var text = liOwnText(li);
      if (text) blocks.push({ t: 'li', ordered: ordered, depth: depth, text: text, lead: leadBold(li) });
      var subs = li.children || [];
      for (var s = 0; s < subs.length; s++) {
        var st = subs[s].tagName.toLowerCase();
        if (st === 'ul' || st === 'ol') walkList(subs[s], blocks, st === 'ol', depth + 1);
      }
    }
  }

  /**
   * htmlToBlocks(html, parseHTML)
   * parseHTML: hàm nhận chuỗi HTML trả về Document (trình duyệt dùng DOMParser)
   */
  P.htmlToBlocks = function (html, parseHTML) {
    var doc = parseHTML('<!DOCTYPE html><html><body>' + html + '</body></html>');
    var blocks = [];
    walkHtml(doc.body || doc.documentElement, blocks);
    return blocks;
  };

  /* ---------- A2. MARKDOWN / TXT -> KHỐI ---------- */

  function unMd(s) {
    return String(s || '')
      .replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?!\w)/g, '$1$2')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&');
  }

  function mdLead(s) {
    var m = String(s).replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g, '$1').match(/^\s*\*\*(.+?)\*\*/);
    return m ? unMd(m[1]).trim() : '';
  }

  P.mdToBlocks = function (md) {
    var lines = String(md || '').replace(/\r/g, '').split('\n');
    var blocks = [];
    var para = [];
    var paraLead = '';

    function flush() {
      if (para.length) {
        var txt = cleanText(para.join('\n'));
        if (txt) blocks.push({ t: 'p', text: txt, lead: paraLead });
      }
      para = [];
      paraLead = '';
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.replace(/\s+$/, '');
      var q = line.match(/^\s*>\s?(.*)$/);
      if (q) line = q[1];

      if (/^\s*<table/i.test(line)) {
        flush();
        var html = line;
        while (!/<\/table>/i.test(html) && i + 1 < lines.length) { i++; html += '\n' + lines[i]; }
        var rows = [];
        var trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi, tr;
        while ((tr = trRe.exec(html))) {
          var cells = [];
          var cRe = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi, cm;
          while ((cm = cRe.exec(tr[1]))) {
            cells.push(cleanText(unMd(cm[1].replace(/<\/p>\s*<p>/gi, '\n').replace(/<br\s*\/?>/gi, '\n'))));
          }
          if (cells.length) rows.push(cells);
        }
        if (rows.length) blocks.push({ t: 'table', rows: rows });
        continue;
      }

      if (!line.trim()) { flush(); continue; }

      var h = line.match(/^\s*(#{1,6})\s+(.*)$/);
      if (h) {
        flush();
        blocks.push({ t: 'h', level: Math.min(h[1].length, 3), text: cleanText(unMd(h[2])) });
        continue;
      }

      if (/^\s*\|/.test(line)) {
        flush();
        var trows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          var l = lines[i].trim();
          if (!/^\|?\s*:?-{2,}/.test(l.replace(/\|/g, '').trim() ? l : '')) {
            if (!/^\|?[\s:\-|]+\|?$/.test(l)) {
              var cells2 = l.replace(/\\\|/g, '\u0001').replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) {
                return cleanText(unMd(c.replace(/\u0001/g, '|').replace(/<br\s*\/?>/gi, '\n')));
              });
              trows.push(cells2);
            }
          }
          i++;
        }
        i--;
        if (trows.length) blocks.push({ t: 'table', rows: trows });
        continue;
      }

      var li = line.match(/^(\s*)[-*+•]\s+(.*)$/);
      var ol = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
      if (li || ol) {
        flush();
        var m = li || ol;
        blocks.push({
          t: 'li',
          ordered: !!ol,
          depth: Math.floor(m[1].replace(/\t/g, '  ').length / 2),
          text: cleanText(unMd(m[2])),
          lead: mdLead(m[2])
        });
        continue;
      }

      if (!para.length) paraLead = mdLead(line);
      para.push(unMd(line.replace(/\s{2,}$/, '')));
    }
    flush();
    return blocks;
  };

  /* ---------- A3. KHỐI -> CẤU TRÚC BÀI VIẾT ---------- */

  function sectionType(text) {
    var n = norm(text);
    if (/content dang ngay|noi dung bai dang|bai dang ngay|^\d+[.)]?\s*content\b/.test(n)) return 'content';
    if (/ca nhan hoa|tra loi binh luan|sua 20|binh luan/.test(n)) return 'personal';
    if (/chup anh|anh thuc te|hinh anh di kem/.test(n)) return 'photo';
    if (/ho so tam ly|tam ly hoc|muc tieu chien luoc|muc tieu chuyen doi|goc tiep can/.test(n)) return 'profile';
    return 'other';
  }

  function splitLead(b) {
    var text = b.text || '';
    var lead = (b.lead || '').trim();
    if (lead && text.indexOf(lead) === 0) {
      return {
        label: lead.replace(/[:：]\s*$/, '').trim(),
        text: text.slice(lead.length).replace(/^\s*[:：\-–—]\s*/, '').trim()
      };
    }
    var m = text.match(/^([^:"“\n]{3,70}):\s+([\s\S]+)$/);
    if (m && !/[.!?]/.test(m[1])) return { label: m[1].trim(), text: m[2].trim() };
    return { label: '', text: text.trim() };
  }

  function isReplyTable(rows) {
    if (!rows || !rows.length || rows[0].length < 2) return false;
    var head = norm(rows[0].join(' '));
    return /binh luan|tra loi|dap lai|phan hoi|tinh huong/.test(head) && !/hang muc|vi tri can bien tau/.test(head);
  }

  function parseReply(situation, reply) {
    var r = String(reply || '').trim();
    var note = '';
    var m = r.match(/^([\s\S]*?["”])\s*\(([\s\S]+)\)\.?\s*$/);
    if (m) { r = m[1]; note = m[2].trim(); }
    return { situation: stripQuotes(situation), reply: stripQuotes(r), note: note };
  }

  function parseVariantHeading(t) {
    t = String(t || '').trim();
    var m = t.match(/^(B[aả]n\s+[A-Z0-9]{1,2}\b|Phi[eê]n\s*b[aả]n\s*\d+|Version\s*\d+)/i);
    var label = m ? m[1].replace(/\s+/g, ' ') : t.split(/\s[—–]\s|:/)[0].trim();
    if (label.length > 40) label = label.slice(0, 38) + '…';
    var rest = t.slice(m ? m[0].length : label.length).replace(/^\s*[—–:\-]\s*/, '').trim();
    return { label: label, audience: rest };
  }

  function joinParts(parts) {
    var out = '';
    var prevList = false;
    parts.forEach(function (p) {
      var isList = p.kind === 'li' || /^[-•]\s/.test(p.text);
      var line = p.kind === 'li' ? (p.ordered ? (p.n + '. ') : '- ') + p.text : p.text;
      if (out) out += (isList && prevList) ? '\n' : '\n\n';
      out += line;
      prevList = isList;
    });
    return cleanText(out);
  }

  /**
   * parseArticle(blocks) — trả về các trường chi tiết của bài viết
   */
  P.parseArticle = function (blocks) {
    var res = {
      docTitle: '',
      meta: '',
      variants: [],
      variantNote: '',
      alternativeHooks: [],
      photoGuide: [],
      bestPostingTime: '',
      personalizationTips: [],
      commentReplies: [],
      psychProfile: []
    };
    var sec = 'head';
    var cur = null;
    var hookMode = false;
    var olCounter = 0;
    var metaParts = [];

    blocks.forEach(function (b) {
      if (b.t === 'h') {
        var st = sectionType(b.text);
        if (b.level === 1 && !res.docTitle) { res.docTitle = b.text; return; }
        var numbered = /^\s*\d+[.)]\s/.test(b.text);
        if (b.level <= 2 || (numbered && st !== 'other')) {
          sec = st === 'other' && sec === 'head' ? 'head' : st;
          if (st === 'other' && b.level <= 2) sec = 'other';
          cur = null;
          hookMode = false;
          return;
        }
        if (sec === 'content') {
          var vh = parseVariantHeading(b.text);
          cur = { label: vh.label, audience: vh.audience, parts: [] };
          res.variants.push(cur);
          olCounter = 0;
          return;
        }
        hookMode = /cau mo dau|hook/.test(norm(b.text));
        return;
      }

      var sl = b.text != null ? splitLead(b) : { label: '', text: '' };
      var nText = norm(b.text || '');

      if (sec === 'head') {
        if (b.t !== 'table' && b.text) metaParts.push(b.text.replace(/\s*\|\s*/g, ' · '));
        return;
      }

      if (sec === 'content') {
        if (b.t === 'table') {
          var tt = b.rows.map(function (r) { return r.join(' | '); }).join('\n');
          if (cur) cur.parts.push({ kind: 'p', text: tt });
          return;
        }
        if (!cur) {
          res.variantNote = (res.variantNote ? res.variantNote + '\n' : '') + b.text;
          return;
        }
        if (b.t === 'li') {
          olCounter = b.ordered ? olCounter + 1 : 0;
          cur.parts.push({ kind: 'li', ordered: b.ordered, n: olCounter, text: b.text });
        } else {
          olCounter = 0;
          cur.parts.push({ kind: 'p', text: b.text });
        }
        return;
      }

      if (sec === 'photo') {
        if (b.t === 'table') {
          b.rows.forEach(function (r, ri) {
            if (ri === 0 && r.length > 1 && /hang muc|goc chup|noi dung/.test(norm(r.join(' ')))) return;
            res.photoGuide.push({ label: r[0] || '', text: r.slice(1).join(' — ') });
          });
          return;
        }
        if (b.text) res.photoGuide.push({ label: sl.label, text: sl.text });
        return;
      }

      if (sec === 'personal' || sec === 'other' || sec === 'profile') {
        // Bảng trả lời bình luận (có thể nằm ở mục 3 hoặc mục 4)
        if (b.t === 'table') {
          hookMode = false;
          if (isReplyTable(b.rows)) {
            b.rows.slice(1).forEach(function (r) {
              if (r[0] || r[1]) res.commentReplies.push(parseReply(r[0], r[1]));
            });
            return;
          }
          if (sec === 'profile') {
            b.rows.forEach(function (r, ri) {
              if (ri === 0 && /hang muc|phan tich/.test(norm(r.join(' ')))) return;
              if (r.length >= 2) res.psychProfile.push({ label: r[0], value: r.slice(1).join(' — ') });
              else if (r[0]) res.psychProfile.push({ label: '', value: r[0] });
            });
            return;
          }
          b.rows.forEach(function (r, ri) {
            if (ri === 0 && /vi tri|chi tiet goc|goi y/.test(norm(r.join(' ')))) return;
            if (/cau mo dau|hook/.test(norm(r[0])) && !res.alternativeHooks.length) {
              var last = r[r.length - 1] || '';
              last.split('\n').forEach(function (line) {
                var l = line.replace(/^\s*[-•]\s*/, '').trim();
                if (l && l.length > 12) res.alternativeHooks.push(stripQuotes(l));
              });
            }
            res.personalizationTips.push({
              label: r[0] || '',
              text: r.length > 2 ? ('Gốc: ' + r[1] + '\n→ ' + r.slice(2).join(' ')) : (r[1] || '')
            });
          });
          return;
        }

        if (hookMode) {
          if (b.t === 'li' && (b.ordered || /^["“”]/.test(b.text) || b.depth > 0)) {
            res.alternativeHooks.push(stripQuotes(b.text));
            return;
          }
          hookMode = false;
        }

        if (/cau mo dau|cau hook|\bhook\b/.test(norm(sl.label || b.text.slice(0, 80)))) {
          hookMode = true;
          if (sl.text && /["“]/.test(sl.text) && sl.text.length > 15) {
            (sl.text.match(/["“][^"“”]{12,}["”]/g) || []).forEach(function (h) {
              res.alternativeHooks.push(stripQuotes(h));
            });
          }
          return;
        }

        if (/gio dang|khung gio|thoi diem dang/.test(norm(sl.label)) || (!sl.label && /^gio dang|^khung gio/.test(nText))) {
          res.bestPostingTime = sl.text || b.text;
          return;
        }

        if (sec === 'profile') {
          res.psychProfile.push({ label: sl.label, value: sl.text });
          return;
        }
        if (b.text && !/^goi y doi dap/.test(nText)) {
          res.personalizationTips.push({ label: sl.label, text: sl.text });
        }
      }
    });

    res.meta = metaParts.join(' · ');
    res.variants = res.variants.map(function (v) {
      return { label: v.label, audience: v.audience, text: joinParts(v.parts) };
    }).filter(function (v) { return v.text; });

    // Khung giờ dự phòng: tìm trong toàn bộ tài liệu
    if (!res.bestPostingTime) {
      for (var i = 0; i < blocks.length; i++) {
        var bb = blocks[i];
        if (bb.text && /gio dang|khung gio dang/.test(norm(bb.text.slice(0, 60)))) {
          res.bestPostingTime = splitLead(bb).text || bb.text;
          break;
        }
      }
    }
    return res;
  };

  /* ---------- A4. KHỚP TÀI LIỆU VỚI BÀI TRONG MASTER ---------- */

  P.extractId = function (fileName) {
    var m = String(fileName || '').match(/\bN\d+-C\d+-\d+\b/i);
    return m ? m[0].toUpperCase() : '';
  };

  P.baseName = function (fileName) {
    return String(fileName || '').split(/[\\/]/).pop().replace(/\.(docx|md|markdown|txt)$/i, '').trim();
  };

  /**
   * Tìm bài viết khớp với tài liệu: theo Mã ID trong tên file -> theo
   * "Tên File Tài Liệu" -> theo tên ý tưởng nằm trong tên file / tiêu đề.
   */
  P.matchArticle = function (fileName, parsed, articles) {
    var base = P.baseName(fileName);
    var id = P.extractId(base);
    if (id) {
      var byId = articles.filter(function (a) { return String(a.id).toUpperCase() === id; })[0];
      return { id: id, article: byId || null, by: 'id' };
    }
    var nb = norm(base);
    var byFile = articles.filter(function (a) { return a.docFileName && norm(a.docFileName) === nb; })[0];
    if (byFile) return { id: byFile.id, article: byFile, by: 'file' };
    var nt = norm(parsed && parsed.docTitle);
    var cands = articles.filter(function (a) {
      var t = norm(a.title);
      return t && t.length > 8 && (nb.indexOf(t) >= 0 || (nt && nt.indexOf(t) >= 0));
    }).sort(function (a, b) { return norm(b.title).length - norm(a.title).length; });
    if (cands.length) return { id: cands[0].id, article: cands[0], by: 'title' };
    return { id: '', article: null, by: 'none' };
  };

  /** Đoán thông tin bài mới từ tên file khi Mã ID chưa có trong Master */
  P.guessNewArticle = function (id, fileName, parsed) {
    var base = P.baseName(fileName);
    var g = id.match(/^N(\d+)-C(\d+)-(\d+)$/i);
    var parts = base.split(/\s+-\s+/);
    var title = parts.length > 1 ? parts[parts.length - 1] : base;
    title = title.replace(/\s+V\d+$/i, '').trim();
    if (!title && parsed && parsed.docTitle) title = parsed.docTitle.split(':').pop().trim();
    var gnum = g ? (g[1].length < 2 ? '0' + g[1] : g[1]) : '99';
    return {
      id: id,
      group: 'Nhóm ' + gnum,
      stage: 'Chặng ' + (g ? parseInt(g[2], 10) : 1),
      orderInStage: g ? parseInt(g[3], 10) : 1,
      isReady: true,
      title: title,
      psychologicalLever: '',
      productMentionRate: '',
      stageGoal: '',
      docFileName: base
    };
  };

  /* ---------- A5. ĐỌC BẢNG MASTER (dạng mảng 2 chiều) ---------- */

  var COLUMN_MAP = [
    ['id', /ma id|^id$|ma bai/],
    ['group', /nhom doi tuong|^nhom$/],
    ['stage', /chang lo trinh|^chang$/],
    ['orderInStage', /stt/],
    ['isReady', /da len content|tick|trang thai/],
    ['title', /ten y tuong|tieu de|ten bai/],
    ['psychologicalLever', /don bay/],
    ['productMentionRate', /ty le nhac|ti le nhac/],
    ['stageGoal', /muc tieu tam ly|muc tieu chang/],
    ['docFileName', /ten file|ghi chu quan ly/],
    ['imagePrompt', /prompt anh/],
    ['bestPostingTime', /khung gio|gio dang/]
  ];

  function parseBool(v) {
    if (v === true || v === 1) return true;
    var n = norm(v);
    return n === 'true' || n === 'x' || n === '✓' || n === '✔' || n === 'co' || n === 'yes' || n === '1' || n === 'da xong' || n === 'roi';
  }

  P.isTemplateRow = function (row) {
    return /\[\s*dong mau/i.test(norm(row.title)) || /\[\s*dong mau/i.test(norm(row.stage));
  };

  /** rows2d: mảng các hàng (mảng ô). Trả về { rows, skipped, headerMissing } */
  P.parseMasterRows = function (rows2d) {
    var headerIdx = -1;
    for (var i = 0; i < Math.min(rows2d.length, 15); i++) {
      var joined = norm((rows2d[i] || []).join(' | '));
      if (/ma id/.test(joined) || (/nhom/.test(joined) && /chang/.test(joined))) { headerIdx = i; break; }
    }
    if (headerIdx < 0) return { rows: [], skipped: 0, headerMissing: true };
    var header = rows2d[headerIdx].map(function (h) { return norm(h); });
    var colOf = {};
    COLUMN_MAP.forEach(function (cm) {
      for (var c = 0; c < header.length; c++) {
        if (colOf[cm[0]] == null && cm[1].test(header[c])) { colOf[cm[0]] = c; break; }
      }
    });
    var out = [];
    var skipped = 0;
    for (var r = headerIdx + 1; r < rows2d.length; r++) {
      var row = rows2d[r] || [];
      var get = function (k) {
        var c = colOf[k];
        var v = c == null ? '' : row[c];
        return v == null ? '' : (typeof v === 'string' ? v.trim() : v);
      };
      var id = String(get('id') || '').trim();
      if (!id) continue;
      var item = {
        id: id,
        group: String(get('group') || ''),
        stage: String(get('stage') || ''),
        orderInStage: parseInt(get('orderInStage'), 10) || 0,
        isReady: parseBool(get('isReady')),
        title: String(get('title') || ''),
        psychologicalLever: String(get('psychologicalLever') || ''),
        productMentionRate: String(get('productMentionRate') || ''),
        stageGoal: String(get('stageGoal') || ''),
        docFileName: String(get('docFileName') || '')
      };
      var ip = String(get('imagePrompt') || '');
      if (ip) item.imagePrompt = ip;
      var bt = String(get('bestPostingTime') || '');
      if (bt) item.bestPostingTimeMaster = bt;
      if (P.isTemplateRow(item)) { skipped++; continue; }
      out.push(item);
    }
    return { rows: out, skipped: skipped, headerMissing: false };
  };

  /** Đọc CSV đơn giản (có hỗ trợ ngoặc kép) thành mảng 2 chiều */
  P.parseCSV = function (text) {
    var rows = [], row = [], cell = '', inQ = false;
    text = String(text || '').replace(/^\uFEFF/, '');
    var sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
        } else cell += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };

  /* ---------- A6. GỘP DỮ LIỆU ---------- */

  var MASTER_FIELDS = ['group', 'stage', 'orderInStage', 'isReady', 'title', 'psychologicalLever', 'productMentionRate', 'stageGoal', 'docFileName', 'imagePrompt'];
  var CONTENT_FIELDS = ['meta', 'variants', 'variantNote', 'alternativeHooks', 'photoGuide', 'bestPostingTime', 'personalizationTips', 'commentReplies', 'psychProfile'];

  P.CONTENT_FIELDS = CONTENT_FIELDS;

  P.hasContent = function (a) {
    return !!(a && a.variants && a.variants.length);
  };

  /** Gộp các hàng Master vào danh sách bài (giữ nguyên nội dung chi tiết đã có) */
  P.mergeMaster = function (articles, masterRows, stamp) {
    var byId = {};
    articles.forEach(function (a) { byId[a.id] = a; });
    var stats = { added: [], updated: [], same: 0 };
    masterRows.forEach(function (row) {
      var ex = byId[row.id];
      if (!ex) {
        var na = {};
        MASTER_FIELDS.forEach(function (f) { if (row[f] != null) na[f] = row[f]; });
        na.id = row.id;
        if (row.bestPostingTimeMaster) na.bestPostingTime = row.bestPostingTimeMaster;
        na.isReady = false;
        na.masterReady = !!row.isReady;
        na.updatedAt = stamp;
        articles.push(na);
        byId[row.id] = na;
        stats.added.push(row.id);
        return;
      }
      var changed = false;
      MASTER_FIELDS.forEach(function (f) {
        if (f === 'isReady') return;
        if (row[f] == null || row[f] === '') return;
        if (String(ex[f] == null ? '' : ex[f]) !== String(row[f])) { ex[f] = row[f]; changed = true; }
      });
      if (!!ex.masterReady !== !!row.isReady) { ex.masterReady = !!row.isReady; changed = true; }
      var ready = !!row.isReady && P.hasContent(ex);
      if (!!ex.isReady !== ready) { ex.isReady = ready; changed = true; }
      if (row.bestPostingTimeMaster && !ex.bestPostingTime) { ex.bestPostingTime = row.bestPostingTimeMaster; changed = true; }
      if (changed) { ex.updatedAt = stamp; stats.updated.push(row.id); } else stats.same++;
    });
    return stats;
  };

  /** Gán nội dung chi tiết đã bóc tách vào bài viết */
  P.applyContent = function (article, parsed, sourceFile, stamp) {
    CONTENT_FIELDS.forEach(function (f) {
      if (parsed[f] != null) article[f] = parsed[f];
    });
    article.sourceFile = sourceFile;
    article.isReady = P.hasContent(article);
    article.updatedAt = stamp;
    return article;
  };

  /** Sắp xếp bài: Nhóm -> Chặng -> STT */
  P.sortArticles = function (articles) {
    function gnum(a) { var m = String(a.group).match(/(\d+)/); return m ? parseInt(m[1], 10) : 999; }
    function snum(a) { var m = String(a.stage).match(/ch[aặ]ng\s*(\d+)/i); return m ? parseInt(m[1], 10) : 99; }
    return articles.sort(function (a, b) {
      return gnum(a) - gnum(b) || snum(a) - snum(b) || (a.orderInStage || 0) - (b.orderInStage || 0) || String(a.id).localeCompare(String(b.id));
    });
  };

  /** Liệt kê khóa Nhóm/Chặng để phát hiện nhóm/chặng mới */
  P.taxonomyKeys = function (articles) {
    var groups = {}, stages = {};
    articles.forEach(function (a) {
      var gm = String(a.group).match(/nh[oó]m\s*0*(\d+)/i);
      var gk = gm ? 'Nhóm ' + (gm[1].length < 2 ? '0' + gm[1] : gm[1]) : String(a.group);
      groups[gk] = true;
      stages[gk + ' › ' + String(a.stage).trim()] = true;
    });
    return { groups: Object.keys(groups), stages: Object.keys(stages) };
  };

  /** Xuất nội dung file data.js */
  P.serializeData = function (data) {
    return '/* =====================================================================\n' +
      ' * COWAY CONTENT HUB — js/data.js\n' +
      ' * Kho dữ liệu trung tâm: Nhóm, Chặng, Bài viết & Cấu hình.\n' +
      ' * File này được Cổng Admin xuất tự động. Phiên bản: ' + data.version + '\n' +
      ' * Cập nhật: ' + data.updatedAt + '\n' +
      ' * Cách cập nhật: thả đè file này vào thư mục js/ trên GitHub.\n' +
      ' * ===================================================================== */\n' +
      'window.COWAY_DATA = ' + JSON.stringify(data, null, 1) + ';\n';
  };

  root.CowayDocParser = P;

  /* ===================================================================
   * PHẦN B — CỔNG ADMIN (chỉ chạy trong trình duyệt)
   * ================================================================= */
  if (typeof document === 'undefined' || !root.Common) return;

  var C = root.Common;
  var esc = C.esc;

  var A = {
    loggedIn: false,
    tab: 'upload',
    pending: null,      // kết quả xử lý file đang chờ áp dụng
    editingId: null,    // bài đang sửa
    manageQuery: ''
  };

  function getData() { return root.App.getData(); }

  /**
   * Thông tin đăng nhập: mặc định lấy từ data.js (config.adminUser/adminHash).
   * Nếu Admin vừa đổi mật khẩu trên máy này (chưa xuất bản) thì dùng bản
   * lưu tạm trên máy, cho tới khi có data.js mới hơn được xuất bản.
   */
  function getCred() {
    var override = C.store.get(C.KEYS.adminCred, null);
    var cfg = (getData().config || {});
    if (override && override.hash && String(override.version || '') >= String(getData().version || '')) return override;
    return { user: cfg.adminUser || 'admin', hash: cfg.adminHash || '' };
  }

  function isLogged() {
    try { return root.sessionStorage.getItem('coway_admin_session') === '1'; } catch (e) { return A.loggedIn; }
  }

  function setLogged(v) {
    A.loggedIn = v;
    try {
      if (v) root.sessionStorage.setItem('coway_admin_session', '1');
      else root.sessionStorage.removeItem('coway_admin_session');
    } catch (e) { /* bỏ qua */ }
  }

  function modal() { return document.getElementById('adminModal'); }
  function body() { return document.getElementById('adminBody'); }

  A.open = function () {
    var m = modal();
    m.hidden = false;
    document.body.classList.add('no-scroll');
    render();
  };

  A.close = function () {
    modal().hidden = true;
    document.body.classList.remove('no-scroll');
  };

  /* ---------- B1. GIAO DIỆN ĐĂNG NHẬP ---------- */
  function renderLogin() {
    body().innerHTML =
      '<form class="admin-login" id="adminLoginForm" autocomplete="on">' +
      '<div class="admin-login-icon"><i data-lucide="shield-check"></i></div>' +
      '<h3>Đăng nhập Quản trị</h3>' +
      '<p class="muted">Dành cho Admin cập nhật kho content hàng ngày.</p>' +
      '<label class="field"><span>Tài khoản</span><input name="user" type="text" autocomplete="username" required></label>' +
      '<label class="field"><span>Mật khẩu</span><input name="pass" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn btn-primary btn-block" type="submit"><i data-lucide="log-in"></i> Đăng nhập</button>' +
      '<p class="hint">Lần đầu sử dụng: tài khoản mặc định ghi trong README. Hãy đổi mật khẩu ngay ở tab <b>Tài khoản</b>.</p>' +
      '</form>';
    C.icons(body());
    document.getElementById('adminLoginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var user = f.user.value.trim().toLowerCase();
      var pass = f.pass.value;
      var cred = getCred();
      C.sha256(user + '::' + pass).then(function (h) {
        if (user === String(cred.user).toLowerCase() && h === cred.hash) {
          setLogged(true);
          C.toast('Đăng nhập thành công', 'success');
          render();
        } else {
          C.toast('Sai tài khoản hoặc mật khẩu', 'error');
        }
      });
    });
  }

  /* ---------- B2. KHUNG ADMIN ---------- */
  function render() {
    if (!isLogged()) return renderLogin();
    var d = getData();
    var isDraft = root.App.isDraft();
    var tabs = [
      ['upload', 'upload-cloud', 'Cập nhật file'],
      ['manage', 'list-checks', 'Quản lý bài'],
      ['publish', 'rocket', 'Xuất bản'],
      ['account', 'key-round', 'Tài khoản']
    ];
    body().innerHTML =
      '<div class="admin-status ' + (isDraft ? 'is-draft' : '') + '">' +
      '<div><b>Phiên bản đang xem:</b> ' + esc(d.version) + ' · ' + (d.articles || []).length + ' bài' +
      (isDraft ? ' · <span class="tag tag-warn">Bản nháp chưa xuất bản</span>' : ' · <span class="tag tag-ok">Đang khớp data.js</span>') + '</div>' +
      '<button class="btn btn-ghost btn-sm" id="adminLogout"><i data-lucide="log-out"></i> Đăng xuất</button>' +
      '</div>' +
      '<div class="admin-tabs chip-row" role="tablist">' + tabs.map(function (t) {
        return '<button class="chip ' + (A.tab === t[0] ? 'active' : '') + '" data-atab="' + t[0] + '"><i data-lucide="' + t[1] + '"></i> ' + t[2] + '</button>';
      }).join('') + '</div>' +
      '<div id="adminTabBody" class="admin-tab-body"></div>';
    document.getElementById('adminLogout').onclick = function () { setLogged(false); render(); };
    body().querySelectorAll('[data-atab]').forEach(function (b) {
      b.onclick = function () { A.tab = b.getAttribute('data-atab'); A.editingId = null; render(); };
    });
    var tb = document.getElementById('adminTabBody');
    if (A.tab === 'upload') renderUpload(tb);
    else if (A.tab === 'manage') renderManage(tb);
    else if (A.tab === 'publish') renderPublish(tb);
    else renderAccount(tb);
    C.icons(body());
  }

  /* ---------- B3. TAB CẬP NHẬT FILE ---------- */
  function renderUpload(el) {
    el.innerHTML =
      '<div class="admin-grid">' +
      '<div class="card-lite">' +
      '<h4><i data-lucide="file-spreadsheet"></i> Bước 1 — Kéo thả file</h4>' +
      '<p class="muted">Thả cùng lúc file <b>Excel Master</b> (.xlsx/.csv) và các file <b>bài viết</b> (.docx/.md/.txt). Hệ thống tự khớp theo <b>Mã ID</b> trong tên file, theo <b>Tên File Tài Liệu</b> trong Master, hoặc theo <b>tên ý tưởng</b>.</p>' +
      '<label class="dropzone" id="dropzone">' +
      '<input type="file" id="adminFiles" multiple accept=".xlsx,.xls,.csv,.docx,.md,.markdown,.txt">' +
      '<i data-lucide="upload-cloud"></i><b>Bấm để chọn file</b><span>hoặc kéo thả vào đây</span>' +
      '</label>' +
      '<div id="uploadLog" class="upload-log"></div>' +
      '</div>' +
      '<div class="card-lite" id="pendingBox">' + renderPendingHtml() + '</div>' +
      '</div>';
    var input = document.getElementById('adminFiles');
    var dz = document.getElementById('dropzone');
    input.addEventListener('change', function () { handleFiles(Array.prototype.slice.call(input.files)); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
    });
    dz.addEventListener('drop', function (e) {
      handleFiles(Array.prototype.slice.call(e.dataTransfer.files || []));
    });
    bindPending();
  }

  function logLine(msg, type) {
    var box = document.getElementById('uploadLog');
    if (!box) return;
    var div = document.createElement('div');
    div.className = 'log-line log-' + (type || 'info');
    div.textContent = msg;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function readAsArrayBuffer(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  function readAsText(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsText(file, 'utf-8');
    });
  }

  function ensureXLSX() {
    if (root.XLSX) return Promise.resolve();
    return C.loadScript(C.CDN.xlsx).catch(function () { return C.loadScript(C.CDN.xlsxFallback); });
  }

  function ensureMammoth() {
    if (root.mammoth) return Promise.resolve();
    return C.loadScript(C.CDN.mammoth);
  }

  function domParse(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  /** Xử lý toàn bộ file: Excel trước, bài viết sau */
  function handleFiles(files) {
    if (!files.length) return;
    var sheets = files.filter(function (f) { return /\.(xlsx|xls|csv)$/i.test(f.name); });
    var docs = files.filter(function (f) { return /\.(docx|md|markdown|txt)$/i.test(f.name); });
    var others = files.filter(function (f) { return sheets.indexOf(f) < 0 && docs.indexOf(f) < 0; });
    others.forEach(function (f) { logLine('Bỏ qua (định dạng không hỗ trợ): ' + f.name, 'warn'); });

    var work = A.pending ? A.pending.work : C.clone(getData());
    var before = CowayDocParserKeys(work.articles);
    var stamp = new Date().toISOString();
    var report = A.pending ? A.pending.report : { masterFiles: [], added: [], updated: [], content: [], unmatched: [], newFromDocs: [], skippedTemplates: 0 };

    var chain = Promise.resolve();

    sheets.forEach(function (f) {
      chain = chain.then(function () {
        logLine('Đang đọc bảng Master: ' + f.name + ' …');
        var p = /\.csv$/i.test(f.name)
          ? readAsText(f).then(function (t) { return P.parseCSV(t); })
          : ensureXLSX().then(function () { return readAsArrayBuffer(f); }).then(function (buf) {
            var wb = root.XLSX.read(buf, { type: 'array' });
            var name = wb.SheetNames.filter(function (n) { return /master/i.test(C.norm(n)); })[0] || wb.SheetNames[0];
            return root.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true });
          });
        return p.then(function (rows2d) {
          var parsed = P.parseMasterRows(rows2d);
          if (parsed.headerMissing) { logLine('Không tìm thấy dòng tiêu đề (cột "Mã ID Chuẩn") trong ' + f.name, 'error'); return; }
          var st = P.mergeMaster(work.articles, parsed.rows, stamp);
          report.masterFiles.push(f.name);
          report.added = report.added.concat(st.added);
          report.updated = report.updated.concat(st.updated);
          report.skippedTemplates += parsed.skipped;
          logLine('✓ ' + f.name + ': ' + parsed.rows.length + ' dòng · thêm ' + st.added.length + ' · cập nhật ' + st.updated.length + ' · bỏ qua ' + parsed.skipped + ' dòng mẫu', 'ok');
        });
      }).catch(function (err) { logLine('Lỗi đọc ' + f.name + ': ' + err.message, 'error'); });
    });

    docs.forEach(function (f) {
      chain = chain.then(function () {
        var p;
        if (/\.docx$/i.test(f.name)) {
          p = ensureMammoth().then(function () { return readAsArrayBuffer(f); }).then(function (buf) {
            return root.mammoth.convertToHtml({ arrayBuffer: buf });
          }).then(function (r) { return P.htmlToBlocks(r.value, domParse); });
        } else {
          p = readAsText(f).then(function (t) { return P.mdToBlocks(t); });
        }
        return p.then(function (blocks) {
          var parsed = P.parseArticle(blocks);
          var match = P.matchArticle(f.name, parsed, work.articles);
          if (!parsed.variants.length) {
            logLine('⚠ ' + f.name + ': không tìm thấy phần "Content đăng ngay" (Bản A/B/C)', 'warn');
          }
          if (match.article) {
            P.applyContent(match.article, parsed, P.baseName(f.name), stamp);
            report.content.push(match.article.id);
            logLine('✓ ' + f.name + ' → ' + match.article.id + ' (' + parsed.variants.length + ' bản, ' + parsed.alternativeHooks.length + ' hook, ' + parsed.commentReplies.length + ' bình luận)', 'ok');
          } else if (match.id) {
            var na = P.guessNewArticle(match.id, f.name, parsed);
            na.updatedAt = stamp;
            P.applyContent(na, parsed, P.baseName(f.name), stamp);
            work.articles.push(na);
            report.newFromDocs.push(na.id);
            logLine('＋ ' + f.name + ' → tạo bài mới ' + na.id + ' (' + na.group + ' · ' + na.stage + ')', 'ok');
          } else {
            report.unmatched.push({ file: f.name, parsed: parsed });
            logLine('? ' + f.name + ': chưa khớp được bài nào — chọn bài thủ công ở khung bên phải', 'warn');
          }
        });
      }).catch(function (err) { logLine('Lỗi đọc ' + f.name + ': ' + err.message, 'error'); });
    });

    chain.then(function () {
      P.sortArticles(work.articles);
      var after = CowayDocParserKeys(work.articles);
      report.newGroups = after.groups.filter(function (g) { return before.groups.indexOf(g) < 0; }).concat(report.newGroups || []);
      report.newStages = after.stages.filter(function (s) { return before.stages.indexOf(s) < 0; }).concat(report.newStages || []);
      A.pending = { work: work, report: report };
      var box = document.getElementById('pendingBox');
      if (box) { box.innerHTML = renderPendingHtml(); bindPending(); C.icons(box); }
    });
  }

  function CowayDocParserKeys(articles) { return P.taxonomyKeys(articles); }

  function uniq(arr) {
    var s = {};
    return (arr || []).filter(function (x) { if (s[x]) return false; s[x] = 1; return true; });
  }

  function renderPendingHtml() {
    if (!A.pending) {
      return '<h4><i data-lucide="eye"></i> Bước 2 — Xem trước thay đổi</h4>' +
        '<p class="muted">Sau khi thả file, bản tóm tắt thay đổi sẽ hiện ở đây để bạn kiểm tra trước khi áp dụng.</p>' +
        '<div class="empty-mini"><i data-lucide="inbox"></i> Chưa có file nào được xử lý</div>';
    }
    var r = A.pending.report;
    var ids = A.pending.work.articles.map(function (a) { return a.id; });
    var unmatched = (r.unmatched || []).map(function (u, i) {
      return '<div class="unmatched-row"><span title="' + esc(u.file) + '">' + esc(C.clip(u.file, 60)) + '</span>' +
        '<select data-unmatched="' + i + '"><option value="">— Gán vào bài —</option>' +
        ids.map(function (id) { return '<option>' + esc(id) + '</option>'; }).join('') + '</select></div>';
    }).join('');
    return '<h4><i data-lucide="eye"></i> Bước 2 — Xem trước thay đổi</h4>' +
      '<div class="diff-summary">' +
      '<div><b>' + uniq(r.added.concat(r.newFromDocs)).length + '</b><span>bài mới</span></div>' +
      '<div><b>' + uniq(r.updated.concat(r.content)).length + '</b><span>bài cập nhật</span></div>' +
      '<div><b>' + (uniq(r.newGroups).length + uniq(r.newStages).length) + '</b><span>nhóm/chặng mới</span></div>' +
      '</div>' +
      '<p class="diff-text">Đã thêm <b>' + uniq(r.added.concat(r.newFromDocs)).length + '</b> bài mới, cập nhật <b>' + uniq(r.updated.concat(r.content)).length +
      '</b> bài (trong đó <b>' + uniq(r.content).length + '</b> bài có nội dung chi tiết mới), phát hiện <b>' + uniq(r.newGroups).length + '</b> nhóm mới / <b>' + uniq(r.newStages).length + '</b> chặng mới.</p>' +
      (uniq(r.newGroups).length ? '<p class="muted">Nhóm mới: ' + uniq(r.newGroups).map(esc).join(', ') + '</p>' : '') +
      (uniq(r.newStages).length ? '<details class="mini-details"><summary>Chặng mới (' + uniq(r.newStages).length + ')</summary><ul>' + uniq(r.newStages).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></details>' : '') +
      (r.skippedTemplates ? '<p class="muted">Đã bỏ qua ' + r.skippedTemplates + ' dòng mẫu [DÒNG MẪU…] trong Master.</p>' : '') +
      (unmatched ? '<div class="unmatched"><b>File chưa khớp:</b>' + unmatched + '</div>' : '') +
      '<div class="btn-row">' +
      '<button class="btn btn-primary" id="applyPending"><i data-lucide="check"></i> Áp dụng vào bản nháp</button>' +
      '<button class="btn btn-ghost" id="cancelPending"><i data-lucide="x"></i> Hủy</button>' +
      '</div>' +
      '<p class="hint">Áp dụng xong, website trên máy bạn hiển thị ngay bản mới để kiểm tra. Sang tab <b>Xuất bản</b> để tải <code>data.js</code> hoặc đẩy lên GitHub.</p>';
  }

  function bindPending() {
    var ap = document.getElementById('applyPending');
    var cp = document.getElementById('cancelPending');
    if (ap) ap.onclick = function () {
      var work = A.pending.work;
      document.querySelectorAll('[data-unmatched]').forEach(function (sel) {
        if (!sel.value) return;
        var u = A.pending.report.unmatched[parseInt(sel.getAttribute('data-unmatched'), 10)];
        var target = work.articles.filter(function (a) { return a.id === sel.value; })[0];
        if (target && u) P.applyContent(target, u.parsed, P.baseName(u.file), new Date().toISOString());
      });
      saveWork(work, 'Đã áp dụng thay đổi vào bản nháp');
      A.pending = null;
      render();
    };
    if (cp) cp.onclick = function () { A.pending = null; render(); };
  }

  /** Lưu dữ liệu làm việc thành bản nháp và hiển thị ngay */
  function saveWork(work, msg) {
    work.updatedAt = new Date().toISOString();
    P.sortArticles(work.articles);
    root.App.applyData(work, true);
    if (msg) C.toast(msg, 'success');
  }

  /* ---------- B4. TAB QUẢN LÝ BÀI ---------- */
  function renderManage(el) {
    if (A.editingId !== null) return renderEditor(el);
    var d = getData();
    var q = C.norm(A.manageQuery);
    var list = d.articles.filter(function (a) {
      return !q || C.norm(a.id + ' ' + a.title + ' ' + a.group + ' ' + a.stage).indexOf(q) >= 0;
    });
    el.innerHTML =
      '<div class="manage-bar">' +
      '<div class="search-box"><i data-lucide="search"></i><input id="manageSearch" type="search" placeholder="Tìm mã bài, tên ý tưởng…" value="' + esc(A.manageQuery) + '"></div>' +
      '<button class="btn btn-primary" id="addArticle"><i data-lucide="plus"></i> Thêm bài mới</button>' +
      '</div>' +
      '<div class="manage-list">' + list.map(function (a) {
        return '<div class="manage-row">' +
          '<span class="id-badge">' + esc(a.id) + '</span>' +
          '<div class="manage-title"><b>' + esc(a.title) + '</b><small>' + esc(C.groupCode(a.group)) + ' · ' + esc(C.clip(a.stage, 48)) + '</small></div>' +
          '<span class="tag ' + (a.isReady ? 'tag-ok' : 'tag-wait') + '">' + (a.isReady ? 'Đã có bài' : 'Chờ lên bài') + '</span>' +
          '<button class="btn btn-ghost btn-sm" data-edit="' + esc(a.id) + '"><i data-lucide="pencil"></i> Sửa</button>' +
          '</div>';
      }).join('') + (list.length ? '' : '<div class="empty-mini">Không có bài phù hợp</div>') + '</div>';
    var s = document.getElementById('manageSearch');
    s.addEventListener('input', C.debounce(function () {
      A.manageQuery = s.value;
      var pos = s.selectionStart;
      renderManage(el);
      C.icons(el);
      var s2 = document.getElementById('manageSearch');
      s2.focus();
      try { s2.setSelectionRange(pos, pos); } catch (e) { /* bỏ qua */ }
    }, 200));
    document.getElementById('addArticle').onclick = function () { A.editingId = ''; renderManage(el); C.icons(el); };
    el.querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () { A.editingId = b.getAttribute('data-edit'); renderManage(el); C.icons(el); };
    });
  }

  function linesOf(arr, fmt) { return (arr || []).map(fmt).join('\n'); }

  function renderEditor(el) {
    var d = getData();
    var isNew = A.editingId === '';
    var a = isNew ? {
      id: '', group: '', stage: '', orderInStage: 1, isReady: false, title: '', psychologicalLever: '',
      productMentionRate: '0% - Tuyệt đối không nhắc hãng', stageGoal: '', docFileName: '',
      variants: [{ label: 'Bản A', audience: '', text: '' }], alternativeHooks: [], photoGuide: [],
      bestPostingTime: '', personalizationTips: [], commentReplies: [], psychProfile: []
    } : C.clone(d.articles.filter(function (x) { return x.id === A.editingId; })[0] || {});
    var groups = uniq(d.articles.map(function (x) { return x.group; }));
    var stages = uniq(d.articles.map(function (x) { return x.stage; }));
    var rates = uniq(d.articles.map(function (x) { return x.productMentionRate; }).filter(Boolean));

    el.innerHTML =
      '<form class="article-editor" id="articleForm">' +
      '<div class="editor-head"><h4>' + (isNew ? 'Thêm bài mới' : 'Sửa bài ' + esc(a.id)) + '</h4>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="backToList"><i data-lucide="arrow-left"></i> Quay lại danh sách</button></div>' +
      '<div class="form-grid">' +
      field('Mã ID Chuẩn', '<input name="id" required placeholder="VD: N6-C1-01" value="' + esc(a.id) + '"' + (isNew ? '' : ' readonly') + '>') +
      field('STT trong chặng', '<input name="orderInStage" type="number" min="0" value="' + esc(a.orderInStage) + '">') +
      field('Nhóm đối tượng', '<input name="group" list="dlGroups" required placeholder="VD: Nhóm 06 (Tuyển dụng & Xây dựng đội ngũ)" value="' + esc(a.group) + '">', true) +
      field('Chặng lộ trình', '<input name="stage" list="dlStages" required placeholder="VD: Chặng 4: Chăm sóc khách cũ & Xin lời giới thiệu" value="' + esc(a.stage) + '">', true) +
      field('Tên ý tưởng content', '<input name="title" required value="' + esc(a.title) + '">', true) +
      field('Tỷ lệ nhắc sản phẩm', '<input name="productMentionRate" list="dlRates" value="' + esc(a.productMentionRate) + '">', true) +
      field('Đòn bẩy tâm lý & cầu nối giải pháp', '<textarea name="psychologicalLever" rows="2">' + esc(a.psychologicalLever) + '</textarea>', true) +
      field('Mục tiêu tâm lý của chặng', '<textarea name="stageGoal" rows="2">' + esc(a.stageGoal) + '</textarea>', true) +
      field('Khung giờ đăng hiệu quả', '<input name="bestPostingTime" value="' + esc(a.bestPostingTime) + '">', true) +
      field('Prompt ảnh gốc (tùy chọn — ghi đè bối cảnh tự nhận diện)', '<textarea name="imagePrompt" rows="2" placeholder="Mô tả bối cảnh ảnh cốt lõi…">' + esc(a.imagePrompt || '') + '</textarea>', true) +
      '</div>' +
      '<datalist id="dlGroups">' + groups.map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>' +
      '<datalist id="dlStages">' + stages.map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>' +
      '<datalist id="dlRates">' + rates.map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>' +
      '<h5>Các phiên bản đăng ngay</h5><div id="variantRepeater"></div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="addVariant"><i data-lucide="plus"></i> Thêm phiên bản</button>' +
      '<div class="form-grid">' +
      field('3 câu Hook thay thế (mỗi dòng 1 câu)', '<textarea name="hooks" rows="4">' + esc(linesOf(a.alternativeHooks, function (h) { return h; })) + '</textarea>', true) +
      field('Hướng dẫn chụp ảnh (mỗi dòng: Nhãn: nội dung)', '<textarea name="photo" rows="4">' + esc(linesOf(a.photoGuide, function (p) { return (p.label ? p.label + ': ' : '') + p.text; })) + '</textarea>', true) +
      field('Gợi ý cá nhân hóa (mỗi dòng: Nhãn: nội dung)', '<textarea name="tips" rows="3">' + esc(linesOf(a.personalizationTips, function (p) { return (p.label ? p.label + ': ' : '') + String(p.text).replace(/\n/g, ' '); })) + '</textarea>', true) +
      field('Hồ sơ tâm lý (mỗi dòng: Hạng mục: phân tích)', '<textarea name="profile" rows="3">' + esc(linesOf(a.psychProfile, function (p) { return (p.label ? p.label + ': ' : '') + p.value; })) + '</textarea>', true) +
      '</div>' +
      '<h5>Kịch bản trả lời bình luận</h5><div id="replyRepeater"></div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="addReply"><i data-lucide="plus"></i> Thêm tình huống</button>' +
      '<div class="btn-row sticky-actions">' +
      '<button class="btn btn-primary" type="submit"><i data-lucide="save"></i> Lưu bài vào bản nháp</button>' +
      (isNew ? '' : '<button type="button" class="btn btn-danger-ghost" id="deleteArticle"><i data-lucide="trash-2"></i> Xóa bài</button>') +
      '</div></form>';

    var variants = C.clone(a.variants || []);
    var replies = C.clone(a.commentReplies || []);

    function drawVariants() {
      var box = document.getElementById('variantRepeater');
      box.innerHTML = variants.map(function (v, i) {
        return '<div class="repeater-item">' +
          '<div class="form-grid">' +
          field('Nhãn', '<input data-v="label" data-i="' + i + '" value="' + esc(v.label) + '" placeholder="Bản A">') +
          field('Dành cho', '<input data-v="audience" data-i="' + i + '" value="' + esc(v.audience) + '" placeholder="Dành cho HP…">') +
          '</div>' +
          field('Nội dung', '<textarea data-v="text" data-i="' + i + '" rows="7">' + esc(v.text) + '</textarea>', true) +
          '<button type="button" class="btn btn-ghost btn-sm" data-delv="' + i + '"><i data-lucide="trash-2"></i> Xóa phiên bản</button>' +
          '</div>';
      }).join('');
      box.querySelectorAll('[data-v]').forEach(function (inp) {
        inp.addEventListener('input', function () { variants[+inp.getAttribute('data-i')][inp.getAttribute('data-v')] = inp.value; });
      });
      box.querySelectorAll('[data-delv]').forEach(function (b) {
        b.onclick = function () { variants.splice(+b.getAttribute('data-delv'), 1); drawVariants(); };
      });
      C.icons(box);
    }

    function drawReplies() {
      var box = document.getElementById('replyRepeater');
      box.innerHTML = replies.map(function (r, i) {
        return '<div class="repeater-item form-grid">' +
          field('Khách bình luận', '<textarea data-r="situation" data-i="' + i + '" rows="2">' + esc(r.situation) + '</textarea>') +
          field('HP đáp lại', '<textarea data-r="reply" data-i="' + i + '" rows="2">' + esc(r.reply) + '</textarea>') +
          '<button type="button" class="btn btn-ghost btn-sm" data-delr="' + i + '"><i data-lucide="trash-2"></i></button>' +
          '</div>';
      }).join('');
      box.querySelectorAll('[data-r]').forEach(function (inp) {
        inp.addEventListener('input', function () { replies[+inp.getAttribute('data-i')][inp.getAttribute('data-r')] = inp.value; });
      });
      box.querySelectorAll('[data-delr]').forEach(function (b) {
        b.onclick = function () { replies.splice(+b.getAttribute('data-delr'), 1); drawReplies(); };
      });
      C.icons(box);
    }

    drawVariants();
    drawReplies();

    document.getElementById('addVariant').onclick = function () {
      variants.push({ label: 'Bản ' + String.fromCharCode(65 + variants.length), audience: '', text: '' });
      drawVariants();
    };
    document.getElementById('addReply').onclick = function () { replies.push({ situation: '', reply: '' }); drawReplies(); };
    document.getElementById('backToList').onclick = function () { A.editingId = null; render(); };

    function splitLabelLines(text, valueKey) {
      return String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
        var m = l.match(/^([^:]{2,60}):\s+(.+)$/);
        var o = { label: m ? m[1].trim() : '' };
        o[valueKey] = m ? m[2].trim() : l;
        return o;
      });
    }

    var del = document.getElementById('deleteArticle');
    if (del) del.onclick = function () {
      if (!confirm('Xóa bài ' + a.id + ' khỏi bản nháp? (Có thể khôi phục bằng cách hủy bản nháp)')) return;
      var work = C.clone(getData());
      work.articles = work.articles.filter(function (x) { return x.id !== a.id; });
      saveWork(work, 'Đã xóa bài ' + a.id);
      A.editingId = null;
      render();
    };

    document.getElementById('articleForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var work = C.clone(getData());
      var id = f.id.value.trim().toUpperCase();
      if (isNew && work.articles.some(function (x) { return x.id.toUpperCase() === id; })) {
        C.toast('Mã ID ' + id + ' đã tồn tại', 'error');
        return;
      }
      var item = isNew ? { id: id } : work.articles.filter(function (x) { return x.id === a.id; })[0];
      item.group = f.group.value.trim();
      item.stage = f.stage.value.trim();
      item.orderInStage = parseInt(f.orderInStage.value, 10) || 0;
      item.title = f.title.value.trim();
      item.productMentionRate = f.productMentionRate.value.trim();
      item.psychologicalLever = f.psychologicalLever.value.trim();
      item.stageGoal = f.stageGoal.value.trim();
      item.bestPostingTime = f.bestPostingTime.value.trim();
      var ip = f.imagePrompt.value.trim();
      if (ip) item.imagePrompt = ip; else delete item.imagePrompt;
      item.variants = variants.filter(function (v) { return String(v.text || '').trim(); });
      item.alternativeHooks = f.hooks.value.split('\n').map(function (x) { return P.stripQuotes(x.trim()); }).filter(Boolean);
      item.photoGuide = splitLabelLines(f.photo.value, 'text');
      item.personalizationTips = splitLabelLines(f.tips.value, 'text');
      item.psychProfile = splitLabelLines(f.profile.value, 'value');
      item.commentReplies = replies.filter(function (r) { return String(r.situation || r.reply || '').trim(); });
      item.isReady = P.hasContent(item);
      item.updatedAt = new Date().toISOString();
      if (isNew) work.articles.push(item);
      saveWork(work, 'Đã lưu bài ' + item.id + ' vào bản nháp');
      A.editingId = null;
      render();
    });
  }

  function field(label, control, wide) {
    return '<label class="field' + (wide ? ' wide' : '') + '"><span>' + esc(label) + '</span>' + control + '</label>';
  }

  /* ---------- B5. TAB XUẤT BẢN ---------- */
  function renderPublish(el) {
    var gh = C.store.get(C.KEYS.github, {}) || {};
    var isDraft = root.App.isDraft();
    el.innerHTML =
      '<div class="admin-grid">' +
      '<div class="card-lite">' +
      '<h4><i data-lucide="download"></i> Cách 1 — Tải data.js rồi kéo thả lên GitHub</h4>' +
      '<ol class="steps-mini">' +
      '<li>Bấm nút dưới để tải file <code>data.js</code> phiên bản mới.</li>' +
      '<li>Mở kho GitHub → thư mục <code>js/</code> → <b>Add file › Upload files</b>.</li>' +
      '<li>Kéo file <code>data.js</code> vừa tải thả vào, bấm <b>Commit changes</b>. Sau 1–3 phút mọi HP vào link đều thấy bản mới.</li>' +
      '</ol>' +
      '<button class="btn btn-primary btn-block" id="downloadData"><i data-lucide="file-down"></i> Tải file data.js phiên bản mới</button>' +
      (isDraft ? '<button class="btn btn-ghost btn-block" id="discardDraft"><i data-lucide="rotate-ccw"></i> Hủy bản nháp, quay về data.js đang chạy</button>' : '') +
      '</div>' +
      '<div class="card-lite">' +
      '<h4><i data-lucide="github"></i> Cách 2 — Đẩy thẳng lên GitHub (1 chạm)</h4>' +
      '<p class="muted">Token chỉ lưu trên trình duyệt máy này. Dùng <b>Fine-grained token</b> chỉ cấp quyền <b>Contents: Read and write</b> cho đúng 1 kho.</p>' +
      '<div class="form-grid">' +
      field('Chủ kho (owner)', '<input id="ghOwner" placeholder="ten-tai-khoan" value="' + esc(gh.owner || '') + '">') +
      field('Tên kho (repo)', '<input id="ghRepo" placeholder="coway-content-hub" value="' + esc(gh.repo || '') + '">') +
      field('Nhánh', '<input id="ghBranch" value="' + esc(gh.branch || 'main') + '">') +
      field('Đường dẫn file', '<input id="ghPath" value="' + esc(gh.path || 'js/data.js') + '">') +
      field('GitHub Token', '<input id="ghToken" type="password" autocomplete="off" placeholder="github_pat_…" value="' + esc(gh.token || '') + '">', true) +
      '</div>' +
      '<div class="btn-row">' +
      '<button class="btn btn-ghost" id="saveGh"><i data-lucide="save"></i> Lưu cấu hình</button>' +
      '<button class="btn btn-primary" id="pushGh"><i data-lucide="upload"></i> Đẩy thẳng phiên bản mới lên GitHub</button>' +
      '</div>' +
      '<div id="ghLog" class="upload-log"></div>' +
      '</div>' +
      '</div>';

    document.getElementById('downloadData').onclick = function () {
      var out = finalizeData();
      var blob = new Blob([P.serializeData(out)], { type: 'application/javascript;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var aEl = document.createElement('a');
      aEl.href = url;
      aEl.download = 'data.js';
      document.body.appendChild(aEl);
      aEl.click();
      setTimeout(function () { URL.revokeObjectURL(url); aEl.remove(); }, 500);
      C.toast('Đã tạo data.js phiên bản ' + out.version, 'success');
    };
    var dd = document.getElementById('discardDraft');
    if (dd) dd.onclick = function () {
      if (!confirm('Hủy toàn bộ thay đổi chưa xuất bản trên máy này?')) return;
      root.App.discardDraft();
      C.toast('Đã quay về data.js đang chạy', 'info');
      render();
    };

    function readGh() {
      return {
        owner: document.getElementById('ghOwner').value.trim(),
        repo: document.getElementById('ghRepo').value.trim(),
        branch: document.getElementById('ghBranch').value.trim() || 'main',
        path: document.getElementById('ghPath').value.trim() || 'js/data.js',
        token: document.getElementById('ghToken').value.trim()
      };
    }
    document.getElementById('saveGh').onclick = function () {
      C.store.set(C.KEYS.github, readGh());
      C.toast('Đã lưu cấu hình GitHub trên máy này', 'success');
    };
    document.getElementById('pushGh').onclick = function () {
      var cfg = readGh();
      if (!cfg.owner || !cfg.repo || !cfg.token) { C.toast('Điền đủ Chủ kho, Tên kho và Token', 'warn'); return; }
      C.store.set(C.KEYS.github, cfg);
      var log = document.getElementById('ghLog');
      log.innerHTML = '';
      function l(m, t) { var dv = document.createElement('div'); dv.className = 'log-line log-' + (t || 'info'); dv.textContent = m; log.appendChild(dv); }
      var out = finalizeData();
      var content = P.serializeData(out);
      pushToGitHub(cfg, content, 'Cập nhật kho content phiên bản ' + out.version, l).then(function () {
        l('✓ Đã đẩy phiên bản ' + out.version + ' lên ' + cfg.owner + '/' + cfg.repo + ' (' + cfg.branch + ')', 'ok');
        C.toast('Đã xuất bản lên GitHub!', 'success');
      }).catch(function (err) {
        l('✗ ' + err.message, 'error');
        C.toast('Đẩy lên GitHub thất bại', 'error');
      });
    };
  }

  /** Chốt dữ liệu xuất bản: gán mã phiên bản mới */
  function finalizeData() {
    var out = C.clone(getData());
    out.version = C.makeVersion();
    out.updatedAt = new Date().toISOString();
    P.sortArticles(out.articles);
    var cred = C.store.get(C.KEYS.adminCred, null);
    if (cred && cred.hash) {
      out.config = out.config || {};
      out.config.adminUser = cred.user;
      out.config.adminHash = cred.hash;
    }
    return out;
  }

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function pushToGitHub(cfg, content, message, log) {
    var api = 'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/contents/' + cfg.path.split('/').map(encodeURIComponent).join('/');
    var headers = {
      'Authorization': 'Bearer ' + cfg.token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    log('Đang kiểm tra file hiện có trên GitHub…');
    return fetch(api + '?ref=' + encodeURIComponent(cfg.branch), { headers: headers }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) return r.json().then(function (j) { throw new Error('GitHub báo lỗi ' + r.status + ': ' + (j.message || '')); });
      return r.json();
    }).then(function (existing) {
      log('Đang tải lên ' + Math.round(content.length / 1024) + ' KB…');
      var bodyObj = { message: message, content: utf8ToBase64(content), branch: cfg.branch };
      if (existing && existing.sha) bodyObj.sha = existing.sha;
      return fetch(api, { method: 'PUT', headers: headers, body: JSON.stringify(bodyObj) });
    }).then(function (r) {
      if (!r.ok) return r.json().then(function (j) { throw new Error('GitHub báo lỗi ' + r.status + ': ' + (j.message || '')); });
      return r.json();
    });
  }

  /* ---------- B6. TAB TÀI KHOẢN ---------- */
  function renderAccount(el) {
    var cred = getCred();
    el.innerHTML =
      '<form class="card-lite narrow" id="pwForm">' +
      '<h4><i data-lucide="key-round"></i> Đổi tài khoản & mật khẩu Admin</h4>' +
      '<p class="muted">Mật khẩu được băm SHA-256 trước khi lưu. Sau khi đổi, hãy <b>xuất bản data.js</b> để mật khẩu mới áp dụng cho mọi máy Admin khác.</p>' +
      field('Mật khẩu hiện tại', '<input name="old" type="password" autocomplete="current-password" required>', true) +
      field('Tài khoản mới', '<input name="user" autocomplete="username" value="' + esc(cred.user) + '" required>', true) +
      field('Mật khẩu mới (tối thiểu 8 ký tự)', '<input name="pass" type="password" autocomplete="new-password" minlength="8" required>', true) +
      field('Nhập lại mật khẩu mới', '<input name="pass2" type="password" autocomplete="new-password" minlength="8" required>', true) +
      '<button class="btn btn-primary" type="submit"><i data-lucide="save"></i> Lưu mật khẩu mới</button>' +
      '<p class="hint">Lưu ý: website tĩnh trên GitHub Pages không có máy chủ, nên cổng Admin chỉ chặn thao tác trên giao diện. Quyền xuất bản thật sự nằm ở tài khoản GitHub của bạn.</p>' +
      '</form>';
    document.getElementById('pwForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      if (f.pass.value !== f.pass2.value) { C.toast('Hai lần nhập mật khẩu mới không khớp', 'error'); return; }
      var cur = getCred();
      C.sha256(String(cur.user).toLowerCase() + '::' + f.old.value).then(function (h) {
        if (h !== cur.hash) { C.toast('Mật khẩu hiện tại không đúng', 'error'); return; }
        var user = f.user.value.trim().toLowerCase();
        return C.sha256(user + '::' + f.pass.value).then(function (nh) {
          var work = C.clone(getData());
          work.config = work.config || {};
          work.config.adminUser = user;
          work.config.adminHash = nh;
          C.store.set(C.KEYS.adminCred, { user: user, hash: nh, version: work.version });
          saveWork(work, 'Đã đổi mật khẩu. Nhớ xuất bản data.js để áp dụng cho mọi máy.');
          f.reset();
        });
      });
    });
  }

  root.Admin = A;
})(typeof window !== 'undefined' ? window : this);
