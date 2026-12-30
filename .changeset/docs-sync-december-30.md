---
'modelbay': patch
'@modelbay/mcp': patch
---

按 2026-12-30 的官方文档同步方舟和 MiniMax。

- 方舟按量渠道新增 Kimi K3.2 Flash（`ark:kimi-k3-2-flash-261221`），支持看图、工具调用、结构化输出和联网搜索。不带前缀的 `kimi-k3.2-flash` 仍走套餐。
- 方舟 Agent Plan 新增 Seed Audio 1.5（`ark-plan:doubao-seed-audio-1.5`），需 Large 及以上套餐。只配套餐密钥时，MCP 也提供 `generate_audio`。
- 方舟视频翻配新增 `dubbing_config.loudness_mode`，可让译制音频与源视频响度一致。
- MiniMax M4 支持 `toolChoice: 'required'` 和 `parallel_tool_calls`，结构化输出会启用官方的 JSON 对象模式。其他 MiniMax 对话模型不支持强制调用工具。
