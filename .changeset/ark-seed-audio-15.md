---
'modelbay': patch
'@modelbay/mcp': patch
'@modelbay/cli': patch
---

方舟按量渠道接入 Doubao Seed Audio 1.5，支持文生音频、多模态参考生成、音频分轨和视频翻配。SDK 提供模型绑定的 `native` 操作，MCP 使用 `generate_audio`，CLI 使用 `generate --native audio-generation`。保留音轨说明、视频和原译文字幕，原有豆包语音默认模型不变。
