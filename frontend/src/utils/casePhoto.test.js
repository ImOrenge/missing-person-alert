import {caseThumbnail} from './casePhoto';

test.each(['/api/public/case-photo/42', 'https://missingalert.kr/api/safe182/photo/42'])('uses responsive proxy variants for %s', base => {
  for (const suffix of ['', '?size=thumb', '?size=thumb?size=thumb', '?size=320']) {
    expect(caseThumbnail(base + suffix, '80px')).toEqual({
      src: base + '?size=thumb', sizes: '80px',
      srcSet: base + '?size=160 160w, ' + base + '?size=320 320w',
    });
  }
});

test('other image contracts and signed URLs stay intact', () => {
  for (const src of ['/api/v2/display/photo/1', '/api/public/case-photo/42?token=abc', 'https://example.org/news.jpg']) {
    expect(caseThumbnail(src)).toEqual({src});
  }
});
