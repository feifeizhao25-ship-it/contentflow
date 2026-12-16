'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { registerAppNavigator } from '@/lib/app-navigation';

/** 把站内跳转交给 Next 路由，供接口层在登录失效时使用。 */
export function AuthNavigator() {
  const router = useRouter();
  useEffect(() => {
    registerAppNavigator((path) => router.push(path));
    return () => registerAppNavigator(null);
  }, [router]);
  return null;
}
