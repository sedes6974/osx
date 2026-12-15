import test from 'node:test';
import assert from 'node:assert/strict';
import { hasLegalPlaceholders } from '../src/legal-docs.js';
import {
  isOAuthProvider,
  isValidPhone,
  normalizeBusinessRegistrationNo,
  safeBannerHref,
  validateRequiredProfile,
} from '../src/domain.js';

test('only the three requested OAuth providers are accepted', () => {
  assert.equal(isOAuthProvider('google'), true);
  assert.equal(isOAuthProvider('apple'), true);
  assert.equal(isOAuthProvider('kakao'), true);
  assert.equal(isOAuthProvider('email'), false);
  assert.equal(isOAuthProvider('github'), false);
});

test('profile validation requires every personal field and a supported account type', () => {
  const valid = {
    accountType: 'individual',
    legalName: '홍길동',
    phone: '010-1234-5678',
    homeAddress: '서울시 강남구',
  };
  assert.equal(validateRequiredProfile(valid), null);
  assert.match(validateRequiredProfile({ ...valid, homeAddress: '  ' }), /집주소/);
  assert.match(validateRequiredProfile({ ...valid, accountType: 'seller' }), /계정 구분/);
  assert.match(validateRequiredProfile({ ...valid, phone: 'abc' }), /전화번호/);
  assert.equal(isValidPhone('010-1234-5678'), true);
  assert.equal(isValidPhone('------------'), false);
});

test('business accounts require a valid 10 digit business number', () => {
  assert.equal(normalizeBusinessRegistrationNo('123-45-67890'), '1234567890');
  assert.equal(normalizeBusinessRegistrationNo('1234567890'), '1234567890');
  assert.equal(normalizeBusinessRegistrationNo('123-45-6789A'), '');
  assert.equal(validateRequiredProfile({
    accountType: 'business', legalName: '홍길동', phone: '01012345678',
    homeAddress: '서울시', businessName: '폭스파일', registrationNo: '123-45-67890',
  }), null);
  assert.match(validateRequiredProfile({
    accountType: 'business', legalName: '홍길동', phone: '01012345678',
    homeAddress: '서울시', businessName: '폭스파일', registrationNo: '123-45-6789A',
  }), /사업자등록번호/);
});

test('banner links allow safe https destinations and known internal views only', () => {
  assert.equal(safeBannerHref('https://example.com/campaign'), 'https://example.com/campaign');
  assert.equal(safeBannerHref('#/list'), '#/list');
  assert.equal(safeBannerHref('/list'), '');
  assert.equal(safeBannerHref('//example.com'), '');
  assert.equal(safeBannerHref('javascript:alert(1)'), '');
  assert.equal(safeBannerHref('https://user:pass@example.com'), '');
  assert.equal(safeBannerHref('https:\\\\example.com'), '');
});

test('launch gate detects unresolved legal document placeholders', () => {
  assert.equal(hasLegalPlaceholders('운영자: [상호/성명]'), true);
  assert.equal(hasLegalPlaceholders('운영자 정보가 입력되었습니다.'), false);
});
