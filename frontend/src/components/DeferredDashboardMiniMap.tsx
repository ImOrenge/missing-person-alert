import React, { lazy, Suspense, useState } from 'react';
import { Map as MapIcon } from 'lucide-react';
import type { MissingPerson } from '../types';

const DashboardMiniMap = lazy(() => import('./DashboardMiniMap'));

type DeferredDashboardMiniMapProps = {
  persons: MissingPerson[];
  selectedPersonId: string | null;
  onSelectPerson: (personId: string | null) => void;
  onOpenMap: (personId?: string) => void;
};

function MapPlaceholder({onLoad}: {onLoad?: () => void}) {
  return (
    <div
      className="flex h-full min-h-[300px] items-center justify-center rounded-none border border-slate-200 bg-[#edf3f7] p-6 text-center"
      role="group"
      aria-label="지도 미리보기"
      aria-live="polite"
    >
      <div>
        <MapIcon className="mx-auto text-[var(--portal-navy-800)]" size={28} aria-hidden="true" />
        {onLoad ? <button type="button" className="c-button mt-3" onClick={onLoad}>지도 미리보기 불러오기</button> : <p role="status">지도를 불러오고 있습니다.</p>}
      </div>
    </div>
  );
}

export default function DeferredDashboardMiniMap(props: DeferredDashboardMiniMapProps) {
  const [shouldLoad, setShouldLoad] = useState(false);

  return (
    <div className="h-full">
      {shouldLoad ? (
        <Suspense fallback={<MapPlaceholder />}>
          <DashboardMiniMap {...props} />
        </Suspense>
      ) : (
        <MapPlaceholder onLoad={() => setShouldLoad(true)} />
      )}
    </div>
  );
}
