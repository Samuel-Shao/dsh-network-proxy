# dsh-network-proxy

Choose how DeepSeek Harness (DSH) on Windows reaches the network: **direct**, a **manual proxy server**, or the **Windows system proxy**. The controls live under **Settings → General**, and a saved change applies immediately without restarting DSH.

[中文](README.md) | English

## Features

- **Direct**: bypasses every proxy, including any proxy the launcher picked up from environment variables.
- **Manual proxy server**: an HTTP/HTTPS proxy URL such as `http://127.0.0.1:10808` (`http://` is added when the scheme is omitted), an optional bypass list (`NO_PROXY`, separated by commas, semicolons or spaces), and credentials in the form `http://user:pass@host:port`.
- **Follow Windows system proxy**: reads `ProxyEnable` / `ProxyServer` / `ProxyOverride` from `HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings` and checks them for changes every 30 seconds. `ProxyOverride` becomes the bypass list, keeping only entries the DSH bypass matcher supports (`<local>` and CIDR patterns are not supported). When Windows has PAC configured (`AutoConfigURL`), the settings row says so; use the manual proxy mode instead.
- **Test connection**: requests `https://www.google.com/generate_204` (10-second timeout) under the effective policy and reports whether the request went through a proxy, the HTTP status and the elapsed time. From mainland China that URL is normally unreachable when direct, which makes it a useful check that a proxy actually took effect; `gstatic.com/generate_204` can be reachable directly there and is not a proxy indicator.
- The row shows the effective policy, the system-proxy readout and diagnostic hints.

Settings persist in `%USERPROFILE%\.dsh\network-proxy.json` (`$DSH_HOME\network-proxy.json` when `DSH_HOME` is set). The default mode is the Windows system proxy.

## The Settings row

**Settings → General → Network proxy**:

- mode: Direct / Manual proxy server / Follow Windows system proxy;
- for Manual, a proxy URL and an optional bypass list;
- **Save and apply** calls `POST /dsh-network-proxy/config` and takes effect immediately;
- **Test connection** calls `POST /dsh-network-proxy/test` and shows the result and elapsed time;
- `GET /dsh-network-proxy/status` returns the effective policy and the system-proxy readout.

The two POST routes accept same-origin requests only: an `Origin`/`Referer` whose host is not `127.0.0.1` / `localhost` / `::1` gets 403, so a web page cannot change the proxy for you.

## How it works and what it covers

The plugin reuses DSH's own `@deepseek-ai/dsh-http-proxy`: the same policy parsing and the same process-wide undici dispatcher that the launcher installs for startup proxy configuration. The plugin layers the mode you choose over that startup policy, so routing results and diagnostics are the host's.

**Covered**: requests that go through the process-wide undici dispatcher (model API calls, web search, HTTP MCP servers, and so on).

**Not covered** (limits of `dsh-http-proxy`):

- child processes (they need `proxyEnvironmentForChild` + `NODE_USE_ENV_PROXY` to be passed down);
- worker threads;
- requests made inside browser pages;
- SOCKS proxies and PAC scripts (set the proxy manually for PAC setups).

## Installation

### From the DSH UI (recommended)

1. Open the **Plugins** page in DSH and choose **Add plugin → Install a third-party plugin**.
2. In the **Package name or address** field, paste this repository's URL:

   ```
   https://github.com/Samuel-Shao/dsh-network-proxy
   ```

   `github:Samuel-Shao/dsh-network-proxy` also works.
3. Click **Install**, then reload the DSH window.

> Do not enter just `dsh-network-proxy`: that is an npm package name, and a third-party plugin with the same name exists on npm, so installing by name gets that one instead of this repository. This plugin is distributed through GitHub only and is not published to npm.

After installing, open Settings → General to find the **Network proxy** row.

### Command line / local development

```sh
dsh plugin --profile desktop add github:Samuel-Shao/dsh-network-proxy
```

Local directory:

```sh
dsh plugin --profile desktop add link:F:\path\to\dsh-network-proxy
```

## Requirements

| | |
| --- | --- |
| OS | Windows 10 / 11 |
| Host | DSH Desktop `>=0.3.0-0 <0.4.0-0` |
| Runtime | DSH's bundled Node (>=22); no third-party dependencies |

## Files

| Path | Purpose |
| --- | --- |
| `index.js` | Host plugin: routes, settings I/O, system-proxy readout, policy installation |
| `client/client.js` | The **Network proxy** row (the `settings.general.item` slot, order 91) |
| `cordis.patch.yml` | Plugin mount |
| `locale/zh.json`, `locale/en.json` | Display name and description |
| `icon.svg`, `assets/icon-256.png` | Icon |

## Development

- Host entry: `index.js` (routes `GET /dsh-network-proxy/status`, `POST /dsh-network-proxy/config`, `POST /dsh-network-proxy/test`).
- Client entry: `client/client.js`.
- No build step: both files are directly loadable ESM / module-loader scripts.

## Limits

- Windows only (`os: win32`): the system-proxy readout relies on the Windows registry and `reg query`.
- It only affects requests that go through the process-wide undici dispatcher; see "How it works and what it covers".
- HTTP/HTTPS proxies only; SOCKS proxies and PAC scripts are not supported.
- The Windows system proxy is polled every 30 seconds, so a system-proxy change takes effect within about 30 seconds; saving in the settings row or opening the row re-reads it immediately.

## License

MIT
