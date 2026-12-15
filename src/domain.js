export function normalizeAuthEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function validateEmailCredentials({ email, password, confirmPassword, mode = 'login' }) {
  const normalizedEmail = normalizeAuthEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return '올바른 이메일 주소를 입력해 주세요.';
  if (typeof password !== 'string' || password.length < 8) return '비밀번호는 8자 이상 입력해 주세요.';
  if (!['login', 'signup'].includes(mode)) return '로그인 방식을 확인해 주세요.';
  if (mode === 'signup' && password !== confirmPassword) return '비밀번호가 서로 일치하지 않습니다.';
  return null;
}

export function isValidSupabaseProjectUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:'
      && /^[a-z0-9-]+\.supabase\.co$/.test(parsed.hostname)
      && parsed.username === ''
      && parsed.password === ''
      && (parsed.pathname === '/' || parsed.pathname === '')
      && parsed.search === ''
      && parsed.hash === '';
  } catch {
    return false;
  }
}

export function canUseAccountFeatures(launchPreviewEnabled, legalPlaceholdersRemain) {
  return launchPreviewEnabled === true && legalPlaceholdersRemain === false;
}

export function normalizeBusinessRegistrationNo(value) {
  const input = String(value ?? '').trim();
  if (!/^\d{3}-?\d{2}-?\d{5}$/.test(input)) return '';
  return input.replaceAll('-', '');
}

export function isValidPhone(value) {
  const phone = String(value ?? '').trim();
  const digits = phone.replace(/[^0-9]/g, '');
  return /^[+0-9() -]{8,30}$/.test(phone) && digits.length >= 8 && digits.length <= 15;
}

export function validateRequiredProfile(profile) {
  const accountType = String(profile?.accountType ?? '');
  const legalName = String(profile?.legalName ?? '').trim();
  const phone = String(profile?.phone ?? '').trim();
  const homeAddress = String(profile?.homeAddress ?? '').trim();
  const businessName = String(profile?.businessName ?? '').trim();
  const registrationNo = normalizeBusinessRegistrationNo(profile?.registrationNo);

  if (!['individual', 'business'].includes(accountType) || !legalName || !phone || !homeAddress) {
    return '계정 구분, 실명, 전화번호, 집주소를 모두 입력해 주세요.';
  }
  if (!isValidPhone(phone)) {
    return '전화번호 형식을 확인해 주세요.';
  }
  if (accountType === 'business' && (!businessName || !registrationNo)) {
    return '사업자 계정은 상호와 올바른 사업자등록번호가 필요합니다.';
  }
  return null;
}

export function safeBannerHref(value) {
  const input = String(value ?? '').trim();
  if (['#/home', '#/list', '#/guide'].includes(input)) return input;
  if (!/^https:\/\//i.test(input) || /[\\\u0000-\u0020]/.test(input)) return '';
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}
