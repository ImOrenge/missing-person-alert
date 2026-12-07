import React, { lazy, Suspense } from 'react';
import type EmergencyMap from './EmergencyMap';

const Map = lazy(() => import('./EmergencyMap'));

export default function DeferredEmergencyMap(props: React.ComponentProps<typeof EmergencyMap>) {
  return <Suspense fallback={<div role="status" className="flex h-full min-h-64 items-center justify-center bg-slate-50 p-6 text-slate-600">지도를 불러오고 있습니다.</div>}><Map {...props} /></Suspense>;
}
