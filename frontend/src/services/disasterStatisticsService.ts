import apiClient from './apiClient';
import type { NepalFloodPublicResponse } from '../features/disasters/types';

export const fetchNepalFloodStatistics = async (signal?: AbortSignal): Promise<NepalFloodPublicResponse> => {
  const response = await apiClient.get<NepalFloodPublicResponse>('/api/public/disasters/nepal-rasuwa-flood-2026', {signal});
  const data = response.data;
  if (!data || data.success !== true || typeof data.visible !== 'boolean') {
    throw new Error('NEPAL_FLOOD_STATISTICS_INVALID_RESPONSE');
  }
  return data;
};
