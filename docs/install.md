# 插件安装

服务端运行于独立仓库 [pumpvalve-kb](https://github.com/Haraella-AI/pumpvalve-kb)，客户端只装一个 DSH 插件。本插件位于独立仓库 [pumpvalve-kb-plugin](https://github.com/Haraella-AI/pumpvalve-kb-plugin)，安装时 DSH 通过 Git 拉取指定 commit 的插件代码，复制到当前 profile 的 `node_modules`，依赖记录为 Git 地址：**不是 `link:`，也不再是 `file:...tgz`**。

安装机需要 Git，并能访问插件仓库与 npm registry（解析 `@deepseek-ai/schemastery` 依赖）；不需要 Python，不需要事先克隆仓库，也不需要长期保留插件源码目录。安装后的副本固定在该 commit，**不会自动跟随分支更新**。

```
本机 DSH ──HTTPS + Bearer──▶ Caddy :443 ──▶ pump-kb :8848
```

## 前置条件

| 项目 | 获取方式 |
|---|---|
| 服务器地址 | 由部署者提供，形如 `https://<服务器 IP>/mcp` |
| 访问令牌 | 由部署者提供，取自服务器 `/etc/pumpvalve-kb.env` 的 `PUMP_KB_TOKEN` |
| 插件仓库 | `https://github.com/Haraella-AI/pumpvalve-kb-plugin` |
| 插件版本 | 插件仓库的完整 40 位 commit SHA，推荐部署者公布的发布 commit |
| Git | 安装机 `PATH` 上有 `git`；DSH 的插件管理器通过它拉取 Git 依赖 |
| 依赖解析 | 插件声明依赖 `@deepseek-ai/schemastery@~3.21.0`；安装时 pnpm 需能访问 npm registry，或本机 pnpm store/cache 中已有对应包。完全离线的安装机需先准备缓存 |
| 根证书指纹 | 使用纯 IP 部署时由部署者提供，见第 1 节 |

## 硬性约束

以下三条一旦违反，插件会在重启后失效、升级时失败，或泄露访问令牌。安装前先读，过程中不得省略。

1. **用 Git 地址安装，不用「本地目录」，也不再用 `.tgz`。** 本地目录会把依赖记成 `link:`，指向源码目录，源码一移动或删除插件就失效；`.tgz` 是已淘汰的安装方式，旧包需要按第 3.2 节迁移。
2. **安装地址固定到完整 commit。** 使用 `#<40 位 commit SHA>`，不要写 `#main` 或 tag。DSH 不会自动跟随分支更新，升级必须卸载后安装新 commit（第 7 节）。
3. **令牌不经聊天传递。** 不进给 Agent 的提示词，不进命令行（shell 历史与进程参数都会留痕），也不写进配置文件；由安装者本人在插件页「设置 → 连接设置」粘贴（第 4 节）。

## 1. 信任服务器证书（仅有 IP、无备案域名时）

使用备案域名与公网证书时跳过本节。纯 IP 部署的证书由 Caddy 内部 CA 签发，不在公网信任链内，Node 会报 `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`。

### 1.1 获取证书

此时本机尚未信任该证书，只能关闭本次校验：

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.dsh\pki" | Out-Null
curl.exe -k https://<服务器 IP>/ca.crt -o "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt"
```

```bash
mkdir -p ~/.dsh/pki
curl -k https://<服务器 IP>/ca.crt -o ~/.dsh/pki/pump-kb-ca.crt
```

### 1.2 核对指纹

`-k` 关闭了传输校验，指纹比对是唯一的安全依据，不可省略。向部署者索取 SHA-256 值，与本地文件比对：

```powershell
Get-FileHash "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt" -Algorithm SHA256
```

```bash
sha256sum ~/.dsh/pki/pump-kb-ca.crt
```

指纹不一致时必须终止操作，所获取的证书并非服务器所签发。

### 1.3 配置信任

Node 不读取系统证书库，只能通过环境变量指定证书文件：

```powershell
[Environment]::SetEnvironmentVariable('NODE_EXTRA_CA_CERTS',
    "$env:USERPROFILE\.dsh\pki\pump-kb-ca.crt", 'User')
```

设置后必须重启 DSH。Node 仅在进程启动时读取该变量。

## 2. 准备安装地址

### 2.1 安装地址的组成

插件仓库根目录就是插件包本身（[package.json](https://github.com/Haraella-AI/pumpvalve-kb-plugin/blob/main/package.json)），因此安装地址不需要 `path:` 参数：

```text
github:Haraella-AI/pumpvalve-kb-plugin#<40位commit>
```

commit 取插件仓库的一个完整 40 位 SHA。部署者公布了发布 commit 时直接使用该值；自行获取当前 `main` 的最新提交：

```bash
git ls-remote https://github.com/Haraella-AI/pumpvalve-kb-plugin.git refs/heads/main
```

输出第一列即 40 位 commit SHA（第二列为 `refs/heads/main`）。也可以在插件仓库的提交页查看完整 SHA。

> 不要写 `#main`、`#v3.0.0` 之类的分支或标签。DSH 会把安装来源记成实际保存的 Git 规格，只有固定完整 commit 的地址才能作为稳定的版本记录，也才符合插件管理器的 Git 更新规则。

### 2.2 Git 访问与网络

- 公开仓库经 HTTPS 读取，不需要 GitHub 账号或令牌。安装机需要能解析并访问 `github.com`，且 `git` 在 `PATH` 中。
- 若使用私有镜像或私有仓库，必须提前为 Git 配好非交互凭据（例如 SSH key 或 credential helper）。DSH 安装前的 Git 探测会禁用交互式提示，不能等它弹出用户名/密码输入框。先用 `git ls-remote <插件仓库地址>` 验证该机器能读到仓库。
- GitHub 不可达时，使用一个可达的 Git 镜像仓库，并把安装地址里的主机与路径换成镜像地址（commit 相同即可）。DSH 界面里的 npm 镜像回退只解决 npm 依赖，不解决 Git 仓库本身。

### 2.3 旧版 `.tgz` 安装的处理

本手册不再使用 `.tgz`。如果当前 profile 里已经装了旧包，先按第 3.2 节卸载旧包，再安装 Git 地址；不要同时保留两套安装。

## 3. 安装插件

**图形界面**：侧栏「插件」→「Add plugin / 添加插件」→ 在输入框粘贴完整 Git 地址 `github:Haraella-AI/pumpvalve-kb-plugin#<40位commit>` → 安装 → 启用。

**由 Agent 安装**（Agent 具备 `plugin_manager` 工具时）：

```
plugin_manager  action: install_bundle   target: github:Haraella-AI/pumpvalve-kb-plugin#<40位commit>
```

安装完成后，「已安装插件」中应出现名称为「泵阀知识库」、包名为 `@local/pump-kb-mcp-connection`、标识为 `pump-kb-mcp` 的条目。其 **Source** 应为带固定 commit 的 Git 地址（例如 `github:Haraella-AI/pumpvalve-kb-plugin#<commit>`），不能是 `link:`，也不能是 `file:...tgz`。DSH 已把该 commit 对应的插件副本装入 profile 的 `node_modules`，安装完成后删除本机源码目录不影响使用。

> 不要用「本地目录 / Local directory」方式安装。那会把 profile 依赖记成 `link:...`，指向源码目录；源码一移动，插件在下次重启后就会失效。若已经装成 `link:`，先卸载，再按本节用 Git 地址重装。

### 3.1 安装时遇到已安装旧包

如果提示 `already-installed`，说明 profile 中已有同名插件依赖。先在插件页移除旧包，或执行：

```
plugin_manager  action: remove_bundle   target: @local/pump-kb-mcp-connection
```

卸载完成后重新执行第 3 节的安装命令。

### 3.2 从旧版 `.tgz` 迁移

旧安装的依赖记录是 `file:...pump-kb-mcp-connection-<version>.tgz`。迁移步骤：

1. 在插件页卸载旧包，或让 Agent 执行 `plugin_manager action: remove_bundle target: @local/pump-kb-mcp-connection`。
2. 按第 2 节取得插件仓库 commit，按第 3 节安装 Git 地址。
3. 打开「设置 → 连接设置」，确认服务地址、超时仍为原值，访问令牌仍显示「已设置」；若未保留，重新填写/保存即可。
4. 确认新插件可用后，旧 tgz 文件、`~/.dsh/plugin-packages/SHA256SUMS` 以及服务器 `/srv/pump-kb/plugin/` 目录都不再需要，可以删除。

服务地址与两个超时保存在 profile 的 `cordis.patch.yml`，访问令牌保存在 DSH 凭据库，均不在插件包内；包名与配置键未变，迁移不需要更改这些内容。

## 4. 配置连接

1. 侧栏「插件」→ 打开「泵阀知识库」卡片，进入插件包详情页；
2. 切到「设置」标签页：最上方是由官方连接器区域显示的实时连接状态，下面是「连接设置」；
3. 在「服务地址」处填写 `https://<服务器 IP>/mcp`；
4. 在「访问令牌」处粘贴令牌值，点击「保存令牌」；
5. 连接超时与工具调用超时一般不用动；地址与两个超时用页面底部的「保存」落盘；
6. 访问令牌有独立的「保存令牌 / 清除令牌」按钮，其余连接字段共用页面底部的「保存」按钮。服务端下发的工具全部直接可用，插件不再提供逐工具开关。

两类配置的存储位置与生效方式不同：

| 内容 | 存储位置 | 生效方式 |
|---|---|---|
| 访问令牌 | DSH 凭据库 `$DSH_HOME/.credentials.yaml` | 立即生效，连接管理器自动重连 |
| 服务地址与两个超时 | profile 的 `cordis.patch.yml` | 立即生效，插件重新登记连接 |

令牌只填写值本身，`Bearer ` 前缀由插件拼接。配置文件中只出现凭据名（默认 `tokenRef: PUMP_KB_TOKEN`，可由插件配置覆盖），不出现明文。

> 令牌是服务端唯一的口令：服务端只监听 `127.0.0.1`，凭据一出即等于把整个知识库交给对方。因此不要经聊天传递——不写进给 Agent 的提示词，也不放进命令行（shell 历史与进程参数都会留下它）。由安装者本人从部署者处取得后，直接在「设置 → 连接设置」粘贴。

## 5. 验收

在 DSH 中提问「离心泵汽蚀余量怎么计算」，应观察到一次 `mcp__pump__search_book` 调用，且回答在句中括注「（《现代泵理论与设计》5.5 节，第 93 页）」，不设文末出处清单。

需要命令行核验时，网络验收脚本属于服务端仓库 [pumpvalve-kb](https://github.com/Haraella-AI/pumpvalve-kb) 的 [tests/test_http.py](https://github.com/Haraella-AI/pumpvalve-kb/blob/main/tests/test_http.py)，在本机装有完整服务端仓库时运行：

```bash
PUMP_KB_URL=https://<服务器 IP>/mcp PUMP_KB_TOKEN=<token> \
  SSL_CERT_FILE=$HOME/.dsh/pki/pump-kb-ca.crt python tests/test_http.py
```

脚本依次探测 `/healthz`、验证未携带令牌时返回 401、列出 8 个工具、执行 `calculate` 与 `lookup_table`、获取插图并校验 PNG 文件头，最后一行输出 `通过` 即为成功。

也可调用 `list_mcp_resources(server="pump")`，能够返回结果（即使为空列表）即表示连接正常。

## 6. 常见故障对照

| 现象 | 含义 | 处理 |
|---|---|---|
| 安装后 **Source** 显示 `link:...` | 用了「本地目录」安装 | 卸载，按第 3 节用 Git 地址重装 |
| 安装报找不到 `git`、`GIT_FETCHER_GIT_NOT_FOUND` 或 `git executable not found` | 安装机没有 Git，或 Git 不在 DSH 进程的 `PATH` 中 | 安装 Git，确认 `git --version` 可用；重启 DSH 后再安装 |
| 报 `Could not read from remote repository`、无法访问仓库或超时 | 网络不可达，或私有仓库未配置 Git 凭据 | 先在普通终端执行 `git ls-remote <插件仓库地址>`；公开仓库检查代理/网络，私有仓库配置非交互凭据；GitHub 不可达时换可达的镜像仓库 |
| 报 `already-installed` | profile 中已存在同名插件 | 先执行 `remove_bundle` 卸载旧包，再安装新 commit（第 3.1 节） |
| 报找不到 commit、`invalid git commit` 或安装后 Source 仍是分支名 | commit 写错，或没有使用完整 40 位 SHA | 用 `git ls-remote https://github.com/Haraella-AI/pumpvalve-kb-plugin.git refs/heads/main` 取完整 commit；卸载后重装 |
| 安装后 Source 是 `file:...tgz` | 装的是旧版 tgz 包 | 按第 3.2 节迁移到 Git 安装 |
| 装别的插件报 `ERR_PNPM_TARBALL_READ_LOCAL_TARBALL` | 还有旧 tgz 安装留下的 `file:` 依赖，与本 Git 插件无关 | 卸载对应旧包；删除旧 tgz 前先迁移它 |
| 设置页没有出现「连接设置」 | 浏览器侧未完成注册或 Host 配置表单未投影 | 重启 DSH；仍无时查看插件列表中的错误信息 |
| 工具列表中缺少 `mcp__pump__*` | 连接未建立：地址未填、令牌未设或服务器不可达 | 先调用 `list_mcp_resources`，再检查「设置 → 连接设置」中的「已设置」状态 |
| 报 `server is disconnected` | 凭据未解析，或 TLS 校验未通过 | 重新保存令牌；确认 `NODE_EXTRA_CA_CERTS` 已生效（需重启 DSH） |
| 报 `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` | 未信任服务器证书 | 执行第 1 节，并重启 DSH |
| 请求返回 401 | 令牌错误，或将 `Bearer ` 前缀写入了令牌 | 令牌只填写值本身 |
| 请求返回 421 Misdirected Request | 服务端设了 `PUMP_KB_ALLOWED_HOSTS` 但没列上反代转发的 Host | 补上域名，或清空该变量 |
| 获取证书时 `curl` 报 `schannel: … SEC_E_NO_CREDENTIALS` | 与服务器无关：受限沙箱中的 shell 无法访问系统加密凭据 | 将同一命令移至普通终端执行 |

## 7. 升级、更换与卸载

- **更新插件**：在插件仓库获取新的完整 commit，先在插件页卸载原包（或执行 `plugin_manager action: remove_bundle target: @local/pump-kb-mcp-connection`），再按第 3 节安装 `github:Haraella-AI/pumpvalve-kb-plugin#<新commit>`。DSH 不会自动跟随 `main` 或 tag，Git 安装也不会显示 registry 插件的版本列表；服务地址与令牌保留，不用重新填写。
- **修改插件代码**：在插件仓库提交并推送，得到新 commit 后按上一条重新安装；profile 里的安装副本不会跟随源码目录变化。
- **更换服务器地址**：在「设置 → 连接设置」修改「服务地址」并保存。
- **更换令牌**：服务器修改 `/etc/pumpvalve-kb.env` 并重启，客户端在「设置 → 连接设置」重新保存令牌。
- **卸载**：在插件页移除该插件包。只删除 profile 里的安装副本，不会影响服务器或插件仓库。
