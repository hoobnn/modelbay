---
"modelbay": minor
"@modelbay/mcp": minor
---

Add third-party image and video models resold by Bailian: Kling 4.0 and 3.0 Turbo, PixVerse V7 and C1, Vidu Q3, Q4 Preview and image models, and `MiniMax/MiniMax-H3`. Activate each vendor in the Bailian console first. A task that fails because the vendor is not activated now returns an `auth` error with that instruction.

Model-specific options listed in the Bailian `generate_image` and `generate_video` schemas, such as `enable_sequential`, now take effect when passed directly. They were silently ignored unless placed in `parameters`.

Add OpenAI embeddings with `text-embedding-3-small` and `text-embedding-3-large`, including an `embed` tool in the MCP server.
