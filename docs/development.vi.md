[English](development.md) · **Tiếng Việt**

# Phát triển

Yêu cầu môi trường và quy trình đóng góp cho plugin OpenCode Kanban. Xem [CONTRIBUTORS.vi.md](../CONTRIBUTORS.vi.md) cho danh sách contributor và credits, [architecture.vi.md](architecture.vi.md) cho thiết kế runtime và [README.vi.md](../README.vi.md) cho tổng quan plugin.

## Môi trường

- Node `>= 22.18` (dự án phát triển trên Node 26).
- Không có bước build: test chạy trực tiếp file TypeScript bằng cơ chế type stripping của Node với runner `node:test` có sẵn.
- Không có runtime dependency. `@opencode/plugin@2.7.0` và `@opencode/ui` do OpenCode Desktop cung cấp lúc chạy; dev dependency chỉ gồm `@opencode/plugin` (types/tsconfig) và TypeScript.

## Lệnh

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm run verify         # typecheck + lint + test
npm run install-plugin
```

| Script | Tác dụng |
| :--- | :--- |
| `npm run typecheck` | `tsc --noEmit -p tsconfig.json` trên `plugin/**/*.ts` |
| `npm run lint` | `node scripts/lint.mjs`: lint tĩnh không cần dependency |
| `npm test` | `node --test tests`: unit test và integration test với host/server giả lập |
| `npm run verify` | Chạy typecheck, lint và test theo thứ tự (đúng lệnh CI chạy) |
| `npm run install-plugin` | Chạy `install.ps1` để sao chép `plugin/` vào thư mục plugins của OpenCode Desktop |

> [!IMPORTANT]
> Chạy `npm run verify` trước khi hoàn tất mọi thay đổi. Lint đọc manifest, cả hai README, mọi cặp tài liệu song ngữ và danh sách module runtime nên cập nhật tài liệu và manifest được kiểm tra cùng với code.

## Các kiểm tra lint (`scripts/lint.mjs`)

`scripts/lint.mjs` không cần dependency và quét:

- **File runtime plugin** (`plugin/**/*.ts` và `plugin/**/*.js`): marker cấm `TODO`/`FIXME`/`HACK`/`XXX` trong comment (nhận diện marker theo từ nguyên nên văn xuôi về trạng thái `todo` vẫn hợp lệ), `debugger`, `console.log`, `@ts-ignore`/`@ts-expect-error`, annotation kiểu `any`, `catch` rỗng không có comment, và nhãn compose hardcode (`Project`, `Model`, `Prompt`, `Effort`) thay vì key i18n.
- **Locale**: `plugin/locales/en.json` và `vi.json` phải là JSON object hợp lệ với tập key và số lượng key giống nhau.
- **Version manifest**: `package.json`, `plugin/package.json`, `plugin/plugin.toml` và `package-lock.json` phải cùng một version (`tests/version.test.ts` kiểm tra lock file).
- **Metadata README**: cả `README.md` và `README.vi.md` phải chứa metadata `version` và `promptVersion` khớp version trong `package.json`, chấp nhận badge shields.io, bullet hoặc dòng bảng. Badge shields.io phải dùng `?style=flat-square`.
- **Tài liệu song ngữ**: `README.md`, `CONTRIBUTORS.md` và mọi `docs/<name>.md` phải có bản `.vi.md` đi kèm (và ngược lại), mỗi file phải có thanh chuyển ngôn ngữ ở gần đầu file dẫn sang bản còn lại.
- **Manifest module runtime**: các import tương đối `require("./lib/...")` trong `plugin/init.ts` phải tồn tại; `$required` trong `install.ps1` phải liệt kê mọi file `plugin/lib/*.js` và không có mục cũ; cả hai README phải tài liệu hóa mọi file module runtime.

## Test (`tests/`)

- `tests/core.test.ts`: unit test cho helper thuần trong `plugin/lib/core.js` (paths, text, models, task/queue helper).
- `tests/i18n.test.ts`: parity catalog, parity placeholder, mọi key literal `tr()`/`t()` và key descriptor (`helpKey`, `labelKey`, `hintKey`, `offKey`, `unitKey`) tồn tại trong cả hai locale, và mọi key catalog đều được runtime plugin dùng.
- `tests/integration.test.ts`: nạp `plugin/init.ts` thật với harness host/server giả lập, kiểm tra đăng ký dialog/slot/titlebar/command, chọn project, queue và tự chạy, compose/lưu, model picker, Home slot, clear done, đổi thứ tự queue, setting auto-retry và timeout, và guard dispose.
- `tests/version.test.ts`: kiểm tra version/contract/capability/stores của manifest và kiểm tra `install.ps1` chỉ dùng ASCII.

## CI

`.github/workflows/ci.yml` chạy `npm ci` và `npm run verify` trên `ubuntu-latest` với Node 26 cho mọi push và pull request.

## Quy tắc release

- **Release xảy ra khi version thay đổi trên `main`.** Mọi push lên `main` (commit trực tiếp hoặc merge pull request) đều kích hoạt `.github/workflows/release.yml`, nhưng workflow chỉ phát hành release khi `version` trong `package.json` khác commit `main` trước đó. Push không tăng version sẽ không tạo release.
- Để release một cập nhật có ý nghĩa, tăng version đồng bộ trong `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` và cả hai README (metadata version và promptVersion), ví dụ patch `1.7.3` cho bản sửa nhỏ, minor `1.8.0` cho tính năng, major `2.0.0` cho thay đổi phá vỡ tương thích. Sau đó commit và push lên `main` (hoặc merge PR vào `main`).
- Không tự tạo, di chuyển hay dùng lại tag hoặc GitHub Release. Khi release, workflow chạy `npm ci && npm run verify`, gắn tag `v<version>` (ví dụ `v1.8.0`) và phát hành notes từ các PR/commit từ release trước cùng các Source code archive tự động của GitHub.
- Release notes nằm trên GitHub Releases. Không thêm lại file changelog vào repo.
- Workflow dùng `GITHUB_TOKEN` (`contents: write`, không cần personal token), `gh release create --notes-file`, liệt kê commit từ release trước (first-parent; PR đã merge cũng xuất hiện), giữ notes PR do GitHub tạo khi có, và kết thúc bằng link so sánh changelog đầy đủ. Release đã tồn tại cho cùng version sẽ được bỏ qua nên chạy lại an toàn.
- Một thay đổi chỉ hoàn tất khi đã push lên `main` và, nếu tăng version, workflow Release cho commit đó thành công.
- Các mục `CHANGELOG.md` cũ đã được nhập vào release `v1.3.1`–`v1.7.2`; file đã bị xóa và release notes hiện nằm trên GitHub Releases. Toàn bộ lịch sử ở [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).

## Ghi chú kỹ thuật

- `@opencode/plugin@2.7.0` và `@opencode/ui` do OpenCode Desktop cung cấp lúc chạy; plugin không cần bundle và không có runtime dependency.
- Dialog Kanban được đăng ký bằng `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })`; `title` truyền cho host chỉ là accessible name ("Kanban" ở cả hai locale) — header hiển thị do plugin vẽ bằng `ui.dialogHeader`. Vì Esc/click ra ngoài đi qua `onDismiss` còn `Dialog.Close()` không gọi `onDismiss`, nút đóng do plugin tự vẽ (`hideClose: true` + `iconButton` gọi `closeBoard()`) để `boardOpen` và pill titlebar luôn đồng bộ.
- `ui.field` mặc định rộng 280px; ô cần full-width phải truyền `w: "full"` (đã áp dụng cho Prompt, Title và ô search của picker).
- `Layout.OpenProject` chỉ chạy ở nửa window và không cần capability thêm; `server-write` dùng cho tạo session/prompt/interrupt. Sau khi gọi `Layout.OpenProject`, Kanban đóng lại (vì `plugin.dialog` nằm trên overlay `dialog.remote_picker` của host); khi dialog gốc kết thúc, host đăng ký project, chuyển server và mở draft tab mới. Plugin chụp snapshot danh sách tab (`id`, `kind`, `server`, `directory`, `active`) trước khi mở, rồi trong handler `Tabs.Changed`/`App.RouteChanged`/`Servers.Changed` tìm draft tab mới (hoặc draft tab hiện có vừa đổi server/directory): nếu là tab mới thì gọi `Tabs.Close(id)` + `Tabs.Focus(previousActiveTab)`, lưu `directory` của draft làm thư mục đã chọn và gọi `checkPendingPick()` **ngay** (không chờ timer) để so khớp `/api/project` và mở lại Kanban; nếu chưa khớp thì retry nhanh (0.1s + 0.06s × attempt, tối đa 12 lần ≈ 6 giây). Nếu không thấy draft tab mới (trường hợp tín hiệu đến không đúng thứ tự), plugin fallback so khớp project mới / `updatedAt` tăng.
- Danh sách model dùng `ui.virtualList` (chỉ dựng hàng hiển thị) bên trong `ui.listbox`; `rowKey` ổn định theo key model/provider-group.
- `Toast.Show` thay banner tự vẽ cũ; `Notifications.Notify` + `App.Announce` xử lý thông báo hệ thống/accessibility; `App.SetBadge` điều khiển badge dock/taskbar.
- Chuỗi UI nằm trong `plugin/locales/en.json` và `vi.json` (catalog `locales/<lang>.json` của host); `install.ps1` sao chép toàn bộ `plugin/` gồm `locales/` và `lib/`. `I18n.Date(ts, "time")` format thời gian "Done at …". `vi.json` là locale tiếng Việt; tài liệu repo và comment code viết bằng tiếng Anh.
- `install.ps1` chỉ dùng ASCII để Windows PowerShell 5.1 đọc đúng mà không cần BOM. Script kiểm tra cây mã nguồn, staging bản sao `plugin/`, hoán đổi vào đích (giữ backup để rollback) và xóa file cũ từ lần cài trước. Danh sách `$required` phải gồm mọi module runtime dưới `plugin/lib/`.
- Slot `home.main` nằm trong cột session của Home (tối đa ~720px) giữa ô search và danh sách session, nên thẻ Home được thiết kế dạng list gọn thay vì board bốn cột.
- `tsconfig.json` kế thừa `@opencode/plugin/gui-experimental/tsconfig.json` và bật `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitReturns`.
- Module runtime được `plugin/init.ts` nạp bằng `require("./lib/<file>.js")` tương đối; giữ chúng là JavaScript CommonJS thuần, không có cú pháp TypeScript. Logic thuần, mô tả setting và helper endpoint HTTP/session được dùng lại thay vì lặp trong entry.
