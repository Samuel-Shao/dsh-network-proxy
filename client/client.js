window.__ModuleLoader__.load({
	id: 'dsh-network-proxy',
	factory: (require) => {
		var module = { exports: {} }
		var exports = module.exports
		Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

		const react = require('react')
		const NS = 'dsh-network-proxy'
		const ROUTE = '/dsh-network-proxy'
		// Sent explicitly so a freshly loaded client does not depend on the host module's default.
		const TEST_URL = 'https://www.google.com/generate_204'

		const inject = ['slots', 'locale']

		const DICT = {
			zh: {
				title: '网络代理',
				hint: '选择 DeepSeek Harness 访问网络的方式。保存后立即生效，无需重启。只覆盖通过进程全局 HTTP dispatcher 的请求（模型调用、联网搜索、HTTP MCP 等）；子进程与 worker 线程不受此设置影响。',
				mode: '代理方式',
				modeDirect: '直连',
				modeCustom: '指定代理服务器',
				modeSystem: '跟随 Windows 系统代理',
				url: '代理服务器地址',
				urlPlaceholder: 'http://127.0.0.1:10808',
				noProxy: '不走代理的主机（可选，逗号或分号分隔）',
				noProxyPlaceholder: 'localhost,127.0.0.1,.internal.example.com',
				save: '保存并应用',
				saving: '保存中…',
				saved: '已保存并生效',
				test: '测试连接',
				testing: '测试中…',
				testOk: '连接成功',
				testFail: '连接失败',
				testDirectHint: '当前策略为直连：若网络屏蔽该测试地址，失败是预期结果；要验证代理，请先保存为代理模式再测。',
				current: '当前生效',
				policy: '策略',
				policyProxy: '通过代理',
				policyDirect: '直连',
				systemState: '系统代理',
				enabled: '已开启',
				disabled: '未开启',
				unavailable: '不可用',
				server: '服务器',
				override: '系统绕过列表',
				none: '无',
				diagnostics: '提示',
				loading: '读取中…',
				failed: '操作失败',
				direct: '直连',
				viaProxy: '经代理',
				elapsedSuffix: ' ms'
			},
			en: {
				title: 'Network proxy',
				hint: 'Choose how DeepSeek Harness reaches the network. Changes take effect immediately, no restart needed. Covers requests that go through the process-wide HTTP dispatcher (model calls, web search, HTTP MCP, ...); subprocesses and worker threads are not affected by this setting.',
				mode: 'Mode',
				modeDirect: 'Direct',
				modeCustom: 'Manual proxy server',
				modeSystem: 'Follow the Windows system proxy',
				url: 'Proxy server URL',
				urlPlaceholder: 'http://127.0.0.1:10808',
				noProxy: 'Bypass hosts (optional, comma or semicolon separated)',
				noProxyPlaceholder: 'localhost,127.0.0.1,.internal.example.com',
				save: 'Save and apply',
				saving: 'Saving…',
				saved: 'Saved and applied',
				test: 'Test connection',
				testing: 'Testing…',
				testOk: 'Connected',
				testFail: 'Connection failed',
				testDirectHint: 'Policy is direct: failing to reach this test URL from a restricted network is expected; save a proxy mode first to verify the proxy.',
				current: 'Currently effective',
				policy: 'Policy',
				policyProxy: 'Proxied',
				policyDirect: 'Direct',
				systemState: 'System proxy',
				enabled: 'Enabled',
				disabled: 'Disabled',
				unavailable: 'Unavailable',
				server: 'Server',
				override: 'System bypass list',
				none: 'None',
				diagnostics: 'Notes',
				loading: 'Loading…',
				failed: 'Failed',
				direct: 'direct',
				viaProxy: 'via proxy',
				elapsedSuffix: ' ms'
			}
		}

		const CSS = [
			'.dnp-row{display:flex;flex-direction:column;gap:10px;padding:2px 0;max-width:640px}',
			'.dnp-head{display:flex;align-items:center;gap:10px}',
			'.dnp-title{font-size:14px;font-weight:500}',
			'.dnp-badge{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#8a8f98)}',
			'.dnp-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9aa0a6)}',
			'.dnp-field{display:flex;flex-direction:column;gap:4px}',
			'.dnp-label{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#8a8f98)}',
			'.dnp-input,.dnp-select{font:inherit;font-size:13px;line-height:20px;padding:6px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-default,#d0d5dd);background:transparent;color:inherit;box-sizing:border-box;width:100%}',
			'.dnp-input:focus,.dnp-select:focus{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:-1px}',
			'.dnp-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
			'.dnp-btn{font:inherit;font-size:13px;line-height:20px;padding:6px 12px;border-radius:6px;border:1px solid var(--dsw-alias-border-default,#d0d5dd);background:transparent;color:inherit;cursor:pointer}',
			'.dnp-btn-primary{border-color:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-brand-primary,#4d6bfe)}',
			'.dnp-btn:disabled{opacity:.6;cursor:progress}',
			'.dnp-state{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#8a8f98)}',
			'.dnp-error{font-size:12px;line-height:18px;color:var(--dsw-alias-state-error-primary,#d92d20)}',
			'.dnp-ok{font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary,#12b76a)}',
			'.dnp-card{border:1px solid var(--dsw-alias-border-subtle,#e4e7ec);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px}',
			'.dnp-meta{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#8a8f98)}',
			'.dnp-meta-key{color:var(--dsw-alias-label-tertiary,#9aa0a6)}',
			'.dnp-meta-val{word-break:break-all;color:var(--dsw-alias-label-primary,inherit)}',
			'.dnp-diag{margin:0;padding-left:18px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warning-primary,#f79009)}'
		].join('\n')

		let stylesInstalled = false
		function installStyles() {
			if (stylesInstalled) return
			stylesInstalled = true
			const style = document.createElement('style')
			style.dataset.plugin = NS
			style.textContent = CSS
			document.head.append(style)
		}

		async function call(path, body) {
			const isPost = body !== undefined
			const response = await fetch(ROUTE + path, {
				method: isPost ? 'POST' : 'GET',
				cache: 'no-store',
				headers: isPost ? { 'content-type': 'application/json' } : undefined,
				body: isPost ? JSON.stringify(body) : undefined
			})
			let payload
			try {
				payload = await response.json()
			} catch {
				throw new Error(`HTTP ${response.status}`)
			}
			if (!response.ok || payload?.ok === false) {
				const error = new Error(payload?.message ?? payload?.error ?? `HTTP ${response.status}`)
				error.payload = payload
				throw error
			}
			return payload
		}

		function line(key, value) {
			return react.createElement('div', { className: 'dnp-meta-item', style: { display: 'contents' } },
				react.createElement('span', { className: 'dnp-meta-key' }, key),
				react.createElement('span', { className: 'dnp-meta-val' }, value))
		}

		function effectiveLines(effective, t) {
			if (effective === null || effective === undefined) return []
			const rows = []
			rows.push(line(t('policy'), effective.policy === 'proxy' ? t('policyProxy') : t('policyDirect')))
			if (effective.httpProxy) rows.push(line('HTTP', effective.httpProxy))
			if (effective.httpsProxy) rows.push(line('HTTPS', effective.httpsProxy))
			if (effective.noProxy) rows.push(line('NO_PROXY', effective.noProxy))
			const system = effective.system
			if (system !== null && system !== undefined) {
				const state = !system.available
					? t('unavailable')
					: system.enabled ? t('enabled') : t('disabled')
				rows.push(line(t('systemState'), state))
				rows.push(line(t('server'), system.server || t('none')))
				if (system.override) rows.push(line(t('override'), system.override))
				if (system.autoConfigUrl) rows.push(line('PAC', system.autoConfigUrl))
			}
			return rows
		}

		function ProxyRow(props) {
			const t = props?.t ?? ((key) => DICT.zh[key] ?? key)
			const [mode, setMode] = react.useState('system')
			const [url, setUrl] = react.useState('')
			const [noProxy, setNoProxy] = react.useState('')
			const [phase, setPhase] = react.useState('loading')
			const [busyAction, setBusyAction] = react.useState(null)
			const [error, setError] = react.useState('')
			const [message, setMessage] = react.useState('')
			const [effective, setEffective] = react.useState(null)
			const [testResult, setTestResult] = react.useState(null)

			const applyStatus = react.useCallback((payload) => {
				const next = payload?.settings ?? {}
				if (next.mode) setMode(next.mode)
				setUrl(typeof next.url === 'string' ? next.url : '')
				setNoProxy(typeof next.noProxy === 'string' ? next.noProxy : '')
				setEffective(payload?.effective ?? null)
			}, [])

			const load = react.useCallback(async () => {
				setPhase('loading')
				setError('')
				try {
					const payload = await call('/status')
					applyStatus(payload)
					setPhase('idle')
				} catch (failure) {
					setError(String(failure?.message ?? failure))
					setPhase('error')
				}
			}, [applyStatus])

			react.useEffect(() => {
				void load()
			}, [load])

			const save = react.useCallback(async () => {
				setBusyAction('save')
				setError('')
				setMessage('')
				setTestResult(null)
				try {
					const payload = await call('/config', { mode, url, noProxy })
					applyStatus(payload)
					setMessage(t('saved'))
				} catch (failure) {
					setError(String(failure?.message ?? failure))
				} finally {
					setBusyAction(null)
				}
			}, [mode, url, noProxy, applyStatus, t])

			const runTest = react.useCallback(async () => {
				setBusyAction('test')
				setError('')
				setMessage('')
				setTestResult(null)
				try {
					const payload = await call('/test', { url: TEST_URL })
					const route = payload.proxied
						? `${t('viaProxy')} ${payload.proxy}`
						: t('direct')
					let target = payload.url
					try { target = new URL(payload.url).host } catch { /* keep the raw value */ }
					setTestResult({
						ok: true,
						text: `${t('testOk')} · ${target} · HTTP ${payload.status} · ${route} · ${payload.elapsedMs}${t('elapsedSuffix')}`
					})
				} catch (failure) {
					const payload = failure?.payload
					const route = payload && typeof payload.proxied === 'boolean'
						? ` · ${payload.proxied ? `${t('viaProxy')} ${payload.proxy}` : t('direct')}`
						: ''
					const hint = payload && payload.proxied === false ? `；${t('testDirectHint')}` : ''
					setTestResult({
						ok: false,
						text: `${t('testFail')}${route} · ${String(failure?.message ?? failure)}${hint}`
					})
				} finally {
					setBusyAction(null)
				}
			}, [t])

			const busy = busyAction !== null
			const disabled = phase === 'loading' || busy

			const selectNode = react.createElement('select', {
				className: 'dnp-select',
				value: mode,
				disabled,
				'aria-label': t('mode'),
				onChange: (event) => setMode(event.target.value)
			},
				react.createElement('option', { value: 'direct' }, t('modeDirect')),
				react.createElement('option', { value: 'custom' }, t('modeCustom')),
				react.createElement('option', { value: 'system' }, t('modeSystem')))

			const customFields = mode === 'custom'
				? react.createElement(react.Fragment, null,
					react.createElement('div', { className: 'dnp-field' },
						react.createElement('label', { className: 'dnp-label' }, t('url')),
						react.createElement('input', {
							className: 'dnp-input',
							type: 'text',
							spellCheck: false,
							autoComplete: 'off',
							value: url,
							placeholder: t('urlPlaceholder'),
							disabled,
							onChange: (event) => setUrl(event.target.value)
						})),
					react.createElement('div', { className: 'dnp-field' },
						react.createElement('label', { className: 'dnp-label' }, t('noProxy')),
						react.createElement('input', {
							className: 'dnp-input',
							type: 'text',
							spellCheck: false,
							autoComplete: 'off',
							value: noProxy,
							placeholder: t('noProxyPlaceholder'),
							disabled,
							onChange: (event) => setNoProxy(event.target.value)
						})))
				: null

			const diagnostics = Array.isArray(effective?.diagnostics) && effective.diagnostics.length > 0
				? react.createElement('ul', { className: 'dnp-diag' },
					effective.diagnostics.map((diag, index) => react.createElement('li', { key: index }, String(diag))))
				: null

			const card = effective === null
				? null
				: react.createElement('div', { className: 'dnp-card' },
					react.createElement('div', { className: 'dnp-label' }, t('current')),
					react.createElement('div', { className: 'dnp-meta' }, effectiveLines(effective, t)),
					diagnostics)

			const statusLine = phase === 'loading'
				? react.createElement('span', { className: 'dnp-state' }, t('loading'))
				: null

			const messageNode = message === ''
				? null
				: react.createElement('span', { className: 'dnp-ok' }, message)

			const testNode = testResult === null
				? null
				: react.createElement('span', { className: testResult.ok ? 'dnp-ok' : 'dnp-error' }, testResult.text)

			const errorNode = error === ''
				? null
				: react.createElement('div', { className: 'dnp-error' }, `${t('failed')}：${error}`)

			return react.createElement('div', { className: 'dnp-row' },
				react.createElement('div', { className: 'dnp-head' },
					react.createElement('span', { className: 'dnp-title' }, t('title')),
					statusLine),
				react.createElement('div', { className: 'dnp-hint' }, t('hint')),
				react.createElement('div', { className: 'dnp-field' },
					react.createElement('label', { className: 'dnp-label' }, t('mode')),
					selectNode),
				customFields,
				react.createElement('div', { className: 'dnp-actions' },
					react.createElement('button', {
						type: 'button',
						className: 'dnp-btn dnp-btn-primary',
						disabled,
						onClick: () => void save()
					}, busyAction === 'save' ? t('saving') : t('save')),
					react.createElement('button', {
						type: 'button',
						className: 'dnp-btn',
						disabled,
						onClick: () => void runTest()
					}, busyAction === 'test' ? t('testing') : t('test')),
					messageNode,
					testNode),
				card,
				errorNode)
		}

		function apply(ctx) {
			installStyles()
			ctx.effect(() => ctx.locale.register(NS, DICT), `${NS}: dictionaries`)
			ctx.slots.inject('settings.general.item', () => ctx.slots.register({
				name: 'settings.general.item',
				id: `${NS}/proxy`,
				order: 91,
				locale: NS,
				inject: () => ({ t: ctx.locale.bind(NS) })
			}, ProxyRow))
		}

		module.exports = { apply, inject, name: NS }
		return module.exports
	}
})
