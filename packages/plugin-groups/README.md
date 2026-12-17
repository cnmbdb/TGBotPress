# TGBotPress 群组管理

`@tgbotpress/plugin-groups` 是 [TGBotPress](https://github.com/cnmbdb/TGBotPress) 的内置 Telegram 群组管理插件。它提供群管中心、群组和用户列表、充值订单及交易视图，以及群消息管理相关任务。它不是可以单独运行的 Telegram 机器人。

## 开始使用

- **现有 TGBotPress 后台**：到「插件管理」找到「群组管理」。如果显示可更新，使用该卡片的更新按钮。安装 npm 包本身不会修改线上实例，也不会替代宿主的菜单、路由和权限配置。
- **开发宿主或集成测试**：在项目目录安装正式版：

  ```sh
  npm install @tgbotpress/plugin-groups
  ```

  需要 Node.js 22+、TGBotPress 1.x 兼容宿主，以及本包 `peerDependencies` 声明的 SDK 和前端依赖。包入口导出插件清单，另提供群组、用户、审核与任务等入口；由宿主提供数据库、会话认证和权限。独立安装不会自动注册后台页面或任务。

## 识别机器人已经加入的群

1. 进入「群组用户 → 群组列表 → 识别已有群组」。
2. 选择已经加入目标群的机器人，输入群组的负数 ID（例如 `-1001234567890`）。公开群也可以输入 `@群组用户名` 或公开 `https://t.me/...` 链接；私有邀请链接不可用于补录。
3. 点击「验证并收录」。系统向 Telegram 验证机器人仍是群成员，再新增或刷新记录。整个过程不会往群里发消息，也不用让机器人退群重加。

此操作限超级管理员，宿主还须启用 Telegram 操作。Telegram Bot API 不会返回机器人已加入的所有群，不能一次批量拉取历史群列表。如果更新后仍没有补录入口，请确认宿主前端包含新版群组页面。

## 群验证 Mini App

0.1.3 恢复抓娃娃界面；公开验证链接由 Webhook 域提供，管理后台继续受 Access 保护。请配合包含验证代理和抓娃娃资源的宿主镜像升级，单独更新 npm 不会添加代理路由或游戏资源。旧的 Telegram 按钮不会自动换地址。

## 开发与反馈

- [群组管理插件开发分支](https://github.com/cnmbdb/TGBotPress/tree/plugin/groups)
- [TGBotPress 插件开发文档](https://github.com/cnmbdb/TGBotPress/blob/main/docs/plugin-development.md)
- [反馈问题](https://github.com/cnmbdb/TGBotPress/issues)：建议附上插件版本、宿主版本和复现步骤，不要提交机器人 Token、私有群链接、验证码或用户隐私数据。

### 入群抓娃娃（0.1.6）

旧版宿主（1.0.x）需要先升级一次镜像，兼容 1.1.x 宿主后，群组插件可在「插件管理 → 更新」中独立升级。管理员后台继续走原来的 Access；入群验证通过公开验证域名在机器人的私聊 Mini App 中完成，不使用 Turnstile。群内按钮仅对这次入群的用户有效，其他人点击会收到提示。验证通过后清理群内验证提示和对应私信，不会删除入群通知。旧消息里的按钮无法自动变成新版按钮。

需要验证的入群申请先由机器人审批并禁言，随后在群内发布只允许该新人使用的按钮；新人点击后进入私聊完成抓娃娃。通过后解除本次验证加的禁言，并从 Telegram 读回发言权限。全群禁言和其他管理员的限权不会自动解除。

### 独立开发与更新（宿主 1.1.0 起）

- 群组管理、群管中心、用户、充值订单和交易的页面，以及入群验证 Worker、Mini App 和插件数据库升级都随 npm 包交付。宿主只负责登入鉴权、固定的路由、共享 UI 和进程管理。
- 群组插件只由 `plugin/groups` 的 GitHub Actions 发布；改插件目录并提升 `package.json` 与 `src/index.js` 的版本。普通插件迭代不需要构建或部署宿主镜像。保留 `runtimeApi: 1` 和已发布的导出接口。
- 修改运行代码或页面后，从仓库根执行 `npm run build:plugin:groups`，一起提交生成的运行文件、类型声明和 `assets/admin/`。插件样式可写在 `assets/admin/theme.css`，并限定在 `.tgbotpress-groups-plugin` 内。
- 数据库变更在插件 `migrations/` 新增编号 SQL 文件，并在 manifest 的 `migrations` 中列出；不要改已有文件。升级按顺序、事务执行并记校验值。包检查或迁移失败时不切换当前版本。
- Railway 用已有持久卷保存插件。镜像启动只初始化插件目录的权限，应用始终以 `node` 运行，不需要把应用改成 root。后台更新会在现有容器内短暂重启 Web/Worker 以加载插件，不会创建 Railway 部署；页面如仍显示旧版，刷新浏览器即可。当前热更新流程要求 `PLATFORM_PROCESS_MODE=all`，不适用于未协调的多副本部署。
