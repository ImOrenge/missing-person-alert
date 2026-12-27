import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {getRegionMetadata, getRegionStats} from '../services/regionStatsService';
import {useRegionStatsData} from './useRegionStatsData';

jest.mock('../services/regionStatsService', () => ({
  getRegionStats: jest.fn(), getRegionMetadata: jest.fn()
}));

test.each(['empty', 'error'])('an %s stats read waits for a manual retry or reopening', async result => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement('div'));
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  let state, release;
  function Consumer({open, range}) {
    state = useRegionStatsData(open, range);
    return null;
  }
  const render = (open, range = 'all') => act(async () => root.render(<Consumer open={open} range={range}/>));
  getRegionMetadata.mockReset().mockResolvedValue(null);
  getRegionStats.mockReset().mockImplementationOnce(() => new Promise((resolve, reject) => {
    release = () => result === 'empty' ? resolve(null) : reject(new Error('offline'));
  })).mockResolvedValue({regions: [], totals: {totalCases:0, activeCases:0}});
  try {
    await render(false);
    expect(getRegionStats).not.toHaveBeenCalled();
    await render(true);
    await act(async () => { void state.refresh(); });
    expect(getRegionStats).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
    await render(true, 'day');
    expect(state.error).toBe(result === 'error' ? 'offline' : null);
    expect(getRegionStats).toHaveBeenCalledTimes(1);
    expect(getRegionMetadata).toHaveBeenCalledTimes(1);
    await act(async () => { await state.refresh(true); });
    expect(getRegionStats).toHaveBeenLastCalledWith({force:true});
    expect(state.stats).toBeTruthy();
    await render(false);
    await render(true);
    expect(getRegionStats).toHaveBeenCalledTimes(3);
    expect(getRegionStats).toHaveBeenLastCalledWith({force:false});
  } finally {
    log.mockRestore();
    act(() => root.unmount());
  }
});
