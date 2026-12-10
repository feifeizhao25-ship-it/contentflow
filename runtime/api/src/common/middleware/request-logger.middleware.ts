import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RequestLoggerMiddleware.name);

  use(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();
    const { method, ip } = req;
    // 中间件挂在 forRoutes('*') 上时 req.path 是相对挂载点的「/」，日志里每条都写成「/」，看不出是哪个接口。
    // 用 originalUrl 并去掉查询串（查询串里可能有令牌或手机号，不写进日志）。
    const path = (req.originalUrl || req.url || '').split('?')[0] || '/';
    const userAgent = req.get('user-agent') || '';

    // 响应完成时记录日志
    res.on('finish', () => {
      const { statusCode } = res;
      const contentLength = res.get('content-length') || 0;
      const duration = Date.now() - startTime;

      const logMessage = `${method} ${path} ${statusCode} ${contentLength} - ${duration}ms - ${ip} - ${userAgent}`;

      if (statusCode >= 500) {
        this.logger.error(logMessage);
      } else if (statusCode >= 400) {
        this.logger.warn(logMessage);
      } else {
        this.logger.log(logMessage);
      }
    });

    next();
  }
}
