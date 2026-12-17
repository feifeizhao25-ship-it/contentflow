/**
 * 国内部署配置：代码要读的变量必须出现在 compose、ENV_VARS_CN.md 和示例文件里。
 * 示例里只能是空值，不能写真实密钥。
 */
import * as fs from 'fs';
import * as path from 'path';

const RUNTIME = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(RUNTIME, rel), 'utf8');

/** 容器内变量名。compose 的 api-cn 必须原样传入。 */
const API_KEYS = [
  'DASHSCOPE_API_KEY',
  'QWEN_API_KEY',
  'FENFAXIA_DASHSCOPE_API_KEY',
  'WECHAT_MP_APP_ID',
  'WECHAT_MP_APP_SECRET',
  'WECHAT_OPEN_COMPONENT_APPID',
  'WECHAT_OPEN_COMPONENT_SECRET',
  'WECHAT_OPEN_VERIFY_TOKEN',
  'WECHAT_OPEN_ENCODING_AES_KEY',
  'WECHAT_OPEN_REDIRECT_URI',
  'ALIYUN_SMS_ENDPOINT',
  'DEVELOPER_API_KEYS_ENABLED',
  'DEVELOPER_SURFACE_ENABLED',
];

describe('国内环境变量名对齐', () => {
  const cn = read('docker-compose.cn.yml');
  const apiBlock = cn.slice(cn.indexOf('  api-cn:'), cn.indexOf('  web-cn:'));
  const webBlock = cn.slice(cn.indexOf('  web-cn:'), cn.indexOf('  gateway-cn:'));
  const docs = read('deploy-cn/ENV_VARS_CN.md');
  const example = read('.env.production.example');
  const apiExample = read('api/.env.example');

  it.each(API_KEYS)('docker-compose.cn.yml 的 api-cn 传入 %s', (name) => {
    expect(apiBlock).toMatch(new RegExp(`^\\s+${name}:`, 'm'));
  });

  it('web-cn 传入错误上报和开发者开关，运行环境不传入模型密钥', () => {
    const env = webBlock.slice(webBlock.indexOf('environment:'));
    const assignments = env.split('\n').filter((line) => /^\s+[A-Z0-9_]+:/.test(line)).join('\n');
    expect(assignments).toMatch(/^\s+SENTRY_DSN:/m);
    expect(assignments).toMatch(/^\s+SENTRY_URL:/m);
    expect(assignments).toMatch(/^\s+DEVELOPER_SURFACE_ENABLED:/m);
    expect(assignments).not.toMatch(/DASHSCOPE_API_KEY|QWEN_API_KEY|OPENROUTER_API_KEY/);
  });

  it('百炼规范名优先，QWEN 标成已废弃', () => {
    expect(docs).toContain('DASHSCOPE_API_KEY');
    expect(docs).toContain('已废弃');
    expect(docs).toMatch(/FENFAXIA_DASHSCOPE_API_KEY[\s\S]{0,80}优先|优先于规范名/);
    expect(apiBlock).toMatch(/DASHSCOPE_API_KEY:\s*\$\{DASHSCOPE_API_KEY:-\}/);
    expect(apiBlock).toMatch(/QWEN_API_KEY:\s*\$\{QWEN_API_KEY:-\}/);
  });

  it('CN_AIGC_PROVIDER_CODE 写明用途，并标明具体编号待确认', () => {
    expect(docs).toContain('CN_AIGC_PROVIDER_CODE');
    expect(docs).toContain('服务提供者编码');
    expect(docs).toContain('待确认');
    expect(example).toMatch(/^CN_AIGC_PROVIDER_CODE=$/m);
  });

  it.each([
    'DASHSCOPE_API_KEY',
    'QWEN_API_KEY',
    'WECHAT_MP_APP_ID',
    'WECHAT_MP_APP_SECRET',
    'WECHAT_OPEN_COMPONENT_APPID',
    'WECHAT_OPEN_COMPONENT_SECRET',
    'WECHAT_OPEN_VERIFY_TOKEN',
    'WECHAT_OPEN_ENCODING_AES_KEY',
    'WECHAT_OPEN_REDIRECT_URI',
    'CN_ALIYUN_SMS_ENDPOINT',
    'SENTRY_DSN',
    'SENTRY_AUTH_TOKEN',
  ])('%s 在国内示例里是空占位', (name) => {
    expect(example).toMatch(new RegExp(`^${name}=$`, 'm'));
  });

  it('api 示例列出容器内的公众号和百炼变量，且密钥为空', () => {
    for (const name of ['DASHSCOPE_API_KEY', 'WECHAT_MP_APP_ID', 'WECHAT_MP_APP_SECRET', 'WECHAT_OPEN_COMPONENT_APPID', 'WECHAT_OPEN_COMPONENT_SECRET', 'WECHAT_OPEN_VERIFY_TOKEN', 'WECHAT_OPEN_ENCODING_AES_KEY', 'WECHAT_OPEN_REDIRECT_URI', 'ALIYUN_SMS_ENDPOINT']) {
      expect(apiExample).toMatch(new RegExp(`^${name}=$`, 'm'));
    }
  });
});
