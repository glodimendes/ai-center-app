/** The gate for a mail run on the Gmail source: what is still missing, or null. */
export function gmailGate(s: { connected: boolean; trainingOff?: boolean }): string | null {
  const missing = [!s.connected && 'connect Gmail', !s.trainingOff && 'tick "I have turned off model training for this Claude account"'].filter(Boolean)
  return missing.length ? `Gmail source not ready: ${missing.join(' and ')} (Settings → Mail).` : null
}
