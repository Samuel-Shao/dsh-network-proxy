# dsh-network-proxy

让 Windows 上的 DeepSeek Harness（DSH）按你的选择访问网络：**直连**、**指定代理服务器**，或**跟随 Windows 系统代理**。配置入口在 DSH 设置页的「设置 → 通用」，保存后立即生效，无需重启。

[English](README.en.md) | 中文

## 功能

- **直连**：不使用任何代理，包括启动器从环境变量读到的代理。
- **指定代理服务器**：填写 HTTP/HTTPS 代理地址（如 `http://127.0.0.1:10808`，不写协议时自动补 `http://`），可填绕过列表（`NO_PROXY`，支持逗号、分号或空格分隔）；也支持 `http://user:pass@host:port` 形式的认证信息。
- **跟随 Windows 系统代理**：读取 `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` 的 `ProxyEnable` / `ProxyServer` / `ProxyOverride`，每 30 秒检查一次系统设置变化；`ProxyOverride` 会转换为绕过列表（只保留 DSH 绕过匹配器支持的条目；`<local>` 与 CIDR 写法不受支持）。系统配置了 PAC 自动代理（`AutoConfigURL`）时页面会给出提示，此时请改用「指定代理服务器」。
- **测试连接**：用当前生效的策略请求 `https://www.google.com/generate_204`（10 秒超时），显示是否经由代理、HTTP 状态码与耗时。直连模式下该地址在国内通常不可达，正好用于区分“直连”与“代理生效”；`gstatic.com/generate_204` 在国内可能直连可达，不能作为代理是否生效的判据。
- 页面实时显示当前生效策略、系统代理读取结果与诊断提示。

配置保存在 `%USERPROFILE%\.dsh\network-proxy.json`（若设置了 `DSH_HOME` 则位于 `$DSH_HOME\network-proxy.json`），缺省为「跟随 Windows 系统代理」。

## 设置页

「设置 → 通用」里的 **网络代理** 一行：

- 模式：直连 / 指定代理服务器 / 跟随 Windows 系统代理；
- 选择「指定代理服务器」时填写代理地址与可选的绕过列表；
- 「保存并应用」调用 `POST /dsh-network-proxy/config`，成功即生效；
- 「测试连接」调用 `POST /dsh-network-proxy/test`，显示结果与耗时；
- `GET /dsh-network-proxy/status` 返回当前生效策略与系统代理信息。

两个 POST 路由只接受同源请求：`Origin`/`Referer` 的主机不是 `127.0.0.1` / `localhost` / `::1` 时返回 403，防止网页替你改代理。

## 原理与范围

实现复用 DSH 自带的 `@deepseek-ai/dsh-http-proxy`：与启动器安装启动期代理用的是同一套策略解析和进程级 undici dispatcher。插件只是把启动期策略之上再叠加一层你选择的策略，因此路由结果和诊断信息与宿主一致。

**覆盖**：经进程全局 undici dispatcher 的请求（模型 API 调用、联网搜索、HTTP MCP 等）。

**不覆盖**（`dsh-http-proxy` 本身的边界）：

- 子进程（其代理需由 `proxyEnvironmentForChild` + `NODE_USE_ENV_PROXY` 另行传递）；
- worker 线程；
- 浏览器页面内的请求；
- SOCKS 代理与 PAC 脚本（PAC 场景请改用「指定代理服务器」）。

## 安装

### 在 DSH 界面里安装（推荐）

1. 打开 DSH 的「插件」页，点击「添加插件」→「安装第三方插件」。
2. 在「包名或地址」输入框里粘贴本仓库地址：

   ```
   https://github.com/Samuel-Shao/dsh-network-proxy
   ```

   也可以填 `github:Samuel-Shao/dsh-network-proxy`。
3. 点击「安装」，完成后刷新 DSH 窗口。

> 注意：不要只填 `dsh-network-proxy`。那是一个 npm 包名，npm 上另有一个同名的第三方插件，按名字安装会装到它而不是本仓库；本插件目前只通过 GitHub 分发，未发布到 npm。

安装后打开「设置 → 通用」，即可看到「网络代理」一行。

### 命令行 / 本地开发

```sh
dsh plugin --profile desktop add github:Samuel-Shao/dsh-network-proxy
```

本地目录：

```sh
dsh plugin --profile desktop add link:F:\path\to\dsh-network-proxy
```

## 环境要求

| | |
| --- | --- |
| 操作系统 | Windows 10 / 11 |
| 宿主 | DSH Desktop `>=0.3.0-0 <0.4.0-0` |
| 运行时 | 使用 DSH 自带 Node（>=22），无第三方依赖 |

## 文件

| 路径 | 作用 |
| --- | --- |
| `index.js` | 宿主插件：路由、配置读写、系统代理读取、策略应用 |
| `client/client.js` | 设置页「网络代理」一行（`settings.general.item` 槽位，order 91） |
| `cordis.patch.yml` | 插件挂载 |
| `locale/zh.json`、`locale/en.json` | 名称与说明 |
| `icon.svg`、`assets/icon-256.png` | 图标 |

## 开发

- 宿主入口：`index.js`（路由 `GET /dsh-network-proxy/status`、`POST /dsh-network-proxy/config`、`POST /dsh-network-proxy/test`）。
- 客户端入口：`client/client.js`。
- 无需构建步骤：两个文件都是可直接加载的 ESM / 模块加载器脚本。

## 限制

- 仅 Windows（`os: win32`）：系统代理读取依赖 Windows 注册表与 `reg query`。
- 只影响通过进程全局 undici dispatcher 的请求，见「原理与范围」。
- 只支持 HTTP/HTTPS 代理，不支持 SOCKS 代理与 PAC 脚本。
- Windows 系统代理每 30 秒轮询一次，修改系统代理后最迟约 30 秒生效；在设置页保存或打开设置页时也会立即重新读取。

## 许可

MIT
