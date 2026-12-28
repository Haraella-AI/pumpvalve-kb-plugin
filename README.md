# 泵阀知识库 — DSH MCP 连接

把服务器上的泵阀设计知识库接进 DSH。**本机不需要 Python，也不存语料**：插件只负责带 token 连远端。服务器端代码位于独立仓库 [pumpvalve-kb](https://github.com/Haraella-AI/pumpvalve-kb)。

- 服务器端：独立仓库 [pumpvalve-kb](https://github.com/Haraella-AI/pumpvalve-kb)（streamable-http + Bearer）
- 语料：由服务器决定——`search_book` 的 `books` 字段能看到本次检索覆盖的书
- 计算：检索结果与整页都带 `scripted`（本页已脚本化的公式 / 表），有多少就有多少
- 工具：8 个，命名空间 `mcp__pump__*`，服务端下发的工具全部直接可用

## 安装

插件以 Git 仓库安装，**不使用 `.tgz`**。客户端安装机需要 Git，并能访问本仓库与 npm registry；完整步骤（含证书、令牌、验收与故障处理）见 [插件安装](docs/install.md)。

把下面的内容发给 Agent，并把尖括号参数换成实际值：

```text
请在本机安装「泵阀知识库」DSH 插件：先读手册的「硬性约束」，再按手册执行安装与验收，完成后报告结果；手册读不到时向我索取，不要凭推测操作。
手册：https://raw.githubusercontent.com/Haraella-AI/pumpvalve-kb-plugin/main/docs/install.md

服务器地址：https://<服务器 IP>/mcp
根证书 SHA-256：<指纹>
插件 commit：<40 位 commit>
```

参数说明：

- **访问令牌**不写进提示词。凭据名默认为 `PUMP_KB_TOKEN`（可由插件配置 `tokenRef` 覆盖），值是服务端唯一的口令，由安装者本人到插件页「设置 → 连接设置」粘贴；写进聊天记录、命令行历史或配置文件都等同泄露。部署者处的取值在服务器 `/etc/pumpvalve-kb.env` 的 `PUMP_KB_TOKEN`。
- **根证书 SHA-256** 仅在使用纯 IP 与 Caddy 内部 CA 时需要；若服务端使用备案域名与公网证书，删除该行并跳过手册第 1 节。
- **插件 commit** 是 40 位 SHA，取本仓库当前 `main` 或部署者公布的发布 commit：`git ls-remote https://github.com/Haraella-AI/pumpvalve-kb-plugin.git refs/heads/main`，取第一列。安装地址由手册拼成 `github:Haraella-AI/pumpvalve-kb-plugin#<commit>`；不要写 `main` 或 tag。
- **手册地址**首选 `raw.githubusercontent.com`。GitHub 不可达时可使用部署者提供的 Git 镜像仓库及其手册地址，但不要凭推测替换 URL。

## 收录哪些书

**由服务器决定，不写在本插件里。** 加一本书要做的是在服务器上建库、重启服务；插件一行不用改，也不用重装。

想知道现在有哪些书，看 `search_book` 返回的 `books`，或者任意一条检索结果的 `book` 字段。
页码与图号只在书内唯一，所以 `read_page` / `get_figure` 的 `book` 是必填的（取自检索结果，
也接受书名）；同一本书内重复图号会返回 `candidates`。公式 id 与表号带书目前缀
（`<book>:<id>`），`calculate` / `lookup_table` 不再单独传书。出处随文括注书名与页码，如
「（《现代泵理论与设计》第249页）」，不设文末清单。

## 提供的工具

**检索**

| 工具 | 作用 |
|---|---|
| `mcp__pump__search_book` | 混合检索（向量 + BM25 + RRF），返回命中片段，带该页的 `scripted`，可按学科 `scope` 收窄 |
| `mcp__pump__read_page` | 读取某本书的某一页原文（可按 `offset`/`limit` 续读），带该页已脚本化的公式与表 |
| `mcp__pump__read_section` | 读取某一节的全文（按 `[第N页]` 标注），带本节各页的可算资产 |
| `mcp__pump__get_figure` | 按书 + 图号取插图：**图片本身随结果返回**，题注与页码同时给出 |

**计算**

| 工具 | 作用 |
|---|---|
| `mcp__pump__search_formulas` | 跨书按关键词查可算公式（空 `query` 回章节索引），带全局 id 与参数名 |
| `mcp__pump__calculate` | 用全局 id 调用公式，返回数值 + 单位 + 书页码 + 原式 |
| `mcp__pump__search_tables` | 跨书按关键词查系数表（空 `query` 回章节索引） |
| `mcp__pump__lookup_table` | 用全局 id 查表（区间 / 插值 / 精确），带页码与勘误警告 |

计算类工具的设计意图：**不让模型照着检索到的公式文本心算**。书上的印刷值本身可能印错
（p692 的 pv 印成 4.68，实为 4.61），工具返回值才是准的。

## 结构

| 路径 | 作用 |
|---|---|
| `index.js` | Host 入口：注册 MCP 连接、插件页连接状态区，并提供 `ctx.pump` |
| `client.js` | Client 入口：插件页前台的连接设置与访问令牌凭据（`plugins.bundle.settings`），通过 `ctx.configForms` 读写 Host 表单 |
| `src/connection-config.js` | 连接字段默认值、约束、`refOf()` 与 `buildRegistration()` |
| `src/connection-account.js` | 官方 connector-account 数据源、MCP 状态到页面展示的映射、本地化文案与重连操作 |
| `src/service.js` | `ctx.pump` 的 `status`、`listTools`、`callTool` 实现 |
| `src/errors.js` | 公共服务错误类型 `PumpKbError` |
| `types/index.d.ts` | 给自研工具作者的类型声明与 `Context.pump` 扩展 |
| `docs/DETAIL.md` | 插件详情页说明文档 |
| `docs/install.md` | 客户端安装手册（Git 固定 commit 安装） |
| `cordis.patch.yml` | 只插入 `pump-kb-mcp` 插件行 |
| `test/` | 配置、连接状态、服务、入口与 Client 的纯 Node 测试 |

## 连接与配置

bundle patch 只插入本插件一行：

```yaml
- insert:
    - id: pump-kb-mcp
      name: '@local/pump-kb-mcp-connection'
      config: {}
```

Host 在 `apply()` 中用 `ctx.mcpManager.register('pump', entry)` 登记远端服务。连接名为固定的
`pump`，因此模型侧工具名保持 `mcp__pump__*`。服务端下发的工具全部直接暴露，插件不提供逐工具
开关配置。服务地址留空时插件不登记连接（日志提示去设置页填写），并在插件页状态区显示「未配置」。
停用或卸载插件会随生命周期卸载 MCP server 并撤回其工具。

本插件 Config 字段：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `url` | 空 | MCP 服务地址，例如 `https://203.0.113.10/mcp`（RFC 5737 文档示例，不是真实主机） |
| `tokenRef` | `PUMP_KB_TOKEN` | 存放访问令牌的 DSH 凭据名；设置页不显示，一般不用改 |
| `startupTimeoutMs` | `60000` | 连接与初始工具发现的超时（1000–600000 ms） |
| `toolCallTimeoutMs` | `180000` | 单次工具调用超时（1000–3600000 ms） |

以上字段全部是 `volatile` 配置。`url` 与两个超时可在插件页「设置」直接编辑；`tokenRef` 不显示
在设置页，可在 profile 的 `cordis.patch.yml` 中覆盖。保存后通过 `loader/volatile-update` 立即
生效：连接字段改变会重建插件自己的 MCP 注册（卸载旧连接并挂载新连接）。无效值由 Schemastery
schema 直接拒绝，不会被静默纠正（`url` 只接受空串或 `http(s)://` 地址，超时必须在给定范围内）。

覆盖配置的示例（profile 的 `cordis.patch.yml`）：

```yaml
- id: pump-kb-mcp
  config:
    url: 'https://203.0.113.10/mcp'
    startupTimeoutMs: 45000
    toolCallTimeoutMs: 90000
```

如果 profile 或其它 bundle 仍登记了同名 `pump` MCP server（旧版本的 `dsh-mcp-client`
行或历史 `pump-kb-mcp-server` 行），`mcpManager.register` 会因名称冲突拒绝加载；请先移除那些
旧行，只保留本插件。

## 插件页

装好之后不用碰 YAML：侧栏 **插件** → 打开 **泵阀知识库**（`@local/pump-kb-mcp-connection`）
→「**设置**」标签页。前台按顺序显示两块内容：

1. **连接状态区**：由 Host 通过官方 `ctx.connectorAccounts` 注册表登记，显示泵阀知识库 MCP 的
   实时状态、标题标签和操作按钮；浏览器不直接接触连接细节。
2. **连接设置**：服务地址（整行）、访问令牌（密码框 + 保存/清除按钮 + 掩码与来源状态）、
   连接超时、工具调用超时（两个超时并排两列）。保存后 Host 用新参数重建 MCP 连接。

设置区使用插件自带的受控控件和样式，并沿用内置设置表单的主题 token、字段网格、信息图标、
覆盖标记与保存按钮规范；不通过模块加载器依赖宿主内部的 Client UI 包。连接字段在被覆盖时显示
「已覆盖」与「恢复默认」。

连接状态由 `ctx.mcpManager.list()` 的 `pump` 条目实时驱动，并订阅 `mcp-manager/status`：

| MCP 管理器状态 | 区域展示 | 可用操作 |
|---|---|---|
| `connected` | 已连接；显示已加载的工具数量 | 重新连接 |
| `connecting` / `reconnecting` | 连接中 | 无 |
| `closed`，或 `failed` 且原因为 `gave-up` / `reconnect-disabled` | 未连接 | 连接；调用 `mcpManager.restart('pump')` |
| `failed`（`load`）、`waiting-authorization` 等可重试不可用 | 不可用，附失败原因 | 按状态显示重试 |
| `waiting-credentials` | 不可用；提示保存访问令牌 | 无按钮；凭据更新后由 MCP 管理器自动重试 |
| `failed` 且原因为 `cleanup` / `unclosed-generation`、`disabled` | 不可用，提示重启 DSH 或已停用 | 无 |
| 地址为空（未登记） | 未配置；提示填写服务地址（不弹出首次启用引导） | 无 |

连接状态区只提供重连/重试，不会另行创建第二个 MCP 连接。

### 访问令牌

**直接在插件页「设置 → 连接设置」的「访问令牌」里粘贴即可**，和「设置 → 模型」里填 API 密钥是同一条路：
表单把值交给 `ctx.remote.credentials.set(refName, 值)`（`refName` 默认 `PUMP_KB_TOKEN`，
来自配置里的 `tokenRef`），写进 `$DSH_HOME/.credentials.yaml`，**不进配置文件**。配置里只有
凭据名（一般不用管，表单里不显示）。浏览器只能读回「已设置 / 未设置」、掩码与来源，永远拿不到
明文。若旧配置的 `tokenRef` 不是合法短标识符（例如曾误粘贴令牌），Host 与页面都会回退到默认
凭据名，保存设置页时会把该配置规范化。

也可以绕开界面把令牌放在 `~/.dsh/.env` 的 `PUMP_KB_TOKEN=...`——那是凭据库的回退层，改动要
**下次启动**才生效；界面里保存的凭据是热生效的，且 mcp-manager 会自动重建连接。

## 自研工具接口

核心插件激活后，其他插件可声明 `inject: ['pump']`：

```js
const result = await ctx.pump.callTool(
  'search_book',                     // 原始名或 mcp__pump__* 全名
  { query: '离心泵汽蚀余量', top_k: 5 },
  { agent: exec.agent, signal: exec.signal }, // 来自自研工具的 execute(args, exec)
)
```

`callTool` 将调用交给 `ctx.tools.execute()`，复用已经登记的工具和 DSH 的
策略/审批/取消链路，而不是直接调用工具内部函数或再开 MCP 连接。它是独立的程序化 root
调用，不是嵌套程序调用：不会以嵌套 `tool/call`/`tool/result` 事件写入 Session，结果由外层
原生工具返回。`listTools()` 返回 DSH 注册表中当前可见的全部 `mcp__pump__*` 工具。接口约定详见
`types/index.d.ts`。

## 前置条件

- 安装机有 Git（`git` 在 `PATH` 中），并能访问插件仓库 `https://github.com/Haraella-AI/pumpvalve-kb-plugin`。公开仓库走 HTTPS 无需账号；私有镜像需提前配置非交互 Git 凭据（DSH 的 Git 探测不会弹窗提示）。
- 用固定 commit 的 Git 地址安装：`github:Haraella-AI/pumpvalve-kb-plugin#<40位commit>`。在 DSH 插件页 **Add plugin** 粘贴该地址，或由 Agent 调用 `plugin_manager install_bundle`。**不要选「本地目录」**（会记成 `link:...`）；也不要用已淘汰的 `.tgz`。
- DSH 会把该 commit 的插件代码复制到 profile 的 `node_modules`，安装完成后不依赖本机源码目录；升级要卸载旧包后安装新 commit。
- 插件声明运行时依赖 `@deepseek-ai/schemastery@~3.21.0`，安装时 pnpm 需要能从 npm registry 或
  本机 pnpm store/cache 解析它；完全离线且没有缓存的安装机需先准备对应缓存。
- 服务器已部署 `pump-kb`，且 `https://<地址>/healthz` 返回 ok
- DSH 凭据里有一条 `PUMP_KB_TOKEN`，值与服务端一致
- 纯 IP 部署用的是 Caddy 内部 CA 签的 IP 证书，本机必须信任这个 CA，否则连接会报
  `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`。证书不用登录服务器取，服务器在 `/ca.crt` 上发布：

  ```powershell
  curl.exe -k https://<地址>/ca.crt -o "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt"
  Get-FileHash "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt" -Algorithm SHA256   # 和部署者给的值比对
  [Environment]::SetEnvironmentVariable('NODE_EXTRA_CA_CERTS',
      "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt", 'User')
  ```

  `-k` 关掉了这一次的校验，所以**指纹必须核对**，对不上就不能用。设完要**重启 DSH**
  （Node 只在进程启动时读这个变量）。有备案域名、走公网证书时不需要这一步。

## 服务端升级时插件要不要跟着改

**绝大多数情况不用。** 工具清单、参数 schema 与协议版本由服务端下发，模型侧工具随连接自动刷新。

| 服务端变化 | 插件 | 说明 |
|---|---|---|
| 新增一本书 | 不改 | 书目由服务端下发；插件文案写的是能力，不是馆藏 |
| 新增 / 删除工具 | 不改 | 服务端的工具列表通知刷新注册，所有下发工具直接可用 |
| 工具增删参数 | 不改 | input schema 随工具定义下发 |
| 升级 MCP 协议版本 | 不改 | SDK 优先 `2026-07-28`，自动回退旧修订 |
| 重启、换容器、滚动升级 | 不改 | 连接由 MCP 管理器托管，断线自动重连 |
| 服务端提示词（INSTRUCTIONS）变长 | 不改 | DSH 默认上限 32,768 字节，超出会让连接启动失败（不是截断）；服务端 `tests/test_prompt.py` 卡在 16 KiB |
| 首次检索加载模型慢 | 不改 | 工具调用超时在图形配置里可调，默认 180 s |
| 服务暂时不可达 | 不改 | 只是这组工具暂缺，DSH 照常启动 |
| 换域名 / 换 token | **要改** | 服务地址在图形配置里改；token 改 DSH 凭据 |
| 服务端低于 1.7.0 | 兼容 | `get_figure` 只回题注与页码，没有内联图片，其余照常 |

**不要改 `serverName`。** 它是钉死的契约：`mcp__pump__*` 一旦改名，会话历史里的工具调用记录
与已配置的权限规则全部作废。多套环境请另装一个包、用不同的 `serverName`。

服务端版本与数据版本会随 `calculate` / `lookup_table` 的 `kb_version` 回传（形如
`2.2.0+d-1a2b3c4d5e`）。两台机器报出不同的值，说明数据版本不一致，而不是插件坏了。

## 本地校验

在仓库根目录安装依赖后测试。此机器没有在 PATH 中提供 `node`，可直接使用运行中的
Electron Node。测试不启动子进程，避免当前 DSH 沙箱对测试运行器 `spawn` 的限制：

```powershell
pnpm install
$env:ELECTRON_RUN_AS_NODE = '1'
& $env:DSH_NODE_EXECUTABLE test/run.mjs
```

仓库里的 `pnpm-workspace.yaml` 把开发依赖装成 hoisted copy 布局，避免 Windows 上 pnpm 的
junction 在 Electron Node 里解析不到 `@deepseek-ai/cosmokit`。若换用 npm，可直接运行 `npm test`。
`node --test` 在本机沙箱中会因测试运行器尝试启动子进程而报 `spawn EPERM`；这不是测试断言失败。

## 验证

```bash
# 在服务端仓库 pumpvalve-kb 中运行
PUMP_KB_URL=https://<你的服务器>/mcp PUMP_KB_TOKEN=<token> \
  SSL_CERT_FILE=$HOME/.dsh/pki/pump-kb-ca.crt python tests/test_http.py
```

验收脚本位于服务端仓库 [tests/test_http.py](https://github.com/Haraella-AI/pumpvalve-kb/blob/main/tests/test_http.py)。

在 DSH 里问"离心泵汽蚀余量怎么计算"，应看到一次 `mcp__pump__search_book` 调用，回答在句中
括注「（《现代泵理论与设计》5.5 节，第 93 页）」，不在文末另设出处清单。

再问"90 m³/h、扬程 50 m 的单级泵，配多大电机"，应看到 `search_book` → `read_page`（p247 的
`scripted` 同时给出 `shaft_power`、`motor_power` 与 `t8_9_k`）→ `calculate` / `lookup_table`
的调用序列，且每一步都带页码。

问"图6-26 那条曲线说明什么"，`get_figure` 会把图片直接带回对话里，不需要访问服务器文件系统。

发布插件版本：在本仓库提交并推送，记录完整 commit SHA；安装手册与安装地址使用该 commit。客户端需要卸载旧包后安装新 commit。DSH 不会自动跟随分支更新，Git 安装也不显示 registry 插件的版本列表。

## 排错

| 现象 | 原因 |
|---|---|
| 安装后 Source 是 `link:...` | 用了「本地目录」安装；卸载后改用 Git 地址 |
| 安装报找不到 `git`、`GIT_FETCHER_GIT_NOT_FOUND` 或 `git executable not found` | 安装机没有 Git，或 Git 不在 DSH 进程的 `PATH`；安装/修复 Git 后重启 DSH |
| 报 `Could not read from remote repository`、无法访问仓库或无权限 | 网络不可达，或私有仓库未配置 Git 凭据；先用 `git ls-remote` 验证，GitHub 不可达时改用可达镜像仓库 |
| 提示 `already-installed` | profile 已有同名插件；先卸载旧包，再安装新 commit |
| 安装后 Source 是 `file:...tgz` | 装的是旧版 tgz 包；先卸载，再按安装手册第 3.2 节迁移到 Git 安装 |
| 装别的插件报 `ERR_PNPM_TARBALL_READ_LOCAL_TARBALL` | 还有旧 `.tgz` 安装的依赖引用已删除的包；卸载对应旧包并迁移到 Git 安装 |
| 设置页没有连接设置 | 浏览器侧未完成注册或配置表单未投影；重启 DSH，仍无时看插件列表里的错误信息 |
| 工具不出现 | 服务地址未填、服务器不可达或凭据缺 `PUMP_KB_TOKEN` |
| 调用 401 | 凭据里的 token 与服务端不一致 |
| 调用 421 | 服务端设了 `PUMP_KB_ALLOWED_HOSTS` 却没列上你的域名 |
| 首次检索很慢 | 服务端在加载 bge-m3（约 40 s），之后毫秒级 |
| 报 `kb_version` 不一致 | 数据版本不同，不是连接问题 |
| 状态区一直是「未配置」 | 在「连接设置」填写服务地址并点「保存」 |
