/**
 * 语音供应商开关。环境变量 NEXT_PUBLIC_VOICE_PROVIDER。
 * 未设置、空、off、system：远程供应商关闭，只用浏览器语音识别；朗读仍按国内规则不请求境外通道。
 * 写成任何供应商名字：也不发请求。具体供应商待主人选定。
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
      note: '语音供应商未启用，不向语音服务发请求。',
    };
  }
  return {
    remoteEnabled: false,
    requested,
    note: '已填写语音供应商名称，但供应商未选定，不会向任何语音服务发请求。',
  };
}

/** 开关关闭时丢掉全部朗读地址，包括调用方传入的列表。 */
export function speechRoutes(routes: readonly string[], decision: VoiceProviderDecision): readonly string[] {
  return decision.remoteEnabled ? routes : [];
}
