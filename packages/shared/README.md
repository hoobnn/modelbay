# @modelbay/shared

> Internal workspace package, not published to npm. Bundled into `modelbay`; not a public API.

Runtime-agnostic building blocks shared by the [Modelbay](../../README.md)
platform adapters. Every platform package imports the same implementation from
here instead of copying it; types come from `@modelbay/core`.

| Area             | Exports                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| HTTP transport   | `send`, `readJson`, `readText`, `withRetry`, `retryableFor`, `transportError`, `redact`                  |
| Chat             | `chatCompletion`, `chatExtras`, `requireSseDone`, `imageDataUrl`                                         |
| Provider calls   | `executeChat`, `executeImage`, `startVideoTask`, `executeEmbedding`, `jsonEvents`                        |
| Speech           | `connectSpeechSocket`                                                                                    |
| Model options    | `validateOptions`, `optionsValidator`, `optionKeys`, `pickOptions`, `optionDefault`                      |
| Model lists      | `openAiModelList`, `minimaxModelList`                                                                    |
| Media references | `readAsset`, `videoReferenceSources`, `videoReferences`, `downloadVoicePreview`                          |
| MCP tool fields  | `videoSchema`, `audioVideoFields`, `getJobSchema`, `recoverJobSchema`, `listJobsSchema`, `mapToolExtras` |
| Size math        | `ratioOf`, `sizeByArea`, `sizeByLongEdge`, `tierEdge`                                                    |

`src/execution.ts` binds a single submission to a platform transport and selects
the implementation for each operation. The default `ModelExecutor` lives under
`src/vercel/`, the only directory that imports the [Vercel AI SDK](https://ai-sdk.dev/docs).
It loads each implementation on demand.

This package is an internal dependency of the adapters. Application code should
import the public SDK from `modelbay` or an adapter from `modelbay/<platform>`.
The shared helpers can change independently of the public SDK.

The root export only uses APIs available in every runtime. The internal
`@modelbay/shared/node` entry contains the shared ASR frame codec and loads `ws` for binary speech connections and
`sharp` for image masks on demand. Each feature works without the other optional peer.

## License

MIT
