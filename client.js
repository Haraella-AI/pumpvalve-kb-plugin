/**
 * Pump knowledge-base MCP — DSH Client half.
 *
 * Adds the connection settings to the plugin's own page
 * (plugins.bundle.settings) in front of the component rows. The live
 * connection status section above it is rendered by the official
 * connector-account UI from Host data registered via ctx.connectorAccounts;
 * this module renders the endpoint/draft form, the access-token credential
 * controls, reading the Host-owned Config form through ctx.configForms.
 */
window.__ModuleLoader__.load({
  id: '@local/pump-kb-mcp-connection',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'pumpKbConfig'
    const PACKAGE_NAME = '@local/pump-kb-mcp-connection'
    const FORM_ID = 'pump-kb-mcp'
    const DEFAULT_REF = 'PUMP_KB_TOKEN'

    // Keep the controls local to this plugin so no private Host Client module is
    // part of the public plugin boundary. Markup and theme tokens mirror the
    // built-in settings controls.
    function Tag({ tone = 'neutral', children }) {
      return h('span', { className: 'pumpkb-tag', 'data-tone': tone }, children)
    }

    // Same outline information glyph as the built-in settings fields
    // (IconInfoOutlineRegular, 16px artwork rendered at 12px).
    function InfoIcon({ size = 12 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        strokeWidth: 1,
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('circle', { cx: 8, cy: 8, r: 6.5, stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' }),
      h('path', { d: 'M8 7V11M8 4.5V5.5', stroke: 'currentColor', vectorEffect: 'non-scaling-stroke' }))
    }

    function SettingsValueField(props) {
      const [helpOpen, setHelpOpen] = React.useState(false)
      const helpId = `${props.id}-help`
      const messageId = `${props.id}-message`
      const hasMessage = props.invalid || Boolean(props.hint)
      const description = [
        hasMessage ? messageId : '',
        helpOpen ? helpId : '',
      ].filter(Boolean).join(' ')
      return h('div', { className: 'pumpkb-field' },
        h('div', { className: 'pumpkb-field-head' },
          h('div', { className: 'pumpkb-label-group' },
            h('label', { className: 'pumpkb-field-label', htmlFor: props.id }, props.label),
            props.help
              ? h('button', {
                type: 'button',
                className: 'pumpkb-help-button',
                'aria-label': props.help.label,
                'aria-expanded': helpOpen,
                'aria-controls': helpId,
                onClick: () => setHelpOpen(open => !open),
              }, h(InfoIcon, { size: 12 }))
              : null),
          props.overridden
            ? h('span', { className: 'pumpkb-badges' },
              h(Tag, null, props.overriddenLabel),
              h('button', {
                type: 'button',
                className: 'pumpkb-reset',
                disabled: props.disabled,
                onClick: props.onReset,
              }, props.resetLabel))
            : null),
        h('input', {
          id: props.id,
          className: 'pumpkb-input',
          type: 'text',
          ...(props.numeric === true ? { inputMode: 'numeric' } : {}),
          ...(props.invalid ? { 'aria-invalid': true } : {}),
          'aria-describedby': description || undefined,
          value: props.text,
          placeholder: props.placeholder || '',
          spellCheck: false,
          disabled: props.disabled,
          onChange: event => props.onEdit(event.target.value),
        }),
        hasMessage
          ? h('p', {
            id: messageId,
            className: props.invalid ? 'pumpkb-invalid' : 'pumpkb-hint',
          }, props.invalid ? props.invalidLabel : props.hint)
          : null,
        props.help && helpOpen
          ? h('div', {
            id: helpId,
            className: 'pumpkb-help',
            role: 'region',
            'aria-label': props.help.label,
          }, props.help.content)
          : null)
    }

    function SettingsForm(props) {
      const discard = React.useRef(props.onDiscard)
      discard.current = props.onDiscard
      React.useEffect(() => () => { discard.current() }, [])
      if (!props.state.available) {
        return h('p', { className: 'pumpkb-form-status', role: 'status' }, props.labels.unavailable)
      }
      const blocked = !props.state.dirty || props.state.invalid || props.state.saving
      return h('div', { className: 'pumpkb-form' },
        !props.state.writable
          ? h('p', { className: 'pumpkb-form-status', role: 'status' }, props.labels.readOnly)
          : null,
        props.children,
        h('div', { className: 'pumpkb-form-footer' },
          props.state.failed
            ? h('p', { className: 'pumpkb-form-status', role: 'status', 'data-kind': 'alert' }, props.labels.saveFailed)
            : null,
          h('button', {
            type: 'button',
            className: 'pumpkb-save',
            disabled: blocked,
            onClick: props.onSave,
          }, props.state.saving ? props.labels.saving : props.labels.save)))
    }

    // Connection fields mirror the Host Config schema. The Host owns the real
    // defaults and validation; these copies are display fallbacks for the rare
    // case where the inherited base snapshot omits a field.
    const CONNECTION_DEFAULTS = {
      url: '',
      startupTimeoutMs: 60000,
      toolCallTimeoutMs: 180000,
    }
    const CONNECTION_FIELDS = [
      { key: 'url', type: 'url', wide: true, allowEmpty: true },
      { key: 'startupTimeoutMs', type: 'number', min: 1000, max: 600000 },
      { key: 'toolCallTimeoutMs', type: 'number', min: 1000, max: 3600000 },
    ]
    const CONN_COPY = {
      url: {
        zh: ['服务地址', '形如 https://203.0.113.10/mcp，末尾带 /mcp（示例地址，填你自己的服务器）。清空并保存即注销连接。'],
        en: ['Endpoint', 'For example https://203.0.113.10/mcp — replace it with your own server. Clear and save to withdraw the connection.'],
      },
      startupTimeoutMs: {
        zh: ['连接超时（毫秒）', '连接与首次工具发现的预算，1000–600000。'],
        en: ['Startup timeout (ms)', 'Connection and initial tool discovery budget, 1000–600000.'],
      },
      toolCallTimeoutMs: {
        zh: ['工具调用超时（毫秒）', '单次工具调用的超时，1000–3600000；检索要等知识库加载，get_figure 还会回传整张插图。'],
        en: ['Tool-call timeout (ms)', 'Per-tool-call timeout, 1000–3600000; retrieval waits for the index and get_figure returns a whole plate.'],
      },
    }

    const zh = {
      title: '泵阀知识库连接',
      summary: '配置 MCP 服务地址、访问令牌与超时',
      connectionTitle: '连接设置',
      token: '访问令牌',
      tokenHint: '服务器的访问令牌。保存后写进 DSH 凭据库（$DSH_HOME/.credentials.yaml），不进配置文件；浏览器只能读回掩码与来源。',
      credentialName: '写入的凭据名：',
      tokenRefRepaired: '旧配置里的凭据名不是合法标识符，连接已回退到默认凭据名；保存会把配置规范化。',
      tokenPlaceholder: '粘贴令牌；留空表示不修改',
      tokenSave: '保存令牌',
      tokenClear: '清除令牌',
      tokenSaved: '令牌已保存，连接正在重建',
      tokenCleared: '令牌已清除',
      tokenEmpty: '先粘贴令牌',
      tokenConfigured: '已设置',
      tokenMissing: '未设置',
      tokenSource: '来源',
      tokenMasked: '预览',
      credentialUnavailable: '这个宿主没有提供凭据服务，无法保存令牌',
      save: '保存',
      saving: '正在保存设置…',
      saved: '已保存；连接设置的改动会重新加载 MCP 连接。',
      rejected: '宿主未接受本次修改；草稿已保留，请检查后重试。',
      unavailable: '宿主没有提供此插件行的配置表单，请检查插件管理器中的加载错误，或重启 DSH 后重试。',
      notWritable: '当前 profile 只读，无法保存。',
      dirty: '有未保存的修改',
      loading: '正在加载配置…',
      invalidNumber: '请输入有效范围内的整数',
      invalidField: '此项不能为空',
      invalidUrl: '请输入 http:// 或 https:// 开头的地址',
      overridden: '已覆盖',
      resetField: '恢复默认',
      fieldHelp: '字段说明',
    }
    const en = {
      title: 'Pump knowledge base connection',
      summary: 'Endpoint, access token and timeouts for the pump knowledge base',
      connectionTitle: 'Connection settings',
      token: 'Access token',
      tokenHint: 'The server access token. Saved into DSH credentials ($DSH_HOME/.credentials.yaml), never into configuration; the browser can only read back the mask and source.',
      credentialName: 'Credential name: ',
      tokenRefRepaired: 'The credential name in the old configuration is not a valid identifier, so the connection fell back to the default name. Saving will normalize the configuration.',
      tokenPlaceholder: 'Paste the token; leave empty to keep the current one',
      tokenSave: 'Save token',
      tokenClear: 'Clear token',
      tokenSaved: 'Token saved; reconnecting',
      tokenCleared: 'Token cleared',
      tokenEmpty: 'Paste a token first',
      tokenConfigured: 'Set',
      tokenMissing: 'Not set',
      tokenSource: 'source',
      tokenMasked: 'preview',
      credentialUnavailable: 'This Host has no credential service; the token cannot be saved',
      save: 'Save',
      saving: 'Saving settings…',
      saved: 'Saved; connection changes reload the MCP connection.',
      rejected: 'The Host did not accept this change. Your draft is still here; review it and try again.',
      unavailable: 'The Host did not provide the configuration form for this plugin row. Check Plugin Manager diagnostics, or restart DSH and retry.',
      notWritable: 'The current profile is read-only.',
      dirty: 'Unsaved changes',
      loading: 'Loading configuration…',
      invalidNumber: 'Enter a valid integer within range',
      invalidField: 'This field is required',
      invalidUrl: 'Enter an http:// or https:// endpoint',
      overridden: 'Overridden',
      resetField: 'Reset to default',
      fieldHelp: 'field help',
    }
    for (const [fieldName, copy] of Object.entries(CONN_COPY)) {
      zh[`conn.${fieldName}.label`] = copy.zh[0]
      zh[`conn.${fieldName}.hint`] = copy.zh[1]
      en[`conn.${fieldName}.label`] = copy.en[0]
      en[`conn.${fieldName}.hint`] = copy.en[1]
    }

    const css = `
.pumpkb-page { display: flex; flex-direction: column; min-width: 0; color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.5; }
.pumpkb-note { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.pumpkb-note:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; border-radius: var(--dsw-radius-sm); }
.pumpkb-note[data-kind="alert"] { color: var(--dsw-alias-label-error); }
.pumpkb-section { min-width: 0; padding: 16px 0; }
.pumpkb-section-title { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.pumpkb-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 16px; }
.pumpkb-field { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; min-width: 0; }
.pumpkb-field-wrap { min-width: 0; }
.pumpkb-field-wide { grid-column: 1 / -1; }
.pumpkb-field-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pumpkb-label-group { display: flex; align-items: center; gap: 4px; flex: 1; min-width: 0; }
.pumpkb-field-label { flex: 0 1 auto; min-width: 0; font-size: 13px; font-weight: 500; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.pumpkb-badges { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.pumpkb-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
.pumpkb-reset { border: none; background: none; padding: 0; font: inherit; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.pumpkb-reset:disabled { cursor: default; }
.pumpkb-tag { display: inline-flex; align-items: center; border-radius: 999px; corner-shape: round; padding: 1px 8px; font-size: 11px; line-height: 17px; font-weight: 500; white-space: nowrap; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); }
.pumpkb-tag[data-tone='quiet'] { background: none; color: var(--dsw-alias-label-tertiary); }
.pumpkb-help-button { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: none; color: var(--dsw-alias-label-tertiary); cursor: pointer; }
.pumpkb-help-button[aria-expanded='true'] { background: var(--dsw-alias-bg-layer-4); color: var(--dsw-alias-label-secondary); }
.pumpkb-reset:hover:not(:disabled), .pumpkb-help-button:hover { color: var(--dsw-alias-label-primary); }
.pumpkb-help-button:hover { background: var(--dsw-alias-bg-layer-4); color: var(--dsw-alias-label-secondary); }
.pumpkb-help-button:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.pumpkb-help { margin: 0; padding: 10px 0 0; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.pumpkb-help > p { margin: 0; }
.pumpkb-help > p:not(:first-child) { margin-top: 8px; }
.pumpkb-input { box-sizing: border-box; width: 100%; height: 34px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.pumpkb-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.pumpkb-input:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
.pumpkb-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.pumpkb-hint { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.pumpkb-invalid { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }
.pumpkb-form { display: flex; flex-direction: column; min-width: 0; }
.pumpkb-form-status { flex: 1; min-width: 0; margin: 0 0 12px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }
.pumpkb-form-status[data-kind='alert'] { color: var(--dsw-alias-label-error); }
.pumpkb-form-footer { display: flex; align-items: center; gap: 8px; padding-top: 16px; }
.pumpkb-form-footer .pumpkb-form-status { margin: 0; }
.pumpkb-save { appearance: none; flex: none; border: 1px solid transparent; border-radius: var(--dsw-radius-md); padding: 5px 14px; font: inherit; font-size: 13px; line-height: 1.5; cursor: pointer; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-3); }
.pumpkb-save:disabled { opacity: 0.4; cursor: default; }
.pumpkb-save:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 1px; }
.pumpkb-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 0; border-radius: var(--dsw-radius-md); cursor: pointer; font: inherit; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); background: transparent; padding: 0 14px; }
.pumpkb-button:disabled { cursor: not-allowed; opacity: 0.4; }
.pumpkb-button-md { height: 36px; }
.pumpkb-button-sm { height: 28px; padding: 0 10px; border-radius: var(--dsw-radius-sm); font-size: 12px; line-height: 18px; }
.pumpkb-button-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.pumpkb-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.pumpkb-button-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.pumpkb-button-outline { border: 0.5px solid transparent; background: transparent; box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3)); }
.pumpkb-button-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.pumpkb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pumpkb-token { display: flex; flex-direction: column; gap: 6px; padding: 12px 0; min-width: 0; grid-column: 1 / -1; }
`

    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key)
    }

    function fieldDisplay(field, value) {
      return value === undefined || value === null ? '' : String(value)
    }

    function parseField(field, raw) {
      if (field.type === 'number') {
        const textValue = String(raw).trim()
        if (!/^\d+$/.test(textValue)) return { ok: false }
        const number = Number(textValue)
        if (!Number.isSafeInteger(number) || number < field.min || number > field.max) return { ok: false }
        return { ok: true, value: number }
      }
      const textValue = String(raw).trim()
      if (textValue.length === 0) {
        return field.allowEmpty ? { ok: true, value: '' } : { ok: false }
      }
      if (field.type === 'url' && !/^https?:\/\/\S+$/.test(textValue)) return { ok: false }
      return { ok: true, value: textValue }
    }

    // Connection fields are scalar settings: a value equal to the inherited
    // default clears the user-layer override instead of pinning it.
    function buildConnectionOps(view, defaults, user) {
      const ops = []
      const invalid = []
      for (const field of CONNECTION_FIELDS) {
        const desired = view[field.key]
        if (desired === defaults[field.key]) {
          if (hasOwn(user, field.key)) ops.push({ op: 'unset', path: [field.key] })
          continue
        }
        const parsed = parseField(field, desired)
        if (!parsed.ok) {
          invalid.push(field.key)
          continue
        }
        ops.push({ op: 'set', path: [field.key], value: parsed.value })
      }
      return { ops, invalid }
    }

    /**
     * Normalize the credential name, matching the Host half's refOf().
     * @param {unknown} value Configured tokenRef value.
     * @returns {string} Usable credential name.
     */
    function refOf(value) {
      const ref = value === undefined || value === null ? '' : String(value).trim()
      if (!ref) return DEFAULT_REF
      return ref.length < 32 && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(ref) ? ref : DEFAULT_REF
    }

    function ConfigPage(props) {
      const t = props.t || ((key) => key)
      const api = props.api
      const form = props.form || null
      const state = form && form.state ? form.state : null
      const mutate = form && typeof form.mutate === 'function' ? form.mutate : null
      const live = state && state.value && typeof state.value === 'object' ? state.value : {}
      const base = state && state.base && typeof state.base === 'object' ? state.base : {}
      const user = state && state.user && typeof state.user === 'object' ? state.user : {}
      const liveConnection = {}
      const baseConnection = {}
      for (const field of CONNECTION_FIELDS) {
        liveConnection[field.key] = fieldDisplay(
          field,
          live[field.key] !== undefined ? live[field.key] : CONNECTION_DEFAULTS[field.key],
        )
        baseConnection[field.key] = fieldDisplay(
          field,
          base[field.key] !== undefined ? base[field.key] : CONNECTION_DEFAULTS[field.key],
        )
      }
      const refName = refOf(live.tokenRef)
      const rawTokenRef = live.tokenRef === undefined || live.tokenRef === null ? '' : String(live.tokenRef).trim()
      // Older releases let users paste the token into tokenRef. Host and Client
      // both fall back to the default name for that value; saving the settings
      // page also rewrites the stale value so plaintext does not stay in YAML.
      const tokenRefRepair = rawTokenRef.length > 0 && refName !== rawTokenRef

      const [connDraft, setConnDraft] = React.useState(null)
      const [token, setToken] = React.useState('')
      const [cred, setCred] = React.useState({ status: 'loading' })
      const [notice, setNotice] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const noticeRef = React.useRef(null)

      React.useEffect(() => {
        if (notice && noticeRef.current) noticeRef.current.focus()
      }, [notice])

      // Read credential status: only "configured / mask / source" comes back;
      // the plaintext token never returns to the browser.
      React.useEffect(() => {
        if (!api || typeof api.describe !== 'function') {
          setCred({ status: 'unavailable' })
          return undefined
        }
        let alive = true
        api.describe([refName]).then((res) => {
          if (!alive) return
          if (res && res.ok) setCred({ status: 'ready', info: (res.value || {})[refName] })
          else setCred({ status: 'error', message: (res && res.error && res.error.message) || 'describe failed' })
        }, (err) => {
          if (alive) setCred({ status: 'error', message: String((err && err.message) || err) })
        })
        return () => { alive = false }
      }, [refName, api])

      if (props.view === 'summary') {
        return h('span', null, t('summary'))
      }
      if (!form || !state || !mutate || state.status === 'unavailable' || state.available === false) {
        return h('div', { className: 'pumpkb-page' },
          h('style', null, css),
          h('p', { className: 'pumpkb-note' }, t('unavailable')),
        )
      }
      if (state.status === 'loading') {
        return h('div', { className: 'pumpkb-page' },
          h('style', null, css),
          h('p', { className: 'pumpkb-note' }, t('loading')),
        )
      }

      const writable = state.writable !== false
      const connView = connDraft === null
        ? liveConnection
        : Object.fromEntries(CONNECTION_FIELDS.map(field => [
          field.key,
          hasOwn(connDraft, field.key) ? connDraft[field.key] : liveConnection[field.key],
        ]))
      const connectionPlan = buildConnectionOps(connView, baseConnection, user)
      const pendingConnection = connDraft === null
        ? { ops: [], invalid: [] }
        : connectionPlan
      const isDirty = pendingConnection.ops.length > 0
        || pendingConnection.invalid.length > 0
        || tokenRefRepair
      const editConnection = (name, value) => {
        if (!writable || busy) return
        setNotice(null)
        setConnDraft(current => ({ ...(current || {}), [name]: value }))
      }

      const performSave = async () => {
        if (!mutate) {
          setNotice({ kind: 'alert', text: t('unavailable') })
          return
        }
        if (connectionPlan.invalid.length > 0) return
        const connectionOps = connDraft === null ? [] : connectionPlan.ops
        const tokenRefOps = tokenRefRepair ? [{ op: 'set', path: ['tokenRef'], value: refName }] : []
        const ops = [...connectionOps, ...tokenRefOps]
        if (ops.length === 0) return
        setBusy(true)
        setNotice(null)
        try {
          const accepted = await mutate(ops, state.revision)
          if (accepted === true) {
            setConnDraft(null)
            setNotice({ kind: 'status', text: t('saved') })
          } else {
            setNotice({ kind: 'alert', text: t('rejected') })
          }
        } catch (err) {
          setNotice({ kind: 'alert', text: String((err && err.message) || err) })
        } finally {
          setBusy(false)
        }
      }

      const submit = () => {
        if (!writable || busy || !isDirty) return
        if (connectionPlan.invalid.length > 0) return
        void performSave()
      }

      const reloadCred = async () => {
        if (!api || typeof api.describe !== 'function') return
        const res = await api.describe([refName])
        if (res && res.ok) setCred({ status: 'ready', info: (res.value || {})[refName] })
      }

      const saveToken = async () => {
        const value = token.trim()
        if (!value) { setNotice({ kind: 'alert', text: t('tokenEmpty') }); return }
        if (!api || typeof api.set !== 'function') {
          setNotice({ kind: 'alert', text: t('credentialUnavailable') })
          return
        }
        setBusy(true)
        setNotice(null)
        try {
          const res = await api.set(refName, value)
          if (!res || !res.ok) {
            setNotice({ kind: 'alert', text: (res && res.error && res.error.message) || t('credentialUnavailable') })
            return
          }
          setToken('')
          setNotice({ kind: 'status', text: t('tokenSaved') })
          await reloadCred()
        } catch (err) {
          setNotice({ kind: 'alert', text: String((err && err.message) || err) })
        } finally {
          setBusy(false)
        }
      }

      const clearToken = async () => {
        if (!api || typeof api.unset !== 'function') {
          setNotice({ kind: 'alert', text: t('credentialUnavailable') })
          return
        }
        setBusy(true)
        setNotice(null)
        try {
          const res = await api.unset(refName)
          if (res && !res.ok) {
            setNotice({ kind: 'alert', text: (res.error && res.error.message) || t('credentialUnavailable') })
            return
          }
          setNotice({ kind: 'status', text: t('tokenCleared') })
          await reloadCred()
        } catch (err) {
          setNotice({ kind: 'alert', text: String((err && err.message) || err) })
        } finally {
          setBusy(false)
        }
      }

      const info = cred.status === 'ready' ? cred.info : undefined
      const hasToken = Boolean(info && info.configured)
      const credTag = cred.status === 'loading' ? '…'
        : cred.status === 'ready' ? (hasToken ? t('tokenConfigured') : t('tokenMissing'))
        : '—'
      const credTagState = cred.status === 'ready' ? (hasToken ? 'configured' : 'missing') : 'unknown'
      const credLine = cred.status === 'loading' ? '…'
        : cred.status === 'unavailable' ? t('credentialUnavailable')
        : cred.status === 'error' ? cred.message
        : hasToken
          ? [
            info.masked ? t('tokenMasked') + ': ' + info.masked : '',
            info.source ? t('tokenSource') + ': ' + info.source : '',
          ].filter(Boolean).join(' · ')
          : ''

      const renderConnectionField = (field) => {
        const id = `pump-kb-connection-${field.key}`
        const label = t(`conn.${field.key}.label`)
        const hint = t(`conn.${field.key}.hint`)
        const overridden = connDraft !== null && hasOwn(connDraft, field.key)
          ? connView[field.key] !== baseConnection[field.key]
          : hasOwn(user, field.key)
        const invalid = connectionPlan.invalid.some(item => item === field.key)
        const disabled = !writable || busy
        return h('div', {
          key: field.key, 'data-pumpkb-field': field.key,
          className: field.wide ? 'pumpkb-field-wrap pumpkb-field-wide' : 'pumpkb-field-wrap',
        },
          h(SettingsValueField, {
            id,
            label,
            help: {
              label: `${label} ${t('fieldHelp')}`,
              content: h('p', null, hint),
            },
            text: connView[field.key],
            overridden,
            invalid,
            overriddenLabel: t('overridden'),
            resetLabel: t('resetField'),
            invalidLabel: field.type === 'number'
              ? t('invalidNumber')
              : field.type === 'url' ? t('invalidUrl') : t('invalidField'),
            disabled,
            ...(field.type === 'number' ? { numeric: true } : {}),
            onEdit: (text) => editConnection(field.key, text),
            onReset: () => editConnection(field.key, baseConnection[field.key]),
          }))
      }

      return h('div', { className: 'pumpkb-page', 'aria-busy': busy },
        h('style', null, css),
        h(SettingsForm, {
          labels: {
            unavailable: t('unavailable'),
            readOnly: t('notWritable'),
            saveFailed: t('rejected'),
            save: t('save'),
            saving: t('saving'),
          },
          state: {
            available: true,
            writable,
            dirty: isDirty,
            invalid: connectionPlan.invalid.length > 0,
            saving: busy,
            failed: false,
          },
          onSave: submit,
          onDiscard: () => {
            setConnDraft(null)
            setNotice(null)
            setToken('')
          },
        },
          h('section', { className: 'pumpkb-section', 'data-pumpkb-connection': 'true' },
            h('h3', { className: 'pumpkb-section-title' }, t('connectionTitle')),
            h('div', { className: 'pumpkb-fields' },
              CONNECTION_FIELDS.map(renderConnectionField),
              h('div', { className: 'pumpkb-token', 'data-pumpkb-token': 'true' },
                h('div', { className: 'pumpkb-field-head' },
                  h('div', { className: 'pumpkb-label-group' },
                    h('label', { className: 'pumpkb-field-label', htmlFor: 'pump-kb-token' }, t('token'))),
                  h('span', {
                    className: 'pumpkb-badges',
                    'data-pumpkb-credential-tag': credTagState,
                  }, h(Tag, { tone: credTagState === 'configured' ? 'neutral' : 'quiet' }, credTag))),
                h('input', {
                  id: 'pump-kb-token',
                  className: 'pumpkb-input',
                  type: 'password',
                  value: token,
                  spellCheck: false,
                  autoComplete: 'off',
                  disabled: !writable || busy,
                  'aria-describedby': 'pump-kb-token-hint pump-kb-credential-state',
                  placeholder: t('tokenPlaceholder'),
                  onChange: (event) => {
                    setNotice(null)
                    setToken(event.target.value)
                  },
                }),
                h('p', { id: 'pump-kb-token-hint', className: 'pumpkb-hint' },
                  t('tokenHint'),
                  h('br'),
                  t('credentialName'),
                  h('span', { className: 'pumpkb-code' }, refName)),
                tokenRefRepair
                  ? h('p', { className: 'pumpkb-note', 'data-pumpkb-token-ref-repaired': 'true' }, t('tokenRefRepaired'))
                  : null,
                h('div', { className: 'pumpkb-actions' },
                  h('button', {
                    type: 'button',
                    className: 'pumpkb-button pumpkb-button-primary pumpkb-button-sm',
                    disabled: !writable || busy || token.trim().length === 0,
                    onClick: saveToken,
                  }, t('tokenSave')),
                  h('button', {
                    type: 'button',
                    className: 'pumpkb-button pumpkb-button-outline pumpkb-button-sm',
                    disabled: !writable || busy || !hasToken,
                    onClick: clearToken,
                  }, t('tokenClear')),
                  h('span', {
                    id: 'pump-kb-credential-state',
                    className: 'pumpkb-note',
                    'data-pumpkb-credential-state': cred.status,
                    role: 'status',
                    'aria-live': 'polite',
                    'aria-atomic': 'true',
                  }, credLine),
                ),
              ),
            )),
          notice ? h('p', {
            ref: noticeRef, tabIndex: -1,
            role: notice.kind === 'alert' ? 'alert' : 'status',
            'aria-live': notice.kind === 'alert' ? 'assertive' : 'polite',
            'data-kind': notice.kind,
            className: 'pumpkb-note',
          }, notice.text) : null,
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'configForms', 'remote', 'remote.credentials'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'pump-kb: dictionaries')
        const t = ctx.locale.bind(NS)
        const api = ctx.remote && ctx.remote.credentials
        const formScope = ctx.configForms && typeof ctx.configForms.get === 'function'
          ? ctx.configForms.get(FORM_ID)
          : null

        // Follow the Host-owned settings form: accepted Host values refresh
        // the form passed to ConfigPage, and writes go through the same shared
        // mutate queue as every other editor.
        function SettingsSection(props) {
          const [snapshot, setSnapshot] = React.useState(() => (
            formScope ? formScope.getSnapshot() : { status: 'unavailable' }
          ))
          React.useEffect(() => {
            let stopped = false
            const sync = () => { if (!stopped) setSnapshot(formScope ? formScope.getSnapshot() : { status: 'unavailable' }) }
            const stop = formScope ? formScope.subscribe(sync) : undefined
            sync()
            return () => {
              stopped = true
              if (typeof stop === 'function') stop()
            }
          }, [])
          const subject = props.subject
          const pkg = subject && subject.kind === 'bundle' ? subject.pkg : null
          if (!pkg || pkg.name !== PACKAGE_NAME) return null
          const form = formScope
            ? { state: snapshot, mutate: (ops, revision) => formScope.mutate(ops, revision) }
            : { state: snapshot, mutate: undefined }
          return h(ConfigPage, { ...props, form, t: props.t || t, api })
        }

        ctx.slots.inject('plugins.bundle.settings', () => ctx.slots.register({
          name: 'plugins.bundle.settings',
          id: 'pump-kb-mcp-settings',
          order: 10,
          locale: NS,
        }, SettingsSection))
      },
    }
  },
})
