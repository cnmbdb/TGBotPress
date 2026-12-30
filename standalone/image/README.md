# Token 中转站生图（开发版）

仅在 image 分支独立发布，安装命令为 `npm i @tgbotpress/plugin-image@dev`。不随基座镜像分发。

服务端调用 `generateImage({ baseURL, apiKey, model }, prompt)`，使用管理员配置的可信 HTTPS 中转站根地址或 /v1 地址。返回图片 Buffer 或 HTTPS 图片地址。密钥只保存在服务端。

私聊命令为 `/image 画面描述`。宿主需将消息传给 `plugin.handleMessage(message, { config, authorize, reply, sendPhoto })`。config 即上述配置，authorize(userId) 负责权限和额度，reply(text) 和 sendPhoto(bufferOrURL) 绑定当前会话。宿主负责更新去重，避免重复计费。当前 main 尚未注册此插件，单独安装不会自动启用命令。
