type Shortcut = Pick<KeyboardEvent, 'metaKey' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'key' | 'repeat'>

export function isChatShortcut(event: Shortcut) {
  return event.metaKey && !event.shiftKey && !event.ctrlKey && !event.altKey && event.key === 'j' && !event.repeat
}

export function chatPrompt(turns: { question: string; answer?: string }[], question: string, context?: string) {
  const history = turns.slice(-4).map((turn) => ({ user: turn.question, assistant: turn.answer }))
  while (history.length) {
    const prompt = JSON.stringify({ history, context, question })
    if (prompt.length <= 24_000) return prompt
    history.shift()
  }
  return JSON.stringify({ context, question })
}

export type ChatDecision = { title: string; outcome: string }

export function reportChatDecision(source: string | undefined, title: string, outcome: string) {
  if (source !== 'Chat') return
  window.dispatchEvent(new CustomEvent<ChatDecision>('chat-decision', { detail: { title, outcome } }))
}
