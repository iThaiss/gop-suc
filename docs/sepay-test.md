# SePay Test Mode — chỉ mô phỏng

Mặc định website vẫn có QR demo dẫn đến phiếu nội bộ, không phải VietQR ngân hàng. Không dùng tài khoản thật, secret production hoặc webhook của dự án khác.

1. Mở [SePay Test Mode](https://developer.sepay.vn/vi/tien-ich-khac/test-mode/mo-phong-giao-dich). Tạo webhook riêng cho tài khoản ảo, giao dịch tiền vào, JSON, HMAC-SHA256, URL https://gop-suc-demo.vercel.app/api/sepay/test .
2. Đặt SEPAY_TEST_ACCOUNT bằng accountNumber dạng chuỗi của tài khoản thử (giữ số 0 đầu), SEPAY_TEST_SECRET bằng secret HMAC của webhook thử (ít nhất 16 ký tự) trong Vercel project gop-suc-demo, Production. Không dùng NEXT_PUBLIC_, không đưa giá trị vào Git hoặc chat. Deploy lại sau khi cấu hình.
3. Vào một chiến dịch đang nhận, chọn Góp tiền demo, bật Dùng SePay Test Mode, tạo phiếu. Giữ cửa sổ phiếu mở. Sao chép nguyên nội dung (bao gồm SEVQR, khoảng trắng và mã GS) vào [Mô phỏng giao dịch](https://my.sepay.vn/testmode/transaction/simulate), chọn VietinBank có nhãn GOP SUC DEMO, tiền vào và nhập đúng số tiền. Website tự kiểm tra trạng thái mỗi 3 giây khi phiếu mở.
4. Xem log webhook, phát lại cùng ID và kiểm tra tổng chỉ tăng một lần. 503: thiếu cấu hình. 401: kiểm tra chữ ký và đồng hồ. 422: không khớp giao dịch. Không dùng nút tự xác nhận demo cho phiếu Test Mode.

Tài liệu: [payload](https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook) · [chữ ký](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc).
