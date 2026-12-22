---
"modelbay": minor
"@modelbay/mcp": minor
---

The combined MCP server has one `list_voices` tool for cloned and designed voices on MiniMax, Bailian and Doubao Speech, replacing four platform-specific tools. DeepSeek speech and transcription are now part of `generate_speech` and `transcribe_audio` as `deepseek:speech` and `deepseek:transcribe`. DeepSeek file management and FIM remain available with `modelbay-mcp deepseek` only.

DeepSeek MCP tools that take a `file` accept a local path or URL, and `filename` is optional in that case.
