# 泵阀知识库 MCP

这个插件把服务器上的泵阀设计知识库接进 DSH，形态参考内置钉钉插件与 Designcenter MCP
插件：bundle 的 `cordis.patch.yml` 只插入本插件一行 `pump-kb-mcp`，插件自己在 Host 中
通过 `ctx.mcpManager.register()` 登记远端 Streamable HTTP 服务，用官方
`connectorAccounts` 区域在插件页前台显示实时连接状态；连接设置也在插件页「设置」标签页
前台。工具名保持 `mcp__pump__*`，模型看到的参数、引用规则与执行语义不变。插件不再提供
逐工具开关，服务端下发的工具全部直接可用。

## 当前状态

本机 `desktop` profile 已安装并启用本插件。bundle 只声明插件行，不再声明单独的
`pump-kb-mcp` MCP server 行；连接参数全部由本插件的 volatile Config 持有。

## 插件提供什么

- Host Config：
  - 连接字段 `url`、`tokenRef`、`startupTimeoutMs`、`toolCallTimeoutMs`，全部 volatile。
    其中 `url` 与两个超时可在插件页前台编辑；`tokenRef` 不显示在设置页，可在插件行配置中
    覆盖（默认 `PUMP_KB_TOKEN`）。`url` 默认留空；留空保存会注销 MCP 连接。
  - 不再有 `tools` 字段；所有由服务端下发的工具都注册并暴露，模型侧不做插件级过滤。
- 插件页「设置」标签页前台：
  - 官方连接器状态区（Host 用 `ctx.connectorAccounts.register` 注册）：显示已连接/连接中/
    未连接/不可用与标题标签，提供「重新连接」「连接」「重试」。重连通过
    `ctx.mcpManager.restart('pump')` 重启同一个 managed server，不另开连接。
  - 连接设置：服务地址、访问令牌与两个超时。服务地址占一整行，两个超时并排两列。
    访问令牌写 DSH 凭据库（`$DSH_HOME/.credentials.yaml`），配置里只有凭据名
    `PUMP_KB_TOKEN`；浏览器只能读回是否已设置、掩码与来源。保存连接字段后通过
    `loader/volatile-update` 用新参数重建 MCP 注册。
  - 样式使用插件自带的受控控件与主题 token，沿用内置设置表单的字段网格、信息图标、中性
    标签（`已覆盖`）、「恢复默认」与保存按钮规范，不通过模块加载器依赖宿主内部的 Client UI 包。
- 提供 `ctx.pump`，供其他 DSH 工具插件调用：
  - `status()`：连接状态、是否可用及工具数量；
  - `listTools()`：列出 DSH 工具注册表中当前可见的全部 `mcp__pump__*` 工具及其输入结构；
  - `callTool()`：通过 DSH 的公开工具执行管道调用泵工具。
- 不自行创建第二条 MCP 连接，不复制服务端工具实现，也不在页面代码里直接发起 HTTP 请求。

## 连接状态区

状态来自 `ctx.mcpManager.list()` 中名为 `pump` 的条目，并订阅
`mcp-manager/status`。当前映射：

| MCP 管理器状态 | 展示 | 操作 |
|---|---|---|
| `connected` | 已连接，显示上游工具数量 | 重新连接 |
| `connecting` / `reconnecting` | 连接中 | 无 |
| `closed`、`failed`（`gave-up` / `reconnect-disabled`） | 未连接 | 连接 |
| `failed`（`load`）、`waiting-authorization` | 不可用，可重试 | 按需显示重试 |
| `waiting-credentials` | 不可用，提示保存访问令牌 | 无按钮，凭据更新后由管理器自动重试 |
| `failed`（`cleanup` / `unclosed-generation`）、`disabled` | 不可用，需要重启 DSH 或已停用 | 无 |
| 未配置（服务地址为空） | 未配置，提示填写服务地址（不弹出首次启用引导） | 无按钮 |

连接区只提供重连/重试，不会另行创建第二个 MCP 连接。

## 凭据与连接参数

`tokenRef` 默认 `PUMP_KB_TOKEN`，一般不用改；它在设置页不显示，可在插件行配置中覆盖。
访问令牌只填值本身，`Bearer ` 前缀与 `${credential:…}` 模板由插件拼接。服务地址示例
`https://203.0.113.10/mcp` 是 RFC 5737 文档网段，不是真实主机；填自己的服务器即可。
纯 IP 与 Caddy 内部 CA 部署时，本机需要信任该 CA（`NODE_EXTRA_CA_CERTS` 指向证书文件并
重启 DSH）。若旧配置的 `tokenRef` 不是合法短标识符（例如曾误粘贴令牌），Host 与页面都会
回退到默认凭据名，保存设置页时会把该配置规范化。

## 开发自研工具

独立工具插件声明 `inject: ['pump', 'tools']`，使用 DSH 原生方式注册工具，并把调用工具时
的 `exec.agent` 和 `exec.signal` 传给 `ctx.pump.callTool()`：

```js
const result = await ctx.pump.callTool(
  'search_book',                    // 原始名或 mcp__pump__* 全名
  { query: '离心泵汽蚀余量', top_k: 5 },
  { agent: exec.agent, signal: exec.signal },
)
```

公共接口只接受 `mcp__pump__*` 命名空间中的工具。调用会经过 DSH 的工具策略、审批与取消
路径，封装层不绕过这些路径，也不提供绕过权限的捷径。该调用是独立的程序化 root 批调用，
不是嵌套程序调用，不会以嵌套 `tool/call`/`tool/result` 记录写入 Session。类型声明见
包内 `types/index.d.ts`。

## 上游变化

新增书目、工具增删（含新增工具）、参数变化与协议升级都不需要改插件：服务端的工具列表
通知会刷新注册，所有下发的 `mcp__pump__*` 工具直接可用。服务端版本与数据版本在
`calculate` / `lookup_table` 的 `kb_version` 中回传，两端不一致是数据版本问题，不是连接故障。
