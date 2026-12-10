import { EventEmitter } from 'events';
import { Logger } from '@nestjs/common';
import { RequestLoggerMiddleware } from './request-logger.middleware';

describe('RequestLoggerMiddleware', () => {
  it('日志写完整接口路径，不写查询串', () => {
    const lines: string[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m: any) => { lines.push(String(m)); });
    const res: any = Object.assign(new EventEmitter(), { statusCode: 200, get: () => '12' });
    const req: any = { method: 'GET', path: '/', originalUrl: '/api/v1/contents?token=secret123&phone=13800000000', ip: '127.0.0.1', get: () => 'jest' };
    new RequestLoggerMiddleware().use(req, res, () => undefined);
    res.emit('finish');
    expect(lines[0]).toContain('GET /api/v1/contents 200');
    expect(lines[0]).not.toContain('secret123');
    expect(lines[0]).not.toContain('13800000000');
  });
});
