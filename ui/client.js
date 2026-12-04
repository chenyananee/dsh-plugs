/**
 * Client half of the UI plugin collection.
 *
 * Current plugin: account balance. It adds one ambient reading to
 * `conversation.composer.dock`, after the shipped activity and usage readings,
 * and keeps it current: an initial read, a periodic read, reads on
 * return-to-page/focus, and a read whenever an agent turn settles. The balance
 * itself comes from the account Remote namespace the account settings plugin
 * already uses; this bundle only formats and displays it.
 */

window.__ModuleLoader__.load({
  id: '@local/account-balance',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NAMESPACE = 'account-balance'
    const DOCK_SLOT = 'conversation.composer.dock'
    const FALLBACK_REFRESH_INTERVAL_MS = 60_000
    const MIN_REFRESH_INTERVAL_MS = 15_000
    const LOW_BALANCE_THRESHOLD = 10

    const DICTS = {
      en: {
        label: 'Balance',
        tooltip: 'DeepSeek account balance: {amount}',
        bonus: 'Bonus balance: {amount}',
        loading: 'Reading the DeepSeek account balance',
        signedOut: 'Sign in to a DeepSeek account to show its balance',
        unavailable: 'The DeepSeek account balance is unavailable right now',
        deleteMenu: 'Delete session',
        deleteConfirm: 'Permanently delete "{title}" and its log? This cannot be undone.',
        deleteDone: 'Session deleted',
        deleteFailed: 'Could not delete the session',
        deleteOpen: 'The session is open. Close it before deleting.',
        deleteChildren: 'The session has child sessions. Delete them first.',
        deleteOwned: 'Another process is using the session log.',
      },
      zh: {
        label: '余额',
        tooltip: 'DeepSeek 账户余额：{amount}',
        bonus: '赠送余额：{amount}',
        loading: '正在读取 DeepSeek 账户余额',
        signedOut: '登录 DeepSeek 账户后显示余额',
        unavailable: '暂时无法获取 DeepSeek 账户余额',
        deleteMenu: '删除会话',
        deleteConfirm: '永久删除“{title}”及其日志？此操作不可恢复。',
        deleteDone: '会话已删除',
        deleteFailed: '删除会话失败',
        deleteOpen: '会话正在打开，请先关闭再删除。',
        deleteChildren: '会话有子会话，请先删除子会话。',
        deleteOwned: '会话日志正被其他进程占用。',
      },
    }

    /** Host refusal codes worth their own localized message. */
    const REFUSAL_KEYS = {
      open: 'deleteOpen',
      children: 'deleteChildren',
      owned: 'deleteOwned',
    }

    const CURRENCY_SYMBOLS = { CNY: '¥', USD: '$' }

    const LOADING = Object.freeze({ status: 'loading', readings: [], bonus: '' })
    const FAILED = Object.freeze({ status: 'failed', readings: [], bonus: '' })
    const SIGNED_OUT = Object.freeze({ status: 'signed-out', readings: [], bonus: '' })

    /**
     * Format a validated decimal balance the way Platform Web does: two decimals,
     * grouped digits, `<` for a positive sub-cent amount, and `-` for a negative
     * one. Decimal strings are only displayed; no arithmetic depends on them.
     * @param {unknown} amount - balance string from the account read.
     * @param {string} currency - `CNY` or `USD`.
     * @returns the reading, or a dash reading when the amount is malformed.
     */
    function formatAmount(amount, currency) {
      const symbol = CURRENCY_SYMBOLS[currency] ?? ''
      const value = Number(amount)
      if (typeof amount !== 'string' || amount === '' || !Number.isFinite(value)) return `${symbol}--`
      if (value === 0) return `${symbol}0.00`
      const magnitude = Math.abs(value)
      if (value < 0) return `-${symbol}${magnitude < 0.01 ? '0.01' : groupedTwoDecimals(magnitude)}`
      if (magnitude < 0.01) return `<${symbol}0.01`
      return `${symbol}${groupedTwoDecimals(magnitude)}`
    }

    /**
     * @param {number} magnitude - non-negative decimal magnitude.
     * @returns two-decimal text with grouped integer digits, rounded down.
     */
    function groupedTwoDecimals(magnitude) {
      const [integer, fraction] = (Math.floor(magnitude * 100) / 100).toFixed(2).split('.')
      return `${Number(integer).toLocaleString()}.${fraction}`
    }

    /**
     * @param {ReadonlyArray<{ currency: string, balance: string }>} wallets - wallet readings.
     * @returns only the wallets holding a positive amount.
     */
    function positiveWallets(wallets) {
      return wallets.filter((wallet) => Number(wallet.balance) > 0)
    }

    /**
     * @returns the cadence the Host published for this package, when it is usable.
     */
    function resolveClientInterval() {
      const configured = globalThis.__DSH_ACCOUNT_BALANCE__?.refreshIntervalMs
      return typeof configured === 'number' && Number.isFinite(configured) && configured >= MIN_REFRESH_INTERVAL_MS
        ? configured
        : FALLBACK_REFRESH_INTERVAL_MS
    }

    /**
     * Owns the only account read of this package. One read may be in flight at a
     * time; subscribers only receive complete snapshots.
     * @param {object} ctx - this bundle's Client plugin context.
     */
    function createBalanceSource(ctx) {
      let snapshot = LOADING
      const listeners = new Set()
      let inFlight = null

      const publish = (next) => {
        snapshot = next
        for (const listener of listeners) listener()
      }

      /**
       * @returns the request identity the account Remote methods carry; the
       * account settings plugin owns the client version used when present.
       */
      function clientMetadata() {
        const localeId = ctx.get('locale')?.getSnapshot().active ?? 'en'
        const accountUi = ctx.get('accountUi')
        if (accountUi !== undefined) {
          try {
            return accountUi.clientMetadata(localeId)
          } catch {
            // A client build without a version still gets a readable reading.
          }
        }
        return {
          version: '1.0.0',
          locale: localeId,
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        }
      }

      async function read() {
        const account = ctx.get('remote.account')
        if (account === undefined) {
          publish(FAILED)
          return
        }
        let result
        try {
          result = await account.getBalance(clientMetadata())
        } catch {
          publish(FAILED)
          return
        }
        if (result === null || result === undefined || result.ok !== true) {
          publish(FAILED)
          return
        }
        const balance = result.value
        if (balance === null || balance === undefined) {
          publish(SIGNED_OUT)
          return
        }
        if (balance.status !== 'ready') {
          publish(FAILED)
          return
        }
        const wallets = Array.isArray(balance.value) ? balance.value : []
        const bonusWallets = positiveWallets(Array.isArray(balance.bonusWallets) ? balance.bonusWallets : [])
        // The purchased wallet is the headline reading; granted credit only
        // replaces it when no purchased wallet exists at all.
        const useBonus = wallets.length === 0 && bonusWallets.length > 0
        const shown = useBonus ? bonusWallets : wallets
        publish({
          status: 'ready',
          readings: shown.map((wallet) => formatAmount(wallet.balance, wallet.currency)),
          bonus: useBonus ? '' : bonusWallets.map((wallet) => formatAmount(wallet.balance, wallet.currency)).join(' · '),
          // With several currencies, any displayed wallet under the threshold
          // marks the reading: the warning must not hide behind a healthy one.
          low: shown.some((wallet) => {
            const value = Number(wallet.balance)
            return Number.isFinite(value) && value < LOW_BALANCE_THRESHOLD
          }),
        })
      }

      const refresh = () => {
        if (inFlight !== null) return inFlight
        const request = read().finally(() => {
          if (inFlight === request) inFlight = null
        })
        inFlight = request
        return request
      }

      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        refresh,
      }
    }

    const PILL_STYLE = {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      boxSizing: 'border-box',
      flex: '0 1 auto',
      minWidth: 0,
      maxWidth: '100%',
      padding: '1px 8px',
      borderRadius: 'var(--dsw-radius-sm)',
      color: 'var(--dsw-alias-label-tertiary)',
      fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
      lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
    }

    const READING_STYLE = {
      display: 'block',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }

    const SEPARATOR_STYLE = { color: 'var(--dsw-alias-separator-primary)', margin: '0 6px' }
    const ICON_STYLE = { width: '14px', height: '14px', flex: 'none' }

    /** @returns a wallet glyph matching the other dock readings' weight. */
    function BalanceIcon() {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        'aria-hidden': true,
        style: ICON_STYLE,
      },
      h('rect', {
        x: '2.1',
        y: '3.9',
        width: '11.8',
        height: '8.2',
        rx: '2.4',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: '1.4',
      }),
      h('rect', {
        x: '9.4',
        y: '6.6',
        width: '4.6',
        height: '2.8',
        rx: '1.4',
        fill: 'currentColor',
        opacity: 0.75,
      }))
    }

    /**
     * One dock reading: the wallet glyph plus the current balance, joined by the
     * dock's separator when several currencies exist. A loading, signed-out, or
     * failed state keeps the reading with a dash and explains it in the title, so
     * the row never reflows when a read lands.
     * @param {object} props - locale seat, this package's balance source, and the
     * dock's standard session hooks.
     */
    function BalancePill({ t, balance, useSessionStatus, sessionId }) {
      const [reading, setReading] = React.useState(balance.getSnapshot())
      const running = useSessionStatus((status) =>
        sessionId === undefined ? undefined : status.get(sessionId)?.running)
      const previousRunning = React.useRef(running)

      React.useEffect(() => {
        setReading(balance.getSnapshot())
        return balance.subscribe(() => setReading(balance.getSnapshot()))
      }, [balance])

      // A settled turn is when a new charge lands; read once per transition.
      React.useEffect(() => {
        if (previousRunning.current === true && running === false) void balance.refresh()
        previousRunning.current = running
      }, [balance, running])

      const amounts = reading.readings.length === 0 ? '—' : reading.readings.join(' · ')
      const title = reading.status === 'ready'
        ? t('tooltip', { amount: amounts }) + (reading.bonus === '' ? '' : ` · ${t('bonus', { amount: reading.bonus })}`)
        : t(reading.status === 'loading' ? 'loading' : reading.status === 'signed-out' ? 'signedOut' : 'unavailable')

      // A low reading turns the whole pill (icon included) to the theme's
      // error colour; loading, signed-out and failed states keep the neutral
      // colour because their dash is not a balance value.
      const pillStyle = reading.low === true
        ? { ...PILL_STYLE, color: 'var(--dsw-alias-state-error-primary)' }
        : PILL_STYLE
      const separatorStyle = reading.low === true
        ? { ...SEPARATOR_STYLE, color: 'inherit' }
        : SEPARATOR_STYLE

      const segments = []
      segments.push(`${t('label')} `)
      if (reading.readings.length === 0) {
        segments.push('—')
      } else {
        reading.readings.forEach((text, index) => {
          if (index > 0) {
            segments.push(h('span', { key: `separator-${index}`, style: separatorStyle, 'aria-hidden': true }, '·'))
          }
          segments.push(h('span', { key: `reading-${index}` }, text))
        })
      }

      return h('span', {
        'data-account-balance': '',
        'data-account-balance-low': reading.low === true ? '' : undefined,
        role: 'img',
        'aria-label': title,
        title,
        style: pillStyle,
      }, h(BalanceIcon, null), h('span', { style: READING_STYLE }, ...segments))
    }

    /**
     * Permanently delete one persisted Session after an explicit confirmation.
     * The Host refuses open Sessions, Sessions with children, and logs another
     * process owns; its refusal text becomes the failure notice.
     */
    async function deleteSession(ctx, t, target) {
      const title = target.displayTitle || target.sessionId
      if (!window.confirm(t('deleteConfirm', { title }))) return

      let response
      try {
        response = await fetch('api/ui.deleteSession', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: target.sessionId }),
        })
      } catch {
        ctx.contextMenus.notify(t('deleteFailed'), false)
        return
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => undefined)
        const key = REFUSAL_KEYS[payload?.code] ?? 'deleteFailed'
        ctx.contextMenus.notify(t(key), false)
        return
      }
      await ctx.sessions.refreshList()
      ctx.contextMenus.notify(t('deleteDone'), true)
    }

    return {
      inject: ['slots', 'locale', 'remote.account', 'contextMenus', 'sessions'],
      apply(ctx) {
        const balance = createBalanceSource(ctx)
        const t = ctx.locale.bind(NAMESPACE)

        ctx.effect(() => ctx.locale.register(NAMESPACE, DICTS), 'account-balance: dictionaries')

        ctx.effect(() => ctx.contextMenus.register({
          id: 'ui.session-delete',
          target: 'session',
          order: 650,
          resolve: target => [{
            id: 'delete',
            label: t('deleteMenu'),
            danger: true,
            separatorBefore: true,
            failureLabel: t('deleteFailed'),
            run: () => deleteSession(ctx, t, target),
          }],
        }), 'ui: session delete menu')

        ctx.effect(() => {
          void balance.refresh()
          const timer = window.setInterval(() => {
            if (!document.hidden) void balance.refresh()
          }, resolveClientInterval())
          const refreshWhenVisible = () => {
            if (!document.hidden) void balance.refresh()
          }
          const refreshWhenFocused = () => { void balance.refresh() }
          document.addEventListener('visibilitychange', refreshWhenVisible)
          window.addEventListener('focus', refreshWhenFocused)
          // Sign-in, sign-out, and credential changes all publish this event.
          const stopAccountChanges = ctx.on('account-ui/change', () => { void balance.refresh() })
          return () => {
            window.clearInterval(timer)
            document.removeEventListener('visibilitychange', refreshWhenVisible)
            window.removeEventListener('focus', refreshWhenFocused)
            stopAccountChanges()
          }
        }, 'account-balance: live refresh')

        ctx.slots.inject(DOCK_SLOT, () => ctx.slots.register({
          name: DOCK_SLOT,
          id: 'account-balance',
          order: 2,
          locale: NAMESPACE,
          inject: () => ({ balance }),
        }, BalancePill))
      },
    }
  },
})
