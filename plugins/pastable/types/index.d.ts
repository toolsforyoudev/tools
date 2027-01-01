declare module 'claude-code' {
  interface PluginState {
    /** `reply`: markdown of the last turn's reply that holds tables, or ''. */
    pastable: { reply: string }
  }
}
