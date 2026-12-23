# Quét A4

App web quét văn bản A4 bằng camera điện thoại. Mọi xử lý chạy ngay trên máy, không gửi tài liệu đi đâu.

- Tự chụp khi thấy tờ A4 nằm yên, hoặc bấm chụp; nắn thẳng về khổ A4
- Làm trắng nền, giữ màu dấu đỏ và chữ ký; có chế độ đen trắng, ảnh gốc
- Mở ảnh và PDF có sẵn; xoay, xóa, sắp xếp trang; gộp, tách PDF
- Nhận diện chữ tiếng Việt, tiếng Anh, sửa rồi xuất Word
- Đặt tên file trước khi lưu; dùng được khi không có mạng sau lần tải đầu

## Cài đặt

1. Trên GitHub: **Settings > Pages > Source**, chọn **GitHub Actions**.
2. Mở thẻ **Actions > Đưa app lên web > Run workflow**, chờ hiện dấu xanh. Từ lần sau, sửa code là trang tự cập nhật.
3. Mở địa chỉ trang bằng Safari trên iPhone, bấm **Chia sẻ > Thêm vào MH chính**.

Lấy mã từ kho này thì chạy `node build.mjs` một lần để tải thư viện vào `lib/`. Bản zip đầy đủ đã có sẵn.
Đặt ở máy chủ khác cũng được, chỉ cần chép cả thư mục và có https (camera bắt buộc https).
Chạy trên máy tính: `python -m http.server` trong thư mục này rồi mở `http://localhost:8000`.

## Cấu trúc

- `app.js`: giao diện, camera, PDF, Word
- `image.js`: tìm mép giấy, nắn thẳng, làm sạch nền
- `util.js`: tên file, khoảng trang, tạo Word; kiểm tra bằng `node test.mjs`
- `build.mjs`: tải thư viện đúng phiên bản, tạo biểu tượng
- `sw.js`: chạy ngoại tuyến. Thay thư viện trong `lib/` thì đổi `LIB` thành tên mới, ví dụ `lib-2`

## Chưa xử lý được

Giữ bảng biểu và bố cục khi sang Word, chữ viết tay, PDF có mật khẩu, lưu trang lâu dài (đóng app là mất trang chưa lưu).

## Thư viện mã nguồn mở

OpenCV.js, Tesseract.js và dữ liệu tessdata, PDF.js (Apache-2.0); pdf-lib, fflate (MIT).
