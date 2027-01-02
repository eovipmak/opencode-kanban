# OpenCode Kanban Plugin

[English](README.md) · **Tiếng Việt**

Plugin giao diện cho **OpenCode Desktop V2**: bổ sung một **dialog Kanban cố định** (mở toàn màn hình trong cửa sổ OpenCode) và một **thẻ Kanban gọn trên trang Home** để tạo và chạy task theo **project** (máy này hoặc SSH server khác), **model**, **effort (variant)** và **prompt**.

![Phiên bản](https://img.shields.io/badge/version-1.9.1-blue?style=flat-square)
![Phiên bản prompt](https://img.shields.io/badge/promptVersion-1.9.1-8b5cf6?style=flat-square)
![Hợp đồng GUI](https://img.shields.io/badge/GUI%20contract-1.22-0ea5e9?style=flat-square)
![Capability](https://img.shields.io/badge/capability-server--write-orange?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A522.18-339933?style=flat-square)
![Ngôn ngữ](https://img.shields.io/badge/locales-en%20%7C%20vi-10b981?style=flat-square)

> [!IMPORTANT]
> Plugin chỉ yêu cầu capability `server-write` (tạo session, gửi prompt, dừng session). Capability `windows` không còn được dùng.

> [!NOTE]
> Tài liệu repo và comment code viết bằng tiếng Anh, mỗi tài liệu có bản tiếng Việt đi kèm (`README.vi.md`, `docs/*.vi.md`, `CONTRIBUTORS.vi.md`). `plugin/locales/vi.json` là locale giao diện tiếng Việt.

| Trường | Giá trị |
| :--- | :--- |
| **Plugin id** | `opencode-kanban` |
| **Version** | `1.9.1` |
| **Prompt version** | `1.9.1` |
| **GUI contract** | `1.22` (OpenCode Desktop 2.7.x) |
| **Capability** | chỉ `server-write` |
| **Runtime** | entry TypeScript + module cục bộ CommonJS thuần, không cần bước build |
| **UI locales** | `en`, `vi` (212 key mỗi catalog, parity) |

## Tính năng

### Dialog Kanban và thẻ Home

- **Điểm mở**: nút **Kanban** trên titlebar, command palette (`Kanban: Open Kanban window`, `Kanban: Create new task`), lệnh `/kanban` và thẻ Kanban trên Home.
- **Board**: bốn cột (To do → Queued → In progress → Done), ô search, lọc project, nút settings và reload, cùng một nút **+ New task** duy nhất trên toolbar. Card hiển thị title, đoạn prompt, meta project/server/model/effort, trạng thái và các thao tác, kèm xác nhận xóa ngay trên card và **Clear done**.
- **Màn hình compose**: ô prompt (`Ctrl/Cmd + Enter`), title tùy chọn, và các picker project / model / effort. Picker là overlay bên trong dialog Kanban; thư mục project remote dùng dialog **Open project** gốc của host (`Layout.OpenProject`) rồi mở lại Kanban.
- **Thẻ Home** (slot `home.main`): tối đa 5 task kèm một thao tác nhanh mỗi hàng, và liên kết tới board đầy đủ.
- **Thiết kế**: theo design system của OpenCode Desktop (host dialog, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList`, avatar tile và server indicator).
- **Thông báo**: toast của host, badge dock/taskbar (`App.SetBadge`) và thông báo hệ thống qua `Notifications.Notify` + `App.Announce`.

### Hàng đợi theo project

- Mỗi task chạy trong **session riêng**; plugin khóa theo cặp **(server, project)** (đường dẫn đã chuẩn hóa, gồm cả thư mục cha/con lồng nhau; chỉ không phân biệt hoa thường với đường dẫn kiểu Windows) để hai agent không sửa cùng thư mục cùng lúc. Các server khác nhau vẫn chạy song song.
- Project đang bận đưa task tiếp theo vào cột **Queued** (chưa có session), mặc định FIFO. Card trong queue có thể di chuyển lên/xuống (`queueOrder`), hủy về To do, hoặc kéo thả giữa các cột; task tiếp theo tự chạy khi task trước hoàn tất, dừng hoặc bị xóa.
- Xóa task đang chạy sẽ gửi `interrupt` trước; task có server chưa ready sẽ chờ trong queue và tự chạy khi server sẵn sàng.

### Tính năng task

- **Đa server**: mỗi task lưu `server` (`local` hoặc `ssh:<id>…`); mọi lời gọi API session đều truyền `options.server`, và picker nạp project từ mọi server đang `ready`.
- **Chạy task**: `POST /api/session` rồi `POST /api/session/{id}/prompt`; session được gắn badge `Kanban`.
- **Effort**: lấy từ variants của model, lưu trên task và ghi nhớ theo từng model.
- **Theo dõi**: dùng `Sessions.Get()` + `Sessions.Changed` của host; gọi `GET /api/session/{id}` một lần sau khi session dừng, kèm vòng đối soát dự phòng thưa. Task tự chuyển sang Done/Failed.
- **Auto-retry**: task failed tự xếp hàng lại tối đa theo giới hạn trong Settings (Off / 1 / 2 / 3) kèm số lần retry; chuỗi retry reset khi thành công, bị dừng hoặc chạy thủ công.
- **Timeout**: lần chạy vượt giới hạn (Off / 5 / 15 / 30 / 60 phút) bị interrupt và đánh dấu failed, cho queue của project tiến tiếp.
- **Hành động trên card**: Run / Run again, Stop, Open session, Edit, Delete, Cancel queue, queue move up/down, kéo thả.
- **Lưu trữ**: store `tasks` và `prefs` dùng chung giữa các cửa sổ; task/prefs cũ không có server được coi là `local`.

### Trạng thái task

| `status` | Cột hiển thị | Ý nghĩa |
| :---: | :---: | :--- |
| `todo` | To do | Chưa chạy, hoặc đã dừng / bỏ khỏi queue |
| `queued` | Queued | Đang chờ project rảnh, chưa có session |
| `doing` | In progress | Đã tạo session và gửi prompt; đang được theo dõi |
| `done` | Done | Session kết thúc với `outcome: succeeded`, hoặc kéo thả thủ công |
| `failed` | Done (chữ đỏ) | Session thất bại / không khởi động / không gửi được prompt |

## Cài đặt

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Trình cài đặt tạo bản staging rồi thay thế toàn bộ thư mục `plugin/` vào `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`, nên file cũ được xóa tự động. Sau đó trong **OpenCode Desktop → Settings → Extensions → Plugins**: bật **Kanban** và cấp quyền capability `server-write` (phải xác nhận lại khi file plugin thay đổi). Gỡ cài đặt bằng `.\install.ps1 -Uninstall`.

## Cấu trúc dự án

```text
opencode-kanban-plugin/
├── README.md / README.vi.md
├── CONTRIBUTORS.md / CONTRIBUTORS.vi.md
├── AGENTS.md
├── docs/architecture.md / architecture.vi.md
├── docs/development.md / development.vi.md
├── package.json / package-lock.json / tsconfig.json
├── install.ps1
├── scripts/lint.mjs
├── tests/
├── .github/workflows/ci.yml / release.yml
└── plugin/
    ├── plugin.toml           # manifest GUI plugin (id, contract 1.22, capabilities, stores)
    ├── package.json
    ├── init.ts               # entry window CommonJS: state, handler, contribution, wiring
    ├── lib/
    │   ├── core.js, paths.js, text.js, models.js, tasks.js
    │   ├── schema.js, settings.js, prefs.js, format.js, http.js
    │   ├── session-api.js, catalog-api.js, catalog.js, native-pick.js
    │   └── ui-kit.js, ui-home.js, ui-board.js, ui-compose.js, ui-modals.js
    └── locales/en.json, locales/vi.json
```

Các module `plugin/lib/*.js` là CommonJS thuần vì host nạp module cục bộ bằng `require("./lib/...")`. Xem [docs/architecture.vi.md](docs/architecture.vi.md) ([English](docs/architecture.md)) để biết kiến trúc runtime, host API và luồng dữ liệu.

## Phát triển

Yêu cầu Node `>= 22.18` (phát triển trên Node 26): TypeScript chạy trực tiếp bằng cơ chế type stripping của Node với runner `node:test` có sẵn — không cần build và không thêm dependency.

```powershell
npm install
npm run typecheck
npm run lint
npm test
npm run verify         # typecheck + lint + test (giống CI)
npm run install-plugin
```

> [!TIP]
> Chạy `npm run verify` trước khi commit. Xem chi tiết lint, CI, quy trình release và ghi chú kỹ thuật tại [docs/development.vi.md](docs/development.vi.md) ([English](docs/development.md)).

> [!IMPORTANT]
> **Quy tắc release:** release xảy ra khi version thay đổi trên `main`. Tăng đồng bộ `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` và cả hai README, sau đó commit và push lên `main`. Không tự tạo tag hay GitHub Release; `.github/workflows/release.yml` sẽ phát hành `v<version>` khi version thay đổi.

## Đóng góp

Mọi đóng góp đều được chào đón. Xem [CONTRIBUTORS.vi.md](CONTRIBUTORS.vi.md) ([English](CONTRIBUTORS.md)) để biết danh sách contributor, quy trình, quy ước và credits. Quy ước dành cho agent nằm trong [AGENTS.md](AGENTS.md).

## Trạng thái

Phiên bản hiện tại: `1.9.1` — bản bảo trì tách runtime thành các module CommonJS có vai trò rõ ràng dưới `plugin/lib/`, bổ sung tài liệu song ngữ, tài liệu contributor, lint và test cho helper; không thay đổi hành vi người dùng, contract giữ nguyên `1.22`. Đã kiểm chứng bằng `npm run verify`.

Lịch sử release nằm ở [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases).
