---
'modelbay': patch
'@modelbay/mcp': patch
---

按 2026-12-25 的官方文档同步 MiniMax、DeepSeek 和 OpenAI。

- MiniMax H3 系列视频支持用 `audio` 选择是否生成音频；H3、H3-Highspeed 和 H3-Lite 可以只传尾帧，H3-Max 的尾帧须与首帧成对；H3-Max 新增 `prompt_expansion_mode`。
- MiniMax H3 参考模式省略画幅时按官方默认用 `adaptive`，由参考素材决定比例；H3-Lite 不支持，仍用 16:9。
- MiniMax 视频再生成的 `parameters` 支持 `generate_audio`。
- DeepSeek 联网搜索的 `query` 和 `ori_question` 上限改为 10000 字符。
- OpenAI 对话的默认模型改为 `openai:gpt-6.3-astra`。它不支持 `ultrafast`，需要该档位时请显式选择 `openai:gpt-6.2-astra`。
