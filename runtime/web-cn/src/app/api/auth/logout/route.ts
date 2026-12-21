import { NextRequest, NextResponse } from 'next/server';
import { isSecureCookieRequest } from '../../_lib/auth-proxy';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ success: true });
  const secure = isSecureCookieRequest(request);
  response.cookies.set('ff_token', '', { httpOnly: true, secure, path: '/', maxAge: 0 });
  response.cookies.set('ff_refresh_token', '', {
    httpOnly: true,
    secure,
    path: '/api/auth',
    maxAge: 0,
  });
  return response;
}
