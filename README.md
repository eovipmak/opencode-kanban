# OpenCode Kanban Plugin

Plugin giao diện (GUI plugin) cho **OpenCode Desktop V2**: thêm **dialog Kanban cố định** (mở fullscreen trong cửa sổ OpenCode, không phải cửa sổ phụ di chuyển tự do) và một **khối Kanban gọn trên trang Home** để tạo và chạy task theo **project** (máy này hoặc server SSH khác), **model**, **effort (variant)** và **prompt**.

- Plugin id: `opencode-kanban`
- Contract GUI: `1.22` (OpenCode Desktop 2.7.x)
- Ngôn ngữ: TypeScript, chạy trực tiếp trong OpenCode Desktop (không cần build)
- Giao diện đa ngôn ngữ theo locale của OpenCode qua `I18n` của host (`plugin/locales/en.json`, `plugin/locales/vi.json`)
- Quyền yêu cầu: chỉ `server-write` (tạo session, gửi prompt, dừng session) — không còn capability `windows`

## Giao diện theo đúng hệ thống thiết kế của OpenCode

UI bám sát cách chính OpenCode Desktop bố trí giao diện (tham chiếu `packages/desktop/plugins/*`, `packages/desktop/apps/desktop/src/shell/view/home.rs` và bộ component `@opencode/ui`):

- **Dialog host**: Kanban là `ctx.AddDialog` id `board`, `size: "fullscreen"`, mở bằng `Dialog.Open("board")` — host vẽ overlay + khung + phím `Esc`/bấm ra ngoài; đóng bằng nút `×` tự quản lý state (`closeBoard()`), `onDismiss` của host đồng bộ lại khi Esc/bấm ra ngoài.
- **Chữ**: body 13/20 tracking `-0.04`; heading 13 medium lineHeight 16; tiêu đề 15 medium tracking `-0.13`; ghi chú 12/16; màu `text-strong` / `text-chrome` / `text-muted` / `text-faint`.
- **Bề mặt**: thân dialog `bg-base`; cột Kanban `surface-1` bo góc 8; thẻ `bg-base` viền `border-weak` 0.5 bo góc 6.
- **Đường kẻ**: dùng `ui.divider` của host với màu `border-base`.
- **Nút**: `contrast` cho hành động chính (như “Tạo & chạy”), `neutral` cho nút phụ, `ghost` cho Huỷ, `ghost-muted` cho icon hành động trong hàng; kích thước chuẩn 28 / 24 / 20.
- **Hàng chọn**: `hover: "surface-hover"`, `press: "surface-press"`, `hoverTransition: "instant"`, bo góc 6, cao 32–68 tuỳ nội dung.
- **Thành phần host**: header dialog dùng `ui.dialogHeader`; letter tile dùng token avatar (`avatar-orange`…`avatar-purple`, `avatar-text`, `avatar-ring`), badge server dùng `ui.badge`, trạng thái server dùng `ui.serverIndicator` + `Servers.Health()`, danh sách model dài dùng `ui.virtualList`.
- **Không dùng** tile màu accent, badge nhiều màu hay nền màu mạnh; trạng thái dùng chấm nhỏ 6px + chữ màu status.

### Dialog Kanban (fullscreen, cố định)

- Mở bằng nút **Kanban** trên titlebar, command palette (`Kanban: Mở cửa sổ Kanban`, `Kanban: Tạo task mới`), slash `/kanban`, hoặc khối Kanban trên Home.
- **Đầu dialog**: `ui.dialogHeader` tiêu đề **Kanban**, mô tả `N task · N đang chạy · N đang chờ` (bản địa hoá), nút `×` đóng (`board-close`).
- **Thanh công cụ**: ô **Tìm task…** (icon kính lúp, nút Clear), nút lọc project (ghost, đổi sang neutral khi đang lọc), nút tải lại, nút **+ Tạo task** (contrast).
- **Bảng 4 cột**: Cần làm → Đang chờ → Đang làm → Hoàn thành. Cột nền `surface-1`, đầu cột có chấm màu + tên + số đếm. Chỉ có **một** nút **+ Tạo task** ở thanh công cụ (không lặp lại nút `+` ở đầu cột hay nút “Tạo task đầu tiên” khi bảng rỗng).
- **Card**: tiêu đề 13 medium, trích prompt 13 regular màu muted (2 dòng), dòng meta `project [· server] · model [· effort]` 12px màu faint (icon `server` khi task thuộc server khác), dòng trạng thái (loader + nhãn, chấm “Chờ project rảnh”, “Xong lúc HH:mm” qua `I18n.Date`, lỗi màu đỏ), hàng icon hành động `ghost-muted` 20px; nút **Chạy** dạng `neutral` nhỏ.
- **Xác nhận xoá** ngay trên card (viền đỏ, nút Huỷ / Xoá).
- **Thông báo**: dùng `Toast.Show` của host (info / success / error, icon + thời lượng); badge trên dock/taskbar dùng `App.SetBadge`; thông báo hệ thống dùng `Notifications.Notify` + `App.Announce`.

### Màn hình soạn task (trong dialog Kanban)

- Header: nút quay lại + tiêu đề 15 medium + mô tả 13 muted + nút `×` đóng dialog; hairline; footer cố định (hairline + gợi ý `Ctrl/Cmd + Enter` + Huỷ / Tạo task / Tạo & chạy).
- Thân cuộn ở giữa, rộng tối đa 640px, padding 16, các khối cách 20:
  - **Prompt**: ô nhiều dòng full-width (min 160 / max 300), `Ctrl/Cmd + Enter` để lưu.
  - **Tiêu đề**: ô full-width, không bắt buộc.
  - **Thực thi**: nhãn mục 13 regular muted + panel `bg-base` viền hairline gồm các dòng:
    - **Project**: icon 16 + “Project” + tên project + đường dẫn (kèm tên server nếu là project từ SSH) + chevron.
    - **Model**: icon 16 + “Model” + tên model + `provider · modelID` + chevron.
    - **Effort**: icon 16 + thanh segmented full-width (`Mặc định` + các variant của model: None / Minimal / Low / Medium / High / XHigh / Max), ẩn nếu model không có variant.
  - Lỗi hiển thị dạng dòng chữ đỏ 13 (không banner nền đỏ).

### Modal overlay trong dialog Kanban (chọn project / máy chủ / model)

Các bộ chọn là **overlay nằm gọn trong dialog Kanban** (`modal-layer` pin kín 4 cạnh dialog, nền tối `#00000040`/`#00000080`, card bo góc 12 + shadow `overlay`): host chỉ cho một plugin dialog mở mỗi lúc nên không mở dialog thứ hai đè lên; màn nền vẫn render phía sau. Card dùng `ui.dialogHeader` (`hideClose: true`, tự vẽ nút back/`×`) và `ui.listbox` / `ui.virtualList`.

- **Chọn project**:
  1. Header modal: tiêu đề “Chọn project” (hoặc “Lọc theo project”), bộ đếm `đang lọc/tổng`, nút `×` đóng.
  2. Ô tìm kiếm (`Tìm project…`), lọc theo tên, đường dẫn hoặc tên server trên mọi server (hoặc trong server đang xem).
  3. Dòng **+ Thêm project** trên cùng panel → mở modal **chọn máy chủ** (trong cùng dialog).
  4. Danh sách project **phẳng**, mỗi dòng: letter tile 24px (token avatar của host) + tên project + [badge server bằng `ui.badge`] + đường dẫn + dấu ✓ nếu đang chọn.
     - Sắp theo thời gian hoạt động gần nhất do chính server ghi nhận (`time.active` / `time.updated` của `/api/project`, tức `updatedAt`), mới nhất trước, rồi theo tên; gom từ mọi server, mỗi project một lần — không tự lưu danh sách “recent” riêng.
     - Chế độ lọc có thêm dòng **Tất cả project** ở đầu danh sách.
  5. Dòng **Dự án khác** ở cuối danh sách (khi không tìm kiếm) → mở modal **chọn máy chủ** ở chế độ xem project.
- **Chọn máy chủ**: header có nút quay lại + `×`; ô tìm kiếm `Tìm máy chủ…`; panel danh sách nền `surface-1`:
  - **Máy tính này** (server `local`) đứng đầu: icon `monitor` + `ui.serverIndicator` + tên máy + chữ phụ “Máy tính này”.
  - Các server SSH trong `Servers.List()`: icon `terminal` + `ui.serverIndicator` (health từ `Servers.Health(key)`, khoá khi `auth`, spinner khi `starting`) + tên server (kèm trạng thái nếu chưa `ready`, hoặc “Lỗi tải project”) + chevron.
  - Chế độ **thêm project** — tận dụng đúng luồng “Add project” của OpenCode:
    - Server **máy này** (`isLocal`) ⇒ `Workspace.PickDirectoryAsync` (hộp thoại thư mục gốc của hệ điều hành) → `GET /api/location?location[directory]=…` → đọc lại `GET /api/project` → chọn project vừa thêm và tải model; **dialog Kanban vẫn mở**.
    - Server khác (SSH, WSL, loopback khác) ⇒ đóng dialog Kanban và gọi **`Layout.OpenProject(serverKey, title)`** của host — mở đúng hộp thoại **“Open project” gốc của OpenCode** (tiêu đề Open project + tên server, ô đường dẫn, chip `root` / `/` / `workspaces` / `…`, breadcrumb, cây thư mục, chip project gần đây, Cancel / Select folder). Không tự vẽ bộ chọn thư mục, không gọi `/api/fs/list`.
      - Khi người dùng chọn thư mục, host tự đăng ký project, chuyển server và mở draft tab “phiên mới” trong cửa sổ chính (side-effect cố định của `Layout.OpenProject`). Plugin phát hiện draft tab vừa mở/đổi qua `Tabs.List()`, `Tabs.Changed`, `App.RouteChanged`, `Servers.Changed`, **đóng ngay draft tab mới đó** (`Tabs.Close`) và **trả lại tab đang active trước đó** (`Tabs.Focus`) — nên không còn “phiên mới” nào tự mở và không bị khựng; sau đó đối chiếu thư mục draft với `/api/project` (kèm fallback project mới/`updatedAt` tăng) rồi **tự mở lại dialog Kanban ngay** ở màn soạn task / bộ lọc với project vừa chọn (kể cả khi thư mục đã có project sẵn, hoặc khi người dùng đang đứng sẵn ở một draft tab và host đổi draft đó).
      - Nếu người dùng huỷ hộp thoại native, Kanban ở trạng thái đóng; mở lại Kanban bằng titlebar/Home sẽ xoá trạng thái chờ.
  - Chế độ **xem project**: chọn server ⇒ quay lại modal project đã lọc còn project của server đó (có thanh ngữ cảnh đầu danh sách: icon server + tên + nút `×` “Hiện tất cả máy chủ”).
- **Chọn model**: header “Chọn model” + bộ đếm; ô tìm kiếm + danh sách ảo hoá bằng `ui.virtualList` gom theo provider, mỗi model có letter tile 24px, tên model, model ID, dấu ✓; danh sách + variant lấy theo đúng server/project từ `/api/model` + `/api/model/default`, tên model/provider lấy từ `Models.Get()` của host.
- Trạng thái đang tải / rỗng / lỗi + nút **Thử lại** (neutral nhỏ).

### Khối Kanban trên trang Home

- Nằm trong slot `home.main` (cột phiên làm việc của Home, rộng tối đa ~720px, ngay dưới ô tìm kiếm và trên danh sách session).
- Hàng tiêu đề kiểu mục “Projects” của Home: chữ **Kanban** 13 medium muted + số task + “N đang chạy / N đang chờ”, bên phải là các icon `ghost-muted` (thu gọn/mở rộng bằng chevron, tải lại) và nút **+ Tạo task** `neutral` nhỏ — nút tạo task duy nhất trên Home.
- Panel `surface-1` bo góc 8 viền hairline: tối đa 5 task, sắp theo Đang làm → Đang chờ → Cần làm → Lỗi → Hoàn thành; mỗi hàng cao 46px gồm glyph trạng thái, tiêu đề, dòng meta `project [· server] · model [· effort]`, nhãn trạng thái và 1 icon hành động nhanh (chạy / huỷ chờ / dừng / chạy lại); click hàng để mở session hoặc sửa task.
- Hàng cuối “Mở bảng Kanban [· còn N task]” với chevron — mở dialog Kanban cố định.
- Khi chưa có task: tiêu đề “Chưa có task nào” + mô tả (không thêm nút **Tạo task** trùng với hàng tiêu đề).
- Bấm **Tạo task** / **Sửa** trên Home sẽ mở dialog Kanban ở màn hình soạn task.

### Điểm mở Kanban

- Nút **Kanban** trên titlebar (pill có icon checklist; `pressed` khi dialog Kanban đang mở).
- Command palette: `Kanban: Mở cửa sổ Kanban`, `Kanban: Tạo task mới`; slash `/kanban`.
- Khối Kanban ngay trên trang **Home**.

## Hàng chờ theo project (2 task cùng project)

- Mỗi task khi chạy tạo **một session riêng** trong project; plugin khoá theo **cặp (server, project)** (so khớp đường dẫn sau chuẩn hoá, kể cả thư mục cha/con; chỉ không phân biệt hoa thường với đường dẫn kiểu Windows) để hai agent không sửa cùng thư mục cùng lúc. Hai server khác nhau có cùng đường dẫn (ví dụ `/srv/app` trên hai máy SSH) vẫn chạy song song bình thường.
- Project đang bận → task thứ hai vào cột **Đang chờ** (chưa tạo session), xếp FIFO, tự chạy khi task trước xong / dừng / bị xoá.
- Có nút **Huỷ xếp hàng** (hoặc kéo về Cần làm); kéo card vào **Đang chờ** để xếp hàng thủ công.
- Project khác vẫn chạy song song.
- Xoá task đang chạy sẽ gửi `interrupt` trước khi xoá; nếu task bị xoá ngay lúc đang tạo session thì session vừa tạo cũng được `interrupt`.
- Server của task chưa sẵn sàng → task giữ nguyên trạng thái chờ và tự chạy lại khi server sẵn sàng (`Servers.Changed`).

## Tính năng task

- **Đa máy chủ**: mỗi task lưu `server` (`ServerInfo.key`: `local` hoặc `ssh:<id>`…). Mọi lời gọi API của task (`/api/session`, `/api/session/{id}/prompt`, `/interrupt`, `/api/session/{id}`) đều truyền `options.server`; trạng thái sống đọc từ `Sessions.Get(sessionId, server)` + `Sessions.Changed`; mở session dùng `Tabs.Open({ server, sessionId })`; thông báo hệ thống kèm `server`; mở picker project tải `/api/project` của **mọi server đang `ready`** (kể cả SSH) qua `Servers.List()` + `Servers.Changed`.
- **Chạy task**: `POST /api/session` với `{ title, model: { id, providerID, variant? }, location: { directory } }`, rồi `POST /api/session/{id}/prompt` (`delivery: "queue"`), gửi tới server của task; gắn nhãn session bằng `Sessions.SetOwner(..., { badge: "Kanban" })`.
- **Effort**: lấy từ `variants` của model (`/api/model`), mặc định lấy `experimental.defaultVariant` nếu có; lưu vào task (`model.variant`), gửi kèm session, nhớ theo từng model (`prefs.lastVariantByModel`), hiện trên dòng meta của card.
- **Theo dõi**: dùng `Sessions.Get()` + `Sessions.Changed` của host (không tự poll `/api/session/active`); chỉ gọi `GET /api/session/{id}` **một lần** khi session đã dừng để đọc `outcome` cuối, kèm vòng đối chiếu dự phòng thưa (5 giây) và fallback theo trạng thái `Session` nếu REST lỗi; tự chuyển Hoàn thành / Thất bại.
- **Thao tác trên card**: Chạy / Chạy lại, Dừng (interrupt → về Cần làm), Mở session, Sửa, Xoá (xác nhận nội tuyến), Huỷ xếp hàng, kéo thả giữa các cột.
- **Thông báo**: `Toast.Show` của host cho phản hồi ngắn; `Notifications.Notify` + `App.Announce` khi task hoàn thành / thất bại (bấm mở session đúng server); `App.SetBadge` hiện số task đang chạy + đang chờ trên dock/taskbar.
- **Lưu trữ**: store `tasks` (task, có `server`) và `prefs` (`lastProjectID`, `lastProjectServer`, `lastModelByProject` theo khoá project `server + id`, `lastVariantByModel`), dùng chung giữa các cửa sổ. Task/prefs cũ chưa có server được coi là `local` (tương thích ngược).

### Trạng thái task

| `status` | Cột hiển thị | Ý nghĩa |
|---|---|---|
| `todo` | Cần làm | Chưa chạy hoặc đã bị dừng / huỷ chờ |
| `queued` | Đang chờ | Đã xếp hàng chờ project rảnh, chưa tạo session |
| `doing` | Đang làm | Đã tạo session và gửi prompt; đang theo dõi |
| `done` | Hoàn thành | Session kết thúc với `outcome: succeeded` hoặc kéo thả thủ công |
| `failed` | Hoàn thành (chữ đỏ) | Session lỗi / không khởi chạy / không gửi được prompt |

## Cài đặt

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

Script copy `plugin.toml`, `package.json`, `init.ts` và thư mục `locales/` vào `%USERPROFILE%\.config\opencode\plugins\opencode-kanban\`.

Sau đó trong **OpenCode Desktop → Settings → Extensions → Plugins**: bật **Kanban** và đồng ý quyền `server-write` (đổi file sẽ hỏi xác nhận lại).

Gỡ cài đặt: `.\install.ps1 -Uninstall`.

## Cấu trúc dự án

```text
opencode-kanban-plugin/
├── README.md
├── package.json          # devDependencies cho typecheck
├── tsconfig.json         # kế thừa @opencode/plugin/gui-experimental/tsconfig.json
├── install.ps1           # cài / gỡ plugin vào ~/.config/opencode/plugins
└── plugin/               # thư mục runtime được copy khi cài
    ├── plugin.toml       # manifest GUI plugin (id, contract 1.22, capabilities, stores)
    ├── package.json      # tên gói plugin: opencode-kanban
    ├── init.ts           # toàn bộ logic + giao diện (ui.*, không dùng JSX)
    └── locales/          # catalog I18n của host
        ├── en.json       # tiếng Anh
        └── vi.json       # tiếng Việt
```

## Kiến trúc

- **Một file window half** export `plugin.defineWindow(...)`, dùng `ui.*` và `ctx.services` (`Server`, `Servers`, `Sessions`, `Models`, `Store`, `Tabs`, `Notifications`, `Dialog`, `Layout`, `Workspace`, `System`, `Toast`, `I18n`, `App`).
- **Đóng góp vào host**: `AddDialog` (id `board`, size `fullscreen`, `onDismiss`), `AddSlot` tại `home.main`, `AddTitlebarItem` (pill Kanban, `pressed` theo state dialog), 2 `AddCommand` (mở Kanban / tạo task mới). Không dùng `AddWindow`/`Windows` nữa.
- **Dialog Kanban**: chỉ có 2 màn hình nền: bảng Kanban (header `ui.dialogHeader` + nút đóng + toolbar + 4 cột) và soạn/sửa task (back + tiêu đề + nút đóng + footer). Khi mở bộ chọn project / máy chủ / model, plugin vẽ **overlay modal trong chính dialog Kanban** (`buildModalOverlay` → `modal-layer` pin kín 4 cạnh + `project-modal` / `server-modal` / `model-modal`, `modal` state: `"" | "project" | "server" | "model"`). Màn nền vẫn render phía sau.
- **Thêm project**: modal project → modal máy chủ. Server **máy này** gọi `Workspace.PickDirectoryAsync` rồi `GET /api/location?location[directory]=…` + đọc lại `/api/project` để chọn project thật (dialog vẫn mở). Server **từ xa** đóng dialog Kanban, gọi `Layout.OpenProject(serverKey, "Mở project")` để OpenCode tự mở hộp thoại **Open project** gốc (chọn thư mục → host đăng ký project + mở draft tab). Plugin bắt tín hiệu tab/server/route ngay khi host mở draft tab, **đóng draft tab mới + `Tabs.Focus` trả lại tab cũ** để không lộ “phiên mới” gây khựng, đối chiếu thư mục draft với `/api/project` rồi tự mở lại dialog Kanban và chọn project đó. Không còn bộ chọn thư mục tự vẽ, không gọi `/api/fs/list`, không còn `prefs.addedProjects`/`reconcileAddedProjects()`.
- **Server API** (mọi request đều có `options.server`): `GET /api/project`, `GET /api/location` (đăng ký project local khi chọn thư mục), `GET /api/model?location[directory]=…`, `GET /api/model/default`, `POST /api/session`, `POST /api/session/{id}/prompt`, `GET /api/session/{id}` (chỉ đọc `outcome` khi session đã dừng), `POST /api/session/{id}/interrupt`. Không còn gọi `/api/provider`, `/api/session/active` hay `/api/fs/list`.
- **Host service/component đã tận dụng**: `Dialog` + `ui.dialogHeader` (dialog Kanban cố định + modal overlay), `Layout.OpenProject` (hộp thoại Open project gốc cho server từ xa), `Tabs.List/Open/Close/Focus/Changed` (nhận diện draft tab host tự mở sau khi chọn thư mục, đóng nó & trả lại tab cũ, mở session), `Models.Get/Changed` (tên model/provider, làm mới khi catalog đổi), `Sessions.Get/Changed` (trạng thái sống, `Sessions.SetOwner` gắn badge), `Servers.Health` + `ui.serverIndicator`, `Workspace.PickDirectoryAsync` (máy này), `ui.badge`, `ui.divider`, `ui.virtualList`, `Toast.Show` (thông báo ngắn), `Notifications.Notify` + `App.Announce` + `App.SetBadge`, `System.RandomId/Now` (id task, thời gian), `Server.EncodeUri` (encode tham số), `I18n.T/Date` + `locales/*.json` (chuỗi và giờ).
- **Vì sao dùng `Layout.OpenProject` cho server từ xa**: đây là API host dùng đúng cho “Add project” — giao diện hộp thoại Open project do OpenCode vẽ (cố định trong cửa sổ chính, giống hệt ảnh chụp), không tự dựng lại cây thư mục/đường dẫn. API không trả callback/thư mục đã chọn và luôn tự mở draft tab + chuyển server, nên plugin dùng đúng draft tab đó để biết thư mục đã chọn, rồi đóng ngay draft tab mới + trả lại tab cũ trước khi mở lại Kanban.
- **Danh sách server**: `Servers.List()` / `Servers.Changed` / `Servers.Health(key)`; chỉ gọi `/api/project` cho server `state === "ready"`; server chưa sẵn sàng hiện trạng thái trong modal chọn máy chủ và vẫn chọn được để xem project đã cache. Không cần capability `servers`.
- **Cache**: project theo `server + id`; model theo `server + directory`; `Models.Changed` làm mới model của project đang soạn.
- **Hàng chờ**: `hasBusyConflict` + `processQueues` (khoá theo `server + đường dẫn`, chỉ không phân biệt hoa thường với đường dẫn kiểu Windows; chạy khi store task đổi, khi server kết nối lại / đổi trạng thái, sau khi task kết thúc).
- **i18n**: mọi chuỗi hiển thị đi qua `tr(key, args)` → `I18n.T`; catalog `plugin/locales/en.json` + `vi.json` (có plural `.one`/`.other` cho vài chuỗi đếm); `I18n.Changed` redraw + refresh titlebar.
- **Lưu trữ**: host `Store` (`tasks`, `prefs`); `prefs` gồm `lastProjectID`, `lastProjectServer`, `lastModelByProject`, `lastVariantByModel`.

## Phát triển

```powershell
npm install
npm run typecheck
npm run install-plugin
```

### Ghi chú kỹ thuật

- `@opencode/plugin@2.7.0` và `@opencode/ui` do OpenCode Desktop cung cấp lúc chạy; plugin không cần bundle và không có dependency runtime.
- Dialog Kanban đăng ký bằng `ctx.AddDialog({ id: "board", size: "fullscreen", radius: 12, render, onDismiss })`; `title` truyền vào host chỉ là accessible name (trong hai locale đều là “Kanban”) — phần tiêu đề hiển thị do plugin vẽ bằng `ui.dialogHeader`. Vì Esc/bấm ra ngoài đi qua `onDismiss` còn `Dialog.Close()` không gọi `onDismiss`, nút đóng được vẽ riêng (`hideClose: true` + `iconButton` gọi `closeBoard()`) để state `boardOpen` và pill titlebar luôn đồng bộ.
- `ui.field` mặc định rộng 280px; các ô cần full-width phải truyền `w: "full"` (đã áp dụng cho Prompt, Tiêu đề, ô tìm kiếm picker).
- `Layout.OpenProject` chỉ chạy ở window half và không đòi capability riêng; quyền `server-write` là để tạo session/prompt/interrupt. Sau khi gọi `Layout.OpenProject`, Kanban đóng lại (vì `plugin.dialog` nằm trên overlay `dialog.remote_picker` của host); khi native dialog chọn xong, host đăng ký project + chuyển server + mở draft tab mới. Plugin chụp danh sách tab (`id`, `kind`, `server`, `directory`, `active`) trước khi mở, rồi ngay trong handler `Tabs.Changed`/`App.RouteChanged`/`Servers.Changed` dò draft tab mới (hoặc draft tab cũ vừa đổi server/thư mục): nếu là tab mới thì `Tabs.Close(id)` + `Tabs.Focus(tabActiveTrướcĐó)`, lưu `directory` của draft làm thư mục đã chọn và gọi `checkPendingPick()` **ngay** (không chờ timer) để khớp `/api/project` và mở lại Kanban; nếu chưa khớp thì thử lại nhanh (0.1s + 0.06s × lần, tối đa 12 lần ≈ 6 giây). Nếu không thấy draft tab mới (phòng khi tín hiệu lệch), fallback đối chiếu project mới/`updatedAt` tăng.
- Danh sách model dùng `ui.virtualList` (chỉ dựng dòng đang thấy) bên trong `ui.listbox`; `rowKey` ổn định theo key model/nhóm provider.
- `Toast.Show` thay banner thông báo tự vẽ; `Notifications.Notify` + `App.Announce` cho thông báo hệ thống/trợ năng; `App.SetBadge` cho badge dock/taskbar.
- Chuỗi giao diện nằm trong `plugin/locales/en.json` và `vi.json` (catalog `locales/<lang>.json` của host); `install.ps1` copy cả thư mục `locales/`. `I18n.Date(ts, "time")` định dạng giờ “Xong lúc …”.
- `install.ps1` chỉ dùng ký tự ASCII để Windows PowerShell 5.1 đọc được không cần BOM.
- Home slot `home.main` nằm trong cột phiên làm việc của Home (tối đa ~720px) giữa ô tìm kiếm và danh sách session, nên khối Home được thiết kế dạng danh sách gọn thay vì bảng 4 cột.

## Trạng thái

- Phiên bản: `1.7.1` (2027-01-01) — xử lý side-effect của `Layout.OpenProject`: khi chọn thư mục trên server SSH, host tự mở draft tab “phiên mới” + chuyển server; plugin phát hiện ngay draft tab mới qua `Tabs.List()`/`Tabs.Changed`, **đóng draft tab đó** (`Tabs.Close`), **trả lại tab active trước đó** (`Tabs.Focus`) và **mở lại Kanban ngay** (bỏ độ trễ 0.4 giây, đọc `/api/project` ngay khi có draft tab; retry nhanh tối đa ~6 giây), nên không còn “phiên mới” tự mở và không bị khựng. Nếu người dùng đang đứng sẵn ở một draft tab, host đổi draft đó (không tạo tab mới) — plugin không đóng draft của người dùng mà vẫn nhận đúng thư mục để chọn project.
- Phiên bản trước: `1.7.0` (2026-12-31) — chuyển Kanban từ cửa sổ phụ (`AddWindow` + capability `windows`) sang **dialog host cố định** (`AddDialog` size `fullscreen`, `onDismiss`, nút đóng đồng bộ state); header bảng dùng `ui.dialogHeader`, pill titlebar phản ánh trạng thái dialog. Thêm project trên server từ xa dùng hộp thoại **Open project gốc của OpenCode** (`Layout.OpenProject`, có path/chip/breadcrumb/cây thư mục) thay cho bộ chọn thư mục tự vẽ; bỏ toàn bộ code bộ chọn thư mục tự vẽ (`/api/fs/list`, path helpers, key `folder.*` không dùng).
- Phiên bản trước nữa: `1.6.0` (2026-12-31) — dùng built-in OpenCode thay phần tự dựng: `Sessions.Get/Changed` (bỏ poll `/api/session/active`), `Models.Get` + `Models.Changed` (bỏ `/api/provider`), `System.RandomId/Now`, `Server.EncodeUri`, `I18n.T/Date` + `locales/en.json` + `locales/vi.json`, `Toast.Show` (bỏ banner tự vẽ), `App.SetBadge` + `App.Announce`, `ui.dialogHeader`, `ui.badge`, `ui.divider`, `ui.serverIndicator` + `Servers.Health`, token avatar, `ui.virtualList`, `Menu.OpenAsync`; bỏ `prefs.recentProjects`, `prefs.addedProjects` + `reconcileAddedProjects()`; sửa so khớp đường dẫn chỉ không phân biệt hoa thường với đường dẫn kiểu Windows.
- Phiên bản trước nữa: `1.5.0` (2026-12-31) — thêm project theo đúng cách OpenCode: server **máy này** dùng `Workspace.PickDirectoryAsync`; server **từ xa** dùng modal bám sát `remote_picker` (đã thay ở 1.7.0 bằng `Layout.OpenProject`).
- `1.4.0` (2026-12-31) — bỏ nút tạo task trùng lặp; chọn project đa máy chủ bằng modal overlay; thêm project thủ công bằng `prefs.addedProjects` (đã bỏ ở 1.6.0).
- `1.3.1` (2026-12-31) — thiết kế lại toàn bộ UI theo hệ thống thiết kế OpenCode Desktop.
- v1.3.1 đã kiểm tra trực tiếp trong OpenCode Desktop 2.7.0 (bật plugin, mở Kanban thật): cửa sổ board rỗng, màn hình soạn task, chọn project (tìm kiếm), chọn model (tìm kiếm + nhóm provider), đổi effort, tạo & chạy task bằng model free, xác nhận xoá nội tuyến, khối Kanban trên Home.
- v1.5.0 / v1.6.0 đã kiểm tra bằng `npm run typecheck`, kiểm tra catalog i18n và harness mô phỏng host + server.
- v1.7.0 đã kiểm tra bằng `npm run typecheck`, kiểm tra catalog i18n (186 key mỗi file, placeholder khớp args) và harness mô phỏng host + server: `AddDialog` fullscreen (không còn `AddWindow`), nút đóng/Esc đồng bộ pill titlebar, `Layout.OpenProject` cho SSH, tự mở lại compose/filter đúng project vừa chọn, local add qua `Workspace.PickDirectoryAsync`, session qua `Sessions`, `Models.Get`, `ui.virtualList`, toast, badge, i18n en↔vi, case-sensitivity Linux/Windows.
- v1.7.1 đã kiểm tra bằng `npm run typecheck` và harness mô phỏng host + server (23/23 kiểm tra đạt): draft tab host tự mở được đóng ngay trong cùng nhịp `Tabs.Changed`, tab active trước đó được `Tabs.Focus` trả lại, Kanban mở lại ngay không chờ timer; draft tab có sẵn của người dùng bị host đổi thì không bị đóng nhưng vẫn nhận đúng thư mục; huỷ native dialog rồi mở lại bằng titlebar xoá pending; local add, session lifecycle, hàng chờ case-sensitive và không còn gọi `/api/provider`, `/api/session/active`, `/api/fs/list`.
