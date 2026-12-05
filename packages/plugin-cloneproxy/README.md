# @tgbotpress/plugin-cloneproxy

TGBotPress 克隆/代理插件的可发布包。目前包含业务入口和宿主适配契约，主应用仍负责路由注册、数据库迁移、调度租约和页面加载。

## 入口

- `./revenue`：精确金额与分佣计算。
- `./settlement`：从主应用注入连接池、日志器和停止信号，执行收益结算。
- `./onboarding`：Telegram 私聊开户、余额支付、订单取消和入口按钮处理；克隆代理启用时，私聊回复会自动带上“克隆/代理”常驻按钮，即使原回复没有键盘。若后台键盘配置了 TG Emoji ID，入口按钮会携带对应的 `icon_custom_emoji_id`。
- `./token-intake`：Token 校验、机器人创建、配置复制和 Webhook 注册；必须注入宿主的配置复制、Webhook 地址和签名服务。
- `./admin-api`：管理 API；必须注入宿主身份认证、权限判断、数据库连接和生命周期服务。

命令 `cloneproxy`、名称包含“克隆/代理”的关键字回复及对应键盘会按机器人功能开关联动；关闭后不再发布/发送这些入口。用户客户端中已缓存的旧 Reply Keyboard 会在用户再次点击克隆入口时移除。

## 发布

包发布到 npmjs 的 `@tgbotpress` scope。合并到 `main` 后由仓库 `Publish plugin packages` GitHub Actions 发布新版本：

```sh
npm install @tgbotpress/plugin-cloneproxy
```

插件包版本由 `package.json` 与导出的 manifest 保持一致。安装插件的应用必须提供 `zod` peer dependency，并由宿主控制版本和来源。

## 安全边界

插件包不保存 GitHub 凭据、管理员会话、Webhook 密钥或 Bot Token。Token 接收和管理 API 的敏感能力必须由宿主显式注入；宿主负责权限、生命周期锁、审计和数据库事务。包内测试使用模拟 Telegram 请求和隔离数据库，不代表生产 Telegram 端到端验证。
