/**
 * dsh-network-proxy: choose how DeepSeek Harness reaches the network - directly, through a
 * manual HTTP/HTTPS proxy, or through the Windows system proxy.
 *
 * The harness ships `@deepseek-ai/dsh-http-proxy`, a transport policy library that installs a
 * process-wide undici dispatcher (the launcher already does this from the launch environment
 * before the first plugin mounts). This plugin owns a settings row that lets the user pick the
 * policy at runtime: it resolves the policy, then layers one install on top of the launcher's
 * using the same library, so the route and the diagnostics stay identical to the rest of the
 * process.
 *
 * Routes (same-origin, served by the host):
 *   GET  /dsh-network-proxy/status   effective policy, system-proxy readout, diagnostics
 *   POST /dsh-network-proxy/config   save settings and apply immediately
 *   POST /dsh-network-proxy/test     GET a URL through the currently installed policy
 *
 * Only `fetch` through undici's global dispatcher is covered (LLM adapters, web search, MCP
 * over HTTP, ...). Worker threads, subprocesses and browser-embedded pages are not reached by
 * this policy - the library documents the same boundary for the launcher's own install.
 *
 * @module dsh-network-proxy
 */

import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

/** Plugin name registered with the Loader. */
export const name = 'network-proxy'
/** Host services this plugin consumes. The settings row itself talks to our routes. */
export const inject = ['webServer']

const execFileAsync = promisify(execFile)

const ROUTE_PREFIX = '/dsh-network-proxy'
const INTERNET_SETTINGS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'
const SYSTEM_POLL_MS = 30_000
// www.gstatic.com/generate_204 is directly reachable from parts of mainland China, so it cannot
// tell a working proxy from a direct connection. Google's own generate_204 is blocked there.
const TEST_DEFAULT_URL = 'https://www.google.com/generate_204'
const TEST_TIMEOUT_MS = 10_000
const BODY_LIMIT_BYTES = 32 * 1024
const DEFAULT_SETTINGS = { mode: 'system', url: '', noProxy: '' }
const MODES = new Set(['direct', 'custom', 'system'])

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

/** Persisted settings, mirrored in memory. */
let settings = { ...DEFAULT_SETTINGS }
/** Last install: { signature, plan, reports, dispose, installed } or null. */
let applied = null
/** Serialize every apply so two installs never interleave. */
let queue = Promise.resolve()
/** Loaded @deepseek-ai/dsh-http-proxy module (resolved from the harness installation). */
let proxyLibrary = null
/** Resolves once the first policy install has settled; never rejects. */
let booted = null
/** Timer for the system-proxy poll. */
let pollTimer = null

function enqueue(task) {
	const run = queue.then(task, task)
	queue = run.then(() => undefined, () => undefined)
	return run
}

/* ------------------------------------------------------------------ */
/* Settings file                                                       */
/* ------------------------------------------------------------------ */

function dshHome() {
	const direct = process.env.DSH_HOME
	return typeof direct === 'string' && direct.trim() !== '' ? direct.trim() : join(homedir(), '.dsh')
}

function settingsFile() {
	return join(dshHome(), 'network-proxy.json')
}

async function loadSettings() {
	let text
	try {
		text = await readFile(settingsFile(), 'utf8')
	} catch (error) {
		if (error?.code === 'ENOENT') return { settings: { ...DEFAULT_SETTINGS }, note: '' }
		return { settings: { ...DEFAULT_SETTINGS }, note: `读取配置文件失败：${errorText(error)}` }
	}
	let parsed
	try {
		parsed = JSON.parse(text)
	} catch {
		return { settings: { ...DEFAULT_SETTINGS }, note: `配置文件不是合法 JSON，已按默认设置处理：${settingsFile()}` }
	}
	const mode = MODES.has(parsed?.mode) ? parsed.mode : DEFAULT_SETTINGS.mode
	const url = typeof parsed?.url === 'string' ? parsed.url : ''
	const noProxy = typeof parsed?.noProxy === 'string' ? parsed.noProxy : ''
	return { settings: { mode, url, noProxy }, note: '' }
}

async function writeSettings(next) {
	const file = settingsFile()
	await mkdir(dirname(file), { recursive: true })
	const text = `${JSON.stringify(next, null, 2)}\n`
	const tmp = `${file}.tmp`
	try {
		await writeFile(tmp, text, 'utf8')
		await rename(tmp, file)
	} catch {
		await writeFile(file, text, 'utf8')
	}
}

/* ------------------------------------------------------------------ */
/* Value normalization                                                 */
/* ------------------------------------------------------------------ */

function errorText(error) {
	return String(error?.message ?? error)
}

function normalizeProxyUrl(input) {
	const trimmed = typeof input === 'string' ? input.trim() : ''
	if (trimmed === '') return { ok: false, error: '代理服务器地址不能为空。' }
	let text = trimmed
	if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text)) text = `http://${text}`
	let parsed
	try {
		parsed = new URL(text)
	} catch {
		return { ok: false, error: `代理服务器地址无法解析：${trimmed}` }
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return { ok: false, error: `仅支持 http:// 或 https:// 代理服务器，收到 ${parsed.protocol}` }
	}
	if (parsed.hostname === '') return { ok: false, error: `代理服务器地址缺少主机名：${trimmed}` }
	return { ok: true, value: parsed.href.replace(/\/+$/, '') }
}

function normalizeNoProxyList(input) {
	const seen = new Set()
	const entries = []
	for (const part of String(input ?? '').split(/[;,\s]+/)) {
		const entry = part.trim()
		if (entry === '') continue
		const key = entry.toLowerCase()
		if (seen.has(key)) continue
		seen.add(key)
		entries.push(entry)
	}
	return entries.join(',')
}

/**
 * Windows stores `ProxyOverride` as a semicolon list that may use wildcards the harness bypass
 * matcher does not implement (`10.*`, CIDR, `<-loopback>`). Drop those instead of passing a
 * pattern that would silently never match.
 */
function overrideToNoProxy(raw) {
	const entries = []
	for (const part of String(raw ?? '').split(';')) {
		const entry = part.trim()
		if (entry === '') continue
		if (entry.startsWith('<')) continue
		if (entry === '*') return '*'
		if (entry.includes('*') && !/^\*\.[A-Za-z0-9.-]+$/.test(entry)) continue
		if (entry.includes('/')) continue
		entries.push(entry)
	}
	return entries.join(',')
}

/* ------------------------------------------------------------------ */
/* Windows system proxy                                                */
/* ------------------------------------------------------------------ */

function parseRegistryValues(text) {
	const values = new Map()
	for (const line of String(text).split(/\r?\n/)) {
		const match = /^\s+(\S+)\s+(REG_\w+)\s*(.*)$/.exec(line)
		if (match === null) continue
		values.set(match[1], match[3].trim())
	}
	return values
}

async function readSystemProxy() {
	const info = {
		available: false,
		enabled: false,
		server: '',
		override: '',
		autoConfigUrl: '',
		diagnostics: []
	}
	if (process.platform !== 'win32') {
		info.diagnostics.push('读取 Windows 系统代理仅支持 Windows；当前按直连处理。')
		return info
	}
	try {
		const { stdout } = await execFileAsync('reg', ['query', INTERNET_SETTINGS_KEY], {
			windowsHide: true,
			timeout: 5000,
			maxBuffer: 1024 * 1024,
			encoding: 'utf8'
		})
		const values = parseRegistryValues(stdout)
		const enableRaw = values.get('ProxyEnable') ?? ''
		info.available = true
		info.enabled = /^(0x0*1|1)$/i.test(enableRaw.trim())
		info.server = (values.get('ProxyServer') ?? '').trim()
		info.override = (values.get('ProxyOverride') ?? '').trim()
		info.autoConfigUrl = (values.get('AutoConfigURL') ?? '').trim()
		if (info.autoConfigUrl !== '') {
			info.diagnostics.push('Windows 配置了 PAC 自动代理（AutoConfigURL）。本插件不支持 PAC，请改用「指定代理服务器」。')
		}
	} catch (error) {
		info.diagnostics.push(`读取 Windows 系统代理设置失败：${errorText(error)}`)
	}
	return info
}

/** Turn the system proxy registry readout into the harness policy environment. */
function systemProxyEnv(info) {
	const env = {}
	const diagnostics = []
	if (!info.available || !info.enabled) return { env, diagnostics }
	const server = info.server.trim()
	if (server === '') {
		if (info.autoConfigUrl === '') {
			diagnostics.push('系统代理已开启，但 ProxyServer 为空，按直连处理。')
		}
		return { env, diagnostics }
	}
	let httpRaw = ''
	let httpsRaw = ''
	if (server.includes('=')) {
		for (const part of server.split(';')) {
			const eq = part.indexOf('=')
			if (eq < 1) continue
			const key = part.slice(0, eq).trim().toLowerCase()
			const value = part.slice(eq + 1).trim()
			if (value === '') continue
			if (key === 'http') httpRaw = value
			else if (key === 'https') httpsRaw = value
		}
	} else {
		httpRaw = server
		httpsRaw = server
	}
	if (httpRaw === '' && httpsRaw === '') {
		diagnostics.push(`系统代理的 ProxyServer 无法识别（${server}），按直连处理。`)
		return { env, diagnostics }
	}
	if (httpRaw !== '') {
		const normalized = normalizeProxyUrl(httpRaw)
		if (normalized.ok) env.http_proxy = normalized.value
		else diagnostics.push(`系统代理的 HTTP 地址不可用：${normalized.error}`)
	}
	if (httpsRaw !== '') {
		const normalized = normalizeProxyUrl(httpsRaw)
		if (normalized.ok) env.https_proxy = normalized.value
		else diagnostics.push(`系统代理的 HTTPS 地址不可用：${normalized.error}`)
	}
	const noProxy = overrideToNoProxy(info.override)
	if (noProxy !== '') env.no_proxy = noProxy
	return { env, diagnostics }
}

/* ------------------------------------------------------------------ */
/* Policy resolution and installation                                  */
/* ------------------------------------------------------------------ */

function envLookup(env) {
	return {
		get(key) {
			const value = env[key]
			return value === undefined ? undefined : { value }
		}
	}
}

/** What the harness will actually do for one URL under the resolved environment. */
function mergedNoProxy(raw) {
	const entries = String(raw ?? '').split(/[,\s]+/).map(entry => entry.trim()).filter(entry => entry !== '')
	if (entries.includes('*')) return '*'
	const present = new Set(entries.map(entry => entry.toLowerCase()))
	const loopback = ['localhost', '127.0.0.1', '::1', '[::1]']
	for (const entry of loopback) {
		if (!present.has(entry)) entries.push(entry)
	}
	return entries.join(',')
}

async function resolvePlan(config) {
	const diagnostics = []
	const env = {}
	let system = null
	if (config.mode === 'custom') {
		const normalized = normalizeProxyUrl(config.url)
		if (!normalized.ok) diagnostics.push(normalized.error)
		else {
			env.http_proxy = normalized.value
			env.https_proxy = normalized.value
			const noProxy = normalizeNoProxyList(config.noProxy)
			if (noProxy !== '') env.no_proxy = noProxy
		}
	} else if (config.mode === 'system') {
		system = await readSystemProxy()
		diagnostics.push(...system.diagnostics)
		const derived = systemProxyEnv(system)
		Object.assign(env, derived.env)
		diagnostics.push(...derived.diagnostics)
	}
	const signature = JSON.stringify({ mode: config.mode, env, pac: system?.autoConfigUrl ?? '' })
	return { mode: config.mode, env, diagnostics, system, signature }
}

function candidateLibraryPaths() {
	const candidates = []
	const installDir = process.env.DSH_INSTALL_DIR
	if (typeof installDir === 'string' && installDir.trim() !== '') {
		candidates.push(resolve(installDir.trim(), '..', 'dsh-http-proxy', 'lib', 'index.js'))
	}
	const resourcesPath = typeof process.resourcesPath === 'string' ? process.resourcesPath : ''
	if (resourcesPath !== '') {
		candidates.push(join(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-http-proxy', 'lib', 'index.js'))
	}
	candidates.push(join(dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-http-proxy', 'lib', 'index.js'))
	return [...new Set(candidates)]
}

async function loadProxyLibrary() {
	if (proxyLibrary !== null) return proxyLibrary
	const failures = []
	for (const candidate of candidateLibraryPaths()) {
		try {
			const mod = await import(pathToFileURL(candidate).href)
			if (typeof mod.installProxyFromEnvironment === 'function') {
				proxyLibrary = mod
				return mod
			}
			failures.push(`${candidate}: 缺少 installProxyFromEnvironment`)
		} catch (error) {
			failures.push(`${candidate}: ${errorText(error)}`)
		}
	}
	try {
		const mod = await import('@deepseek-ai/dsh-http-proxy')
		if (typeof mod.installProxyFromEnvironment === 'function') {
			proxyLibrary = mod
			return mod
		}
		failures.push('@deepseek-ai/dsh-http-proxy: 缺少 installProxyFromEnvironment')
	} catch (error) {
		failures.push(`@deepseek-ai/dsh-http-proxy: ${errorText(error)}`)
	}
	throw new Error(`无法加载 @deepseek-ai/dsh-http-proxy（${failures.join(' | ')}）`)
}

function effectiveInfo() {
	if (applied === null) {
		return { ready: false, settings: { ...settings }, effective: null }
	}
	const plan = applied.plan
	const hasProxy = Boolean(plan.env.http_proxy || plan.env.https_proxy)
	return {
		ready: true,
		settings: { ...settings },
		effective: {
			mode: settings.mode,
			policy: hasProxy ? 'proxy' : 'direct',
			installed: applied.installed,
			httpProxy: plan.env.http_proxy ?? null,
			httpsProxy: plan.env.https_proxy ?? null,
			noProxy: hasProxy ? mergedNoProxy(plan.env.no_proxy) : '',
			system: plan.system,
			diagnostics: [...plan.diagnostics, ...applied.reports]
		}
	}
}

async function reconcile(reason) {
	const plan = await resolvePlan(settings)
	if (applied !== null && applied.installed && applied.signature === plan.signature) {
		// Same effective policy (system proxy may have been re-read without change). Refresh the
		// diagnostics/system readout but keep the installed dispatcher.
		applied.plan = plan
		return effectiveInfo()
	}
	if (applied !== null) {
		const previous = applied
		applied = null
		if (typeof previous.dispose === 'function') {
			try {
				await previous.dispose()
			} catch (error) {
				plan.diagnostics.push(`释放上一个代理策略失败：${errorText(error)}`)
			}
		}
	}
	const reports = []
	let dispose = null
	try {
		const mod = await loadProxyLibrary()
		dispose = await mod.installProxyFromEnvironment(envLookup(plan.env), (message) => reports.push(String(message)))
	} catch (error) {
		plan.diagnostics.push(`应用代理设置失败：${errorText(error)}`)
	}
	applied = { signature: plan.signature, plan, reports, dispose, installed: dispose !== null }
	return effectiveInfo()
}

async function ensureReady() {
	if (booted !== null) {
		try {
			await booted
		} catch {
			// reconcile never rejects for a policy failure; a rejection here would be a programming error.
		}
	}
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

async function status() {
	await ensureReady()
	return enqueue(async () => reconcile('status'))
}

async function save(config) {
	const mode = config?.mode
	if (!MODES.has(mode)) {
		return { ok: false, code: 'invalid_mode', message: 'mode 必须是 direct、custom 或 system。' }
	}
	const rawUrl = typeof config?.url === 'string' ? config.url.trim() : ''
	const noProxy = normalizeNoProxyList(typeof config?.noProxy === 'string' ? config.noProxy : '')
	let url = rawUrl
	if (mode === 'custom') {
		const normalized = normalizeProxyUrl(rawUrl)
		if (!normalized.ok) return { ok: false, code: 'invalid_url', message: normalized.error }
		url = normalized.value
	}
	const next = { mode, url, noProxy }
	await writeSettings(next)
	settings = next
	await ensureReady()
	const info = await enqueue(async () => reconcile('save'))
	return { ok: true, ...info }
}

async function test(target) {
	await ensureReady()
	let urlText = typeof target === 'string' && target.trim() !== '' ? target.trim() : TEST_DEFAULT_URL
	if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(urlText)) urlText = `https://${urlText}`
	let url
	try {
		url = new URL(urlText)
	} catch {
		return { ok: false, code: 'invalid_url', message: `测试地址无法解析：${urlText}` }
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		return { ok: false, code: 'invalid_url', message: '测试地址只支持 http:// 或 https://。' }
	}
	let route = { proxied: false }
	try {
		const mod = await loadProxyLibrary()
		route = mod.proxyRouteFor(url)
	} catch {
		route = { proxied: false }
	}
	const startedAt = Date.now()
	const controller = new AbortController()
	const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS)
	timer.unref?.()
	try {
		const response = await fetch(url, { method: 'GET', signal: controller.signal, redirect: 'manual' })
		let drained = 0
		if (response.body !== null) {
			const reader = response.body.getReader()
			while (drained < 4096) {
				const chunk = await reader.read()
				if (chunk.done) break
				drained += chunk.value?.byteLength ?? 0
			}
			await reader.cancel().catch(() => {})
		}
		return {
			ok: true,
			url: url.href,
			status: response.status,
			proxied: route.proxied === true,
			proxy: route.proxied === true ? route.proxy : null,
			elapsedMs: Date.now() - startedAt
		}
	} catch (error) {
		return {
			ok: false,
			code: 'request_failed',
			url: url.href,
			proxied: route.proxied === true,
			proxy: route.proxied === true ? route.proxy : null,
			elapsedMs: Date.now() - startedAt,
			message: controller.signal.aborted ? `请求超过 ${TEST_TIMEOUT_MS / 1000} 秒未完成` : errorText(error)
		}
	} finally {
		clearTimeout(timer)
	}
}

function coerceState(payload) {
	if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
		return { ok: false, code: 'invalid_body', message: '请求体必须是一个 JSON 对象。' }
	}
	return { ok: true, value: payload }
}

/* ------------------------------------------------------------------ */
/* HTTP routes                                                         */
/* ------------------------------------------------------------------ */

function sendJson(response, statusCode, payload) {
	response.writeHead(statusCode, {
		'content-type': 'application/json; charset=utf-8',
		'cache-control': 'no-store'
	})
	response.end(JSON.stringify(payload))
}

function isTrustedPost(request) {
	if (request.method !== 'POST') return false
	const raw = request.headers.origin ?? request.headers.referer ?? ''
	if (raw === '') return true
	try {
		const { hostname } = new URL(raw)
		return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1'
	} catch {
		return false
	}
}

function readBody(request) {
	return new Promise((resolveBody) => {
		let size = 0
		const chunks = []
		const fail = (message) => resolveBody({ ok: false, message })
		request.on('data', (chunk) => {
			size += chunk.length
			if (size > BODY_LIMIT_BYTES) {
				fail(`请求体超过 ${BODY_LIMIT_BYTES} 字节`)
				request.destroy()
				return
			}
			chunks.push(chunk)
		})
		request.on('end', () => {
			const text = Buffer.concat(chunks).toString('utf8')
			if (text.trim() === '') {
				resolveBody({ ok: true, value: {} })
				return
			}
			try {
				resolveBody({ ok: true, value: JSON.parse(text) })
			} catch {
				fail('请求体不是合法 JSON')
			}
		})
		request.on('error', () => resolveBody({ ok: false, message: '读取请求体失败' }))
	})
}

function registerRoutes(ctx) {
	ctx.effect(() => ctx.webServer.register({
		kind: 'exact',
		path: `${ROUTE_PREFIX}/status`,
		handler: async (_request, response) => {
			try {
				const info = await status()
				sendJson(response, 200, { ok: true, ...info })
			} catch (error) {
				sendJson(response, 500, { ok: false, error: errorText(error) })
			}
		}
	}), `${name}: status route`)

	ctx.effect(() => ctx.webServer.register({
		kind: 'exact',
		path: `${ROUTE_PREFIX}/config`,
		handler: async (request, response) => {
			if (!isTrustedPost(request)) {
				sendJson(response, 403, { ok: false, error: 'config requires a same-origin POST' })
				return
			}
			const body = await readBody(request)
			if (!body.ok) {
				sendJson(response, 400, { ok: false, error: body.message })
				return
			}
			const coerced = coerceState(body.value)
			if (!coerced.ok) {
				sendJson(response, 400, coerced)
				return
			}
			try {
				const result = await save(coerced.value)
				sendJson(response, result.ok ? 200 : 400, result)
			} catch (error) {
				sendJson(response, 500, { ok: false, error: errorText(error) })
			}
		}
	}), `${name}: config route`)

	ctx.effect(() => ctx.webServer.register({
		kind: 'exact',
		path: `${ROUTE_PREFIX}/test`,
		handler: async (request, response) => {
			if (!isTrustedPost(request)) {
				sendJson(response, 403, { ok: false, error: 'test requires a same-origin POST' })
				return
			}
			const body = await readBody(request)
			if (!body.ok) {
				sendJson(response, 400, { ok: false, error: body.message })
				return
			}
			const coerced = coerceState(body.value)
			if (!coerced.ok) {
				sendJson(response, 400, coerced)
				return
			}
			try {
				const result = await test(coerced.value.url)
				sendJson(response, 200, result)
			} catch (error) {
				sendJson(response, 500, { ok: false, error: errorText(error) })
			}
		}
	}), `${name}: test route`)
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

/** Plugin entry: load settings, install the chosen policy, serve the settings row. */
export function apply(ctx) {
	registerRoutes(ctx)
	booted = (async () => {
		const loaded = await loadSettings()
		settings = loaded.settings
		const info = await enqueue(async () => reconcile('boot'))
		if (loaded.note !== '') {
			info.note = loaded.note
			console.warn(`[${name}] ${loaded.note}`)
		}
		return info
	})()
	booted.catch((error) => {
		console.warn(`[${name}] 初始化失败：${errorText(error)}`)
	})
	pollTimer = setInterval(() => {
		if (settings.mode !== 'system') return
		void enqueue(async () => reconcile('poll')).catch(() => {})
	}, SYSTEM_POLL_MS)
	pollTimer.unref?.()
	ctx.effect(() => () => {
		if (pollTimer !== null) {
			clearInterval(pollTimer)
			pollTimer = null
		}
		void enqueue(async () => {
			if (applied === null) return
			const previous = applied
			applied = null
			if (typeof previous.dispose === 'function') {
				try {
					await previous.dispose()
				} catch {
					// Nothing left to restore on shutdown.
				}
			}
		}).catch(() => {})
	}, `${name}: proxy lifecycle`)
}
