---
'modelbay': patch
'@modelbay/mcp': patch
---

按 2027-01-01 的官方文档同步百炼。

- 新增 `qwen-image-3.5`，按量、百炼套餐和千问套餐都可用。最多 10 张参考图，支持持续编辑（`consistent_edit`）和透明背景（`force_rgba`），不支持反向提示词。
- 新增 `bailian:qwen-audio-4-tts`，可指定合成时长（`duration`），也可组合两个复刻音色的音色与韵律。支持声音复刻，不支持声音设计。
- 新增 `bailian:qwen-audio-4-asr`，支持 153 个语种和说话人分离（`diarization_enabled`）。
- `language` 接受 `zh-sh`、`zh-cmn-tw` 这类方言和口音代码。
- 修复 Qwen-Audio-TTS 和 CosyVoice 忽略 `speed` 的问题，现在会换算成官方的 `rate`。
- 修复 MCP 合成语音时丢弃平铺专属参数（如 MiniMax 的 `emotion`）的问题。
- 更正 `kimi-k3.1-pro` 的说明，官方现已支持视频输入。
