---
'modelbay': patch
'@modelbay/mcp': patch
---

MiniMax 新增按量版 `MiniMax-M4-Highspeed` 和 `DeepSeek-Flash`，MCP 提供 `chat` 工具。对话请求按模型校验思考模式、图片和输出上限，固定的采样参数不再发送。

百炼按量和 Token Plan 支持分别指定 DeepSeek V4.1 Flash 的 `1017` 和 `1214` 快照。DeepSeek 官方渠道的 `deepseek-flash` 更新为 1214 版。方舟 Agent Plan 新增 `minimax-m4` 和 `deepseek-v4.1-flash-1214`，更新看图能力与 Kimi K2.8 Preview 的输出上限，已下线的 `ark-plan:kimi-k3` 请迁移到 `ark-plan:kimi-k3.1-pro`。默认模型不变。
