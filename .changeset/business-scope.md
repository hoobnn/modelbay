---
"modelbay": minor
"@modelbay/mcp": minor
---

Keep the scope to model calls and the resources they use. Account administration is removed:

- Doubao Speech: the `speech_console` tool, the `console-management` native operation and its signing helpers (`consoleAction`, `signedHeaders`, `CONSOLE_VERSIONS` and related exports). `VOLC_ACCESS_KEY_ID` and `VOLC_SECRET_ACCESS_KEY` are no longer read.
- DeepSeek: the `get_balance` tool and the `user-balance` native operation.
- MCP tools `speech_raw_request` (Doubao Speech) and `list_models` (Bailian, a duplicate of `list_declared_models`). `native('raw-request')` stays in the SDK.

`list_voices` on MiniMax and Bailian, and `get_voice` on Bailian, now query the platform, so cloned and designed voices are returned. They previously returned only voices from the bundled model declarations.

MiniMax `regenerate_video`, `list_video_tasks` and `upload_file`, and DeepSeek `upload_file`, no longer need an extra tool group. The combined server includes platform-specific tools by default; use `MODELBAY_MCP_PLATFORM_TOOLS` to narrow them.
