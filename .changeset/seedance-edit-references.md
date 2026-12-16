---
'modelbay': patch
'@modelbay/mcp': patch
---

修正 Seedance 2.5 和 Flash 编辑任务对辅助视频的时长校验。待编辑的视频至少 4 秒，辅助视频可以短至 2 秒。SDK 在上传前检查已知时长的素材，MCP 的模型说明同步列出编辑和总时长限制。
