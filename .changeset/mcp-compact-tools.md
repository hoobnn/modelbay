---
'@modelbay/mcp': patch
---

MCP 服务默认精简工具清单，保留调用参数和约束。通过 `get_tool_help` 按需查询完整说明和输入 schema，`list_declared_models` 支持按关键词和渠道筛选。可用 `MODELBAY_MCP_TOOLS` 限定当前连接的工具，或用 `MODELBAY_MCP_TOOL_DETAIL=full` 展开完整说明。修正了无关模型参数混入帮助、任务查询等工具的问题。
