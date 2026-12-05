# 远程访问

主服务默认只监听 `127.0.0.1`，保留本机 Host、Origin 和写操作确认检查。源码包含 `server/lan-gateway-main.ts`、`server/vpn-gateway-main.ts`、`server/remote-bridge-main.ts` 及 `tools/remote-access/` 网关工具；网络地址、证书和凭据由使用者配置。

LAN/VPN 应绑定自己的私有地址，并限制允许的客户端。独立 HTTPS 网关负责登录和会话，再经受限 SSH 隧道转发到本机桥接入口。SSE 继续流式传输，不用缓冲压缩替代实时事件。

首次生成自己网关的独立登录配置，先设置 `DELIVERY_REMOTE_ORIGIN`（自己的 HTTPS origin）与 `DELIVERY_REMOTE_USERNAME`，再执行：

```sh
node tools/remote-access/create-credentials.mjs
```

凭据默认生成到当前用户 `~/.config/delivery-remote`，目录权限 `0700`、文件权限 `0600`，不输出密码。可用 `DELIVERY_REMOTE_CONFIG_DIR` 指定自己的目录。`DELIVERY_REMOTE_UPSTREAM_PORT`、`DELIVERY_REMOTE_UPSTREAM_HOST`、`DELIVERY_REMOTE_CERT` 和 `DELIVERY_REMOTE_KEY` 控制本机上游、证书和密钥。

部署模板在 `tools/remote-access/`。替换为自己的主机、服务用户、证书和隧道配置，先验证登录、未登录拒绝、同源检查、SSE 和远端读取，再用于工作。运行 `node --test tools/remote-access/gateway.test.mjs` 可检查网关协议保护；本仓库没有为接收方部署外网服务。

## 项目级启动 wss-tunnel（不改 Vue 业务代码）

项目提供 `pnpm tunnel` 和 `pnpm start:tunnel`，由独立子进程运行 `tunnel-client`，无需在前端加入认证头或改造业务接口。

1. 将支持 Basic/Bearer 的客户端放到 `.local/tunnel/tunnel-client`，或在配置中设置 `TUNNEL_CLIENT_BIN`。
2. 复制 `tunnel.env.example` 为 `.env.tunnel`，配置服务器、名称和连接账号。`.env.tunnel` 与 `.local/` 已被 Git 忽略；不要把密码或 Token 写入模板。
3. 将公网访问密码写入 `.local/tunnel/access-password`（文件只含密码，建议权限 600）。连接服务器的账号密码由客户端在终端隐藏输入，也可以独立配置 `TUNNEL_PASSWORD_FILE`；它与公网 Basic 密码不同。

```sh
pnpm tunnel --check    # 检查配置、客户端版本和本地健康状态，不连接公网
pnpm tunnel            # 工作台已经运行时使用
# 或，工作台未运行时：先 pnpm build，再执行
pnpm start:tunnel      # 启动工作台，健康检查通过后建立隧道
```

客户端输出公网 URL，浏览器访问时输入 `TUNNEL_ACCESS_BASIC_USERNAME` 与密码文件中的访问密码。Bearer 可通过 `TUNNEL_ACCESS_BEARER_TOKEN_FILE` 配置，两种方式同时配置时任一种通过即可。脚本要求至少配置一种访问认证，不会无认证地暴露工作台。

远端不可达或连接中断时，本地工作台可继续使用。隧道客户端退出后，启动器默认每 30 秒重新连接一次，直至恢复。可在 `.env.tunnel` 设置 `TUNNEL_RETRY_INTERVAL_MS` 调整间隔（毫秒）。使用账号登录且需要无人值守重连时，请配置 `TUNNEL_PASSWORD_FILE`，否则客户端再次启动时可能需要重新输入密码。

`pnpm tunnel` 只管理隧道，按 Ctrl+C 会取消重试并保留已运行的本地服务。`pnpm start:tunnel` 同时启动本地工作台，按 Ctrl+C 会关闭本命令启动的两个进程。本地后端支持从页面安全重启。升级启动器后，新的重试策略从下次运行命令时生效。

隧道目标仅支持本机 HTTP(S) 根地址，默认 `http://127.0.0.1:5199`。启动模式使用目标端口作为工作台 PORT。相对路径以项目根目录为基准，环境变量优先于 `.env.tunnel`。

该集成负责启动与认证，不改变隧道传输协议。当前 wss-tunnel 的 5 MiB 整包限制、HTTP 30 秒超时、SSE 无法流式传输，仍然存在；不能将隧道连接成功视为整站远程功能通过验收。开发模式的 HMR 端口也不会自动映射，远程访问应使用构建模式。需要完整实时交互时继续使用本页前述支持流式转发的网关，或另行升级隧道层。

配置 `TUNNEL_PUBLIC_ORIGIN` 为实际公网 HTTPS 源站后，启动器会创建仅监听回环地址的临时桥接入口。桥接模式下由桥接入口统一执行 Basic/Bearer 认证，客户端不再重复消费和删除认证头；未认证请求返回 401 登录挑战。每次请求须通过原 Basic/Bearer 认证，浏览器请求须匹配精确公网来源，写请求必须带 Origin；校验后才转换为本机 Host/Origin，并移除访问凭据及转发头。不会自动补充操作确认标识，也不会放宽宿主或插件权限。桥接模式用于构建后的 HTTP 页面及 API，不提供开发用 WebSocket/HMR 转发。修改此配置或启动器后需重启隧道，无需重启工作台。
