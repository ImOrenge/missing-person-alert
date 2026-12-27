import {getDocs} from './firebase';
import {getPortalAnnouncements} from './announcementService';

jest.mock('./firebase', () => ({
  collection: jest.fn(), query: jest.fn(), where: jest.fn(), orderBy: jest.fn(), getDocs: jest.fn()
}));

test('one ordered Firestore query supplies both banners and popups on each refresh', async () => {
  getDocs.mockResolvedValueOnce(['banner', 'both', 'popup'].map(displayType => ({
    id: displayType, data: () => ({displayType})
  }))).mockResolvedValueOnce([]);
  const {banners, popups} = await getPortalAnnouncements();
  expect(getDocs).toHaveBeenCalledTimes(1);
  expect(banners.map(a => a.id)).toEqual(['banner', 'both']);
  expect(popups.map(a => a.id)).toEqual(['both', 'popup']);
  expect(await getPortalAnnouncements()).toEqual({banners: [], popups: []});
  expect(getDocs).toHaveBeenCalledTimes(2);
});
