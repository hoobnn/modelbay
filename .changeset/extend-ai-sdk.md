---
"modelbay": patch
"@modelbay/cli": patch
"@modelbay/mcp": patch
---

Load the default executor on demand and allow per-operation overrides through `createModelbay`, `createAdapterContext` and MCP `startServer`. Export `createCliDeps` for custom CLI hosts. Model listing and tool discovery work without loading AI SDK modules.

Use the Vercel AI SDK for MiniMax chat, OpenAI and Seedream image generation, standard Bailian text embeddings, and supported Seedance and Wan video submissions. Keep subscription routing and task recovery on the original channel. Handle SDK warnings per call and reject truncated streams that contain a literal `[DONE]` in their text.
