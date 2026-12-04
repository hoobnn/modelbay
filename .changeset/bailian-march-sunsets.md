---
"modelbay": minor
---

百炼的五个模型将于 2027 年 3 月 1 日下线。同步语音识别默认改用 `qwen-audio-3.1-asr-flash`，返回带时间戳的句子。依赖旧模型的语种、情绪或 ITN 字段时，须在停服前显式指定 `qwen3-asr-flash`。视频编辑和数字人对口型须显式传入模型，停服前仍可分别指定 `happyhorse-1.0-video-edit` 和 `wan2.2-s2v`。
