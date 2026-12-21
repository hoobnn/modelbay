# @modelbay/shared

> Internal workspace package, not published to npm. Bundled into `modelbay`; not a public API.

Runtime-agnostic building blocks shared by the [Modelbay](../../README.md)
platform adapters. Every platform package imports the same implementation from
here instead of copying it; types come from `@modelbay/core`.

| Area             | Exports                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| HTTP transport   | `send`, `readJson`, `readText`, `withRetry`, `retryableFor`, `transportError`, `redact` |
| Chat             | `chatCompletion`, `chatExtras`, `requireSseDone`, `imageDataUrl`                        |
| Provider calls   | `executeChat`, `executeImage`, `startVideoTask`, `executeEmbedding`, `jsonEvents`       |
| Model lists      | `openAiModelList`, `minimaxModelList`                                                   |
| Media references | `videoReferenceSources`, `videoReferences`, `downloadVoicePreview`                      |
| Size math        | `ratioOf`, `sizeByArea`, `sizeByLongEdge`, `tierEdge`                                   |

`src/execution.ts` binds a single submission to a platform transport and selects
the implementation for each operation. The default `ModelExecutor` lives under
`src/vercel/`, the only directory that imports the [Vercel AI SDK](https://ai-sdk.dev/docs).
It loads each implementation on demand.

This package is an internal dependency of the adapters. Application code should
import the public SDK from `modelbay` or an adapter from `modelbay/<platform>`.
The shared helpers can change independently of the public SDK.

Like `@modelbay/core`, it only uses APIs available in every runtime and has a
single root export.

## License

MIT
