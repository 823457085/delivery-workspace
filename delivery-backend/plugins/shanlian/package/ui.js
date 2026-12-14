;(function () {
  var e = `
<section id="admin-screen" class="card"><h2>连接闪连服务</h2><p>请在工作台「功能插件 → 闪连 → 配置」填写服务地址、控制台管理账号和密码。</p><p id="admin-error" role="alert"></p><button id="retry-connection">重新连接</button></section>
  <div class="app-shell" id="shanlian-app" hidden>
    <aside class="sidebar">
      <a class="brand" href="#overview"><span class="brand-mark">ϟ</span><span>闪连<span class="brand-sub">网络控制台</span></span></a>
      <div class="nav-caption">工作区</div>
      <nav aria-label="主要导航">
        <button class="nav-item active" data-view="overview"><span class="nav-symbol">◫</span>连接总览</button>
        <button class="nav-item" data-view="nodes"><span class="nav-symbol">◎</span>节点选择<span class="nav-count" id="nav-node-count">—</span></button>
        <button class="nav-item" data-view="subscription"><span class="nav-symbol">◇</span>Clash 订阅</button>
        <button class="nav-item" data-view="proxy"><span class="nav-symbol">⇄</span>代理接口</button>
        <button class="nav-item" data-view="account"><span class="nav-symbol">♙</span>闪连账号</button>
      </nav>
      <div class="sidebar-bottom"><span class="server-label">RUST SERVER</span><strong id="server-address">—</strong><span id="sidebar-status">读取状态中</span><button class="text-button" id="admin-logout">退出控制台 ↗</button></div>
    </aside>
    <main>
      <header class="page-header"><div><span class="eyebrow">SHANLIAN / RUST</span><h1 id="page-title">连接总览</h1></div><div class="header-right"><span id="refresh-state">正在同步</span><button class="icon-button" id="refresh" aria-label="刷新状态">↻</button><span class="avatar" aria-label="管理员">A</span></div></header>
      <section class="view" id="view-overview">
        <div class="connection-panel">
          <div class="connection-copy"><div class="status-badge" id="connection-badge">读取状态中</div><h2 id="connection-title">正在读取连接</h2><p id="connection-description">稍候，正在与服务器同步。</p><div class="connection-actions"><button class="button primary" id="connection-toggle" disabled>连接</button><button class="button secondary" id="reconnect" disabled>重新连接</button><button class="button ghost" id="check">检测网络 ↗</button></div><p class="inline-result" id="network-result" aria-live="polite"></p></div>
          <div class="route-visual" aria-label="局域网通过服务器连接闪连"><div class="route-device"><span>▤</span><small>局域网设备</small></div><span class="route-line"></span><div class="route-core">ϟ<small>闪连服务器</small></div><span class="route-line"></span><div class="route-device"><span>◎</span><small id="route-node">出口节点</small></div></div>
        </div>
        <div class="metrics"><div><span>已接收</span><strong id="received">—</strong><small>本次连接累计</small></div><div><span>已发送</span><strong id="sent">—</strong><small>本次连接累计</small></div><div><span>可选节点</span><strong id="node-count">—</strong><small>来自当前账号</small></div><div><span>代理服务</span><strong id="proxy-running">—</strong><small>HTTP · SOCKS5</small></div></div>
        <div class="section-heading"><h2>局域网接入</h2><button class="link-button" data-goto="proxy">配置接口 →</button></div>
        <div class="proxy-cards"><article class="proxy-card"><div><span class="protocol-tag">HTTP</span><span class="service-status" id="http-status">—</span></div><strong id="http-address">—</strong><p>浏览器与系统代理，支持 HTTPS 网站。</p><button class="button small secondary" id="copy-http">复制地址</button></article><article class="proxy-card"><div><span class="protocol-tag">SOCKS5</span><span class="service-status" id="socks-status">—</span></div><strong id="socks-address">—</strong><p>适用于支持 SOCKS5 的客户端。</p><button class="button small secondary" id="copy-socks">复制地址</button></article></div>
        <div class="notice" id="account-notice" hidden><span>i</span><p>登录有效的闪连账号后，即可获取节点并建立连接。</p><button class="link-button" data-goto="account">登录账号 →</button></div>
        <details class="terminal-help"><summary>也可以从终端管理</summary><p>在服务器中输入 <code>shanlian</code> 打开菜单，登录、选节点或查看配置。两种方式共用当前设置。</p><p><code>shanlian mode terminal</code> 关闭网页，保留终端管理；<code>shanlian mode web</code> 重新开启网页。切换模式不影响现有代理连接。</p></details>
      </section>
      <section class="view" id="view-nodes" hidden>
        <div class="section-heading tight"><div><h2>选择出口节点</h2><p class="muted">选择后用于代理的新连接；重连可立即切换所有连接。</p></div><span class="count-label" id="node-results">—</span></div>
        <div class="filter-bar"><input id="node-search" type="search" placeholder="搜索国家、节点或地址" aria-label="搜索节点"><select id="country-filter" aria-label="筛选地区"><option value="">全部地区</option></select><button class="button secondary" id="nodes-refresh">刷新列表</button></div>
        <div class="node-tools"><div class="node-test-actions"><button class="button secondary" id="nodes-test" disabled>批量测延迟</button><button class="button secondary" id="nodes-test-stop" hidden>停止测试</button></div><select id="delay-sort" aria-label="节点排序"><option value="default">默认排序</option><option value="asc">延迟从低到高</option><option value="desc">延迟从高到低</option></select></div>
        <p class="node-test-progress muted" id="nodes-test-progress" role="status" aria-live="polite">批量测试当前筛选出的节点，显示预热后的 HTTPS 响应延迟；不可达和未测试节点排在有效延迟之后。</p>
        <div class="table-wrap"><table><thead><tr><th>节点</th><th>协议</th><th>延迟</th><th>状态</th><th><span class="sr-only">操作</span></th></tr></thead><tbody id="node-table"></tbody></table><div class="empty" id="nodes-empty" hidden>当前列表为空。请调整筛选，或在账号页刷新节点。</div></div>
      </section>
      <section class="view" id="view-subscription" hidden>
        <div class="subscription-hero">
          <div class="subscription-hero-copy"><span class="subscription-kicker">CLASH / MIHOMO</span><div class="subscription-title-row"><h2>一条链接，组合全部节点</h2><span class="status-badge off" id="subscription-badge">读取中</span></div><p id="subscription-status" role="status">正在读取订阅状态。</p></div>
          <div class="subscription-hero-actions"><button class="button primary" type="button" id="subscription-copy-full" disabled>复制转接配置</button><button class="button secondary" type="button" id="subscription-copy-provider" disabled>复制转接节点</button><button class="button secondary" type="button" id="subscription-copy-direct" disabled>复制设备直连</button><button class="button secondary" type="button" id="subscription-copy-direct-provider" disabled>复制直连节点</button></div>
        </div>
        <form class="subscription-workspace" id="subscription-form">
          <section class="subscription-card endpoint-card">
            <div class="card-heading"><span class="step-number">01</span><div><h3>客户端入口</h3><p>填写 Clash 客户端实际能够访问的转接地址。</p></div></div>
            <label>转接服务器<input name="server" placeholder="vpn.example.com 或服务器 IP" autocomplete="off"></label>
            <div class="form-grid"><label>连接端口<input name="port" type="number" min="1" max="65535"></label><label>传输方式<select name="transport"><option value="plain">TCP</option><option value="tls">TLS</option></select></label></div>
            <label class="switch-row"><input name="enabled" type="checkbox"><span><strong>启用订阅下载</strong><small>保存后生成带独立令牌的链接</small></span></label>
          </section>
          <section class="subscription-card script-card">
            <div class="card-heading"><span class="step-number">02</span><div><h3>全局 JavaScript</h3><p>兼容 Clash Verge 的脚本入口，在完整配置生成后修改代理、策略组和规则。</p></div><span class="count-chip" id="subscription-script-state">未启用</span></div>
            <label>全局扩展脚本<textarea name="globalScript" rows="14" spellcheck="false" placeholder='function main(config, profileName) {&#10;  const extra = {&#10;    name: "备用节点",&#10;    type: "socks5",&#10;    server: "proxy.example.com",&#10;    port: 1080&#10;  };&#10;  config.proxies.push(extra);&#10;  config["proxy-groups"][0].proxies.unshift(extra.name);&#10;  config.rules.unshift(\`DOMAIN-SUFFIX,example.com,\${extra.name}\`);&#10;  return config;&#10;}'></textarea><span class="help">入口必须为 main(config, profileName) 并返回 config。支持修改 config.proxies、config["proxy-groups"]、config.rules 等字段；清空即停用。</span></label>
          </section>
          <section class="subscription-card rules-card">
            <div class="card-heading"><span class="step-number">03</span><div><h3>分流规则</h3><p>先生成网页规则，再交给全局脚本做最终处理。</p></div></div>
            <div class="rule-options"><label class="switch-row"><input name="lanDirect" type="checkbox" checked><span><strong>局域网直连</strong><small>私有网段、本机和 .local</small></span></label><label class="switch-row"><input name="chinaDirect" type="checkbox"><span><strong>国内直连</strong><small>GeoSite CN 与 GeoIP CN</small></span></label><label>未匹配流量<select name="ruleFallback"><option value="闪连节点">走闪连节点</option><option value="DIRECT">直接连接</option><option value="REJECT">拒绝连接</option></select></label></div>
            <label>自定义规则<textarea name="customRules" rows="8" spellcheck="false" placeholder="DOMAIN-SUFFIX,example.com,DIRECT&#10;DOMAIN,ads.example.com,REJECT&#10;IP-CIDR,203.0.113.0/24,闪连节点,no-resolve"></textarea><span class="help">每行一条。策略支持 DIRECT、REJECT、闪连节点或 PROXY；无需填写 rules: 或 MATCH。需要其他策略时可在全局 JavaScript 中添加代理和规则。</span></label>
            <div class="rules-details"><details class="rules-help"><summary>支持的规则类型</summary><p class="help">DOMAIN、DOMAIN-SUFFIX、DOMAIN-KEYWORD、IP-CIDR、IP-CIDR6、SRC-IP-CIDR、GEOIP、GEOSITE、DST-PORT、SRC-PORT、PROCESS-NAME、PROCESS-PATH、NETWORK。暂不支持 RULE-SET 和逻辑组合。</p></details><details class="rules-help"><summary>查看最终规则顺序</summary><pre id="subscription-rules-preview" aria-label="已保存规则，按匹配顺序显示"></pre></details></div>
          </section>
          <section class="subscription-card links-card" id="subscription-url-fields" hidden>
            <div class="card-heading"><span class="step-number">04</span><div><h3>订阅地址</h3><p>完整配置含代理组与规则；仅节点链接会保留脚本处理后的代理。</p></div></div>
            <label>服务器转接完整配置<input id="subscription-full-url" readonly></label><label>服务器转接仅节点<input id="subscription-provider-url" readonly></label><label>设备直连完整配置<input id="subscription-direct-url" readonly></label><label>设备直连仅节点<input id="subscription-direct-provider-url" readonly></label><p class="caption" id="subscription-url-note">设备直连链接带有 direct=1，只能使用支持 shanlian-uid 的定制 Mihomo，且包含闪连 UID。未添加该参数的原链接继续使用服务器转接。</p>
          </section>
          <div class="subscription-footer"><p class="form-error" id="subscription-error" role="alert"></p><div class="subscription-actions"><button class="button primary" type="submit" id="subscription-save">保存订阅</button><button class="button secondary" type="button" id="subscription-rotate" disabled>重置链接</button><button class="button ghost" type="button" id="subscription-disable" disabled>关闭下载</button></div></div>
        </form>
      </section>
      <section class="view" id="view-proxy" hidden>
        <div class="section-heading tight"><div><h2>代理接口设置</h2><p class="muted">指定其他设备接入服务器时使用的地址与端口。</p></div></div>
        <form class="settings-card" id="proxy-form"><div class="form-section-title"><span class="step-number">01</span><h3>监听地址</h3></div><label>服务器接口<select name="address" id="bind-address" required></select><span class="help">只显示服务器当前拥有的 IPv4 地址。</span></label><div class="form-divider"></div><div class="form-section-title"><span class="step-number">02</span><h3>客户端接入</h3></div><div class="form-grid"><label>HTTP 端口<input name="httpPort" type="number" min="1024" max="65535" required></label><label>SOCKS5 端口<input name="socksPort" type="number" min="1024" max="65535" required></label></div><label>允许访问的网段<input name="allowedSubnet" placeholder="0.0.0.0/0" required><span class="help">0.0.0.0/0 允许所有 IPv4 来源；也可填写自定义网段。代理无需用户名与密码。</span></label><p class="form-error" id="proxy-error" role="alert"></p><div class="form-footer"><p>应用设置会短暂重启代理服务。</p><button class="button primary" id="proxy-save">保存并应用</button></div></form>
      </section>
      <section class="view" id="view-account" hidden>
        <div class="account-layout"><div class="account-forms"><div><div class="section-heading tight"><div><h2>闪连账号</h2><p class="muted">使用你的数字账号或邮箱登录。</p></div></div><form class="settings-card" id="account-form"><label>闪连账号<input name="username" autocomplete="username" placeholder="数字账号或邮箱" required></label><label>密码<input name="password" type="password" autocomplete="current-password" required></label><details class="login-network"><summary>登录网络设置（可选）</summary><label>登录代理<input name="proxy" placeholder="http://192.168.30.1:7890" autocomplete="off"><span class="help">首次登录若无法访问账号服务，可使用已有的 HTTP 或 SOCKS5 代理。已有账号会自动复用连接路径。</span></label></details><p class="form-error" id="account-error" role="alert"></p><button class="button primary full" type="submit">登录闪连</button><p class="caption">密码仅用于本次登录，不保存在控制台中。</p><button class="button secondary full" type="button" id="account-refresh">立即刷新账号和节点</button></form></div><form class="settings-card refresh-schedule-card" id="refresh-schedule-form"><div class="card-heading"><span class="step-number">AUTO</span><div><h3>定时刷新</h3><p>后台按间隔更新账号状态和节点列表。</p></div></div><label class="switch-row"><input name="enabled" type="checkbox"><span><strong>启用自动刷新</strong><small>服务重启后继续执行</small></span></label><label>刷新间隔（分钟）<input name="intervalMinutes" type="number" min="5" max="10080" step="1" value="360"><span class="help">范围 5 分钟至 7 天。保存后从当前时间开始计算下一次刷新。</span></label><div class="schedule-facts"><div><span>下次刷新</span><strong id="refresh-next">未安排</strong></div><div><span>最近成功</span><strong id="refresh-last-success">尚未执行</strong></div></div><p class="form-error" id="refresh-schedule-error" role="alert"></p><p class="caption" id="refresh-schedule-status">自动刷新未启用。</p><button class="button primary" type="submit" id="refresh-schedule-save">保存定时设置</button></form></div><aside class="account-summary"><span class="eyebrow">ACCOUNT STATUS</span><h3 id="account-state">尚未登录</h3><dl><div><dt>账号</dt><dd id="account-name">—</dd></div><div><dt>有效期</dt><dd id="account-expiry">—</dd></div><div><dt>连接管理</dt><dd id="account-control">需要登录</dd></div></dl><p>连接由 Rust 程序独立处理。账号和节点来自闪连服务。</p></aside></div>
      </section>
      <footer class="page-footer"><span>闪连 Rust 控制台 <span class="footer-divider">/</span> 局域网</span><span id="last-action">配置在服务器本地保存</span></footer>
    </main>
  </div><div class="toast" id="toast" role="status" hidden></div>
`,
    t = new Map()
  function n(e) {
    for (let [t, n] of Object.entries(e))
      /^--(?:ui-|el-|sans$|mono$)/.test(t) && document.documentElement.style.setProperty(t, n)
  }
  ;(n(window.__deliveryTheme || {}),
    window.addEventListener(`message`, (e) => {
      if (e.source !== window.parent || e.data?.token !== window.__deliveryToken) return
      if (e.data.type === `delivery:theme`) {
        n(e.data.values)
        return
      }
      if (e.data.type !== `delivery:response`) return
      let r = t.get(e.data.id)
      r &&
        (t.delete(e.data.id),
        clearTimeout(r.timer),
        e.data.error ? r.reject(Error(e.data.error)) : r.resolve(e.data.result))
    }))
  function r(e, n) {
    return t.size >= 12
      ? Promise.reject(Error(`请等待当前操作完成`))
      : new Promise((r, i) => {
          let a = crypto.randomUUID(),
            o = setTimeout(() => {
              ;(t.delete(a), i(Error(`插件请求超时，请核对实际结果后操作`)))
            }, 12e4)
          ;(t.set(a, { resolve: r, reject: i, timer: o }),
            window.parent.postMessage(
              {
                type: `delivery:request`,
                token: window.__deliveryToken,
                id: a,
                method: e,
                input: n
              },
              `*`
            ))
        })
  }
  var i = {
    request: (e, t) => r(`plugin.request`, { method: e, input: t }),
    compose: (e, t) => r(`conversation.compose`, { prompt: e, workspacePath: t }),
    openWorkspace: (e, t) => r(`workspace.open`, { app: e, workspacePath: t }),
    download: (e, t) => r(`file.download`, { name: e, text: t }),
    copy: (e) => r(`clipboard.write`, { text: e })
  }
  function a(e) {
    return new Promise((t) => {
      let n = document.createElement(`dialog`)
      n.className = `plugin-confirm`
      let r = document.createElement(`h2`)
      r.textContent = `确认操作`
      let i = document.createElement(`p`)
      i.textContent = e
      let a = document.createElement(`footer`),
        o = document.createElement(`button`)
      o.textContent = `取消`
      let s = document.createElement(`button`)
      ;((s.textContent = `确认执行`), (s.className = `primary`))
      let c = (e) => {
        ;(n.close(), n.remove(), t(e))
      }
      ;((o.onclick = () => c(!1)),
        (s.onclick = () => c(!0)),
        (n.oncancel = (e) => {
          ;(e.preventDefault(), c(!1))
        }),
        a.append(o, s),
        n.append(r, i, a),
        document.body.append(n),
        n.showModal(),
        o.focus())
    })
  }
  var o = {
    'GET /account/refresh/schedule': `account.schedule`,
    'PUT /account/refresh/schedule': `account.schedule-save`,
    'GET /status': `status`,
    'GET /nodes': `nodes`,
    'GET /config': `config`,
    'GET /network': `network`,
    'PUT /network': `network.save`,
    'POST /account/login': `account.login`,
    'POST /account/refresh': `account.refresh`,
    'POST /nodes/select': `nodes.select`,
    'POST /nodes/delay': `nodes.delay`,
    'POST /connection/check': `connection.check`,
    'POST /connection': `connection`,
    'GET /clash/subscription': `subscription`,
    'PUT /clash/subscription': `subscription.save`,
    'POST /clash/subscription/rotate': `subscription.rotate`,
    'DELETE /clash/subscription': `subscription.delete`
  }
  async function s(e, t = {}) {
    if (e === `/session`) return i.request(`session`)
    if (e === `/session/logout`) return i.request(`disconnect`)
    let n = t.method || `GET`,
      r = o[`${n} ${e}`]
    if (!r) throw Error(`不支持的插件接口`)
    let s = t.body ? JSON.parse(t.body) : {}
    if (n === `GET` || [`nodes.delay`, `connection.check`].includes(r))
      return i.request(`read`, { operation: r, input: s })
    let c = await i.request(`preview`, { operation: r, input: s }),
      l =
        r === `connection`
          ? `操作：${s.action}`
          : r === `network.save`
            ? `监听：${s.address}:${s.httpPort} / ${s.socksPort}；允许网段：${s.allowedSubnet}`
            : r === `nodes.select`
              ? `节点：${s.id}`
              : r === `subscription.save`
                ? `启用：${s.enabled}；转接：${s.server}:${s.port}`
                : ``
    if (!(await a(`${c.label}\n服务：${c.endpoint}\n${l}`))) throw Error(`已取消操作`)
    return i.request(`execute`, { token: c.token })
  }
  var c = (e) => Number.isFinite(e?.delay) && e.delay >= 0
  function l(e, { query: t = ``, country: n = ``, sort: r = `default` } = {}) {
    t = t.trim().toLowerCase()
    let i = e.filter(
      (e) => (!n || e.country === n) && `${e.name} ${e.id} ${e.country}`.toLowerCase().includes(t)
    )
    return (
      (r === `asc` || r === `desc`) &&
        i.sort((e, t) =>
          c(e) === c(t)
            ? c(e)
              ? r === `asc`
                ? e.delay - t.delay
                : t.delay - e.delay
              : 0
            : c(e)
              ? -1
              : 1
        ),
      i
    )
  }
  async function u(e, { probe: t, onResult: n, onProgress: r, shouldStop: i }) {
    let a = [...new Set(e)],
      o = { total: a.length, completed: 0, succeeded: 0, failed: 0 },
      s = 0
    r({ ...o })
    async function l() {
      for (; !i() && s < a.length;) {
        let e = a[s++],
          i,
          l
        try {
          i = await t(e)
        } catch (e) {
          l = e
        }
        ;(o.completed++, !l && c(i) ? o.succeeded++ : o.failed++, n(e, i, l), r({ ...o }))
      }
    }
    return (
      await Promise.all(Array.from({ length: Math.min(4, a.length) }, l)),
      { ...o, skipped: a.length - o.completed }
    )
  }
  function d(e) {
    let t = !!(e?.ready && e.fullUrl),
      n = !!(e?.directReady && e.directFullUrl)
    return {
      full: t ? e.fullUrl : ``,
      provider: (t && e.providerUrl) || ``,
      directFull: n ? e.directFullUrl : ``,
      directProvider: (n && e.directProviderUrl) || ``,
      visible: t || n
    }
  }
  function f(e, t = {}) {
    ;((e.elements.lanDirect.checked = t.lanDirect ?? !0),
      (e.elements.chinaDirect.checked = t.chinaDirect ?? !1),
      (e.elements.ruleFallback.value = t.fallback ?? `闪连节点`),
      (e.elements.customRules.value = t.custom ?? ``))
  }
  function p(e) {
    return {
      lanDirect: e.elements.lanDirect.checked,
      chinaDirect: e.elements.chinaDirect.checked,
      fallback: e.elements.ruleFallback.value,
      custom: e.elements.customRules.value
    }
  }
  async function m() {
    let e = (e) => document.getElementById(e)
    function t(t, n) {
      let r = e(t),
        i = r.querySelector(`button[type="submit"]`) || r.querySelector(`button`)
      i.type = `button`
      let a = () => {
        r.reportValidity() && n({ preventDefault() {}, currentTarget: r })
      }
      ;(i.addEventListener(`click`, a),
        r.addEventListener(`submit`, (e) => e.preventDefault()),
        r.addEventListener(`keydown`, (e) => {
          e.key === `Enter` && e.target.tagName === `INPUT` && (e.preventDefault(), a())
        }))
    }
    let n = null,
      r = [],
      a = null,
      o = `overview`,
      m,
      h,
      g = null,
      _ = !1,
      v = null,
      y = null,
      b = new Set(),
      x = {
        overview: `连接总览`,
        nodes: `节点选择`,
        subscription: `Clash 订阅`,
        proxy: `代理接口`,
        account: `闪连账号`
      },
      S = (e) => {
        if (!e) return `0 B`
        let t = [`B`, `KB`, `MB`, `GB`, `TB`],
          n = Math.min(Math.floor(Math.log(e) / Math.log(1024)), 4)
        return `${(e / 1024 ** n).toFixed(n > 1 ? 2 : 0)} ${t[n]}`
      }
    function C(t) {
      ;((e(`toast`).textContent = t),
        (e(`toast`).hidden = !1),
        clearTimeout(h),
        (h = setTimeout(() => (e(`toast`).hidden = !0), 5e3)))
    }
    async function w(e, t = {}) {
      try {
        return await s(e, t)
      } catch (e) {
        throw (/登录|配置/.test(e.message) && D(), e)
      }
    }
    let T = (e, t = {}) => w(e, { method: `POST`, body: JSON.stringify(t) })
    function E() {
      ;((g = null),
        (_ = !1),
        (e(`subscription-error`).textContent = ``),
        (e(`subscription-status`).textContent = ``),
        (e(`subscription-full-url`).value = ``),
        (e(`subscription-provider-url`).value = ``),
        (e(`subscription-direct-url`).value = ``),
        (e(`subscription-direct-provider-url`).value = ``),
        (e(`subscription-url-fields`).hidden = !0),
        f(e(`subscription-form`)),
        (e(`subscription-rules-preview`).textContent = ``))
    }
    function D() {
      ;(y && (y.stopped = !0),
        clearInterval(m),
        E(),
        (e(`admin-screen`).hidden = !1),
        (e(`shanlian-app`).hidden = !0))
    }
    async function O() {
      ;((e(`admin-screen`).hidden = !0),
        (e(`shanlian-app`).hidden = !1),
        await M(),
        clearInterval(m),
        (m = setInterval(M, 6e3)))
    }
    function k(t) {
      o = Object.hasOwn(x, t) ? t : `overview`
      for (let t of Object.keys(x)) e(`view-${t}`).hidden = t !== o
      ;(document.querySelectorAll(`[data-view]`).forEach((e) => {
        ;(e.classList.toggle(`active`, e.dataset.view === o),
          e.setAttribute(`aria-current`, e.dataset.view === o ? `page` : `false`))
      }),
        (e(`page-title`).textContent = x[o]),
        o === `nodes` && R(),
        o === `subscription` && V(),
        o === `proxy` && K(),
        o === `account` && G())
    }
    function A(e) {
      return r.find((t) => t.id === e)?.name ?? (e ? e.replace(/^\[unknown\]\s*/, ``) : `自动选择`)
    }
    function j(t) {
      n = t
      let r = t.connected
      ;((e(`connection-badge`).textContent = r ? `连接已建立` : `当前未连接`),
        e(`connection-badge`).classList.toggle(`off`, !r),
        (e(`connection-title`).textContent = r ? `闪连正在运行` : `准备建立连接`),
        (e(`connection-description`).textContent = r
          ? `当前线路：${A(t.node?.active)}`
          : t.account
            ? `选择节点，连接后即可使用局域网代理。`
            : `登录闪连账号后，可以在这里建立连接。`),
        (e(`route-node`).textContent = r ? A(t.node?.active) : `出口节点`),
        (e(`sidebar-status`).textContent = r ? `闪连已连接` : `闪连未连接`),
        (e(`connection-toggle`).textContent = r ? `断开连接` : `连接闪连`),
        (e(`connection-toggle`).disabled = t.busy || (!r && !t.account?.canConnect)),
        (e(`reconnect`).disabled = t.busy || !t.account?.canConnect),
        (e(`check`).disabled = !r || t.busy),
        (e(`received`).textContent = S(t.received)),
        (e(`sent`).textContent = S(t.sent)),
        (e(`node-count`).textContent = t.node?.count ?? `—`),
        (e(`nav-node-count`).textContent = t.node?.count ?? `—`),
        (e(`proxy-running`).textContent = `${Number(t.httpActive) + Number(t.socksActive)} / 2`),
        (e(`http-address`).textContent = `${t.proxy.address}:${t.proxy.httpPort}`),
        (e(`socks-address`).textContent = `${t.proxy.address}:${t.proxy.socksPort}`),
        (e(`http-status`).textContent = t.httpActive ? `运行中` : `已停止`),
        (e(`socks-status`).textContent = t.socksActive ? `运行中` : `已停止`),
        (e(`account-notice`).hidden = !!t.account?.canConnect),
        (e(`account-state`).textContent = t.account ? `已登录闪连` : `尚未登录`),
        (e(`account-name`).textContent = t.account?.username ?? `—`),
        (e(`account-expiry`).textContent = t.account?.expires || `—`),
        (e(`account-control`).textContent = t.account?.canConnect
          ? `可以连接与重连`
          : t.account
            ? `请检查账号有效期`
            : `需要登录`),
        t.lastAction &&
          (e(`last-action`).textContent =
            `${t.lastAction.label} · ${t.lastAction.ok ? `完成` : `未完成`}`),
        (e(`refresh-state`).textContent = `刚刚同步`),
        o === `nodes` && L())
    }
    async function M() {
      try {
        let e = await w(`/status`)
        ;(j(e), o === `nodes` && a !== e.node?.selected && (await R()))
      } catch {
        e(`refresh-state`).textContent = `同步失败`
      }
    }
    function N(e, t, n) {
      let r = document.createElement(e)
      return (t && (r.className = t), n !== void 0 && (r.textContent = n), r)
    }
    function P() {
      return l(r, {
        query: e(`node-search`).value,
        country: e(`country-filter`).value,
        sort: e(`delay-sort`).value
      })
    }
    function F() {
      let t = P().length
      if (
        ((e(`nodes-test`).textContent = `批量测延迟 (${t})`),
        (e(`nodes-test`).disabled = !!y || !t || !n?.account?.canConnect),
        (e(`nodes-refresh`).disabled = !!y),
        (e(`nodes-test-stop`).hidden = !y?.batch),
        (e(`nodes-test-stop`).disabled = !!y?.stopped),
        y)
      ) {
        let { completed: t = 0, total: n, succeeded: r = 0, failed: i = 0 } = y
        e(`nodes-test-progress`).textContent =
          `${y.stopped ? `正在停止，等待当前测试结束` : `正在测试`} · ${t}/${n} · 可达 ${r} · 未成功 ${i}`
      }
    }
    async function I(t, i = !1) {
      if (y || !t.length || !n?.account?.canConnect) return
      let a = { total: t.length, batch: i, stopped: !1 }
      ;((y = a), L())
      try {
        let n = await u(t, {
          shouldStop: () => a.stopped,
          probe: async (e) => {
            ;(b.add(e), L())
            try {
              return await w(`/nodes/delay`, {
                method: `POST`,
                body: JSON.stringify({ id: e }),
                signal: AbortSignal.timeout(25e3)
              })
            } finally {
              b.delete(e)
            }
          },
          onResult: (e, t, n) => {
            let a = r.find((t) => t.id === e)
            ;(a &&
              ((a.delay = n ? null : t.delay), (a.delayTested = !0), (a.delayError = n?.message)),
              n && !i && C(n.message),
              L())
          },
          onProgress: (e) => {
            ;(Object.assign(a, e), F())
          }
        })
        e(`nodes-test-progress`).textContent =
          `${n.skipped ? `已停止` : `测试完成`} · ${n.completed}/${n.total} · 可达 ${n.succeeded} · 未成功 ${n.failed}${n.skipped ? ` · 未测试 ${n.skipped}` : ``}`
      } finally {
        ;((y = null), L())
      }
    }
    function L() {
      let t = P()
      ;(F(),
        e(`node-table`).replaceChildren(),
        (e(`node-results`).textContent = `${t.length} 个节点`),
        (e(`nodes-empty`).hidden = t.length > 0))
      for (let r of t) {
        let t = N(`tr`, r.id === a ? `selected` : ``),
          i = N(`td`),
          o = N(`div`, `node-cell`),
          s = N(`div`)
        ;(o.append(N(`span`, `country-code`, r.code || `GL`)),
          s.append(N(`span`, `node-main`, r.name), N(`span`, `node-address`, r.id)),
          o.append(s),
          i.append(o),
          t.append(i),
          t.append(N(`td`, ``, r.protocol)))
        let l = N(`td`),
          u = N(
            `button`,
            `delay-button`,
            b.has(r.id)
              ? `检测中…`
              : c(r)
                ? `${r.delay} ms`
                : r.delayError
                  ? `测试失败，重试`
                  : r.delayTested
                    ? `暂不可达，重试`
                    : `检测延迟`
          )
        ;((u.disabled = !!y || !n?.account?.canConnect),
          (u.title = r.delayError || `预热后，服务器经此节点访问测速网站的 HTTPS 响应延迟`),
          u.addEventListener(`click`, () => I([r.id])),
          l.append(u),
          t.append(l),
          t.append(N(`td`, r.id === a ? `node-current` : ``, r.id === a ? `当前选择` : `—`)))
        let d = N(`td`, `table-action`),
          f = N(`button`, `button small secondary`, r.id === a ? `已选择` : `使用节点`)
        ;((f.disabled = r.id === a),
          f.addEventListener(`click`, async () => {
            f.disabled = !0
            try {
              await Y(r.id)
            } catch (e) {
              ;(C(e.message), (f.disabled = !1))
            }
          }),
          d.append(f),
          t.append(d),
          e(`node-table`).append(t))
      }
    }
    async function R() {
      try {
        let t = await w(`/nodes`)
        ;((r = t.nodes), (a = t.selected))
        let i = e(`country-filter`).value
        ;(e(`country-filter`).replaceChildren(N(`option`, ``, `全部地区`)),
          (e(`country-filter`).firstChild.value = ``))
        for (let t of [...new Set(r.map((e) => e.country))].sort((e, t) =>
          e.localeCompare(t, `zh-CN`)
        )) {
          let n = N(`option`, ``, t)
          ;((n.value = t), e(`country-filter`).append(n))
        }
        ;((e(`country-filter`).value = i), L(), n && j(n))
      } catch (e) {
        C(e.message)
      }
    }
    function z(t) {
      ;((_ = t),
        (e(`subscription-save`).disabled = t),
        (e(`subscription-copy-full`).disabled = t || !g?.fullUrl),
        (e(`subscription-copy-provider`).disabled = t || !g?.providerUrl),
        (e(`subscription-copy-direct`).disabled = t || !g?.directFullUrl),
        (e(`subscription-copy-direct-provider`).disabled = t || !g?.directProviderUrl),
        (e(`subscription-rotate`).disabled = t || !g?.enabled),
        (e(`subscription-disable`).disabled = t || !g?.enabled))
    }
    function B() {
      let t = e(`subscription-form`)
      if (!g) return
      ;((t.server.value = g.server || ``),
        (t.port.value = g.port || ``),
        (t.transport.value = g.tls ? `tls` : `plain`),
        (t.enabled.checked = !!g.enabled),
        f(t, g.rules),
        (t.globalScript.value = g.script || ``),
        (e(`subscription-script-state`).textContent = g.scriptEnabled ? `已启用` : `未启用`),
        (e(`subscription-rules-preview`).textContent = (g.effectiveRules || []).join(`
`)))
      let r = !!g.ready,
        i = !!g.directReady,
        a = d(g),
        o = g.message || ``
      ;(i && !r && (o = `设备直连订阅可用；服务器转接尚未配置或不可用。`),
        r &&
          n &&
          !n.connected &&
          (o += i
            ? ` 管理端当前为断开状态：服务器转接暂停，设备直连不受影响。`
            : ` 管理端当前为断开状态：可下载配置，但转接不会转发流量，需在连接总览先连接闪连。`),
        (e(`subscription-status`).textContent = o))
      let s = i || (r && n?.connected !== !1)
      ;((e(`subscription-badge`).textContent = s ? `可用` : g.enabled ? `待检查` : `未启用`),
        e(`subscription-badge`).classList.toggle(`off`, !s),
        (e(`subscription-url-fields`).hidden = !a.visible),
        (e(`subscription-full-url`).value = a.full),
        (e(`subscription-provider-url`).value = a.provider),
        (e(`subscription-direct-url`).value = a.directFull),
        (e(`subscription-direct-provider-url`).value = a.directProvider),
        (e(`subscription-url-note`).hidden = !a.visible),
        z(_),
        _ ||
          ((e(`subscription-copy-full`).disabled = !a.visible),
          (e(`subscription-copy-provider`).disabled = !a.provider),
          (e(`subscription-copy-direct`).disabled = !a.directFull),
          (e(`subscription-copy-direct-provider`).disabled = !a.directProvider),
          (e(`subscription-rotate`).disabled = !g.enabled),
          (e(`subscription-disable`).disabled = !g.enabled)))
    }
    async function V() {
      try {
        ;((g = await w(`/clash/subscription`)), B())
      } catch (t) {
        ;((e(`subscription-status`).textContent = t.message),
          (e(`subscription-badge`).textContent = `读取失败`),
          e(`subscription-badge`).classList.add(`off`))
      }
    }
    async function H(t) {
      if (
        (
          await i.copy(t).then(
            () => ({ copied: !0 }),
            () => ({ copied: !1 })
          )
        ).copied
      ) {
        C(`订阅链接已复制`)
        return
      }
      e(`subscription-url-fields`).hidden = !1
      let n =
        new Map([
          [g?.providerUrl, e(`subscription-provider-url`)],
          [g?.directFullUrl, e(`subscription-direct-url`)],
          [g?.directProviderUrl, e(`subscription-direct-provider-url`)]
        ]).get(t) || e(`subscription-full-url`)
      ;((n.value = t), n.focus(), n.select(), C(`无法写入剪贴板，请手动复制下方链接`))
    }
    function U(e, t) {
      if (!e) return t
      let n = new Date(e)
      return Number.isNaN(n.getTime())
        ? t
        : new Intl.DateTimeFormat(`zh-CN`, { dateStyle: `short`, timeStyle: `short` }).format(n)
    }
    function W() {
      if (!v) return
      let t = e(`refresh-schedule-form`)
      ;((t.enabled.checked = !!v.enabled),
        (t.intervalMinutes.value = v.intervalMinutes || 360),
        (e(`refresh-next`).textContent = U(v.nextRunAt, `未安排`)),
        (e(`refresh-last-success`).textContent = U(v.lastSuccessAt, `尚未执行`)),
        (e(`refresh-schedule-status`).textContent = v.lastError
          ? `最近一次刷新失败：${v.lastError}`
          : v.enabled
            ? `自动刷新已启用。`
            : `自动刷新未启用。`),
        (e(`refresh-schedule-status`).className = v.lastError ? `form-error` : `caption`))
    }
    async function G() {
      try {
        ;((v = await w(`/account/refresh/schedule`)), W())
      } catch (t) {
        e(`refresh-schedule-error`).textContent = t.message
      }
    }
    async function K() {
      try {
        let t = await w(`/network`),
          n = e(`bind-address`)
        n.replaceChildren()
        for (let e of t.addresses) {
          let t = N(`option`, ``, `${e.address} · ${e.interface}`)
          ;((t.value = e.address), n.append(t))
        }
        for (let [n, r] of Object.entries(t.proxy)) e(`proxy-form`).elements[n].value = r
      } catch (e) {
        C(e.message)
      }
    }
    async function q(t) {
      ;((e(`connection-toggle`).disabled = !0), (e(`reconnect`).disabled = !0))
      try {
        ;(j(await T(`/connection`, { action: t })),
          await R(),
          C(t === `disconnect` ? `闪连已断开` : `连接操作已完成`))
      } catch (e) {
        ;(C(e.message), await M())
      }
    }
    async function J(e) {
      if (!n) return
      let t = `${n.proxy.address}:${e === `http` ? n.proxy.httpPort : n.proxy.socksPort}`
      try {
        ;(await i.copy(t), C(`代理地址已复制`))
      } catch {
        C(`复制已取消`)
      }
    }
    async function Y(e) {
      let t = await T(`/nodes/select`, { id: e })
      return (
        (a = t.selected),
        (r = t.nodes),
        L(),
        await M(),
        C(n?.connected ? `节点已切换` : `节点已保存，下次连接时使用`),
        { selected: t.selected, active: t.active }
      )
    }
    async function X(e) {
      let t = await w(`/network`, { method: `PUT`, body: JSON.stringify(e) })
      return (
        await M(),
        await K(),
        C(t.active ? `代理设置已保存并生效` : `代理设置已保存，连接闪连后自动启用`),
        t
      )
    }
    ;(t(`account-form`, async (t) => {
      t.preventDefault()
      let n = t.currentTarget,
        r = n.querySelector(`button`)
      ;((r.disabled = !0), (r.textContent = `正在登录…`), (e(`account-error`).textContent = ``))
      try {
        let e = await T(`/account/login`, {
          username: n.username.value,
          password: n.password.value,
          proxy: n.proxy.value.trim()
        })
        ;((n.password.value = ``),
          await M(),
          C(e.canConnect ? `闪连账号登录成功` : `账号已登录，请检查有效期和节点资料。`))
      } catch (t) {
        e(`account-error`).textContent = t.message
      } finally {
        ;((r.disabled = !1), (r.textContent = `登录闪连`))
      }
    }),
      t(`refresh-schedule-form`, async (t) => {
        t.preventDefault()
        let n = t.currentTarget,
          r = e(`refresh-schedule-save`)
        ;((r.disabled = !0), (e(`refresh-schedule-error`).textContent = ``))
        try {
          ;((v = await w(`/account/refresh/schedule`, {
            method: `PUT`,
            body: JSON.stringify({
              enabled: n.enabled.checked,
              intervalMinutes: Number(n.intervalMinutes.value)
            })
          })),
            W(),
            C(v.enabled ? `自动刷新计划已保存` : `自动刷新已关闭`))
        } catch (t) {
          e(`refresh-schedule-error`).textContent = t.message
        } finally {
          r.disabled = !1
        }
      }),
      e(`admin-logout`).addEventListener(`click`, async () => {
        try {
          await T(`/session/logout`)
        } finally {
          D()
        }
      }),
      e(`refresh`).addEventListener(`click`, async () => {
        ;(await M(), o === `account` && (await G()))
      }),
      e(`nodes-refresh`).addEventListener(`click`, R),
      e(`node-search`).addEventListener(`input`, L),
      e(`country-filter`).addEventListener(`change`, L),
      e(`delay-sort`).addEventListener(`change`, L),
      e(`nodes-test`).addEventListener(`click`, () =>
        I(
          P().map((e) => e.id),
          !0
        )
      ),
      e(`nodes-test-stop`).addEventListener(`click`, () => {
        y && ((y.stopped = !0), F())
      }),
      t(`subscription-form`, async (t) => {
        if ((t.preventDefault(), _)) return
        let n = t.currentTarget
        ;(z(!0), (e(`subscription-error`).textContent = ``))
        try {
          ;((g = await w(`/clash/subscription`, {
            method: `PUT`,
            body: JSON.stringify({
              enabled: n.enabled.checked,
              server: n.server.value.trim(),
              port: Number(n.port.value),
              tls: n.transport.value === `tls`,
              rules: p(n),
              script: n.globalScript.value
            })
          })),
            B(),
            C(
              g.enabled
                ? `订阅与规则已保存，请在客户端更新订阅`
                : `设置与规则已保存，订阅下载未启用`
            ))
        } catch (t) {
          e(`subscription-error`).textContent = t.message
        } finally {
          z(!1)
        }
      }),
      e(`subscription-copy-full`).addEventListener(`click`, () => g?.fullUrl && H(g.fullUrl)),
      e(`subscription-copy-provider`).addEventListener(
        `click`,
        () => g?.providerUrl && H(g.providerUrl)
      ),
      e(`subscription-copy-direct`).addEventListener(
        `click`,
        () => g?.directFullUrl && H(g.directFullUrl)
      ),
      e(`subscription-copy-direct-provider`).addEventListener(
        `click`,
        () => g?.directProviderUrl && H(g.directProviderUrl)
      ),
      e(`subscription-rotate`).addEventListener(`click`, async () => {
        if (!_) {
          z(!0)
          try {
            ;((g = await T(`/clash/subscription/rotate`)), B(), C(`订阅链接已重置`))
          } catch (e) {
            C(e.message)
          } finally {
            ;(z(!1), B())
          }
        }
      }),
      e(`subscription-disable`).addEventListener(`click`, async () => {
        if (!_) {
          z(!0)
          try {
            ;((g = await w(`/clash/subscription`, { method: `DELETE`, body: `{}` })),
              B(),
              C(`订阅下载已关闭`))
          } catch (e) {
            C(e.message)
          } finally {
            ;(z(!1), B())
          }
        }
      }),
      e(`connection-toggle`).addEventListener(`click`, () =>
        q(n?.connected ? `disconnect` : `connect`)
      ),
      e(`reconnect`).addEventListener(`click`, () => q(`reconnect`)),
      e(`check`).addEventListener(`click`, async () => {
        ;((e(`check`).disabled = !0), (e(`network-result`).textContent = `正在验证代理网络…`))
        try {
          let t = await T(`/connection/check`)
          e(`network-result`).textContent = t.ok
            ? `代理网络正常 · ${t.duration} ms`
            : `代理网络暂不可用，请检查连接或更换节点。`
        } catch (t) {
          e(`network-result`).textContent = t.message
        } finally {
          e(`check`).disabled = !1
        }
      }),
      e(`copy-http`).addEventListener(`click`, () => J(`http`)),
      e(`copy-socks`).addEventListener(`click`, () => J(`socks`)),
      document
        .querySelectorAll(`[data-view]`)
        .forEach((e) => e.addEventListener(`click`, () => k(e.dataset.view))),
      document
        .querySelectorAll(`[data-goto]`)
        .forEach((e) => e.addEventListener(`click`, () => k(e.dataset.goto))),
      t(`proxy-form`, async (t) => {
        t.preventDefault()
        let n = t.currentTarget,
          r = e(`proxy-save`)
        ;((r.disabled = !0), (r.textContent = `正在应用…`), (e(`proxy-error`).textContent = ``))
        try {
          await X({
            address: n.address.value,
            httpPort: Number(n.httpPort.value),
            socksPort: Number(n.socksPort.value),
            allowedSubnet: n.allowedSubnet.value.trim()
          })
        } catch (t) {
          e(`proxy-error`).textContent = t.message
        } finally {
          ;((r.disabled = !1), (r.textContent = `保存并应用`))
        }
      }))
    async function Z() {
      try {
        let t = await w(`/session`)
        ;((e(`server-address`).textContent = t.endpoint || `未配置`),
          t.authenticated
            ? (await O(), await R(), k(`overview`))
            : (D(), (e(`admin-error`).textContent = `尚未配置连接。`)))
      } catch (t) {
        ;(D(), (e(`admin-error`).textContent = t.message))
      }
    }
    ;(e(`retry-connection`).addEventListener(`click`, Z),
      await Z(),
      e(`account-refresh`).addEventListener(`click`, async () => {
        let t = e(`account-refresh`)
        t.disabled = !0
        try {
          ;(await T(`/account/refresh`), await M(), await R(), await G(), C(`账号和节点已更新`))
        } catch (e) {
          C(e.message)
        } finally {
          t.disabled = !1
        }
      }))
  }
  ;((document.getElementById(`app`).innerHTML = e), m())
})()
