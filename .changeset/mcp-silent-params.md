---
"modelbay": patch
"@modelbay/mcp": patch
---

Fix MCP parameters that were changed or dropped without an error:

- Ark `generate_image` accepts `aspect_ratio`. Without it, the model now picks the ratio from the prompt. Previously a resolution tier such as `2K` always produced a square image.
- A model-specific option that the selected model does not support, such as `dynamic_range` on Kling, is now rejected before the request, with the models that support it. Unset, `false` and default values are still accepted.
- Doubao Speech `generate_audio` accepts `kind`, with `music` (default) and `sfx`. Sound effect requests were previously sent as music only.
