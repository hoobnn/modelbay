---
'modelbay': patch
'@modelbay/mcp': patch
---

MiniMax Chat Completions 支持通过 SDK 的 `input.tools` 声明函数、接收并行调用并回传工具结果。可选的思考字段只在同模型续传。MCP 的 `chat` 继续返回最终回答，收到自定义工具参数时会提示使用 SDK。
