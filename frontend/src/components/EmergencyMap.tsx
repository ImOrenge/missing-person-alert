import React from 'react';
import { AdvancedMarker, APIProvider, ControlPosition, InfoWindow, Map, MapControl, useMap } from '@vis.gl/react-google-maps';
import { useEmergencyStore } from '../stores/emergencyStore';
import MarkerWithInfo from './MarkerWithInfo';
import type { PublicMapReportDto } from '../types/publicReport';
import PublicReportCard from '../features/reports/PublicReportCard';
import type { MissingPerson } from '../types';
import MapCasePicker from './MapCasePicker';
import { isMapPoint, KOREA_BOUNDS, shouldListGroup, visibleCases } from './map-cases';
import type { CaseGroup, MapViewport } from './map-cases';

const INITIAL_BOUNDS = { ...KOREA_BOUNDS, padding: 6 };
const GOOGLE_MAPS_API_KEY = process.env.REACT_APP_GOOGLE_MAPS_API_KEY || '';
const MAP_ID = process.env.REACT_APP_MAP_ID || '';

interface EmergencyMapProps {
  exploration?: {
    persons: MissingPerson[];
    selectedId: string | null;
    detailTarget?: HTMLDivElement | null;
    onSelect: (id: string | null) => void;
  };
  onOpenCommunity?: (personId: string) => void;
  onOpenCaseNews?: (personId: string) => void;
  publicReports?: PublicMapReportDto[];
  selectedPublicReportId?: string | null;
  onSelectPublicReport?: (reportId: string | null) => void;
  onViewportChange?: (bounds: MapViewport) => void;
  sourceTraceEnabled?: boolean;
}

function MapContent({ view, exploration, onOpenCommunity, onOpenCaseNews, publicReports = [], selectedPublicReportId, onSelectPublicReport, sourceTraceEnabled = false }: EmergencyMapProps & { view: MapViewport | null }) {
  const map = useMap();
  const getFilteredPersons = useEmergencyStore((state) => state.getFilteredPersons);
  const legacySelected = useEmergencyStore((state) => state.selectedPersonId);
  const legacyHovered = useEmergencyStore((state) => state.hoveredPersonId);
  const legacySelect = useEmergencyStore((state) => state.setSelectedPersonId);
  const selectedPersonId = exploration ? exploration.selectedId : legacySelected;
  const hoveredPersonId = exploration ? exploration.selectedId : legacyHovered;
  const setSelectedPersonId = exploration?.onSelect ?? legacySelect;
  const filteredPersons = exploration?.persons ?? getFilteredPersons();

  const [pickerKey, setPickerKey] = React.useState<string | null>(null);
  const { singles, groups } = React.useMemo(() =>
    visibleCases(filteredPersons, view, [selectedPersonId, hoveredPersonId]),
    [filteredPersons, view, selectedPersonId, hoveredPersonId]);
  const picker = groups.find(group => group.key === pickerKey);

  const report = publicReports.find(item => item.id === selectedPublicReportId);
  const focused = filteredPersons.find(person => person.id === (hoveredPersonId ?? selectedPersonId));
  const point = report?.publicLocation ?? focused?.location;
  const lat = point?.lat;
  const lng = point?.lng;
  const focusId = report?.id ?? focused?.id;

  // Refetches and view-count updates must not undo a manual pan or zoom.
  React.useEffect(() => {
    if (!map) return;
    if (lat !== undefined && lng !== undefined && isMapPoint({lat, lng})) {
      map.panTo({lat, lng});
      if ((map.getZoom() ?? 7) < 13) map.setZoom(13);
    }
  }, [map, focusId, lat, lng]);

  const reset = () => {
    setPickerKey(null);
    if (selectedPublicReportId) onSelectPublicReport?.(null);
    else if (selectedPersonId) setSelectedPersonId(null);
    map?.fitBounds(KOREA_BOUNDS, 6);
  };

  const openGroup = (group: CaseGroup) => {
    if (!map) return;
    if (group.persons.length === 1) {
      setSelectedPersonId(group.persons[0].id);
      return;
    }
    const zoom = map.getZoom() ?? 7;
    if (shouldListGroup(group, zoom)) {
      setPickerKey(group.key);
      return;
    }
    map.panTo(group.position);
    map.setZoom(Math.min(17, Math.floor(zoom) + 2));
  };

  return (
    <>
      <MapControl position={ControlPosition.LEFT_BOTTOM}>
        <button type="button" onClick={reset}
          className="m-2 min-h-[44px] rounded bg-white px-3 text-sm font-bold text-slate-900 shadow-md">
          전국 보기
        </button>
      </MapControl>
      {groups.map(group => {
        const count = group.persons.length;
        const action = count === 1 ? '선택' : shouldListGroup(group, view?.zoom ?? 7) ? '목록 열기' : '확대';
        return <AdvancedMarker key={'group-' + group.key} position={group.position}
          title={`가까운 사건 ${count}건 ${action}`} onClick={() => openGroup(group)} zIndex={2}>
          <span className="flex h-11 min-w-[44px] items-center justify-center rounded-full border-2 border-white bg-blue-800 px-2 text-sm font-bold text-white shadow-md"
            style={group.besideSelection ? {transform: 'translateX(42px)'} : undefined}>
            {count.toLocaleString('ko-KR')}
          </span>
        </AdvancedMarker>;
      })}
      {picker && <MapCasePicker persons={picker.persons} onClose={() => setPickerKey(null)}
        onSelect={id => { setPickerKey(null); setSelectedPersonId(id); }} />}
      {singles.map((person) => {
        const isSelected = selectedPersonId === person.id;
        const isHovered = hoveredPersonId === person.id;

        return (
          <MarkerWithInfo
            key={person.id}
            person={person}
            isSelected={isSelected}
            detailTarget={exploration?.detailTarget}
            isHighlighted={isHovered}
            onClick={() => setSelectedPersonId(person.id)}
            onClose={() => setSelectedPersonId(null)}
            onOpenCommunity={onOpenCommunity}
            onOpenCaseNews={onOpenCaseNews}
            sourceTraceEnabled={sourceTraceEnabled}
          />
        );
      })}
      {publicReports.map((report) => (
        <React.Fragment key={`public-report-${report.id}`}>
          <AdvancedMarker position={report.publicLocation} onClick={() => onSelectPublicReport?.(report.id)} title={`${report.publicPerson?.name || '이름 미입력'} · 사용자 제보 · ${report.publicLocationText}`}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-amber-600 text-sm font-bold text-white ">제</span>
          </AdvancedMarker>
          {selectedPublicReportId === report.id && (
            <InfoWindow position={report.publicLocation} onCloseClick={() => onSelectPublicReport?.(null)}>
              <div className="w-72 max-w-full"><PublicReportCard report={report} compact /></div>
            </InfoWindow>
          )}
        </React.Fragment>
      ))}
    </>
  );
}

export default function EmergencyMap({ exploration, onOpenCommunity, onOpenCaseNews, publicReports, selectedPublicReportId, onSelectPublicReport, onViewportChange, sourceTraceEnabled = false }: EmergencyMapProps) {
  const [view, setView] = React.useState<MapViewport | null>(null);

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center">
        <div>
          <h2 className="text-2xl font-bold text-red-600 mb-4">
            ⚠️ Google Maps API 키가 필요합니다
          </h2>
          <p className="text-gray-600 max-w-xl">
            <code className="bg-gray-100 px-2 py-1 rounded">.env</code> 파일에{' '}
            <code className="bg-gray-100 px-2 py-1 rounded">REACT_APP_GOOGLE_MAPS_API_KEY</code>를
            설정해주세요.
            <br />
            Google Maps Platform에서 API 키를 발급받을 수 있습니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full relative">
      <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
        <Map
          defaultBounds={INITIAL_BOUNDS}
          mapId={MAP_ID}
          gestureHandling="greedy"
          disableDefaultUI={false}
          zoomControl={true}
          mapTypeControl={true}
          streetViewControl={false}
          fullscreenControl={true}
          className="h-full w-full"
          onIdle={(event: any) => {
            const bounds = event.map?.getBounds?.();
            const northEast = bounds?.getNorthEast?.();
            const southWest = bounds?.getSouthWest?.();
            if (!northEast || !southWest) return;
            const next = {
              west: southWest.lng(), south: southWest.lat(), east: northEast.lng(), north: northEast.lat(),
              zoom: event.map?.getZoom?.() || 7,
            };
            setView(next);
            onViewportChange?.(next);
          }}
        >
        <MapContent view={view} exploration={exploration} onOpenCommunity={onOpenCommunity} onOpenCaseNews={onOpenCaseNews} publicReports={publicReports} selectedPublicReportId={selectedPublicReportId} onSelectPublicReport={onSelectPublicReport} sourceTraceEnabled={sourceTraceEnabled} />
        </Map>
      </APIProvider>

    </div>
  );
}
