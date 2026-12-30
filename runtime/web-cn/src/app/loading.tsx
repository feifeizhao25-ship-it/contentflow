import React from 'react';
import { BrandLogo } from '@/components/brand/BrandLogo';

export default function Loading() {
    return (
        <div className="fixed inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-md z-50">
            <div className="relative flex h-24 w-24 items-center justify-center">
                {/* Outer Ring */}
                <div className="absolute inset-0 rounded-full border-t-2 border-l-2 border-indigo-500 animate-spin" style={{ animationDuration: '2s' }} />

                {/* Middle Ring */}
                <div className="absolute inset-3 rounded-full border-r-2 border-b-2 border-purple-500 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />

                <BrandLogo size={40} className="relative h-10 w-10 rounded-xl" />
            </div>

            <div className="mt-8 text-center space-y-2">
                <h3 className="text-xl font-bold text-white tracking-widest animate-pulse">多端燕</h3>
                <p className="text-sm text-indigo-400 font-medium">加载中…</p>
            </div>
        </div>
    );
}
