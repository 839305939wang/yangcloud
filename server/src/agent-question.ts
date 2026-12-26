// Structured clarification is a terminal tool call: the model proposes bounded questions,
// the Runtime validates them, and the host simply self-hosts the schema for tools capable postures.
export const ASK_USER_QUESTION_TOOL_DEFINITION = {
  name: 'AskUserQuestion',
  description: '向用户显示 1–4 个结构化问题，每个含 2–6 个清楚选项。仅在缺少决定结果的关键事实、偏好或必须在互斥方案间取舍，且无法从上下文或工具推断时使用。必须单独调用；成功调用后本轮会结束并等待用户回答，不会继续编造答案或替用户选择。',
  parameters: {
    type: 'object',
    properties: {
      questions: {
        type: 'array', minItems: 1, maxItems: 4,
        description: '需要用户确认的问题，最多 4 个。只问真正影响下一步行动的内容。',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string', description: '具体、自包含的问题；不超过 500 个字符。' },
            header: { type: 'string', description: '可选的短主题，不超过 40 个字符。' },
            multiSelect: { type: 'boolean', description: '用户是否可以选择多个选项；默认 false。' },
            options: {
              type: 'array', minItems: 2, maxItems: 6,
              description: '互不重复的具体选项，最多 6 个。用户仍可自行填写回答。',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string', description: '简洁选项名，不超过 120 个字符。' },
                  description: { type: 'string', description: '可选的说明或权衡，不超过 500 个字符。' },
                },
                required: ['label'],
              },
            },
          },
          required: ['question', 'options'],
        },
      },
    },
    required: ['questions'],
  },
} as const;