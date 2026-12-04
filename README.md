**简体中文** | [English](README.en.md)

# dsh-plugs

DSH（DeepSeek Harness）插件集合仓库：每个子目录是一个独立、可通过 `link:` 装进 profile 的本地插件包。插件之间互不依赖，可按需启用。

目前只包含 **UI 扩展插件**（`ui/`），其能力还会继续增加。

## 插件

| 目录 | 包名 | 说明 | 状态 |
|------|------|------|------|
| [`ui/`](ui/) | `@local/account-balance` | DSH UI 插件集合；当前提供账户余额显示（输入框下方统计行）与会话右键删除（物理删除磁盘日志，不可恢复），后续加入更多界面能力 | 可用 |

- 插件的显示标题与描述由各自的 `locale/*.json` 提供；详情见 [`ui/README.md`](ui/README.md)（中英双语）。

## 目录结构

```text
dsh-plugs/
`- ui/                      UI 扩展插件（DSH UI 插件集合）
   |- package.json          bundle 清单：dsh.bundle.patch + dsh.client
   |- cordis.patch.yml      profile 中插入的 bundle 行
   |- index.js              Host 半边
   |- client.js             Client 半边（浏览器）
   |- locale/{zh,en}.json   标题、描述与界面文案
   |- icon.svg              插件图标
   `- README.md             插件说明（中英双语）
```

## 使用

1. 在 DSH profile 的 `package.json` 中把插件包加为本地依赖，例如 `"@local/account-balance": "link:<本仓库路径>/ui"`。
2. 把包名加入同一文件的 `dsh.profile.bundles`。
3. 在 profile 目录执行 `pnpm install`，然后刷新页面或重启 DSH。

插件是普通 ESM 源码，无需构建步骤；`dsh.client` 指向 `./client.js`，由 DSH 的 Client 模块加载。

## 新增插件

- 在仓库根下新建独立目录（如 `ui-xxx/`），按 `ui/` 的结构提供 `package.json`（含 `dsh.bundle.patch`，UI 插件另需 `dsh.client` 与 `./client` 导出）、`cordis.patch.yml`、`locale/*.json`、图标和 README。
- 在 profile 中 link 该目录并加入 `dsh.profile.bundles`。
- 更新上方「插件」表格与本 README 的双语版本。

## 说明

- 仓库内插件均为本地私有包（`private: true`），通过 `link:` 使用，不发布到 npm。
- 每个插件的标题与描述放在自己的 `locale/*.json`；根 README 只做索引。
