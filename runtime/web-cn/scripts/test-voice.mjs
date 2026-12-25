/**
 * 语音控件测试说明
 *
 * 国内网页不再请求 /api/ai/tts/openai、azure、elevenlabs。
 * 免费版不请求 /api/v1/ai/tts，改用浏览器中文语音。
 * 有云端朗读权益时先走境内接口，失败后再落到浏览器语音。
 * 没接境内语音且浏览器也不能朗读时说明「朗读服务未开通」，不说成设备没有中文语音。
 * 麦克风只走浏览器语音识别。日历和排期表不是 AI 正文，不放语音按钮。
 * 窄屏用卡片（max-md / md:hidden），宽屏编辑器把卡片边框收掉（md:border-0）。
 *
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-voice.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { joinVoiceText, resolveSpeechSource, CN_TTS_ROUTES, prepareSpeechText, stripExplicitAiLabel, hasChineseVoice, micRestrictionMessage, voiceLabelsZh, hasCloudTtsEntitlement, lookupCloudTtsEntitlement, resetCloudTtsEntitlementCache } = await import('../src/lib/voice-speech.ts');

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log(`  PASS ${name}`); }
  catch (error) { failures++; console.error(`  FAIL ${name}: ${error.message}`); }
}

function fakeFetch(routes) {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url) => {
      calls.push(url);
      const hit = routes[url];
      if (!hit) throw new Error('network');
      return hit;
    },
  };
}

const audioHit = {
  ok: true,
  status: 200,
  headers: { get: (name) => (name === 'content-type' ? 'audio/mpeg' : null) },
  arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
};
const unavailable = {
  ok: false,
  status: 501,
  headers: { get: () => 'application/json' },
  arrayBuffer: async () => new ArrayBuffer(0),
};

console.log('Voice speech tests');

await check('国内朗读不请求境外 TTS 路由', async () => {
  assert.deepEqual([...CN_TTS_ROUTES], ['/api/v1/ai/tts']);
  const voice = read('src/components/voice/VoiceControls.tsx');
  const speech = read('src/lib/voice-speech.ts');
  assert.match(speech, /朗读服务未开通/);
  assert.doesNotMatch(voice, /\/api\/ai\/tts\/(openai|azure|elevenlabs)/);
  const client = fakeFetch({});
  const plan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: ['/api/ai/tts/openai', '/api/ai/tts/azure', '/api/ai/tts/elevenlabs'],
    fetchImpl: client.fetchImpl,
    browserAvailable: true,
  });
  assert.equal(plan.source, 'browser');
  assert.deepEqual(client.calls, []);
});

await check('空文本不请求路由', async () => {
  const client = fakeFetch({});
  const plan = await resolveSpeechSource({ text: '  ', language: 'zh-CN', routes: CN_TTS_ROUTES, fetchImpl: client.fetchImpl, browserAvailable: true });
  assert.equal(plan.source, 'unavailable');
  assert.equal(client.calls.length, 0);
});

await check('境内路由返回音频才使用，501 不当成音频', async () => {
  const client = fakeFetch({ '/api/ai/tts/domestic': audioHit });
  const plan = await resolveSpeechSource({ text: '台灯教程', language: 'zh-CN', routes: ['/api/ai/tts/domestic'], fetchImpl: client.fetchImpl, browserAvailable: false });
  assert.equal(plan.source, 'tts-route');
  assert.equal(plan.route, '/api/ai/tts/domestic');
  const blocked = await resolveSpeechSource({ text: '台灯教程', language: 'zh-CN', routes: [], fetchImpl: client.fetchImpl, browserAvailable: false });
  assert.equal(blocked.source, 'unavailable');
});

await check('语音输入接在已有文字后面', () => {
  assert.equal(joinVoiceText('', ' 台灯教程 '), '台灯教程');
  assert.equal(joinVoiceText('主题', '教程'), '主题 教程');
  assert.equal(joinVoiceText('主题 ', '教程'), '主题 教程');
});

await check('创作工作室：宽屏收起卡片，窄屏保留卡片，麦克风在输入旁', () => {
  const studio = read('src/app/(main)/studio/page.tsx');
  const voice = read('src/components/voice/VoiceControls.tsx');
  assert.match(studio, /VoiceField/);
  assert.match(studio, /VoiceMicButton/);
  assert.match(studio, /SpeakButton/);
  assert.match(studio, /VoiceReadout/);
  assert.match(studio, /max-md:rounded-2xl/);
  assert.match(voice, /md:border-0/);
  assert.match(voice, /h-14 w-14 md:h-10 md:w-10/);
  assert.match(voice, /h-12 w-12 md:h-8 md:w-8/);
});

await check('内容库：桌面表格、窄屏卡片和预览都能朗读正文', () => {
  const page = read('src/app/(main)/contents/page.tsx');
  assert.match(page, /className="space-y-3 md:hidden"/);
  assert.match(page, /className="hidden md:block"/);
  assert.match(page, /SpeakButton compact text=\{readableMarkdown\(String\(record\.body\)\)\}/);
  assert.match(page, /VoiceMicButton/);
  assert.match(page, /columns=\{columns\}/);
  assert.match(page, /record\.body \? <SpeakButton compact text=\{readableMarkdown\(String\(record\.body\)\)\}/);
});

await check('排期和日历不是 AI 正文，不放语音按钮', () => {
  assert.doesNotMatch(read('src/app/(main)/schedule/page.tsx'), /VoiceMicButton|SpeakButton|voice-speech/);
  assert.doesNotMatch(read('src/app/(main)/calendar/page.tsx'), /VoiceMicButton|SpeakButton|voice-speech/);
});

await check('朗读前去掉显式标识和 Markdown，不改调用方原文', () => {
  const original = '【本内容由 AI 生成】\n# 标题\n**加粗** 和 [链接文字](https://example.com/a) `代码`';
  assert.equal(prepareSpeechText(original), '标题\n加粗 和 链接文字 代码');
  assert.equal(original.startsWith('【本内容由 AI 生成】'), true);
  assert.equal(prepareSpeechText('正文\n【本内容由 AI 生成】'), '正文');
  assert.equal(stripExplicitAiLabel('请保留【本内容由 AI 生成】这几个字'), '请保留【本内容由 AI 生成】这几个字');
  assert.equal(prepareSpeechText('【本内容由 AI 生成】'), '');
  const studio = read('src/app/(main)/studio/page.tsx');
  const contents = read('src/app/(main)/contents/page.tsx');
  assert.match(studio, /SpeakButton compact text=\{script\}/);
  assert.match(contents, /SpeakButton compact text=\{readableMarkdown\(String\(record\.body\)\)\}/);
  assert.match(read('src/components/ai-create/VariantBoard.tsx'), /SpeakButton compact/);
  assert.match(read('src/components/ai-create/PlatformVariantsCard.tsx'), /SpeakButton compact/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /title=\{label\}/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /朗读/);
  assert.doesNotMatch(studio, /prepareSpeechText|stripExplicitAiLabel/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /prepareSpeechText\(text\)/);
});

await check('额度用完时显示接口原文，并按所选音色请求', async () => {
  const quota = '本月朗读字数额度已用完，可升级套餐，或等下月恢复';
  const calls = [];
  const plan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: ['/api/v1/ai/tts'],
    browserAvailable: false,
    voice: 'neutral-male',
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return {
        ok: false,
        status: 400,
        headers: { get: () => 'application/json' },
        arrayBuffer: async () => new ArrayBuffer(0),
        text: async () => JSON.stringify({ error: { message: quota } }),
      };
    },
  });
  assert.equal(plan.source, 'unavailable');
  assert.equal(plan.message, quota);
  assert.equal(calls[0].body.voice, 'neutral-male');
  const voices = read('src/lib/voice-speech.ts');
  assert.match(voices, /中性女声/);
  assert.match(voices, /中性男声/);
  assert.match(voices, /female-shaonv|neutral-female/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /朗读音色/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /TTS_VOICE_OPTIONS/);
});

await check('没有中文语音时给出中文说明', () => {
  assert.equal(hasChineseVoice([]), false);
  assert.equal(hasChineseVoice([{ lang: 'en-US', name: 'Samantha' }]), false);
  assert.equal(hasChineseVoice([{ lang: 'zh-CN', name: 'Tingting' }]), true);
  assert.equal(hasChineseVoice([{ lang: 'zh_CN' }]), true);
  assert.equal(hasChineseVoice([{ lang: 'cmn-Hans-CN' }]), true);
  assert.match(voiceLabelsZh.notOpened, /朗读服务未开通/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /notOpened/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /speechSynthesis/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /browserAvailable/);
});

await check('云端朗读失败时可以落到浏览器语音', async () => {
  const client = fakeFetch({
    '/api/v1/ai/tts': {
      ok: false,
      status: 503,
      headers: { get: () => 'application/json' },
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => JSON.stringify({ error: { message: '朗读服务未开通：管理员还没有配置语音服务密钥。' } }),
    },
  });
  const plan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: CN_TTS_ROUTES,
    fetchImpl: client.fetchImpl,
    browserAvailable: true,
  });
  assert.equal(plan.source, 'browser');
  assert.equal(plan.notice, voiceLabelsZh.browserFallback);
});

await check('免费版无云端朗读权益时不请求朗读接口', async () => {
  assert.equal(hasCloudTtsEntitlement({ plan: 'free', limits: { max_tts_chars_monthly: 0 } }), false);
  assert.equal(hasCloudTtsEntitlement({ success: true, data: { plan: 'creator', limits: { max_tts_chars_monthly: 30000 } } }), true);
  assert.equal(hasCloudTtsEntitlement({ plan: 'free', trial: true, limits: { max_tts_chars_monthly: 30000 } }), true);
  assert.equal(hasCloudTtsEntitlement({ plan: 'pro' }), true);
  const client = fakeFetch({});
  const plan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: CN_TTS_ROUTES,
    fetchImpl: client.fetchImpl,
    browserAvailable: true,
    cloudTts: false,
  });
  assert.equal(plan.source, 'browser');
  assert.equal(plan.notice, undefined);
  assert.deepEqual(client.calls, []);
  const blocked = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: CN_TTS_ROUTES,
    fetchImpl: client.fetchImpl,
    browserAvailable: false,
    cloudTts: false,
  });
  assert.equal(blocked.source, 'unavailable');
  assert.match(blocked.message, /不支持朗读/);
});

await check('订阅接口按朗读字数判断云端权益，失败时不误判为可走云端', async () => {
  resetCloudTtsEntitlementCache();
  const entitled = await lookupCloudTtsEntitlement(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    arrayBuffer: async () => new ArrayBuffer(0),
    json: async () => ({ plan: 'pro', limits: { max_tts_chars_monthly: 60000 } }),
  }));
  assert.equal(entitled, true);
  resetCloudTtsEntitlementCache();
  const free = await lookupCloudTtsEntitlement(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    arrayBuffer: async () => new ArrayBuffer(0),
    json: async () => ({ success: true, data: { plan: 'free', limits: { max_tts_chars_monthly: 0 } } }),
  }));
  assert.equal(free, false);
  resetCloudTtsEntitlementCache();
  const failed = await lookupCloudTtsEntitlement(async () => {
    throw new Error('network');
  });
  assert.equal(failed, false);
  resetCloudTtsEntitlementCache();
});

await check('云端超时或额度用完时，有浏览器语音就降级朗读', async () => {
  const quota = '本月朗读字数额度已用完，可升级套餐，或等下月恢复';
  const quotaPlan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: ['/api/v1/ai/tts'],
    browserAvailable: true,
    cloudTts: true,
    fetchImpl: async () => ({
      ok: false,
      status: 400,
      headers: { get: () => 'application/json' },
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => JSON.stringify({ error: { message: quota } }),
    }),
  });
  assert.equal(quotaPlan.source, 'browser');
  assert.equal(quotaPlan.notice, voiceLabelsZh.browserFallback);

  const timeoutPlan = await resolveSpeechSource({
    text: '台灯教程',
    language: 'zh-CN',
    routes: ['/api/v1/ai/tts'],
    browserAvailable: true,
    cloudTts: true,
    timeoutMs: 20,
    fetchImpl: (_url, init) => new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }),
  });
  assert.equal(timeoutPlan.source, 'browser');
  assert.equal(timeoutPlan.notice, voiceLabelsZh.browserFallback);
});

await check('朗读按钮按套餐分流，卸载时停止播放', () => {
  const voice = read('src/components/voice/VoiceControls.tsx');
  assert.match(voice, /lookupCloudTtsEntitlement/);
  assert.match(voice, /cloudTts/);
  assert.match(voice, /utterance\.lang = 'zh-CN'/);
  assert.match(voice, /utterance\.rate = 1/);
  assert.match(voice, /speechSynthesis\.cancel\(\)/);
  assert.match(voice, /if \(activeId === id\) stopSpeech\(\)/);
  assert.match(read('src/components/layout/MainLayout.tsx'), /stopSpeech\(\)/);
  assert.match(read('src/components/ai-create/NativeTonePanel.tsx'), /SpeakButton compact/);
  assert.match(read('src/app/(main)/contents/page.tsx'), /stopSpeech\(\)/);
});

await check('麦克风在不支持或国内网络错误时停用并说明', () => {
  assert.match(micRestrictionMessage('unsupported'), /麦克风已停用/);
  assert.match(micRestrictionMessage('network'), /没有改用其他付费语音服务/);
  assert.match(micRestrictionMessage('service-not-allowed'), /麦克风已停用/);
  assert.match(micRestrictionMessage('not-allowed'), /麦克风/);
  assert.equal(micRestrictionMessage('no-speech'), null);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /micRestrictionMessage/);
  assert.match(read('src/components/voice/VoiceControls.tsx'), /disabled=\{Boolean\(blocked\)\}/);
});

await check('热点拆解和流量三明治的 AI 产出可以朗读', () => {
  const hot = read('src/app/(main)/hot/page.tsx');
  const sandwich = read('src/app/(main)/traffic-sandwich/page.tsx');
  assert.match(hot, /SpeakButton/);
  assert.match(hot, /VoiceMicButton/);
  assert.match(hot, /AI_TEXT_LABEL/);
  assert.match(hot, /拆解结果已复制（含「AI 生成」标识）/);
  assert.match(sandwich, /SpeakButton/);
  assert.match(sandwich, /VoiceMicButton/);
});

if (failures) {
  console.error(`\n${failures} 项失败`);
  process.exit(1);
}
console.log('All voice tests passed');
