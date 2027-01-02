[English](README.md) · **Tiếng Việt**

# OpenCode Kanban Plugin

[![Version](https://img.shields.io/badge/version-1.9.1-blue?style=flat-square)](https://github.com/eovipmak/opencode-kanban/releases)
[![Prompt version](https://img.shields.io/badge/promptVersion-1.9.1-purple?style=flat-square)](https://github.com/eovipmak/opencode-kanban/releases)
[![GUI contract](https://img.shields.io/badge/contract-1.22-brightgreen?style=flat-square)](docs/architecture.vi.md#host-contract)
[![Capability](https://img.shields.io/badge/capability-server--write-orange?style=flat-square)](plugin/plugin.toml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.18-5FA04E?style=flat-square)](https://nodejs.org/)
[![Locales](https://img.shields.io/badge/locales-en%20%7C%20vi-blueviolet?style=flat-square)](plugin/locales/vi.json)

Plugin giao diện cho **OpenCode Desktop V2**: bổ sung một **dialog Kanban cố định** (mở toàn màn hình bên trong cửa sổ OpenCode, không phải cửa sổ phụ nổi) và một **thẻ Kanban gọn trên trang Home** để tạo và chạy task theo **project** (máy này hoặc một SSH server khác), **model**, **effort (variant)** và **prompt**.

| Trường | Giá trị |
| :--- | :---: |
| Plugin id | `opencode-kanban` |
| Version | `1.9.1` |
| Prompt version | `1.9.1` |
| GUI contract | `1.22` (OpenCode Desktop 2.7.x) |
| Capability | chỉ `server-write` |
| Runtime | entry TypeScript + module cục bộ CommonJS thuần, không cần bước build |
| UI locales | `en`, `vi` (212 key mỗi catalog, parity) |

> [!IMPORTANT]
> Plugin chỉ yêu cầu capability `server-write` (tạo session, gửi prompt, dừng session). Capability `windows` không còn được dùng.

> [!NOTE]
> Tài liệu repo và comment code viết bằng tiếng Anh; mỗi tài liệu có bản tiếng Việt đi kèm (`README.vi.md`, `docs/*.vi.md`, `CONTRIBUTORS.vi.md`). `plugin/locales/vi.json` vẫn là locale giao diện tiếng Việt (bản địa hóa sản phẩm).

## Giao diện theo design system của OpenCode

Giao diện bám sát cách OpenCode Desktop bố trí giao diện của chính nó (tham khảo: `packages/desktop/plugins/*`, `packages/desktop/apps/desktop/src/shell/view/home.rs` và bộ component `@opencode/ui`):

- **Host dialog**: Kanban là một `ctx.AddDialog` với id `board`, `size: "fullscreen"`, mở bằng `Dialog.Open("board")` — host vẽ overlay, frame và xử lý `Esc`/click ra ngoài; đóng bằng nút `×` riêng của plugin (`closeBoard()`), còn `onDismiss` của host đồng bộ lại state khi người dùng nhấn Esc hoặc click ra ngoài.
- **Typography**: body 13/20 tracking `-0.04`; heading 13 medium lineHeight 16; title 15 medium tracking `-0.13`; notes 12/16; màu `text-strong` / `text-chrome` / `text-muted` / `text-faint`.
- **Bề mặt**: thân dialog `bg-base`; cột Kanban `surface-1` radius 8; card `bg-base` viền `border-weak` 0.5 và radius 6.
- **Đường phân cách**: dùng `ui.divider` của host với màu `border-base`.
- **Nút**: `contrast` cho hành động chính (như "Create & run"), `neutral` cho nút phụ, `ghost` cho Cancel, `ghost-muted` cho icon hành động trên hàng; kích thước chuẩn 28 / 24 / 20.
- **Hàng có thể chọn**: `hover: "surface-hover"`, `press: "surface-press"`, `hoverTransition: "instant"`, radius 6, cao 32–68 tùy nội dung.
- **Component của host**: header dialog dùng `ui.dialogHeader`; letter tile dùng avatar token (`avatar-orange`…`avatar-purple`, `avatar-text`, `avatar-ring`), badge server dùng `ui.badge`, trạng thái server dùng `ui.serverIndicator` + `Servers.Health()`, danh sách model dài dùng `ui.virtualList`.
- **Không dùng**: tile màu accent, badge nhiều màu hoặc nền màu đậm; trạng thái hiển thị bằng chấm tròn 6px nhỏ cùng chữ màu trạng thái.

### Dialog Kanban (toàn màn hình, cố định)

- Mở từ nút **Kanban** trên titlebar, command palette (`Kanban: Open Kanban window`, `Kanban: Create new task`), slash command `/kanban`, hoặc thẻ Kanban trên Home.
- **Dialog header**: `ui.dialogHeader` với tiêu đề **Kanban**, mô tả `N tasks · N running · N queued` (đã bản địa hóa), và nút đóng `×` (`board-close`).
- **Toolbar**: ô **Search tasks…** (icon kính lúp, nút Clear), nút lọc project (ghost, chuyển neutral khi đang lọc), nút settings (bánh răng), nút reload, nút **+ New task** (contrast).
- **Board 4 cột**: To do → Queued → In progress → Done. Các cột nền `surface-1`; header cột gồm chấm màu + tên + số lượng. Chỉ có **một** nút **+ New task** duy nhất trên toolbar (không lặp `+` ở đầu cột và không có nút "create first task" khi board rỗng).
- **Card**: title 13 medium, đoạn prompt rút gọn 13 regular màu muted (2 dòng), dòng meta `project [· server] · model [· effort]` 12px faint (có icon `server` khi task thuộc server remote), dòng trạng thái (loader + label, chấm "Waiting for project to be free", "Done at HH:mm" qua `I18n.Date`, chữ lỗi màu đỏ), hàng icon hành động `ghost-muted` 20px; **Run** là nút `neutral` nhỏ.
- **Xác nhận xóa** ngay trên card (viền đỏ, nút Cancel / Delete).
- **Clear done**: header cột Done hiện nút icon `ghost-muted` nhỏ khi cột không rỗng; bấm vào sẽ hiện xác nhận ngay trong cột rồi xóa các task done/failed đang hiển thị ở đó (session được giữ lại, toast báo số task đã xóa). Hủy, chuyển sang compose, đổi bộ lọc project hoặc đóng board sẽ reset xác nhận.
- **Thông báo**: `Toast.Show` của host (info / success / error, icon + thời lượng); badge dock/taskbar qua `App.SetBadge`; thông báo hệ thống qua `Notifications.Notify` + `App.Announce`.

### Màn hình soạn task (bên trong dialog Kanban)

- Header: nút back + tiêu đề 15 medium + mô tả 13 muted + nút `×` đóng dialog; hairline; footer cố định (hairline + gợi ý `Ctrl/Cmd + Enter` + Cancel / Create task / Create & run).
- Vùng scroll giữa, max width 640px, padding 16, các block cách nhau 20:
  - **Prompt**: ô multiline full-width (min 160 / max 300), `Ctrl/Cmd + Enter` để lưu.
  - **Title**: ô full-width, tùy chọn.
  - **Execution**: nhãn section 13 regular muted + panel `bg-base` viền hairline gồm các hàng:
    - **Project**: icon 16px + "Project" + tên project + đường dẫn (kèm tên server với project SSH) + chevron.
    - **Model**: icon 16px + "Model" + tên model + `provider · modelID` + chevron.
    - **Effort**: icon 16px + segmented control full-width (`Default` + các variant của model: None / Minimal / Low / Medium / High / XHigh / Max), ẩn khi model không có variant.
  - Lỗi hiển thị bằng dòng chữ đỏ 13px (không có banner nền đỏ).
- Mở màn hình compose (tạo mới hoặc sửa task) sẽ đóng mọi picker modal đang mở.

### Modal overlay bên trong dialog Kanban (project / server / model picker / settings)

Các picker là **overlay nằm bên trong dialog Kanban** (`modal-layer` ghim 4 cạnh dialog, backdrop tối `#00000040`/`#00000080`, card radius 12 + shadow `overlay`): host chỉ cho phép mở một plugin dialog tại một thời điểm nên không thể chồng dialog thứ hai; màn hình bên dưới vẫn render phía sau overlay. Card dùng `ui.dialogHeader` (`hideClose: true`, tự vẽ nút back/`×`) và `ui.listbox` / `ui.virtualList`.

- **Project picker**:
  1. Header modal: tiêu đề "Select project" (hoặc "Filter by project"), bộ đếm `filtered/total`, nút đóng `×`.
  2. Ô search (`Search projects…`), lọc theo tên, đường dẫn hoặc tên server trên mọi server (hoặc trong server đang xem).
  3. Hàng **+ Add project** ở đầu panel → mở modal **server picker** (trong cùng dialog).
  4. Danh sách project phẳng, mỗi hàng: letter tile 24px (avatar token của host) + tên project + badge server qua `ui.badge` + đường dẫn + dấu check nếu được chọn.
     - Sắp xếp theo hoạt động gần nhất do chính server ghi nhận (`time.active` / `time.updated` của `/api/project`, tức `updatedAt`), mới nhất trước, rồi theo tên; gom từ mọi server, mỗi project một lần — plugin không tự lưu danh sách "recent" riêng.
     - Chế độ lọc có thêm hàng **All projects** ở đầu danh sách.
  5. Hàng **Other projects** ở cuối danh sách (khi không search) → mở modal **server picker** ở chế độ duyệt project.
  - Chọn project (hoặc áp dụng bộ lọc) sẽ đóng overlay (`chooseProject` xóa `modal`) và quay về màn hình compose / board đã lọc.
- **Server picker**: header có nút back + `×`; ô `Search servers…`; panel danh sách nền `surface-1`:
  - **This computer** (server `local`) đầu tiên: icon `monitor` + `ui.serverIndicator` + tên máy + dòng phụ "This computer".
  - Các SSH server từ `Servers.List()`: icon `terminal` + `ui.serverIndicator` (health từ `Servers.Health(key)`, khóa khi `auth`, spinner khi `starting`) + tên server (kèm trạng thái khi không `ready`, hoặc "Could not load projects") + chevron.
  - Chế độ **Add project** — dùng lại luồng "Add project" của chính OpenCode:
    - **Máy này** (`isLocal`) ⇒ `Workspace.PickDirectoryAsync` (hộp thoại chọn thư mục của OS) → `GET /api/location?location[directory]=…` → đọc lại `GET /api/project` → chọn project vừa thêm và nạp model của nó; **dialog Kanban vẫn mở**.
    - Server khác (SSH, WSL, loopback khác) ⇒ đóng dialog Kanban và gọi **`Layout.OpenProject(serverKey, title)`** của host — mở **dialog "Open project"** gốc của OpenCode (tiêu đề Open project + tên server, ô đường dẫn, chip `root` / `/` / `workspaces` / `…`, breadcrumb, cây thư mục, chip project gần đây, Cancel / Select folder). Plugin không tự vẽ folder picker và không bao giờ gọi `/api/fs/list`.
      - Khi người dùng chọn thư mục, host đăng ký project, chuyển server và mở một draft tab "new session" trong cửa sổ chính (tác dụng phụ cố định của `Layout.OpenProject`). Plugin phát hiện draft tab vừa mở/thay đổi qua `Tabs.List()`, `Tabs.Changed`, `App.RouteChanged`, `Servers.Changed`, **đóng ngay draft tab mới** (`Tabs.Close`) và **khôi phục tab active trước đó** (`Tabs.Focus`) — để không còn tab "new session" nào mở và giao diện không giật; sau đó so khớp thư mục draft với `/api/project` (có fallback sang project mới / `updatedAt` tăng) và **mở lại dialog Kanban ngay** ở màn hình compose / filter với project đã chọn (kể cả khi thư mục đã có project, hoặc người dùng đang ở draft tab và host thay đổi tab đó tại chỗ).
      - Nếu người dùng hủy dialog gốc, Kanban vẫn đóng; mở lại Kanban từ titlebar/Home sẽ xóa trạng thái pending.
  - Chế độ **Browse projects**: chọn server sẽ quay lại project modal đã lọc theo project của server đó (có thanh context ở đầu danh sách: icon server + tên + nút `×` "Show all servers").
- **Model picker**: header "Select model" + bộ đếm; ô search + danh sách ảo qua `ui.virtualList` nhóm theo provider, mỗi model có letter tile 24px, tên model, model ID và dấu check; danh sách và variant lấy từ đúng server/project qua `/api/model` + `/api/model/default`, tên model/provider lấy từ `Models.Get()` của host.
- Trạng thái loading / empty / error + nút **Retry** `neutral` nhỏ.
- **Settings modal** (nút bánh răng trên toolbar): segmented control **Auto-retry failed tasks** (Off / 1 / 2 / 3) và **Task timeout** (Off / 5 / 15 / 30 / 60 min), lưu trong `prefs` (`autoRetryLimit`, `timeoutMinutes`).

### Thẻ Kanban trên trang Home

- Nằm trong slot `home.main` (cột session của Home, max width ~720px, ngay dưới ô search và trên danh sách session).
- Hàng header theo phong cách section "Projects" của Home: chữ **Kanban** 13 medium muted + số task + "N running / N queued"; bên phải là icon `ghost-muted` (chevron thu gọn/mở rộng, reload) và nút **+ New task** `neutral` nhỏ — nút tạo task duy nhất trên Home.
- Panel `surface-1`, radius 8, viền hairline: tối đa 5 task, thứ tự In progress → Queued → To do → Failed → Done; mỗi hàng cao 46px gồm glyph trạng thái, title, dòng meta `project [· server] · model [· effort]`, label trạng thái và 1 icon thao tác nhanh (run / cancel queue / stop / run again); bấm vào hàng để mở session hoặc sửa task.
- Hàng footer "Open Kanban board [· N more tasks]" kèm chevron — mở dialog Kanban cố định.
- Khi chưa có task: tiêu đề "No tasks yet" + mô tả (không thêm nút **New task** trùng với header).
- Bấm **New task** / **Edit** trên Home sẽ mở dialog Kanban ở màn hình compose.

### Các điểm mở Kanban

- Nút **Kanban** trên titlebar (pill có icon checklist; `pressed` khi dialog Kanban đang mở).
- Command palette: `Kanban: Open Kanban window`, `Kanban: Create new task` (nhóm lệnh `Kanban`); slash `/kanban`.
- Thẻ Kanban ngay trên trang **Home**.

## Hàng đợi theo project (2 task trong cùng project)

- Mỗi task tạo **session riêng** trong project khi chạy; plugin khóa theo cặp **(server, project)** (đường dẫn được so sánh sau chuẩn hóa, gồm cả thư mục cha/con lồng nhau; chỉ không phân biệt hoa thường với đường dẫn kiểu Windows) để hai agent không bao giờ sửa cùng thư mục cùng lúc. Hai server khác nhau với cùng đường dẫn (ví dụ `/srv/app` trên hai máy SSH) vẫn chạy song song.
- Project đang bận → task thứ hai vào cột **Queued** (chưa tạo session), mặc định theo thứ tự FIFO, và tự chạy khi task trước hoàn tất / dừng / bị xóa.
- Card trong queue có nút icon **move up / move down** để đổi thứ tự (lưu ở `queueOrder` trên task queued; task tiếp theo luôn lấy từ đầu queue). Task queued cũ không có `queueOrder` được sắp theo `queuedAt`.
- Có nút **Cancel queue** (hoặc kéo card về To do); kéo card vào **Queued** để xếp hàng thủ công.
- Các project khác vẫn chạy song song.
- Xóa task đang chạy sẽ gửi `interrupt` trước khi xóa; nếu task bị xóa trong lúc session đang được tạo thì session vừa tạo cũng bị interrupt.
- Server của task chưa ready → task vẫn ở queue và tự chạy khi server ready trở lại (`Servers.Changed`).

## Tính năng task

- **Đa server**: mỗi task lưu `server` (`ServerInfo.key`: `local` hoặc `ssh:<id>`…). Mọi lời gọi API task (`/api/session`, `/api/session/{id}/prompt`, `/interrupt`, `/api/session/{id}`) đều truyền `options.server`; trạng thái sống lấy từ `Sessions.Get(sessionId, server)` + `Sessions.Changed`; mở session dùng `Tabs.Open({ server, sessionId })`; thông báo hệ thống có `server`; project picker nạp `/api/project` từ **mọi server `ready`** (kể cả SSH) qua `Servers.List()` + `Servers.Changed`.
- **Chạy task**: `POST /api/session` với `{ title, model: { id, providerID, variant? }, location: { directory } }`, sau đó `POST /api/session/{id}/prompt` (`delivery: "queue"`), gửi tới server của task; session được gắn nhãn qua `Sessions.SetOwner(..., { badge: "Kanban" })`.
- **Effort**: lấy từ `variants` của model (`/api/model`), mặc định `experimental.defaultVariant` nếu có; lưu trên task (`model.variant`), gửi kèm session, ghi nhớ theo từng model (`prefs.lastVariantByModel`), hiển thị trên dòng meta của card.
- **Theo dõi**: dùng `Sessions.Get()` + `Sessions.Changed` của host (không poll `/api/session/active`); chỉ gọi `GET /api/session/{id}` **một lần** sau khi session dừng để đọc `outcome` cuối cùng, kèm vòng đối soát dự phòng thưa (5 giây) và fallback sang state `Session` nếu lời gọi REST lỗi; tự động chuyển task sang Done / Failed.
- **Auto-retry**: khi `prefs.autoRetryLimit` được đặt (Settings modal, Off / 1 / 2 / 3), task failed tự động xếp hàng lại (tối đa đến giới hạn) với `retryCount` tăng, lần thử tiếp theo tạo session mới và toast info `Retrying task (N/limit)`; footer card hiển thị số lần retry. Chuỗi retry reset khi task hoàn tất, bị dừng, hoặc được chạy thủ công.
- **Timeout**: khi `prefs.timeoutMinutes` được đặt, mỗi lần chạy chụp lại `timeoutMinutes` lúc bắt đầu; trong lúc đối soát, lần chạy vượt quá sẽ gửi `interrupt`, đánh dấu task failed với `Timed out after N min.` và cho queue của project tiến tiếp (auto-retry vẫn áp dụng nếu bật).
- **Hành động trên card**: Run / Run again, Stop (interrupt → về To do), Open session, Edit, Delete (xác nhận ngay trên card), Cancel queue, Queue move up / move down (task queued), kéo thả giữa các cột.
- **Thông báo**: `Toast.Show` của host cho phản hồi ngắn; `Notifications.Notify` + `App.Announce` khi task hoàn tất / thất bại (bấm vào mở session ở đúng server); `App.SetBadge` hiển thị số task đang chạy + đang chờ trên dock/taskbar.
- **Lưu trữ**: store `tasks` (task, có `server`, `queueOrder`, `retryCount`, `timeoutMinutes`) và `prefs` (`lastProjectID`, `lastProjectServer`, `lastModelByProject` key theo project key `server + id`, `lastVariantByModel`, `autoRetryLimit`, `timeoutMinutes`), dùng chung giữa các cửa sổ. Task/prefs cũ không có server được coi là `local` (tương thích ngược); setting thiếu mặc định tắt (`0`).

### Trạng thái task

| `status` | Cột hiển thị | Ý nghĩa |
| :---: | :---: | :--- |
| `todo` | To do | Chưa chạy, hoặc đã dừng / bỏ khỏi queue |
| `queued` | Queued | Đang chờ project rảnh, chưa có session |
| `doing` | In progress | Đã tạo session và gửi prompt; đang được theo dõi |
| `done` | Done | Session kết thúc với `outcome: succeeded`, hoặc kéo thả thủ công |
| `failed` | Done (chữ đỏ) | Session thất bại / không khởi động / không gửi được prompt |

## Cài đặt

> [!TIP]
> Trình cài đặt sao chép toàn bộ thư mục `plugin/` và thay thế bản đã cài hoàn toàn, nên file rác từ phiên bản cũ được xóa tự động.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Script sao chép toàn bộ thư mục `plugin/` (`plugin.toml`, `package.json`, `init.ts`, mọi module `lib/*.js`, `locales/` và mọi thứ khác trong `plugin/`) vào `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`. Script tạo bản staging rồi thay thế thư mục đích, nên các file không còn trong mã nguồn sẽ bị xóa thay vì tồn lại.

Sau đó trong **OpenCode Desktop → Settings → Extensions → Plugins**: bật **Kanban** và cấp quyền capability `server-write` (khi thay đổi file sẽ hỏi xác nhận lại).

Gỡ cài đặt: `.\install.ps1 -Uninstall`.

## Cấu trúc dự án

```text
opencode-kanban-plugin/
├── README.md                 # README tiếng Anh (mặc định)
├── README.vi.md              # README tiếng Việt
├── CONTRIBUTORS.md           # contributor, hướng dẫn đóng góp và credits (tiếng Anh)
├── CONTRIBUTORS.vi.md        # contributor, hướng dẫn đóng góp và credits (tiếng Việt)
├── AGENTS.md                 # quy ước repo cho agent (release, module, tài liệu, verify)
├── docs/
│   ├── architecture.md       # kiến trúc runtime, host API và luồng dữ liệu (tiếng Anh)
│   ├── architecture.vi.md    # kiến trúc runtime, host API và luồng dữ liệu (tiếng Việt)
│   ├── development.md        # phát triển, lint, CI và quy tắc release (tiếng Anh)
│   └── development.vi.md     # phát triển, lint, CI và quy tắc release (tiếng Việt)
├── .gitignore
├── package.json              # script dev (typecheck, lint, test, verify, install-plugin) + devDependencies
├── package-lock.json
├── tsconfig.json             # kế thừa @opencode/plugin/gui-experimental/tsconfig.json (cờ strict bổ sung)
├── install.ps1               # cài / gỡ toàn bộ thư mục plugin/ vào ~/.config/opencode/plugins
├── scripts/
│   └── lint.mjs              # lint tĩnh không cần dependency (marker, any, catch rỗng, i18n, version, tài liệu, runtime manifest)
├── tests/                    # bộ node:test + harness giả lập host/server (chạy bằng TS stripping của Node)
├── .github/
│   └── workflows/
│       ├── ci.yml            # CI: npm ci + npm run verify trên ubuntu-latest với Node 26
│       └── release.yml       # Release: verify + GitHub Release v<version> khi push lên main tăng version
└── plugin/                   # thư mục runtime được install.ps1 sao chép toàn bộ
    ├── plugin.toml           # manifest GUI plugin (id, contract 1.22, capabilities, stores)
    ├── package.json          # tên package plugin: opencode-kanban
    ├── init.ts               # entry window CommonJS: state, handler, contribution và wiring
    ├── lib/                  # module runtime CommonJS thuần nạp qua require("./lib/*.js")
    │   ├── core.js           # facade tương thích gom các helper thuần
    │   ├── paths.js          # chuẩn hóa đường dẫn, helper khóa overlap và parse /api/location
    │   ├── text.js           # fold, chữ cái đầu, tạo title và rút gọn preview
    │   ├── models.js         # key model/variant, chuẩn hóa, snapshot và chọn model/variant
    │   ├── tasks.js          # thứ tự task, helper queue và lên kế hoạch task queued khởi chạy
    │   ├── schema.js         # hằng số, giới hạn và timing dùng chung
    │   ├── settings.js       # mô tả setting và nhãn tùy chọn
    │   ├── prefs.js          # mặc định prefs, chuẩn hóa và helper lưu prefs
    │   ├── format.js         # format lỗi HTTP và nhãn trạng thái server
    │   ├── http.js           # wrapper transport Server của host và URL API
    │   ├── session-api.js    # endpoint tạo/prompt/interrupt/đọc session
    │   ├── catalog-api.js    # endpoint project/location/model
    │   ├── catalog.js        # cache server/project/model, gộp load và generation guard
    │   ├── native-pick.js    # controller theo dõi draft tab của Layout.OpenProject remote
    │   ├── ui-kit.js         # typography, tile và format hiển thị task dùng chung
    │   ├── ui-home.js        # builder thẻ Kanban trên trang Home
    │   ├── ui-board.js       # builder board toàn màn hình
    │   ├── ui-compose.js     # builder màn hình compose/sửa task
    │   └── ui-modals.js      # builder overlay project/server/model/settings
    └── locales/              # catalog I18n của host (212 key mỗi file, parity en/vi)
        ├── en.json           # giao diện tiếng Anh
        └── vi.json           # giao diện tiếng Việt (bản địa hóa sản phẩm)
```

## Kiến trúc

`plugin/init.ts` là entry window CommonJS (`plugin.defineWindow`, `require("@opencode/plugin")`, `require("@opencode/ui")`). File giữ state, điều phối và wiring với host; helper thuần, HTTP/session API, cache catalog, xử lý chọn project gốc của host và UI builder nằm trong các module CommonJS thuần có vai trò rõ ràng dưới `plugin/lib/` để host nạp bằng `require("./lib/...")`. Xem đầy đủ tại [docs/architecture.vi.md](docs/architecture.vi.md).

<details>
<summary>Tham chiếu host API và service</summary>

| Nhóm | Host API / service |
| :--- | :--- |
| Dialog & overlay | `ctx.AddDialog` (`board`, `fullscreen`), `Dialog.Open/Close/IsOpen`, `ui.dialogHeader`, `ui.listbox`, `ui.virtualList` |
| Home & titlebar | `ctx.AddSlot` (`home-kanban` tại `home.main`), `ctx.AddTitlebarItem` (`toggle`), `ctx.AddCommand` (`open`, `new-task`) |
| Project | `Servers.List/Changed/Health`, `Server.RequestAsync`, `Server.EncodeUri`, `Workspace.PickDirectoryAsync`, `Layout.OpenProject` |
| Session | `Sessions.Get/Changed/SetOwner/Routed`, `Tabs.List/Open/Close/Focus/Changed`, `App.RouteChanged` |
| Model | `Models.Get/Changed`, `/api/model`, `/api/model/default`, `/api/project`, `/api/location` |
| Thông báo | `Toast.Show`, `Notifications.Notify`, `App.Announce`, `App.SetBadge` |
| State & i18n | `Store.Value` (`tasks`, `prefs`), `ctx.CreateSignal`, `ctx.CreateEditor`, `I18n.T/Date/Changed`, `locales/*.json` |
| Hệ thống | `System.Now/RandomId`, `Server.CanWrite`, `Servers.Current`, `ctx.Disposing` |

Endpoint server API được dùng: `GET /api/project`, `GET /api/location`, `GET /api/model`, `GET /api/model/default`, `POST /api/session`, `POST /api/session/{id}/prompt`, `GET /api/session/{id}` (chỉ sau khi session dừng), `POST /api/session/{id}/interrupt`. Không gọi `/api/provider`, `/api/session/active` hay `/api/fs/list`.

</details>

## Phát triển

Yêu cầu Node `>= 22.18` (dự án phát triển trên Node 26): test chạy trực tiếp file TypeScript bằng cơ chế type stripping của Node với runner `node:test` có sẵn — không cần build và không thêm dependency.

> [!TIP]
> Chạy `npm run verify` trước khi commit: lệnh này chạy typecheck, lint và test theo đúng thứ tự của CI.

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
| `npm run lint` | `node scripts/lint.mjs`: kiểm tra tĩnh marker, output debug, `any`, catch rỗng, nhãn hardcode, parity locale, version manifest, `version`/`promptVersion` trong README, link song ngữ và runtime module manifest |
| `npm test` | `node --test tests`: unit test helper thuần và harness tích hợp giả lập host/server |
| `npm run verify` | typecheck + lint + test (đúng lệnh CI chạy) |
| `npm run install-plugin` | chạy `install.ps1` để cài plugin vào OpenCode Desktop |

Xem chi tiết lint, CI, quy trình release đầy đủ và ghi chú kỹ thuật tại [docs/development.vi.md](docs/development.vi.md).

> [!IMPORTANT]
> **Quy tắc release:** release xảy ra khi version thay đổi trên `main`. Tăng đồng bộ `package.json`, `plugin/package.json`, `plugin/plugin.toml`, `package-lock.json` và cả hai README, sau đó commit và push lên `main` (hoặc merge PR). Không tự tạo tag hay GitHub Release; `.github/workflows/release.yml` sẽ phát hành `v<version>` khi version thay đổi.

## Đóng góp

Mọi đóng góp đều được chào đón. Xem [CONTRIBUTORS.vi.md](CONTRIBUTORS.vi.md) để biết danh sách contributor, quy trình đóng góp, quy ước phát triển và credits. Quy ước dành cho agent nằm trong [AGENTS.md](AGENTS.md).

## Trạng thái

- Version `1.9.1` (2027-01-02) — bản bảo trì. **Thay đổi:** runtime được tách thành các module CommonJS thuần có vai trò rõ ràng dưới `plugin/lib/` (paths, text, models, tasks/queue lock, schema, settings, prefs, format, HTTP/session/catalog API, cache catalog, native project picker và UI builder) trong khi `plugin/init.ts` giữ state, điều phối luồng chính, contribution và wiring; helper dùng chung cho settings/prefs/format/HTTP/UI giúp giảm lặp code; cập nhật `$required` trong `install.ps1`, cả hai README, `scripts/lint.mjs` và phạm vi quét của test i18n theo bố cục runtime mới. **Tài liệu:** thêm README, tài liệu kiến trúc và phát triển song ngữ Anh/Việt cùng `CONTRIBUTORS.md`/`CONTRIBUTORS.vi.md`, cập nhật quy ước trong `AGENTS.md`; lint giờ kiểm tra metadata `version`/`promptVersion` trong README, link tài liệu song ngữ và runtime module manifest. **Test:** thêm unit test cho các module helper mới tách. Không thay đổi hành vi người dùng; contract giữ nguyên `1.22`.
- Version `1.9.0` (2027-01-01) — feature release. **Thêm:** card trong queue có thể di chuyển lên/xuống (`queueOrder`, `core.appendToQueue` / `core.moveQueuedTask`); Settings modal trên toolbar board với **Auto-retry failed tasks** (Off / 1 / 2 / 3 lần thử, `prefs.autoRetryLimit`) và **Task timeout** (Off / 5 / 15 / 30 / 60 phút, `prefs.timeoutMinutes`); task failed tự xếp hàng lại trong giới hạn retry với toast `Retrying task (N/limit)` và số lần retry trên card; lần chạy quá hạn nhận `interrupt` và fail với `Timed out after N min.` để queue của project tiến tiếp. Thêm 14 key i18n (212 mỗi catalog, parity en/vi), unit test cho helper queue và integration test cho đổi thứ tự, auto-retry và timeout. Contract giữ nguyên `1.22`.
- Version `1.8.0` (2027-01-01) — feature release. **Thêm:** hành động **Clear done** ở header cột Done (xác nhận ngay trên cột) xóa các task done/failed đang hiển thị ở cột đó và giữ session của chúng; thêm 7 key i18n (198 mỗi catalog, parity en/vi) và một integration test. Contract giữ nguyên `1.22`.
- Version `1.7.2` (2027-01-01) — bản dọn tech-debt. **Sửa:** chọn project trong overlay giờ đóng modal (`chooseProject` xóa `modal`), và mở compose (mới/sửa) đóng mọi modal đang mở. **Thay đổi:** helper thuần chuyển sang `plugin/lib/core.js` (nạp bằng `require("./lib/core.js")`; runtime cần `lib/` cạnh `init.ts`), chuẩn hóa đường dẫn thống nhất cho so khớp picker và khóa queue, một tín hiệu `bump()`/`changed.Version()` duy nhất, gộp các load project/model đang chạy kèm generation guard, guard `disposed` và log bằng `console.warn` trên nhánh lỗi, thống nhất `quickTaskAction`/`queueTask`, và nhãn compose + alias tìm kiếm server local chuyển vào i18n (191 key mỗi catalog, parity en/vi). **Tooling:** `install.ps1` sao chép toàn bộ `plugin/` và xóa file cũ; thêm `scripts/lint.mjs`, `tests/` (`node --test`) và GitHub Actions CI; `tsconfig.json` strict hơn. Contract giữ nguyên `1.22`.
- Đã kiểm chứng bằng `npm run verify` (typecheck + lint + test: unit test helper thuần và harness giả lập host/server).
- Toàn bộ lịch sử nằm ở [GitHub Releases](https://github.com/eovipmak/opencode-kanban/releases): `v1.3.1`–`v1.7.2` được nhập từ `CHANGELOG.md` đã xóa, các release sau dùng version sạch `v<version>` được phát hành tự động khi push lên `main` làm tăng version.
