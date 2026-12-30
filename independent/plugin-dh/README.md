# 群组频道导航

独立开发包，未注册宿主事件。调用 navigation(text, entries) 返回 Telegram 消息参数或 null。
每条记录提供 type（group 或 channel）、title、username（不带 @），enabled 为 false 时隐藏。
支持 /dh、/nav 和空格后的关键词，每次最多显示 20 项。
推送 dh 分支时由 GitHub Actions 发布 dh-dev 预览包，需配置 NPM_TOKEN。
