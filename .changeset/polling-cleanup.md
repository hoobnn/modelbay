---
"modelbay": patch
"@modelbay/mcp": patch
---

Reuse `pollJob` for SDK and MCP task queries. Release abort listeners after each wait, skip submissions when the signal is already aborted, and stop scheduling queries once the wait budget expires. An SDK timeout keeps the pending job in the configured store. MCP status checks with zero wait still perform one query.
