/** rt744 — R2 spoken to directly: the signature is Amazon's own, checked against the examples Amazon publishes. */
import { EMPTY, accountOf, bucketOk, domainOf, monthlyUsd, r2Error, readList, sign, typeOf } from './r2';
import { storeFault } from './store-link';

const AWS = { accessKey: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z'), host: 'examplebucket.s3.amazonaws.com', payload: EMPTY };
describe('rt744 the signature', () => {
  it('Amazon\'s example: read a file', () => { expect(sign({ ...AWS, method: 'GET', path: '/test.txt', headers: { Range: 'bytes=0-9' } }).headers.authorization).toMatch(/SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/); });
  it('Amazon\'s example: write a file whose name needs escaping', () => {
    const s = sign({ ...AWS, method: 'PUT', path: '/test$file.text', payload: '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072', headers: { Date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' } });
    expect(s.target).toBe('/test%24file.text'); expect(s.headers.authorization).toMatch(/Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/);
  });
  it('Amazon\'s example: list', () => { const s = sign({ ...AWS, method: 'GET', path: '/', query: { prefix: 'J', 'max-keys': '2' } }); expect(s.target).toBe('/?max-keys=2&prefix=J'); expect(s.headers.authorization).toMatch(/Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/); });
  it('the secret is in nothing that is sent', () => { const s = sign({ ...AWS, method: 'GET', path: '/a' }); expect(JSON.stringify(s)).not.toContain('wJalr'); });
});
describe('rt744 what a person pastes', () => {
  const id = '0123456789abcdef0123456789abcdef';
  it('the account, bare or as the address Cloudflare shows — and never another host', () => {
    expect(accountOf(id)).toBe(id); expect(accountOf(` https://${id}.r2.cloudflarestorage.com/lumio-media `)).toBe(id); expect(accountOf(`${id}.eu.r2.cloudflarestorage.com`)).toBe(`${id}.eu`);
    for (const bad of ['', 'evil.com', `${id}.evil.com`, `evil.com/${id}`, 'localhost', '169.254.169.254', `${id}@evil.com`]) expect(accountOf(bad)).toBeNull();
  });
  it('the public name: a real domain, not the test address', () => { expect(domainOf('https://files.lumiobooking.com/')).toBe('files.lumiobooking.com'); for (const bad of ['pub-1.r2.dev', 'localhost', '10.0.0.1', 'a b.com', '']) expect(domainOf(bad)).toBeNull(); });
  it('the bucket', () => { expect(bucketOk('lumio-media')).toBe(true); for (const bad of ['Lumio', 'a', 'x/y', '-ab', '']) expect(bucketOk(bad)).toBe(false); });
});
describe('rt744 what R2 says', () => {
  it('its refusals land in the store\'s own words', () => { expect([401, 403, 404, 429, 503].map((s) => storeFault(r2Error(s, '')))).toEqual(['LOGIN', 'LOGIN', 'DENIED', 'BUSY', 'LINK']); expect(storeFault(r2Error(503, '<Code>SlowDown</Code>'))).toBe('BUSY'); });
  it('a page of a listing, and the next', () => {
    const r = readList('<L><IsTruncated>true</IsTruncated><Contents><Key>t&amp;1/a.jpg</Key><LastModified>2026-12-30T05:00:00.000Z</LastModified><Size>12</Size></Contents><Contents><Key>b.mp4</Key><Size>7</Size></Contents><NextContinuationToken>x&amp;y=</NextContinuationToken></L>');
    expect(r.items).toEqual([{ key: 't&1/a.jpg', size: 12, at: new Date('2026-12-30T05:00:00Z') }, { key: 'b.mp4', size: 7, at: null }]); expect(r.next).toBe('x&y='); expect(readList('<IsTruncated>false</IsTruncated>').next).toBeNull();
  });
  it('what a file is served as; a page is not a picture', () => { expect(typeOf('A.JPG')).toBe('image/jpeg'); expect(typeOf('a.mov')).toBe('video/quicktime'); for (const x of ['index.php', 'a.html', '.htaccess', 'x']) expect(typeOf(x)).toBeNull(); });
  it('the month\'s cost', () => { expect(monthlyUsd(5e9)).toBe(0); expect(monthlyUsd(160e9)).toBe(2.78); expect(monthlyUsd(500e9)).toBe(9.07); });
});
