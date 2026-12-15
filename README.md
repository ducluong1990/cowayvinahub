# Coway Content Hub — Kho Content & Trình tạo Prompt ảnh AI

Website tĩnh (HTML + CSS + JavaScript thuần, **không cần cài đặt, không cần build**) dành cho đội ngũ **HP, HM và Sale Coway Vina**.

- **HP**: xem tổng quan 5+ nhóm content, tìm & lọc bài, chọn Bản A/B/C, đảo câu Hook, điền biến `[...]`, thêm câu chuyện riêng, gắn SĐT/Zalo, chèn icon đúng vị trí con trỏ, copy bài đăng; copy **Prompt ảnh AI** khớp đúng bài; copy kịch bản trả lời bình luận.
- **Admin**: đăng nhập ngay trên web, thả file Excel Master + file Word bài viết mỗi ngày, tự nhận **Nhóm mới / Chặng mới**, sửa bài trực tiếp, xuất `data.js` hoặc đẩy thẳng lên GitHub.

Dữ liệu ban đầu đã nạp sẵn từ file **Master Hệ Thống Quản Lý Kho Content HP & Sale** (123 ý tưởng) và **90 file Word** bài viết hoàn chỉnh của Nhóm 01 → Nhóm 05.

---

## 1. Đưa website lên GitHub Pages (3 bước)

1. **Tạo kho**: vào <https://github.com/new>, đặt tên (VD `coway-content-hub`), chọn **Public**, bấm **Create repository**.
2. **Tải file lên**: trong kho vừa tạo bấm **uploading an existing file** → kéo **toàn bộ nội dung bên trong** thư mục `coway-content-hub` (gồm `index.html`, `manifest.json`, `README.md` và các thư mục `css`, `js`, `icons`) thả vào → bấm **Commit changes**.
   > Lưu ý: kéo *các file và thư mục bên trong*, không kéo cả thư mục ngoài cùng, để `index.html` nằm ngay gốc kho.
3. **Bật GitHub Pages**: vào **Settings → Pages** → mục *Build and deployment* chọn **Deploy from a branch**, nhánh **main**, thư mục **/ (root)** → **Save**. Sau 1–3 phút, link có dạng
   `https://<ten-tai-khoan>.github.io/coway-content-hub/` — gửi link này vào nhóm Zalo cho HP.

Chạy thử trên máy: chỉ cần **bấm đúp `index.html`** là web hoạt động đầy đủ (trừ phần đẩy GitHub cần mạng).

**Cài như ứng dụng trên điện thoại**: mở link bằng Safari/Chrome → *Chia sẻ* → **Thêm vào Màn hình chính**.

---

## 2. Admin cập nhật bài hàng ngày

**Tài khoản mặc định** (đổi ngay sau lần đăng nhập đầu tiên ở tab *Tài khoản*):

| Tài khoản | Mật khẩu |
|---|---|
| `admin` | `Coway@2026` |

Quy trình mỗi ngày:

1. Mở website → bấm **Admin** (góc phải trên) → đăng nhập.
2. Tab **Cập nhật file** → kéo thả cùng lúc:
   - File Excel **Master** (`.xlsx` hoặc `.csv`) — đọc toàn bộ danh sách, cột *Đã Lên Content (Tick)*, tự bỏ qua các dòng `[DÒNG MẪU…]`.
   - Các file bài viết **`.docx` / `.md` / `.txt`** — tự tách *Bản A/B/C (hoặc Phiên bản 1/2/3)*, *3 câu Hook*, *Cách chụp ảnh*, *Giờ đăng*, *Gợi ý cá nhân hóa*, *Bảng trả lời bình luận*, *Hồ sơ tâm lý*.
3. Xem bảng tóm tắt *"Đã thêm X bài mới, cập nhật Y bài, phát hiện Z nhóm/chặng mới"* → bấm **Áp dụng vào bản nháp**. Web trên máy Admin hiển thị ngay bản mới để kiểm tra.
4. Tab **Xuất bản**, chọn 1 trong 2 cách:
   - **Cách 1 (đơn giản nhất)**: bấm **Tải file data.js phiên bản mới** → trên GitHub mở thư mục `js/` → **Add file → Upload files** → thả `data.js` đè lên → **Commit changes**.
   - **Cách 2 (1 chạm)**: nhập *Chủ kho*, *Tên kho*, *GitHub Token* → **Đẩy thẳng phiên bản mới lên GitHub**. Token nên là **Fine-grained token** chỉ cấp quyền **Contents: Read and write** cho đúng kho này (tạo tại GitHub → Settings → Developer settings → Personal access tokens). Token chỉ lưu trên trình duyệt máy Admin.

GitHub Pages lưu bộ nhớ đệm khoảng 10 phút — HP tải lại trang sau vài phút là thấy bản mới.

### Cách đặt tên file bài viết để tự khớp
Hệ thống khớp file với bài theo thứ tự:
1. **Mã ID** trong tên file, VD `N1-C1-16 - Chặng 1 - Tên ý tưởng.docx` *(khuyên dùng)*.
2. Tên file trùng cột **Tên File Tài Liệu / Ghi Chú Quản Lý** trong Master.
3. **Tên ý tưởng** nằm trong tên file hoặc tiêu đề bài.

File không khớp được sẽ hiện danh sách để Admin chọn gán thủ công.

### Thêm Nhóm mới / Chặng mới
Chỉ cần thêm dòng vào Master (VD `Nhóm 06 (Tuyển dụng & Xây dựng đội ngũ)`, `Chặng 4: Chăm sóc khách cũ & Xin lời giới thiệu`) hoặc thả file có mã mới (VD `N6-C1-01 …docx`). Thẻ tổng quan, nút lọc, bộ icon và Prompt ảnh tự cấu hình — **không cần sửa code**.
Muốn viết mô tả đối tượng cho nhóm mới: mở `js/data.js`, thêm mục vào `config.groupMeta` theo mẫu của `Nhóm 01`.

### Cấu trúc file bài viết mà bộ đọc hiểu
```
# Tiêu đề bài
## 1. Content Đăng Ngay ...
### Bản A — Dành cho ...        (hoặc: Phiên bản 1: ...)
...nội dung...
## 2. Cách Chụp Ảnh Thực Tế ...
- **Góc chụp (với Bản A):** ...
## 3. Cá Nhân Hóa Nhanh (Sửa 20%) & Cách Trả Lời Bình Luận
- **3 câu mở đầu thay thế:** 1. "..." 2. "..." 3. "..."
- **Giờ đăng dễ có bình luận nhất:** ...
| Người quen bình luận | Cách HP đáp lại |
## 4. Hồ Sơ Tâm Lý Học & Mục Tiêu Chiến Lược
| Hạng mục | Phân tích |
```
Đây đúng là cấu trúc các file Word hiện có — cứ viết bài mới theo mẫu cũ là được.

### Prompt ảnh gốc (tùy chọn)
Thêm cột **Prompt Ảnh** vào Master (hoặc ô *Prompt ảnh gốc* khi sửa bài) để ghi đè bối cảnh ảnh mà hệ thống tự nhận diện.

---

## 3. Cấu trúc thư mục

```text
coway-content-hub/
├── index.html          # Trang chủ, Kho content, Hướng dẫn, Cửa sổ chi tiết, Hồ sơ, Cổng Admin
├── manifest.json       # Cài web ra màn hình chính điện thoại (PWA)
├── icons/              # Biểu tượng ứng dụng
├── css/style.css       # Giao diện Xanh Coway – Trắng, tối ưu PC / Tablet / Mobile / Zalo WebView
├── js/data.js          # Kho dữ liệu trung tâm window.COWAY_DATA (Admin xuất file này)
├── js/common.js        # Bỏ dấu tiếng Việt, Hồ sơ HP, phân tầng Nhóm/Chặng động, icon, copy an toàn
├── js/image-prompt.js  # Bộ máy ghép Prompt ảnh AI theo bài & phiên bản đang chọn
├── js/admin.js         # Bộ đọc Word/Excel + Cổng Admin (đăng nhập, upload, sửa bài, xuất bản)
├── js/app.js           # Điều phối giao diện, bộ lọc, Studio cá nhân hóa
└── README.md
```

Thư viện CDN: Google Fonts *Be Vietnam Pro*, *Lucide Icons*; **SheetJS** và **Mammoth.js** chỉ tải khi Admin upload file (giúp HP mở web trên 4G nhanh hơn).

---

## 4. Ghi chú quan trọng

- **Bảo mật**: web tĩnh không có máy chủ, nên mật khẩu Admin (băm SHA-256) chỉ chặn thao tác trên giao diện. Quyền xuất bản thật nằm ở **tài khoản GitHub** — không chia sẻ Token cho người khác.
- Dữ liệu cá nhân của HP (SĐT, chữ ký, bài đã đăng, Gemini API Key) chỉ lưu trên **trình duyệt của chính máy đó**.
- **Gemini API Key** là tùy chọn: không có Key, bộ ghép Prompt vẫn chạy đầy đủ. Có Key (miễn phí tại Google AI Studio) sẽ hiện thêm nút *AI Biến Tấu Câu Lệnh Mới*. Nếu Google đổi tên model, sửa ô *Tên model* trong Hồ sơ.
- Gửi link mở thẳng một bài cho đồng đội: `https://.../#bai-N1-C1-01`.
- Phím tắt trên máy tính: `Ctrl + K` tìm kiếm, `Esc` đóng cửa sổ.
