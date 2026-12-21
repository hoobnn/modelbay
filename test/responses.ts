/** OpenAI 适配器与 MCP 工具共用的离线 Responses 事件。 */
export function sse(frames: unknown[], done = false): Response {
  const text =
    frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') + (done ? 'data: [DONE]\n\n' : '')
  return new Response(text, { headers: { 'Content-Type': 'text/event-stream' } })
}

export const responsesSse = (terminal = true) =>
  sse([
    { type: 'response.created', response: { id: 'r1', created_at: 1, model: 'gpt-6.1-sol' } },
    {
      type: 'response.output_item.added',
      output_index: 0,
      item: { id: 'm1', type: 'message', role: 'assistant', content: [] },
    },
    {
      type: 'response.content_part.added',
      item_id: 'm1',
      output_index: 0,
      content_index: 0,
      part: { type: 'output_text', text: '', annotations: [] },
    },
    {
      type: 'response.output_text.delta',
      item_id: 'm1',
      output_index: 0,
      content_index: 0,
      delta: 'hi',
    },
    ...(terminal
      ? [
          {
            type: 'response.completed',
            response: {
              id: 'r1',
              created_at: 1,
              model: 'gpt-6.1-sol',
              status: 'completed',
              output: [],
              usage: { input_tokens: 3, output_tokens: 1 },
            },
          },
        ]
      : []),
  ])
