[English](CONTRIBUTORS.md) · **Tiếng Việt**

# Contributor

Cảm ơn tất cả những người đã xây dựng và duy trì OpenCode Kanban.

## Thành viên

| Tên | Vai trò | Phạm vi |
| :--- | :---: | :--- |
| [eovipmak](https://github.com/eovipmak) | Author & Maintainer | Kiến trúc plugin, tích hợp host, UI, i18n, test, tooling CI/release và tài liệu |

## Hướng dẫn đóng góp

1. Mở issue hoặc thảo luận cho bug, ý tưởng tính năng hoặc câu hỏi thiết kế trước khi thay đổi lớn.
2. Tạo nhánh gọn từ `main` và giữ mỗi thay đổi tập trung vào một vấn đề.
3. Tuân theo quy ước dự án trong [AGENTS.md](AGENTS.md) và hướng dẫn phát triển trong [docs/development.vi.md](docs/development.vi.md).
4. Mọi thay đổi hành vi phải có chủ đích và được test bao phủ; giữ nguyên host contract, UI/i18n id, chuỗi toast và thứ tự sự kiện trừ khi thay đổi yêu cầu rõ ràng.
5. Giữ module runtime dưới `plugin/lib/` là JavaScript CommonJS thuần và cập nhật `install.ps1`, cả hai README và `scripts/lint.mjs` khi thêm/bớt file runtime.
6. Giữ tài liệu song ngữ: cập nhật file tiếng Anh và bản `.vi.md` cùng lúc, có thanh chuyển ngôn ngữ ở đầu file.
7. Chạy `npm run verify` (typecheck + lint + test) và đảm bảo mọi thứ đều pass.
8. Commit với message tiếng Anh rõ ràng (ví dụ `refactor: split plugin modules and reuse shared helpers` hoặc `docs: add bilingual docs and contributors`), sau đó mở pull request vào `main`.

> [!NOTE]
> Release được tự động thực hiện từ `main` khi version tăng; contributor không tự tạo tag hay GitHub Release. Xem [docs/development.vi.md](docs/development.vi.md#quy-tắc-release).

## Quy ước phát triển

- **Entry và module**: `plugin/init.ts` chỉ điều phối state, handler, host contribution và wiring; logic thuần, HTTP/session API, cache catalog, xử lý chọn project gốc của host và UI builder nằm trong các module có vai trò rõ ràng dưới `plugin/lib/`.
- **Tương thích runtime host**: module cục bộ nạp bằng `require("./lib/...")` tương đối giữ dạng CommonJS thuần, không có cú pháp TypeScript; `plugin/lib/core.js` giữ bề mặt export ổn định.
- **Tái sử dụng thay vì copy-paste**: hằng số, mô tả setting, chuẩn hóa prefs, format, paths, HTTP/session helper và UI primitive dùng chung nằm ở một nơi.
- **Comment giải thích "tại sao"**: comment ngắn (1–2 dòng) cho ràng buộc host, dữ liệu cũ, edge case, đánh đổi hoặc lý do bảo mật/hiệu năng; tránh lặp lại điều code đang làm.
- **Không thêm dependency thừa**: plugin không có runtime dependency và không có bước build; tooling dev tối giản (`@opencode/plugin`, TypeScript, Node built-ins).
- **Repo sạch**: không để file tạm, output debug (`console.log`), ghi chú nháp hoặc artifact sinh tự động trong repo.
- **Kiểm tra**: `npm run verify` phải pass trước khi coi thay đổi hoàn tất.

## Credits

- **OpenCode Desktop** và các package host `@opencode/plugin@2.7.0`, `@opencode/ui` cho runtime GUI plugin, component và host service.
- **TypeScript 7.1.2** cho type checking và **Node.js** (`>= 22.18`, phát triển trên Node 26) với runner `node:test` có sẵn và type stripping TypeScript gốc.
- **shields.io** cho badge README và **GitHub Actions** cho CI và release tự động.
- Lịch sử và release notes được phát hành trên [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
