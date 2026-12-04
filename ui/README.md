# UI 插件集合 / UI plugins

`dsh-plugs/ui` 是 DSH 的 UI 插件集合：以单个 bundle 形式挂进 profile，向页面补充界面增强能力，后续会继续加入新的 UI 插件。

**当前能力：账户余额、会话右键删除。** 账户余额在输入框下方的统计行（页面底部、token 与缓存统计所在的一行）中新增一个钱包图标和账户余额；该行原有的「生成速度」「token 用量」以及上下文占用条保持不变，余额显示追加在它们之后。会话删除在会话列表的右键菜单中新增「删除会话」，物理删除该会话的磁盘日志。

`dsh-plugs/ui` is a collection of UI plugins for DSH: one bundle installed into the profile that adds interface enhancements to the page, with more UI plugins to come.

**Current capabilities: account balance and delete session.** The balance adds a wallet reading with the DeepSeek account balance to the composer footer — the line at the bottom of the page that already shows generation speed, token usage, and the context meter. The existing readings stay untouched; the balance is appended after them. Delete session adds a "Delete session" action to the session list's context menu that removes the session's disk log.

## 账户余额 / Account balance

- 始终显示在统计行中。读取完成前、未登录或读取失败时显示短横线 `—`，鼠标悬停在余额上可以看到该状态的原因。
- 低余额告警：任一显示中的币种余额低于 10 时，读数（钱包图标与文字）切换为主题的错误红色；恰好 10 或更高保持中性色。
- 打开页面立即读取一次；之后每分钟、窗口重新获得焦点或标签页重新可见时刷新，并且在每次回复结束后刷新一次。
- 显示规则与设置页的「账户」页一致：保留两位小数、千分位、正数不足一分显示 `<¥0.01`，多币种用 `·` 分隔；赠送余额在悬停提示中列出。
- 余额来自 DSH 账户登录本身使用的余额查询（`account/getBalance`），只读取余额，不读取头像、昵称等资料。
- 未登录时会一直显示 `—`；在设置里登录 DeepSeek 账户后会自动变成实际余额。

- Always visible in the footer. Until the first read lands, and while signed out or after a failed read, it shows a dash `—`; hovering the reading explains that state.
- Low-balance warning: when any displayed wallet is below 10, the reading (wallet icon and text) switches to the theme's error red; exactly 10 or more keeps the neutral colour.
- Reads once on load, then every minute, when the window regains focus or the tab becomes visible, and once after each reply finishes.
- Formatting follows the Settings → Account page: two decimals with grouped digits, `<¥0.01` for a positive sub-cent amount, `·` between currencies, and bonus credit listed in the hover title.
- Reads the same balance query the DSH account sign-in already uses (`account/getBalance`). Only the balance is read — no profile, avatar, or contact data.
- It keeps showing `—` while signed out; signing in from Settings replaces it with the actual balance.

## 余额刷新间隔 / Balance refresh cadence

刷新间隔可以通过该插件行的 `refreshIntervalMs` 配置调整。取值会被限制在 15 000–1 800 000 毫秒之间，默认 60 000；修改后需要重新加载页面。

The refresh cadence can be tuned with the row's `refreshIntervalMs` config. The value is clamped to 15 000–1 800 000 ms (default 60 000); reload the page after changing it.

## 会话删除 / Delete session

在会话列表（侧边栏）中右键任一会话 →「删除会话」，二次确认后**物理删除**该会话在磁盘上的日志目录，不可恢复。

- 拒绝删除：会话正在打开或运行（先在页面里关闭它）、会话有子会话（先删子会话）、日志被其他进程占用。
- 删除成功后会话从列表和搜索中消失；搜索索引会在后续索引刷新时自动剔除该会话。
- 动作走 owner 认证的 Host 接口（`/api/ui.deleteSession`），只在已登录的 DSH 页面内可用。
- 与余额显示同属本 bundle；停用 bundle 会一并移除。

Right-click any session in the session list → "Delete session", confirm, and the session's on-disk log directory is **permanently removed**; it cannot be undone.

- Refused when the session is open or running (close it in the page first), has child sessions (delete those first), or its log is owned by another process.
- After a successful delete the session disappears from the list and search; the search index drops it on its next refresh.
- The action uses the owner-authenticated Host route `/api/ui.deleteSession` and is available only inside a signed-in DSH page.
- It belongs to the same bundle as the balance reading; disabling the bundle removes both.

## 结构 / Structure

- `index.js`：Host 半边，向浏览器半边发布本 bundle 的配置（余额刷新周期），并承载 owner 认证的会话删除接口。
- `client.js`：Client 半边，注册页面能力；新增 UI 插件时在这里追加实现。
- `cordis.patch.yml`：profile 中插入的 bundle 行。
- `locale/*.json`：插件标题、描述与界面文案。

- `index.js`: the Host half; publishes this bundle's config to the browser half (the balance refresh cadence) and owns the owner-authenticated session-delete route.
- `client.js`: the Client half; registers page capabilities — new UI plugins are added here.
- `cordis.patch.yml`: the bundle row inserted into the profile.
- `locale/*.json`: plugin title, description and UI strings.

## 关闭后 / When turned off

停用该 bundle 会移除它当前提供的全部 UI 能力（余额显示与会话删除），不影响账户登录、模型请求或统计行中的其他读数。

Disabling the bundle removes every UI capability it currently provides (the balance reading and delete session); account sign-in, model requests, and the other footer readings are unaffected.
