'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { sanitizeExtensionMetrics } from '@/lib/extension-metrics';

export function ExtensionMetricsRelay() {
    const [notice, setNotice] = useState('');

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.source !== window) return;
            const data = event.data;
            if (!data || data.source !== 'fenfaxia-extension' || data.type !== 'FENFAXIA_METRICS_RETURN') return;
            let payload;
            try {
                payload = sanitizeExtensionMetrics(data.payload);
            } catch (error) {
                const message = error instanceof Error ? error.message : '回传内容不正确';
                setNotice(message);
                window.postMessage({ source: 'fenfaxia-web', type: 'FENFAXIA_METRICS_RESULT', ok: false, message }, window.location.origin);
                return;
            }
            void apiClient.post<{ notice?: string }>('/extension/metrics', payload).then((result) => {
                const message = result.notice || '已把本页可见指标写入数据分析。';
                setNotice(message);
                window.postMessage({ source: 'fenfaxia-web', type: 'FENFAXIA_METRICS_RESULT', ok: true, message }, window.location.origin);
            }).catch((error) => {
                const message = safeErrorText(error, '回传失败，请确认任务编号后重试');
                setNotice(message);
                window.postMessage({ source: 'fenfaxia-web', type: 'FENFAXIA_METRICS_RESULT', ok: false, message }, window.location.origin);
            });
        };
        window.addEventListener('message', onMessage);
        window.postMessage({ source: 'fenfaxia-web', type: 'FENFAXIA_METRICS_READY' }, window.location.origin);
        return () => window.removeEventListener('message', onMessage);
    }, []);

    if (!notice) return null;
    return <p className="sr-only" role="status">{notice}</p>;
}
