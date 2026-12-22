---
name: modelbay-audio
description: 用 Modelbay 合成配音、旁白或多角色语音，生成播客、音乐或音效，分离音轨或翻配视频时使用。
metadata:
  modelbay-entry-tools: text_to_speech generate_speech synthesize_speech generate_audio generate_podcast music_generation
  modelbay-related-tools: list_voices get_voice get_tool_help list_declared_models find_models describe_model
---

# 生成音频

1. 查[工具清单](references/tools.md)，根据任务选择配音、播客或音乐工具。给定逐字稿时用语音合成工具。需要根据自然语言编排多角色语音或音乐时，查目标生成工具的用法。
2. 对照 schema 提供原文或提示词。指定音色时，核对所选平台和模型接受的音色 ID 或参考音频形态。工具有音色目录时可以先查询。
3. 需要参考生成、分轨或视频翻配时，先检查当前连接的 `generate_audio` 是否支持对应字段。参考素材按提示词顺序排列。分轨时说明希望分离或合并哪些声音。翻配时确认目标语言和字幕来源，按工具说明省略提示词。
4. 同步任务直接交付文件。保留每条音轨的说明，分别标明原文和译文字幕。请求超时先核实是否已受理，避免重复扣费。
5. 用户指定格式或输出目录时，使用工具提供的字段。结果可能返回本地路径、链接或 MCP 音频内容，按实际结果交付。
