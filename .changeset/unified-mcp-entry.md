---
"modelbay": minor
"@modelbay/mcp": minor
---

Running `modelbay-mcp` without a platform now serves every platform that has a key. It lists one tool per task, finds models on demand with `find_models` and `describe_model`, and rejects parameters the selected model does not support. `modelbay-mcp <platform>` keeps its existing tools. Previously the command without arguments printed the platform list, which is now under `--help`.

Bailian `generate_image` accepts `aspect_ratio`, and Ark `generate_image` accepts `n` for models that return image sets. The SDK exports `modelVendor()`.
