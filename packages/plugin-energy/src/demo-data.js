export const energyDemoData = Object.freeze({
  platforms: [
    { title: 'NL-API 平台', fields: [['轮询组', 'A 组'], ['API 用户', 'demo_energy_user'], ['余额', '0 TRX'], ['API 密钥', '未配置'], ['状态', '示例 · 未启用']] },
    { title: '自质押平台', fields: [['轮询组', 'B 组'], ['钱包地址', 'TDEMO-WALLET-001'], ['可用能量', '0'], ['余额预警', '50 TRX'], ['状态', '示例 · 未启用']] },
  ],
  bots: [
    { title: '示例机器人配置', fields: [['机器人', '@demo_energy_bot（未绑定）'], ['轮询组', 'A 组'], ['收能地址', 'TDEMO-RECEIVE-001'], ['自动托管', '关闭'], ['笔数套餐', '关闭']] },
  ],
  packages: [
    { title: '基础能量套餐', fields: [['能量数量', '65,000'], ['租期', '1 天'], ['售价', '示例价格'], ['机器人', '示例机器人（未绑定）'], ['状态', '示例 · 未上架']] },
    { title: '进阶能量套餐', fields: [['能量数量', '131,000'], ['租期', '3 天'], ['售价', '示例价格'], ['机器人', '示例机器人（未绑定）'], ['状态', '示例 · 未上架']] },
  ],
  orders: [
    { title: '已完成订单样例', fields: [['订单号', 'DEMO-ENERGY-ORDER-001'], ['用户', 'TG_DEMO_001'], ['能量', '65,000'], ['收能地址', 'TDEMO-RECEIVE-001'], ['状态', '演示完成']] },
  ],
  trades: [
    { title: 'USDT 入账样例', fields: [['交易 Hash', 'DEMO_TX_USDT_001'], ['币种 / 金额', 'USDT · 10.00'], ['发送地址', 'TDEMO-SENDER-001'], ['接收地址', 'TDEMO-RECEIVER-001'], ['处理状态', '演示成功']] },
    { title: 'TRX 入账样例', fields: [['交易 Hash', 'DEMO_TX_TRX_001'], ['币种 / 金额', 'TRX · 2.50'], ['发送地址', 'TDEMO-SENDER-002'], ['接收地址', 'TDEMO-RECEIVER-002'], ['处理状态', '演示待处理']] },
  ],
  quickOrders: [
    { title: '快捷订单样例', fields: [['订单号', 'DEMO-QUICK-ORDER-001'], ['用户', 'TG_DEMO_001'], ['能量 / 租期', '65,000 · 1 天'], ['支付方式', 'TRX（示例）'], ['状态', '演示完成']] },
  ],
  trusteeship: [
    { title: '智能托管样例', fields: [['用户', 'TG_DEMO_001'], ['监控钱包', 'TDEMO-WALLET-002'], ['单次能量', '65,000'], ['累计购买', '0'], ['状态', '演示 · 未启用']] },
  ],
  bishu: [
    { title: '笔数能量样例', fields: [['用户', 'TG_DEMO_002'], ['钱包地址', 'TDEMO-WALLET-003'], ['已购买次数', '2'], ['最大次数', '10'], ['状态', '演示记录']] },
  ],
  bindConfig: [
    { title: '绑 A 送 N 配置样例', fields: [['单次发放', '65,000 能量'], ['激活门槛', '0 TRX'], ['每日上限', '9,999'], ['审核', '关闭'], ['状态', '仅示例，未保存']] },
  ],
  bindings: [
    { title: '绑定关系样例', fields: [['用户', 'TG_DEMO_003'], ['A 地址', 'TDEMO-A-ADDRESS'], ['N 地址', 'TDEMO-N-ADDRESS'], ['绑定状态', '演示绑定'], ['链上操作', '未执行']] },
  ],
  grants: [
    { title: '能量发放样例', fields: [['发放单号', 'DEMO-GRANT-001'], ['用户', 'TG_DEMO_003'], ['发放数量', '65,000'], ['审核状态', '演示待审核'], ['交易 Hash', '未发起']] },
  ],
})
