---
"modelbay": minor
---

Remove the legacy plugin provider, canvas ports, and media composition APIs from the root export. Use `PlatformAdapter` and `AdapterContext` for provider integrations. Pass `AssetRef[]` to reference numbering and supply video options in `extra`.

`parseModelRef` now returns `{ channel, model }`. The SDK, CLI and MCP use billing channel prefixes and preserve custom model IDs containing version tags. See the [migration guide](https://github.com/hoobnn/modelbay/blob/main/docs/migration.md).
