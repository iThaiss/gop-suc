# Góp Sức

Đồ án web gây quỹ cộng đồng. Khách có thể chọn chiến dịch, ủng hộ tiền bằng QR mô phỏng, hẹn góp hiện vật, tra cứu trạng thái và chia sẻ chiến dịch. Người tổ chức quản lý nhu cầu và lịch bàn giao. Quản trị viên duyệt chiến dịch và công bố khoản chi. Dữ liệu, ảnh và giao dịch đều phục vụ demo.

## Chạy trên máy

Cài Node.js 24, sau đó chạy:

```sh
npm ci
npm run dev
```

Trên bản live, `/quan-tri` dùng mật khẩu riêng của từng vai trò. Có thể dán nguyên dòng `Quản trị viên: …` hoặc `Người tổ chức: …` từ tệp riêng. Không đưa mật khẩu thật vào repo.

Mở [localhost:3100](http://localhost:3100). Ở **Trang quản trị**, dùng `gopsuc-organizer-demo` cho người tổ chức hoặc `gopsuc-admin-demo` cho quản trị viên. Hai mật khẩu mẫu dành cho môi trường phát triển và lệnh tập bảo vệ cục bộ. Để chạy production thông thường, đặt hai mật khẩu riêng khác nhau dài ít nhất 12 ký tự trong `.env.local` rồi chạy `npm run build` và `npm start`. Xem `.env.example`.

SQLite tạo dữ liệu mẫu ở `.data/gopsuc.sqlite` trong lần chạy đầu. Để có dữ liệu demo mới mà vẫn giữ lần chạy trước, đặt `DATABASE_FILE` thành đường dẫn đến một tệp SQLite mới. Dùng ổ đĩa bền vững nếu host. Với địa chỉ HTTPS hoặc khi truy cập từ máy khác, đặt `SITE_URL` đúng địa chỉ dùng để mở web. QR chỉ mở phiếu demo. Website không kết nối ngân hàng hay nhận tiền thật.

### Triển khai Vercel và Supabase

Tạo project Supabase riêng cho đồ án và áp dụng lần lượt các migration trong `supabase/migrations` trước khi triển khai web. Migration đầu nạp ba chiến dịch mẫu vào schema riêng; migration quyền phiếu lưu mã băm cho quyền xác nhận hoặc hủy. Cấu hình mật khẩu cho role máy chủ `gopsuc_runtime` và dùng URL Transaction Pooler của chính role đó trong `DATABASE_URL`. Giữ URL này trong biến môi trường máy chủ. Role không có quyền quản trị cơ sở dữ liệu.

Trong project Vercel, thêm `DATABASE_URL`, `SITE_URL` (địa chỉ HTTPS chính thức), `ADMIN_PASSWORD` và `ORGANIZER_PASSWORD` vào môi trường Production. Bản chạy trên Vercel yêu cầu PostgreSQL. Bản chạy trên máy vẫn dùng SQLite nếu không đặt `DATABASE_URL`. Chạy `node scripts/check-hosted-db.mjs` để kiểm tra đọc, ghi và các luồng nghiệp vụ trên PostgreSQL. Các bản ghi kiểm tra nằm trong một giao dịch hoàn tác.

## Cách hệ thống hoạt động

Để tập bảo vệ với dữ liệu mẫu mới, chạy `npm run build` rồi `npm run preview:clean` và mở [127.0.0.1:3101](http://127.0.0.1:3101). Lệnh chỉ mở trên máy này, mỗi lần tạo một tệp SQLite riêng và dùng hai mật khẩu demo ở trên, không sử dụng cơ sở dữ liệu online hay dữ liệu đang dùng ở cổng 3100. Xem [kịch bản bảo vệ và tài liệu xin phản biện](docs/ban-giao-va-phan-bien.md).

| Phần | Nơi đọc mã | Quy tắc |
|---|---|---|
| Giao diện và chia sẻ | `app/chien-dich`, `components/client.tsx` | Trang chiến dịch và cập nhật có URL riêng, ảnh Open Graph; hộp chia sẻ có nút Facebook, sao chép và menu chia sẻ nếu thiết bị hỗ trợ. |
| Bản đồ khám phá | `components/campaign-map.tsx`, `lib/campaign-map.ts` | Bản đồ và danh sách cùng dùng bộ lọc tìm chiến dịch. Mặc định hiển thị ghim ảnh qua Leaflet và OpenStreetMap. Bấm ghim để xem số tiền đã nhận và mở chiến dịch. Chọn vùng để đổi khung nhìn và danh sách, không gửi mã phiếu hay địa chỉ cá nhân cho bản đồ. Vị trí chỉ để tham khảo, không phải địa chỉ bàn giao. |
| Góp nhanh từ kết quả | `components/discovery-actions.tsx`, `lib/discovery.ts` | Chọn tiền mô phỏng, hiện vật hoặc tình nguyện. Bộ lọc giữ nguyên khi đổi giữa danh sách và bản đồ. Bấm một nhu cầu hoặc ca còn chỗ để mở đúng biểu mẫu; hạn mức được kiểm tra lại khi gửi. |
| Lịch tình nguyện | `app/lich-tinh-nguyen`, `lib/volunteer-agenda.ts` | Duyệt tuần, ngày và khu vực theo giờ Việt Nam. Chỉ hiện ca công khai, chưa bắt đầu và còn chỗ. Chọn ca chỉ mở biểu mẫu, không tự giữ chỗ. |
| Tiền và hiện vật | `app/api/gopsuc/route.ts`, `lib/db.ts` | Kiểm tra đầu vào và cập nhật trong giao dịch cơ sở dữ liệu ở máy chủ. Xác nhận tiền lặp chỉ cộng một lần. Lịch hẹn giữ chỗ hiện vật và ghi số thực nhận riêng. |
| Gửi lại khi mất mạng | `lib/retry.ts`, `lib/db.ts` | Biểu mẫu góp tiền, hẹn hiện vật, giữ chỗ và ghi khoản chi dùng khóa ngẫu nhiên cho lần gửi. Nếu bấm gửi lại cùng nội dung trong biểu mẫu đang mở, máy chủ trả kết quả cũ, không tạo bản ghi lần nữa. Khóa không xuất hiện trong phiếu tra cứu; dùng cùng khóa với nội dung khác sẽ bị từ chối. |
| Quản trị và thu chi | `app/quan-tri`, `lib/session.ts` | Máy chủ kiểm tra vai trò trước thao tác. Chỉ quản trị viên có thể duyệt, đóng và ghi khoản chi. Các khoản chi vượt số dư bị từ chối. |
| Ảnh chứng từ | `app/api/gopsuc/expense-photos`, `lib/db.ts` | Quản trị viên có thể đính kèm một ảnh chứng từ mô phỏng sau khi xác nhận đã che dữ liệu cá nhân. Ảnh được nén WebP và thêm mã SHA-256 của tệp hiển thị; mã này không chứng minh khoản chi hoặc giấy tờ là thật. Có thể ẩn ảnh mà không đổi số tiền trong sổ thu chi. |
| Bàn điều phối | `components/coordination-board.tsx`, `lib/coordination.ts` | Gom phiếu hiện vật chờ, chiến dịch chờ duyệt và ca trong 48 giờ còn trống ít nhất 30%, theo quyền quản lý. Mỗi việc dẫn đến đúng mục xử lý. Tab Nhật ký có thể điền bản nháp bằng số liệu đã ghi nhận, không tự công bố. |
| Tìm phiếu tại điểm bàn giao | `components/handoff-finder.tsx`, `app/api/gopsuc/route.ts` | Dán mã đầy đủ để tìm phiếu hiện vật trong chiến dịch đã chọn, kể cả phiếu ở trang khác hoặc đã xử lý. Máy chủ kiểm tra quyền quản lý; chỉ phiếu chờ mới xác nhận hoặc hủy được. |
| Điểm tiếp nhận | `components/handoff-point.tsx`, `app/quan-tri/page.tsx` | Ban tổ chức ghi tên, địa chỉ và giờ nhận riêng cho từng nhu cầu. Chỉ bật chỉ đường khi địa chỉ được phép công khai và đã kiểm tra. Phiếu đang chờ báo khi phiên bản điểm nhận đổi; điểm mô phỏng không có chỉ đường. |
| Kết quả bàn giao và điểm danh | `app/chien-dich/[slug]/ket-qua`, `lib/db.ts` | Tách số đang hẹn, thực nhận, đã bàn giao và ba số thu chi. Chỉ ghi đợt đã diễn ra, không quá số đã nhận; có thể dẫn tới nhật ký. Điểm danh bằng mã từ 1 giờ trước đến 12 giờ sau giờ ca, lặp không cộng thêm. Kết quả công khai chỉ hiện tổng lượt, không có mã phiếu. |
| Chia sẻ nhu cầu và ca | `app/chien-dich/[slug]/page.tsx`, `components/volunteer.tsx` | Liên kết mở đúng nhu cầu hoặc ca, có tiêu đề xem trước riêng. Không mang mã phiếu; lượt xem luôn lấy tình trạng còn nhận mới nhất. |
| Ca tình nguyện | `components/volunteer.tsx`, `lib/db.ts` | Người tổ chức đặt giờ Việt Nam và giới hạn số chỗ. Mỗi lần đăng ký cấp mã riêng để tra cứu hoặc trả chỗ trước giờ bắt đầu. Hệ thống kiểm tra sức chứa trong cùng giao dịch với việc giữ chỗ. |
| Thêm ca vào lịch | `lib/calendar.ts`, `app/api/gopsuc/volunteer-calendar` | Tải tệp `.ics` từ phiếu tình nguyện. Tệp có giờ bắt đầu, điểm tập trung và đường dẫn chiến dịch công khai, không chứa mã phiếu. Tệp đã lưu độc lập với đặt chỗ: khi hủy, khách cần xóa sự kiện trên lịch của mình. |
| Theo dõi sau khi góp | `app/tra-cuu`, `components/receipt-impact.tsx` | Phiếu cá nhân tách riêng với kết quả chung của chiến dịch. Xem tiến độ, liên kết thu chi và hai cập nhật công khai gần nhất, kể cả sau khi chiến dịch đóng. |
| Quyền trên phiếu | `lib/receipt-access.ts`, `lib/db.ts` | Mã tra cứu chỉ dùng để đọc. QR mô phỏng để xác nhận và liên kết để hủy ca có khóa riêng; chỉ bản băm lưu trên máy chủ. Phiếu cũ vẫn xem được nhưng xác nhận/hủy từ mã cũ không còn được phép. Giữ liên kết thao tác riêng để dùng lại sau khi đóng tab. |
| Lưu phiếu trên thiết bị | `components/saved-receipts.tsx`, `lib/saved-receipts.ts` | Người dùng chủ động lưu tối đa 12 mã tra cứu. Chỉ mã xem và loại phiếu được lưu trên trình duyệt; không lưu khóa thao tác, số tiền, lời nhắn hoặc tên. Mở lại trong mục Tra cứu. Bỏ lưu không hủy phiếu. |
| Ảnh bàn giao | `lib/update-image.ts`, `app/api/gopsuc/photos` | Người tổ chức có thể thêm một ảnh JPEG, PNG hoặc WebP vào bài cập nhật. Máy chủ giới hạn 4 MB, nén thành WebP tối đa 1280 px, loại metadata rồi lưu cùng bài. Ảnh của chiến dịch chờ duyệt chưa có URL truy cập công khai. |
| Trợ lý tìm cách góp | `lib/match.ts`, `lib/assist.ts`, `components/giving-assistant.tsx` | Tách câu tiếng Việt thành các nhóm hiện vật, số lượng, khu vực, ngày/buổi tình nguyện và số tiền mô phỏng. Có thể sửa điều kiện và tìm lại. Máy chủ chỉ trả nhu cầu/công việc đang mở, chặn sai đơn vị và số hiện vật gợi ý không vượt phần còn nhận. |
| Chatbot hỏi tiếp | `/tro-ly`, `app/api/tro-ly`, `lib/chat.ts` | Hỏi tiếp để đổi khu vực, số lượng hoặc lịch; xem thẻ lấy từ dữ liệu công khai. Khi bật Dùng AI, chatbot gửi tối đa 5 câu gần nhất, 3 phản hồi và dữ liệu công khai của chiến dịch đến OpenRouter để soạn câu trả lời. Nếu không có key hoặc AI lỗi thì dùng tra cứu cục bộ. Chat ở trong tab, không lưu vào tài khoản, không tự tạo phiếu. |
| Tài khoản cá nhân | `/tai-khoan`, `app/api/tai-khoan`, `lib/member-account.server.ts` | Đăng ký bằng tên đăng nhập, chỉnh sửa tên hiển thị, khu vực và giới thiệu riêng. Phiên qua cookie HttpOnly; đăng xuất thu hồi phiên, đổi mật khẩu thu hồi mọi phiên cũ. Không cấp quyền quản trị hoặc tự liên kết phiếu. Demo chưa có đặt lại mật khẩu qua email. |

Chế độ Tra nhanh dùng bộ phân loại dựa trên độ tương đồng với câu mẫu kết hợp quy tắc số lượng/lịch, chạy trên máy chủ Góp Sức và không gửi câu hỏi ra ngoài. Đây là AI theo phạm vi hẹp, không phải chatbot tạo sinh, không cần khóa API. Nếu không rõ số lượng hoặc lịch, trợ lý cho sửa điều kiện thay vì cam kết đã giữ chỗ. Bộ lọc ngày và buổi áp dụng cho giờ bắt đầu ca tình nguyện; giờ nhận hiện vật vẫn hiển thị theo nội dung ban tổ chức nhập. Bản đồ án kế thừa luồng QR, số tiền nhanh, ẩn danh, công khai giao dịch và ảnh cập nhật từ ý tưởng A1K45. Mã trên repo này là bản đồ án riêng với dữ liệu demo, chức năng hiện vật, quản trị đa chiến dịch, tra cứu, chia sẻ và AI được triển khai cho đề tài mới.

### Bật hỗ trợ AI mở rộng (tùy chọn)

1. Tạo một key riêng ở [OpenRouter](https://openrouter.ai/settings/keys), đặt trần chi tiêu nhỏ (ví dụ 1 USD để thử). Không dùng lại key đã chia sẻ qua chat, kiểm tra hạn mức trước khi bật.
2. Đặt `OPENROUTER_API_KEY` dưới dạng biến bí mật của môi trường Production trên Vercel và triển khai lại. Không dùng `NEXT_PUBLIC_`. `OPENROUTER_MODEL` không bắt buộc; mặc định `google/gemini-3.1-flash-lite`. Mô hình thay thế phải hỗ trợ đầu ra có cấu trúc, và yêu cầu chỉ được gửi tới endpoint đáp ứng điều kiện lưu giữ dữ liệu và giá trong mã.
3. Mở `/tro-ly`, mở phần bộ lọc nâng cao, nhập một câu thử không chứa thông tin cá nhân, bấm **Nhờ AI đọc câu này**, kiểm tra điều kiện và bấm **Xác nhận điều kiện và tìm**. AI chỉ bóc tách câu hỏi; không được cung cấp dữ liệu nội bộ hay quyền thao tác. Việc tìm, kiểm tra sức chứa và giữ chỗ vẫn do Góp Sức xử lý theo luồng cũ.

**Tìm gợi ý** và bộ lọc thủ công vẫn chạy cục bộ trên máy chủ Góp Sức. Chỉ bước người dùng chủ động chọn AI gửi câu hỏi tới OpenRouter. Có kiểm tra các dạng thông tin riêng tư phổ biến nhưng không thể phát hiện tất cả: người dùng không nên nhập tên, số điện thoại, mã phiếu hoặc địa chỉ nhà. Bộ lọc nâng cao, viết nháp và rà soát dùng chung 4 lần/phút theo IP và 25 lần/ngày theo giờ Việt Nam. Chatbot không dùng ngân sách này, chỉ chống spam 30 yêu cầu/phút theo IP. Cần đặt trần chi tiêu trên khóa OpenRouter để kiểm soát chi phí. Khi hết hạn mức, lỗi hoặc phản hồi quá chậm, bộ lọc cục bộ tiếp tục hoạt động. Xóa biến khóa và triển khai lại để tắt tính năng. `preview:clean` và kiểm thử tự động không sử dụng key thật.

Trần mô phỏng là 1.000–1.000.000.000 ₫ mỗi phiếu. Ví dụ “Tôi có 20 tỉ” được xử lý cục bộ: giải thích giới hạn, vẫn hiển thị chiến dịch và để người dùng tự nhập một số hợp lệ. Không gọi AI, không chia khoản và không tạo phiếu tự động.

Chatbot và bộ lọc mở rộng dùng chung hạn mức AI. Để triển khai bản có mục Tài khoản, máy chủ PostgreSQL phải áp dụng migration `member_accounts` trước khi thay bản Vercel. Hai bảng tài khoản nằm trong schema riêng, không cấp quyền truy cập cho khách qua Data API. Nếu tự host sau proxy đáng tin cậy, chỉ đặt `GOPSUC_TRUST_PROXY=1` khi proxy ghi đè `X-Forwarded-For`; Vercel dùng địa chỉ do Vercel cung cấp.

Chạy `node scripts/benchmark-assist.mjs` để chấm bộ lọc cục bộ trên 30 câu giả lập (phủ định, nhiều ý, số lượng, ngày tương đối và món không hỗ trợ). Chỉ thêm `--openrouter` nếu chủ động muốn so với mô hình thực bằng key thử nghiệm đã được nạp an toàn vào môi trường: chế độ này gọi API tối đa 30 lần và có thể tốn credit. Các câu thử không phải dữ liệu từ người dùng.

## Kịch bản trình bày cho ba người

1. **Người 1 — khách ủng hộ và chia sẻ.** Mở chiến dịch lớp học, bấm chia sẻ, tạo QR 50k dưới chế độ ẩn danh và xác nhận. Mở lại bằng mã tra cứu để thấy khoản góp đã ghi nhận. Trình bày lý do số tiền chờ không có trong tổng tiền.
2. **Người 2 — quản trị và minh bạch.** Tạo chiến dịch bằng vai trò người tổ chức. Đăng nhập vai trò quản trị viên để duyệt. Mở phần thu chi và thử ghi một khoản vượt số dư. Giải thích cách cookie phiên và API quản lý quyền.
3. **Người 3 — hiện vật và AI.** Nhập “Mình có 15 bộ dụng cụ học tập ở Quảng Nam và muốn phụ đóng gói”. Mở kết quả góp hiện vật và kiểm tra form đã điền 15 bộ. Tạo phiếu, xác nhận thực nhận 12, rồi mở lại phiếu và so với tiến độ chung. Thử đổi khu vực của cùng một yêu cầu để thấy kết quả đổi theo dữ liệu, và hỏi “mình có một cây đàn piano” để kiểm tra trường hợp không phù hợp. Đảm bảo ca đóng gói ở tương lai nếu demo gợi ý tình nguyện.

GitHub lưu lịch sử triển khai. Khi trình bày, ghi rõ phần nào được AI hỗ trợ tạo và phần nào nhóm tự kiểm tra, chỉnh sửa hoặc bổ sung. Mỗi thành viên nên chạy thử luồng mình trình bày và xem một tệp mã tương ứng.

## Kiểm tra và đóng góp

```sh
npm run check
npm test
npm run build
npm run test:api
```

Tạo nhánh riêng cho mỗi thay đổi rồi mở pull request. GitHub Actions chạy kiểm tra kiểu dữ liệu, kiểm thử nghiệp vụ, build và kiểm tra API quản trị trên bản build. Kiểm tra API tự khởi động một bản chạy cục bộ với SQLite tạm, không sử dụng dữ liệu đang chạy hoặc dữ liệu online. Tệp cơ sở dữ liệu, cấu hình cá nhân và dữ liệu thật không được đưa lên Git.

Có thể kiểm tra giao diện ở 360, 768 và 1440 px bằng `node tests/browser-smoke.mjs http://127.0.0.1:3101` sau khi chạy `preview:clean`. Đặt `GOPSUC_CHROME_PATH` trỏ đến Chrome; kiểm thử tạo hồ sơ trình duyệt tạm riêng và không tạo phiếu hay gọi OpenRouter.

### Tham khảo

- [Open Collective](https://github.com/opencollective/opencollective-frontend) cho trình bày thu chi.
- [OpenPledge](https://github.com/OpenPledge/OpenPledge) và [Relief Inventory](https://github.com/fiforms/reliefinventory) cho nhu cầu hiện vật và xác nhận bàn giao.
- [shadcn/ui](https://github.com/shadcn-ui/ui) cho tham khảo bố cục biểu mẫu, [Lucide](https://github.com/lucide-icons/lucide) cho biểu tượng và [React Share](https://github.com/nygardk/react-share) cho nút Facebook.

Ảnh minh họa do ImageGen tích hợp tạo cho bản demo. Prompt và tệp tương ứng nằm trong [tài liệu ảnh](docs/images.md).

## Của tôi và khám phá chiến dịch

Trang chủ tìm theo tên, địa điểm, nhu cầu và ca. Người dùng có thể tham gia không đăng nhập. Khi đăng nhập, nút đánh dấu lưu chiến dịch, còn ô “Lưu phiếu riêng” gắn mã xem với tài khoản trong cùng giao dịch tạo phiếu. Không nhập lại phiếu cũ tự động. Lưu trên trình duyệt trong Tra phiếu là chức năng độc lập; không đồng bộ khóa thao tác.

Trước khi triển khai bản này lên PostgreSQL cần áp dụng `supabase/migrations/20261214144212_member_library.sql` sau migration tài khoản. SQLite tạo bảng khi khởi động. Không dùng dữ liệu hoặc khóa SePay thật khi chạy thử. Xem [hướng dẫn Test Mode](docs/sepay-test.md).
