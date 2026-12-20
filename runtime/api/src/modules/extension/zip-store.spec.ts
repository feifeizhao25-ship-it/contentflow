import { zipStore } from './zip-store';

describe('扩展压缩包', () => {
  it('能打出带文件名的 zip', () => {
    const zip = zipStore([{ name: 'manifest.json', data: Buffer.from('{"manifest_version":3}') }]);
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(zip.includes(Buffer.from('manifest.json'))).toBe(true);
  });
});
