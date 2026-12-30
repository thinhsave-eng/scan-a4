# PDF KIT

App web quét văn bản và xử lý PDF trên điện thoại, máy tính. Mọi xử lý chạy ngay trên máy, không gửi tài liệu đi đâu.

- Tự chụp khi thấy tờ A4 nằm yên, hoặc bấm chụp; nắn thẳng về khổ A4
- Làm trắng nền, giữ màu dấu đỏ và chữ ký; có chế độ đen trắng, ảnh gốc
- PDF: gộp (cả ảnh), tách, sắp xếp, xoay, xóa trang, đánh số, đóng dấu chữ, dấu chìm, nén
- Sửa chữ có sẵn, che trắng, tô sáng, khung, mũi tên; xóa hẳn thông tin mật (trang đó đổi thành ảnh)
- Đặt mật khẩu, chặn in, chặn sao chép; mở khóa file đã biết mật khẩu
- So sánh hai bản PDF, Word: khác chữ và khác hình
- Giao diện sáng, tối; ô tìm công cụ trên máy tính
- Chuyển PDF sang Word, Excel, JPG, PNG; ảnh sang PDF
- Thêm lớp chữ cho bản scan để tìm và chép
- Điền chữ, ngày, dấu tích, ảnh chữ ký lên trang; ghép CCCD 2 mặt vào một trang A4
- Nhận diện chữ tiếng Việt, tiếng Anh, sửa rồi xuất Word
- Đặt tên file trước khi lưu; dùng được khi không có mạng sau lần tải đầu

## Cài đặt

1. Trên GitHub: **Settings > Pages**, mục **Branch** chọn `main`, thư mục `/ (root)`, bấm **Save**.
2. Chờ vài phút, mở địa chỉ GitHub hiện ra bằng Safari trên iPhone (cửa sổ thường, không phải Riêng tư).
3. Chờ dòng "Đã tải đủ", rồi bấm **Chia sẻ > Thêm vào MH chính**.

Lần mở đầu app tải khoảng 25 MB thư viện từ jsDelivr rồi lưu trên máy. Muốn không cần jsDelivr thì chạy `node build.mjs` để có sẵn thư mục `lib/`.
Đặt ở máy chủ khác cũng được, chỉ cần chép cả thư mục và có https (camera bắt buộc https).
Chạy trên máy tính: `python -m http.server` trong thư mục này rồi mở `http://localhost:8000`.

## Cấu trúc

- `ui.js`: chuyển màn hình, thông báo, lưu file; `app.js`: camera, trang quét, xuất Word
- `image.js`: tìm mép giấy, nắn thẳng, làm sạch nền; `crop.js`: kéo 4 góc; `ocr.js`: nhận diện chữ
- `pdfkit.js`: mở, vẽ PDF; `tools.js`: gộp, tách, sắp xếp; `convert.js`: nén, chuyển đổi, lớp chữ; `fill.js`: điền chữ; `card.js`: CCCD
- `protect.js`: mật khẩu; `compare.js`, `diff.js`: so sánh; `theme.js`: sáng, tối
- `util.js`, `table.js`: tên file, tạo Word, dựng bảng, tạo Excel; kiểm tra bằng `node test.mjs`
- `sw.js`: lưu app, thư viện trên máy để chạy ngoại tuyến; ghi phiên bản thư viện
- `build.mjs`: tải sẵn thư viện vào `lib/` (không bắt buộc)

## Chưa xử lý được

Giữ bảng biểu và bố cục khi sang Word, bản scan sang Excel, chữ viết tay, giữ đúng phông khi sửa chữ có sẵn, so đầu trang và chân trang của Word, lưu trang lâu dài (đóng app là mất trang chưa lưu).

## Thư viện mã nguồn mở

OpenCV.js, Tesseract.js và dữ liệu tessdata, PDF.js, qpdf (Apache-2.0); pdf-lib, fflate (MIT).
