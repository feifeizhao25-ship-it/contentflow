/**
 * Voice provider switch. NEXT_PUBLIC_VOICE_PROVIDER.
 * Unset, empty, off, or system: no remote vendor. Browser speech stays.
 * Any other name is recorded and still not called. The vendor is not chosen.
 */
export interface VoiceProviderDecision {
  remoteEnabled: false;
  requested: string;
  note: string;
}

export function decideVoiceProvider(raw: string | undefined | null): VoiceProviderDecision {
  const requested = (raw ?? '').trim();
  const off = requested === '' || /^(off|false|0|system)$/i.test(requested);
  if (off) {
    return {
      remoteEnabled: false,
      requested: '',
      note: 'No voice provider is enabled. No voice service is called.',
    };
  }
  return {
    remoteEnabled: false,
    requested,
    note: 'A voice provider name is set, but no provider is selected. No voice service is called.',
  };
}

export function speechRoutes(routes: readonly string[], decision: VoiceProviderDecision): readonly string[] {
  return decision.remoteEnabled ? routes : [];
}
