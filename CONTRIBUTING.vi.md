# Đóng góp cho OpenCode Kanban

[English](CONTRIBUTING.md) · **Tiếng Việt**

Cảm ơn bạn đã quan tâm đóng góp. Plugin này do một người duy trì nên mọi
đóng góp đều quý: báo lỗi, đề xuất tính năng, dịch thuật, sửa tài liệu và
code.

## Cách đóng góp

- **Báo lỗi** hoặc **đề xuất tính năng** bằng mẫu issue có sẵn.
- **Nhận một issue** gắn nhãn
  [`good first issue`](https://github.com/eovipmak/opencode-kanban/labels/good%20first%20issue)
  hoặc [`help wanted`](https://github.com/eovipmak/opencode-kanban/labels/help%20wanted).
  Hãy bình luận vào issue trước khi bắt đầu để tránh làm trùng.
- **Cải thiện tài liệu** hoặc **thêm bản dịch giao diện** trong
  `plugin/locales/`.
- **Review pull request** và test thử trong OpenCode Desktop.

Bạn cũng có thể xem plugin đi kèm
[Next Actions Suggestion](https://github.com/eovipmak/opencode-next-actions-suggestion).

## Cài đặt môi trường phát triển

Yêu cầu Node `>= 22.18`.

```bash
npm install
npm run verify   # typecheck + lint + test, cùng bộ kiểm tra CI chạy
```

Cài plugin vào OpenCode Desktop để test thủ công:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Sau đó bật plugin trong **OpenCode Desktop → Settings → Extensions →
Plugins** và phê duyệt quyền `server-write`.

## Quy tắc chung

- Đọc [AGENTS.md](AGENTS.md) trước khi sửa code; file này chứa quy tắc dự
  án cho contributor.
- Module runtime trong `plugin/lib/` phải giữ plain CommonJS (không dùng cú
  pháp TypeScript) vì host OpenCode nạp chúng bằng `require()` tương đối.
- Giữ ổn định public export, UI/i18n ID và hợp đồng với host, trừ khi thay
  đổi bắt buộc phải sửa.
- Khi thêm hoặc xóa file runtime, cập nhật danh sách `$required` trong
  `install.ps1` và mục cấu trúc dự án ở cả hai README.
- Không thêm runtime dependency; plugin hiện không có dependency nào và
  không cần bước build.
- Chạy `npm run verify` và đảm bảo đạt trước khi mở pull request.

## Tài liệu và bản dịch

Tiếng Anh là ngôn ngữ tài liệu mặc định, mỗi tài liệu có bản tiếng Việt đi
kèm (`*.vi.md`). Cập nhật được cả hai thì tốt; nếu bạn chỉ viết được một
ngôn ngữ, cứ mở pull request và ghi chú trong mô tả, maintainer sẽ đồng bộ
bản còn lại trước khi merge. Đừng để yêu cầu dịch thuật cản bạn đóng góp.

## Pull request

- Mỗi pull request tập trung vào một thay đổi.
- Commit message bằng tiếng Anh, rõ ràng, ví dụ `feat: add task export`
  hoặc `fix: keep queue order after reload`.
- Mô tả đã đổi gì, vì sao và đã test thế nào. Với thay đổi giao diện, kèm
  ảnh chụp hoặc đoạn ghi hình ngắn nếu có thể.
- Liên kết issue liên quan bằng `Closes #<số>` khi phù hợp.

## Giấy phép

Khi đóng góp, bạn đồng ý đóng góp của mình được cấp phép theo
[MIT License](LICENSE).
