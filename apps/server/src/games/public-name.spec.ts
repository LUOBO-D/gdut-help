import { describe, expect, it } from 'vitest';
import { hasDefaultNickname, publicNickname } from './public-name.js';

const id = '7d0f4d2e-5b8a-4c1e-9f3a-2b6c8d9e0f11';

describe('publicNickname', () => {
  it('keeps a nickname the student chose', () => {
    expect(publicNickname({ id, nickname: '小明', email: '3121000001@mail2.gdut.edu.cn' })).toBe('小明');
  });

  it('hides the default nickname, which is the email prefix (often the student number)', () => {
    const name = publicNickname({ id, nickname: '3121000001', email: '3121000001@mail2.gdut.edu.cn' });
    expect(name).toMatch(/^广工同学 #\d{4}$/);
    expect(name).not.toContain('3121000001');
  });

  it('gives the same person the same tag and different people different tags', () => {
    const a = publicNickname({ id, nickname: 'abc', email: 'abc@x.cn' });
    expect(publicNickname({ id, nickname: 'abc', email: 'abc@x.cn' })).toBe(a);
    expect(publicNickname({ id: '00000000-0000-4000-8000-000000000001', nickname: 'abc', email: 'abc@x.cn' })).not.toBe(a);
  });

  it('treats a cut-off or differently cased email prefix as the default too', () => {
    const email = 'averyveryverylongemailprefix@x.cn';
    expect(hasDefaultNickname({ nickname: email.slice(0, 20), email })).toBe(true);
    expect(hasDefaultNickname({ nickname: 'ABC', email: 'abc@x.cn' })).toBe(true);
    expect(hasDefaultNickname({ nickname: '  ', email: 'abc@x.cn' })).toBe(true);
    expect(hasDefaultNickname({ nickname: 'abcd', email: 'abc@x.cn' })).toBe(false);
  });
});
