# Quét A4

App web quét văn bản A4 bằng camera điện thoại. Mọi xử lý chạy ngay trên máy, không gửi tài liệu đi đâu.

- Tự chụp khi thấy tờ A4 nằm yên, hoặc bấm chụp; nắn thẳng về khổ A4
- Làm trắng nền, giữ màu dấu đỏ và chữ ký; có chế độ đen trắng, ảnh gốc
- Mở ảnh và PDF có sẵn; xoay, xóa, sắp xếp trang; gộp, tách PDF
- Hộp PDF: sắp xếp, xoay, xóa từng trang, đánh số trang, đóng dấu chữ, tách nhiều file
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

- `app.js`: giao diện, camera, PDF, Word
- `tools.js`, `tools.css`: thẻ Hộp PDF
- `image.js`: tìm mép giấy, nắn thẳng, làm sạch nền
- `util.js`: tên file, khoảng trang, tạo Word; kiểm tra bằng `node test.mjs`
- `sw.js`: lưu app, thư viện trên máy để chạy ngoại tuyến; ghi phiên bản thư viện
- `build.mjs`: tải sẵn thư viện vào `lib/` (không bắt buộc)

## Chưa xử lý được

Giữ bảng biểu và bố cục khi sang Word, chữ viết tay, PDF có mật khẩu, lưu trang lâu dài (đóng app là mất trang chưa lưu).

## Thư viện mã nguồn mở

OpenCV.js, Tesseract.js và dữ liệu tessdata, PDF.js (Apache-2.0); pdf-lib, fflate (MIT).
