---
"modelbay": minor
"@modelbay/mcp": minor
---

Add pay-as-you-go `happywan`, `happywan-prime` and `decision-model` on the `bailian` channel, and MiniMax speech recognition with `asr-1.0`. The decision model requires a workspace host, and a missing workspace ID is reported before the request.

When both pay-as-you-go and Token Plan keys are configured, `make_decision` and an unprefixed `happywan` now prefer the `bailian` channel, like other shared models. Use a `bailian-plan:` or `qwen-plan:` prefix to stay on a subscription.
