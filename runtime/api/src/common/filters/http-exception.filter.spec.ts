import { BadRequestException, ForbiddenException, HttpException, HttpStatus, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { ERROR_CATALOG } from '../error-catalog';

function hostFor(json: jest.Mock, status: jest.Mock) {
  return {
    switchToHttp: () => ({
      getResponse: () => ({ status: (code: number) => ({ json: (body: unknown) => { status(code); json(body); } }) }),
      getRequest: () => ({ method: 'POST', url: '/api/v1/test' }),
    }),
  } as any;
}

describe('HttpExceptionFilter language isolation', () => {
  const previousRegion = process.env.MARKET_REGION;

  afterEach(() => {
    process.env.MARKET_REGION = previousRegion;
  });

  it('never exposes CJK exception text in the global API', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException('请先登录'), hostFor(json, status));
    const body = json.mock.calls[0][0];
    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(JSON.stringify(body)).not.toMatch(/[\u3400-\u9fff]/);
    expect(body.error.message).toBe('Some of the information is not valid. Check it and submit again.');
  });

  it('uses an English authentication fallback for the global API', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(new UnauthorizedException('邮箱或密码错误'), hostFor(json, status));
    expect(json.mock.calls[0][0].error.message).toContain('Authentication');
  });

  it('preserves Chinese responses for the CN API', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException('请先登录'), hostFor(json, status));
    expect(json.mock.calls[0][0].error.message).toBe('请先登录');
  });

  describe('国内版：任何情况下都不把英文原始报错交给界面', () => {
    const run = (exception: unknown) => {
      process.env.MARKET_REGION = 'cn';
      const json = jest.fn();
      new HttpExceptionFilter().catch(exception, hostFor(json, jest.fn()));
      return json.mock.calls[0][0].error;
    };
    const hasCjk = (v: unknown) => /[\u3400-\u9fff]/.test(JSON.stringify(v));

    it('校验管道的英文数组（"email must be an email"）换成中文提示', () => {
      const err = run(new BadRequestException(['email must be an email', 'password must be longer than or equal to 6 characters']));
      expect(hasCjk(err.message)).toBe(true);
      expect(JSON.stringify(err.message)).not.toMatch(/must be|email/);
    });

    it('DTO 里写了中文的校验消息保留，英文的丢掉', () => {
      const err = run(new BadRequestException(['请输入有效的邮箱地址', 'property x should not exist']));
      expect(err.message).toEqual(['请输入有效的邮箱地址']);
    });

    it.each([
      [new UnauthorizedException(), /登录/],
      [new ForbiddenException(), /权限|无权/],
      [new NotFoundException('Cannot GET /api/v1/nope'), /不存在/],
      [new HttpException('ThrottlerException: Too Many Requests', 429), /频繁/],
      [new BadRequestException('Bad Request'), /请求/],
    ])('框架自带的英文 %#：换成对应的中文', (exception, pattern) => {
      const err = run(exception);
      expect(String(err.message)).toMatch(pattern);
      expect(String(err.message)).not.toMatch(/[A-Za-z]{4,}/);
    });

    it('未预期的内部错误（生产环境的 Internal server error）也是中文', () => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const err = run(new Error('connect ECONNREFUSED 10.0.0.5:5432'));
        expect(hasCjk(err.message)).toBe(true);
        expect(JSON.stringify(err)).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|Internal/);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });

    it('开发环境的内部错误同样不给英文原文（异常细节只进日志）', () => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const err = run(new Error('Cannot read properties of undefined'));
        expect(hasCjk(err.message)).toBe(true);
        expect(JSON.stringify(err)).not.toMatch(/Cannot read/);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });
  });
});

describe('国内版：校验消息去重', () => {
  const previousRegion = process.env.MARKET_REGION;
  afterEach(() => { process.env.MARKET_REGION = previousRegion; });

  it('同一字段两个校验都失败时，同一句中文只返回一次', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(
      new BadRequestException(['请先阅读并同意用户协议和隐私政策', '请先阅读并同意用户协议和隐私政策', 'agreedToTerms must be a boolean value']),
      hostFor(json, status),
    );
    expect(json.mock.calls[0][0].error.message).toEqual(['请先阅读并同意用户协议和隐私政策']);
  });

  it('不同的中文消息都保留', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException(['请输入邮箱', '密码至少 8 位', '请输入邮箱']), hostFor(json, jest.fn()));
    expect(json.mock.calls[0][0].error.message).toEqual(['请输入邮箱', '密码至少 8 位']);
  });

  it('合规拒绝把规则编号、级别和免责声明交给界面，不把无关字段带出去', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED',
      message: '内容未通过国内版发布前检查。这不是法律意见。',
      disclaimer: '这不是法律意见。未发现风险不等于可以发布，发布前请自行核对。',
      level: 'violation',
      hits: [{ ruleId: 'CN-AD-ART9-3', severity: 'block', reason: '包含绝对化用语', extra: 'drop-me' }],
      stack: 'Error: secret',
    }), hostFor(json, jest.fn()));
    const error = json.mock.calls[0][0].error;
    expect(error.code).toBe('CONTENT_COMPLIANCE_BLOCKED');
    expect(error.compliance).toEqual({
      disclaimer: '这不是法律意见。未发现风险不等于可以发布，发布前请自行核对。',
      level: 'violation',
      hits: [{ ruleId: 'CN-AD-ART9-3', severity: 'block', reason: '包含绝对化用语' }],
    });
    expect(JSON.stringify(error)).not.toContain('secret');
  });

  it('B28：合规拒绝带上命中的原文片段，界面才能告诉用户改哪里（只留短字符串，最多 5 个）', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED',
      message: '内容未通过发布前合规检查，请根据命中规则修改后重试。这不是法律意见。',
      level: 'violation',
      hits: [{
        ruleId: 'CN-AD-ART9-3', severity: 'block', reason: '包含绝对化用语',
        matchedTerms: ['最好', '第一', '最佳', '顶级', '唯一', '国家级', 'x'.repeat(31), 42],
      }],
    }), hostFor(json, jest.fn()));
    const hit = json.mock.calls[0][0].error.compliance.hits[0];
    expect(hit.matchedTerms).toEqual(['最好', '第一', '最佳', '顶级', '唯一']);
  });

  it('国际接口不返回中文合规字段', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED',
      message: '内容未通过检查',
      disclaimer: '这不是法律意见。',
      level: 'violation',
    }), hostFor(json, jest.fn()));
    const body = json.mock.calls[0][0];
    expect(JSON.stringify(body)).not.toMatch(/[\u3400-\u9fff]/);
    expect(body.error.compliance).toBeUndefined();
  });

  it('global API forwards English compliance hits so /create can name the rule and terms (2026-11-22)', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED',
      stage: 'brief',
      message: 'This brief was not sent for generation.',
      disclaimer: 'Automated keyword screen, not legal advice.',
      level: 'violation',
      hits: [
        { ruleId: 'INTL-DISEASE-CLAIM', severity: 'block', reason: 'Claims to cure or treat a disease', matchedTerms: ['cures diabetes'] },
        { ruleId: 'CN-AD-ART9-3', severity: 'block', reason: '包含绝对化用语', matchedTerms: ['最好'] },
      ],
    }), hostFor(json, jest.fn()));
    const error = json.mock.calls[0][0].error;
    expect(error.code).toBe('CONTENT_COMPLIANCE_BLOCKED');
    expect(error.stage).toBe('brief');
    expect(error.compliance.level).toBe('violation');
    expect(error.compliance.hits).toEqual([{ ruleId: 'INTL-DISEASE-CLAIM', severity: 'block', reason: 'Claims to cure or treat a disease', matchedTerms: ['cures diabetes'] }]);
    expect(JSON.stringify(error)).not.toMatch(/[\u3400-\u9fff]/);
  });

  it('缺配置、未登录、无权限、额度、合规拦截和服务故障各用对照表里的一句', () => {
    const cases: Array<[unknown, 'cn' | 'global', string]> = [
      [new ServiceUnavailableException({ message: 'SMS provider missing', code: 'NOT_CONFIGURED' }), 'cn', ERROR_CATALOG.NOT_CONFIGURED.zh],
      [new UnauthorizedException('Unauthorized'), 'cn', ERROR_CATALOG.AUTHENTICATION_REQUIRED.zh],
      [new ForbiddenException('Forbidden'), 'cn', ERROR_CATALOG.NOT_PERMITTED.zh],
      [new HttpException({ message: '额度已用完', code: 'QUOTA_EXHAUSTED' }, 429), 'global', ERROR_CATALOG.QUOTA_EXHAUSTED.en],
      [new BadRequestException({ message: '不能处理', code: 'REQUEST_NOT_ALLOWED' }), 'global', ERROR_CATALOG.REQUEST_NOT_ALLOWED.en],
      [new BadRequestException({ message: '合规拦截', code: 'CONTENT_COMPLIANCE_BLOCKED' }), 'global', ERROR_CATALOG.CONTENT_COMPLIANCE_BLOCKED.en],
      [new ServiceUnavailableException('上游故障'), 'global', ERROR_CATALOG.SERVICE_UNAVAILABLE.en],
    ];
    const seen = new Set<string>();
    for (const [exception, region, expected] of cases) {
      process.env.MARKET_REGION = region;
      const json = jest.fn();
      new HttpExceptionFilter().catch(exception as any, hostFor(json, jest.fn()));
      const message = json.mock.calls[0][0].error.message;
      expect(message).toBe(expected);
      expect(seen.has(message)).toBe(false);
      seen.add(message);
    }
    expect(ERROR_CATALOG.SERVICE_UNAVAILABLE.en).not.toBe(ERROR_CATALOG.CONTENT_COMPLIANCE_BLOCKED.en);
    expect(ERROR_CATALOG.SERVICE_UNAVAILABLE.zh).not.toBe(ERROR_CATALOG.RATE_LIMITED.zh);
  });

  it('does not cut an English compliance reason in the middle of a word', () => {
    process.env.MARKET_REGION = 'global';
    const reason = 'Providers must mark AI outputs in a machine-readable way, and deployers must disclose deepfakes and AI text on matters of public interest. '.repeat(2).trim();
    const json = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      message: 'Blocked.',
      disclaimer: 'This is not legal advice.',
      level: 'violation',
      hits: [{ ruleId: 'INTL-AI-LABEL-REMOVAL', severity: 'block', reason }],
    }), hostFor(json, jest.fn()));
    const hit = json.mock.calls[0][0].error.compliance.hits[0];
    expect(hit.reason).toBe(reason);
    expect(hit.reason.endsWith('disclo')).toBe(false);
    expect(hit.severity).toBe('block');
  });
});

describe('P0-13 被拦时返回草稿与命中位置（国内版）', () => {
  const previousRegion = process.env.MARKET_REGION;
  afterEach(() => { process.env.MARKET_REGION = previousRegion; });

  it('CONTENT_COMPLIANCE_BLOCKED 带 draft、draftExportable=false 和 positions', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED',
      message: 'AI 生成的内容未通过发布前合规检查。',
      level: 'violation',
      disclaimer: '这不是法律意见。',
      hits: [{ ruleId: 'CN-INDUSTRY-001', severity: 'block', reason: '疑似包含需要专项资质与证据复核的行业承诺', matchedTerms: ['根治'], positions: [{ term: '根治', index: 7 }] }],
      draft: '喝这个汤可以根治老胃病。',
      draftExportable: false,
    }), hostFor(json, status));
    const c = json.mock.calls[0][0].error.compliance;
    expect(c.draft).toBe('喝这个汤可以根治老胃病。');
    expect(c.draftExportable).toBe(false);
    expect(c.hits[0].positions).toEqual([{ term: '根治', index: 7 }]);
  });

  it('国际版不带 draft', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(new BadRequestException({
      code: 'CONTENT_COMPLIANCE_BLOCKED', message: 'blocked', level: 'violation',
      hits: [{ ruleId: 'GL-X-001', severity: 'block', reason: 'Matched.', matchedTerms: ['cure'] }],
      draft: 'This tea will cure everything.',
    }), hostFor(json, status));
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('This tea will cure');
  });
});

describe('body-parser PayloadTooLargeError 返回 413 而不是 500', () => {
  const previousRegion = process.env.MARKET_REGION;
  const previousEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.MARKET_REGION = previousRegion;
    process.env.NODE_ENV = previousEnv;
  });

  function payloadTooLarge() {
    return Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      type: 'entity.too.large',
      name: 'PayloadTooLargeError',
    });
  }

  it('国内版：HTTP 413 和中文说明，不说成服务故障', () => {
    process.env.MARKET_REGION = 'cn';
    process.env.NODE_ENV = 'production';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(payloadTooLarge(), hostFor(json, status));
    expect(status).toHaveBeenCalledWith(413);
    expect(json.mock.calls[0][0].error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(json.mock.calls[0][0].error.message).toBe('提交的内容太大，请减少图片或附件后再保存。');
    expect(JSON.stringify(json.mock.calls[0][0])).not.toMatch(/服务暂时出了故障|Internal server error|request entity too large/);
  });

  it('只凭 type=entity.too.large 也能识别', () => {
    process.env.MARKET_REGION = 'cn';
    const json = jest.fn();
    const status = jest.fn();
    const err = Object.assign(new Error('request entity too large'), { type: 'entity.too.large' });
    new HttpExceptionFilter().catch(err, hostFor(json, status));
    expect(status).toHaveBeenCalledWith(413);
    expect(json.mock.calls[0][0].error.message).toMatch(/太大/);
  });

  it('国际版：413 说明是英文', () => {
    process.env.MARKET_REGION = 'global';
    const json = jest.fn();
    const status = jest.fn();
    new HttpExceptionFilter().catch(payloadTooLarge(), hostFor(json, status));
    expect(status).toHaveBeenCalledWith(413);
    expect(json.mock.calls[0][0].error.message).toBe('This request is too large. Reduce images or attachments and save again.');
    expect(JSON.stringify(json.mock.calls[0][0])).not.toMatch(/[\u3400-\u9fff]/);
  });
});
