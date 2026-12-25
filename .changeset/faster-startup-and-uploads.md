---
'modelbay': patch
'@modelbay/mcp': patch
'@modelbay/cli': patch
---

- MCP 和 CLI 启动更快：能力参数 schema 只转换一次，命令行入口使用 Node 的编译缓存（可用 `NODE_DISABLE_COMPILE_CACHE=1` 关闭）。
- 统一 MCP 入口按工具和模型复用参数校验器，不再每次调用都重新编译。
- 素材的 Base64 编解码优先用运行时的原生实现，没有时分块编码。
- 百炼和方舟的多个本地参考素材同时上传，顺序和提交前的检查不变。
