# Người đóng góp

[English](CONTRIBUTORS.md) · **Tiếng Việt**

Cảm ơn tất cả những ai đã góp phần xây dựng và duy trì **OpenCode Kanban**.

## Người đóng góp

| Người đóng góp | Vai trò |
| :--- | :--- |
| **eovipmak** | Tác giả & người duy trì |

Phạm vi duy trì: kiến trúc plugin, tích hợp host, UI, i18n, test, tooling CI/release và tài liệu.

## Đóng góp

1. **Đọc quy ước** — bắt đầu với [AGENTS.md](AGENTS.md). Code, comment, tài liệu và commit message viết bằng tiếng Anh; README, CONTRIBUTORS và docs có thêm bản dịch tiếng Việt.
2. **Cài đặt môi trường** — yêu cầu Node `>= 22.18`. Chạy `npm install`, sau đó chạy `npm run verify` (typecheck + lint + test) trước khi commit hoặc mở pull request.
3. **Giữ tương thích runtime** — các module runtime trong `plugin/lib/` phải giữ dạng CommonJS thuần. Khi thêm hoặc xóa file runtime, cập nhật `$required` trong `install.ps1`, phần cấu trúc dự án trong cả hai README và `scripts/lint.mjs` nếu cần.
4. **Giữ hợp đồng ổn định** — giữ nguyên export công khai, ID UI/i18n, chuỗi toast và thứ tự sự kiện trừ khi thay đổi thực sự cần điều đó.
5. **Giữ docs song ngữ** — `README.md`, `CONTRIBUTORS.md` và các file trong `docs/` là bản tiếng Anh mặc định; các file `*.vi.md` tương ứng là bản tiếng Việt. Cập nhật cả hai ngôn ngữ trong cùng thay đổi và chạy `npm run verify` để `scripts/lint.mjs` kiểm tra đồng bộ version, `promptVersion` và link chuyển ngôn ngữ.
6. **Kiểm tra** — chạy `npm run verify` (typecheck + lint + test) và đảm bảo mọi thứ đều pass trước khi mở pull request vào `main`.
7. **Commit** — dùng message tiếng Anh rõ ràng (ví dụ `refactor: split plugin modules and reuse shared helpers` hoặc `docs: add bilingual docs and contributors`).
8. **Thêm tên bạn** — thêm tên vào bảng người đóng góp ở trên khi có đóng góp thường xuyên.

> [!NOTE]
> Release được tự động thực hiện từ `main` khi version tăng; contributor không tự tạo tag hay GitHub Release. Xem [docs/development.vi.md](docs/development.vi.md#quy-tắc-release) ([English](docs/development.md#release-rule)).

## Quy ước phát triển

- **Entry và module** — `plugin/init.ts` chỉ điều phối state, handler, host contribution và wiring; logic thuần, HTTP/session API, cache catalog, xử lý chọn project gốc của host và UI builder nằm trong các module có vai trò rõ ràng dưới `plugin/lib/`.
- **Tương thích runtime host** — module cục bộ nạp bằng `require("./lib/...")` tương đối giữ dạng CommonJS thuần, không có cú pháp TypeScript; `plugin/lib/core.js` giữ bề mặt export ổn định.
- **Tái sử dụng thay vì copy-paste** — hằng số, mô tả setting, chuẩn hóa prefs, format, paths, HTTP/session helper và UI primitive dùng chung nằm ở một nơi.
- **Comment giải thích "tại sao"** — comment ngắn (1–2 dòng) cho ràng buộc host, dữ liệu cũ, edge case, đánh đổi hoặc lý do bảo mật/hiệu năng; tránh lặp lại điều code đang làm.
- **Không thêm dependency thừa** — plugin không có runtime dependency và không có bước build; tooling dev tối giản (`@opencode/plugin`, TypeScript, Node built-ins).
- **Repo sạch** — không để file tạm, output debug (`console.log`), ghi chú nháp hoặc artifact sinh tự động trong repo.
- **Kiểm tra** — `npm run verify` phải pass trước khi coi thay đổi hoàn tất.

## Ghi công

- **OpenCode Desktop** và các package host `@opencode/plugin@2.7.0`, `@opencode/ui` cho runtime GUI plugin, component và host service.
- **TypeScript 7.1.2** cho type checking và **Node.js** (`>= 22.18`, phát triển trên Node 26) với runner `node:test` có sẵn và type stripping TypeScript gốc.
- **shields.io** cho badge README và **GitHub Actions** cho CI và release tự động.
- Lịch sử và release notes được phát hành trên [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
