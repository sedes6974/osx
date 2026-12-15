import './style.css';
import { isConfigured, isLaunchPreviewEnabled, isLegalReviewComplete, supabase } from './supabase.js';
import { LEGAL_VERSIONS, termsHtml, privacyHtml } from './legal-docs.js';
import { BANNER_PAGES, COPY_FIELDS, DEFAULT_COPY } from './site-copy.js';
import { isValidPhone, normalizeAuthEmail, normalizeBusinessRegistrationNo, safeBannerHref, validateEmailCredentials, validateRequiredProfile } from './domain.js';

const app = document.querySelector('#app');
const state = { session: null, profile: null, view: 'home', bikes: [], photoUrls: {}, favorites: new Set(), currentBike: null, notice: '', noticeKind: '', accepted: false, search: '', ageBand: 'adult', authMode: 'login', authEmail: '', copy: { ...DEFAULT_COPY }, banners: [], bannerUrls: {}, inquiries: [], members: [], editingBanner: null };
const esc = (value = '') => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = value => new Intl.NumberFormat('ko-KR').format(Number(value || 0)) + '원';
const photoUrl = path => state.photoUrls[path] || '';
const copyHtml = key => esc(state.copy[key] ?? DEFAULT_COPY[key] ?? '').replace(/\n/g, '<br>');
const copyAttr = key => esc(state.copy[key] ?? DEFAULT_COPY[key] ?? '');

function setNotice(message, kind = 'info') { state.notice = message; state.noticeKind = kind; }
function header() {
  const account = state.session
    ? '<button class="quiet" data-view="account">' + esc(state.profile?.legal_name || state.profile?.display_name || '내 계정') + ' · 내 메뉴</button>'
    : '<button class="quiet" data-view="login">로그인 / 회원가입</button>';
  return '<div class="utility"><span>FOXFILE · MOTORCYCLE SELECT</span><span>' + copyHtml('header_tagline') + '</span></div><header><a class="brand" href="#" data-view="home"><span class="brand-mark">ff</span><span>foxfile<small>MOTORCYCLE SELECT</small></span></a><nav><button data-view="home">홈</button><button data-view="list">매물</button>' + (state.session && state.accepted ? '<button data-view="favorites">관심 목록</button>' : '') + '<button data-view="guide">이용 안내</button></nav><div class="head-actions">' + account + '</div></header>';
}
function legalModal() {
  return `<div class="legal-docs"><details><summary>이용약관 전문 보기 · ${LEGAL_VERSIONS.terms}</summary><article>${termsHtml}</article></details><details><summary>개인정보 처리방침 전문 보기 · ${LEGAL_VERSIONS.privacy}</summary><article>${privacyHtml}</article></details></div>`;
}
function consentFields() {
  return `<label class="check"><input type="checkbox" name="terms" required><span>이용약관을 읽고 동의합니다. <b>(필수)</b></span></label><label class="check"><input type="checkbox" name="privacy" required><span>개인정보 처리방침을 읽고 동의합니다. <b>(필수)</b></span></label>`;
}
function ageFields() {
  const ageBand = state.ageBand || 'adult';
  return `<label class="field">이용자 구분<select name="age_band" id="age-band" required><option value="adult" ${ageBand === 'adult' ? 'selected' : ''}>만 19세 이상 본인 계정</option><option value="14-18" ${ageBand === '14-18' ? 'selected' : ''}>만 14~18세 · 보호자 관리</option><option value="under14" ${ageBand === 'under14' ? 'selected' : ''}>만 14세 미만 · 보호자 관리</option></select></label><label class="check guardian-consent" id="guardian-consent-wrap" ${ageBand === 'adult' ? 'hidden style="display:none"' : ''}><input type="checkbox" name="guardian_consent" ${ageBand === 'adult' ? '' : 'required'}><span>법정대리인 이메일 계정으로 가입하고, 계정과 미성년 이용을 관리하며 필수 개인정보 처리에 동의합니다. <b>(필수)</b></span></label><p class="small-note">미성년 이용은 보호자 관리 계정으로 진행합니다. 생년월일은 저장하지 않습니다.</p>`;
}
function updateGuardianRequirement(form) {
  const ageBand = form.querySelector('#age-band')?.value || 'adult';
  const wrap = form.querySelector('#guardian-consent-wrap');
  const checkbox = wrap?.querySelector('[name="guardian_consent"]');
  if (wrap) { wrap.hidden = ageBand === 'adult'; wrap.style.display = ageBand === 'adult' ? 'none' : ''; }
  if (checkbox) checkbox.required = ageBand !== 'adult';
}
function home() {
  const bikes = state.bikes.slice(0, 3);
  return '<section class="hero"><div class="hero-copy"><div class="eyebrow">' + copyHtml('home_kicker') + '</div><h1>' + copyHtml('home_title') + '</h1><p>' + copyHtml('home_body') + '</p><button class="primary" data-view="list">' + copyHtml('home_cta') + ' ↗</button></div><div class="hero-art" aria-hidden="true"><span>ff</span><small>FOXFILE</small></div></section><section class="section"><div class="section-head"><div><div class="eyebrow">' + copyHtml('home_inventory_kicker') + '</div><h2>' + copyHtml('home_inventory_title') + '</h2></div><button class="text-button" data-view="list">' + copyHtml('home_all_listings_label') + ' →</button></div>' + bikeGrid(bikes) + '</section><section class="notice-card"><b>' + copyHtml('home_notice_title') + '</b><p>' + copyHtml('home_notice_body') + '</p></section>';
}
function bikeGrid(bikes) {
  if (!bikes.length) return '<div class="empty">' + copyHtml('empty_listings') + '</div>';
  return `<div class="bike-grid">${bikes.map(b => { const image = b.photos?.[0] ? photoUrl(b.photos[0]) : ''; return `<article class="bike-card"><button class="bike-open" data-bike="${esc(b.id)}"><div class="bike-image">${image ? `<img src="${esc(image)}" alt="${esc(b.make_model)}">` : '<span class="no-photo">사진 미등록</span>'}<small>${esc(b.status === 'sold' ? '판매 완료' : '판매 중')}</small></div><div class="bike-card-info"><div class="muted">${esc(b.year || '연식 미기재')} · ${esc(b.engine_cc || '—')}cc · ${esc(b.mileage_km || '—')}km</div><h3>${esc(b.make_model)}</h3><strong>${money(b.price_krw)}</strong><p>${esc(b.seller_name || '운영 사업자')}</p></div></button>${b.status === 'published' ? `<button class="favorite ${state.favorites.has(b.id) ? 'is-saved' : ''}" data-favorite="${esc(b.id)}" aria-label="관심 매물 저장">${state.favorites.has(b.id) ? '♥' : '♡'}</button>` : ''}</article>`; }).join('')}</div>`;
}
function listPage() {
  const term = state.search.trim().toLowerCase();
  const visible = state.bikes.filter(b => !term || `${b.make_model} ${b.seller_name}`.toLowerCase().includes(term));
  return '<section class="page-title"><div class="eyebrow">' + copyHtml('list_kicker') + '</div><h1>' + copyHtml('list_title') + '</h1><p>' + copyHtml('list_body') + '</p></section><input class="search" id="search" placeholder="' + copyAttr('list_search_placeholder') + '" value="' + esc(state.search) + '">' + bikeGrid(visible);
}
function favoritesPage() {
  return `<section class="page-title"><div class="eyebrow">SAVED BIKES</div><h1>관심 매물</h1><p>저장한 바이크를 다시 확인할 수 있습니다.</p></section>${bikeGrid(state.bikes.filter(b => state.favorites.has(b.id)))}`;
}
function detailPage(b) {
  const tel = String(b.seller_contact || '').replace(/[^+0-9]/g, '');
  const image = b.photos?.[0] ? photoUrl(b.photos[0]) : '';
  const thumbnails = (b.photos || []).slice(1).map((photo,i)=>photoUrl(photo) ? `<img src="${esc(photoUrl(photo))}" alt="${esc(b.make_model)} 사진 ${i+2}">` : '').join('');
  return `<button class="text-button back" data-view="list">← 매물 목록</button><section class="detail-layout"><div><div class="detail-image">${image ? `<img src="${esc(image)}" alt="${esc(b.make_model)}">` : '<span class="no-photo">사진 미등록</span>'}</div>${thumbnails ? `<div class="photo-strip">${thumbnails}</div>` : ''}</div><div class="detail-info"><div class="eyebrow">${esc(b.year || '연식 미기재')} · ${esc(b.engine_cc || '—')}cc</div><h1>${esc(b.make_model)}</h1><strong class="price">${money(b.price_krw)}</strong><dl><dt>주행거리</dt><dd>${esc(b.mileage_km || '미기재')} km</dd><dt>판매자</dt><dd>${esc(b.seller_name || '운영 사업자')}</dd><dt>판매자 연락처</dt><dd><a href="tel:${esc(tel)}">${esc(b.seller_contact || '')}</a></dd><dt>판매자 유형</dt><dd>사업자</dd>${b.seller_business_name ? `<dt>상호</dt><dd>${esc(b.seller_business_name)}</dd>` : ''}${b.seller_business_no ? `<dt>사업자등록번호</dt><dd>${esc(b.seller_business_no)}</dd>` : ''}</dl><p>${esc(b.description || '')}</p>${b.status === 'published' ? `<button class="primary" data-contact="${esc(b.id)}">운영 사업자에게 문의</button>` : '<p class="small-note">판매 완료된 매물입니다.</p>'}</div></section><section class="history-grid"><article><h2>정비 내역</h2><p>${esc(b.maintenance || '기재된 내용이 없습니다.')}</p></article><article><h2>튜닝</h2><p>${esc(b.tuning || '기재된 내용이 없습니다.')}</p></article><article><h2>사고·차량 상태</h2><p>${esc(b.accident_history || '기재된 내용이 없습니다.')}</p></article></section><p class="small-note">차량 설명은 운영 사업자가 입력한 정보입니다. 계약 전 차량과 서류를 직접 확인하고 필요한 경우 전문 점검을 받으세요.</p>`;
}
function contactPage(b) {
  if (!state.session) return loginPage();
  return `<button class="text-button back" data-view="detail">← 매물로 돌아가기</button><section class="auth-card"><div class="eyebrow">CONTACT FOXFILE</div><h1>${esc(b.make_model)} 문의</h1><p>문의와 답변을 위해 계정에 등록된 실명과 전화번호가 운영 사업자에게 전달됩니다. 집주소는 전달하지 않습니다.</p><label class="field">문의자 실명<input value="${esc(state.profile?.legal_name || '')}" readonly></label><label class="field">전화번호<input value="${esc(state.profile?.phone || '')}" readonly></label><form id="contact-form"><label class="field">문의 내용<textarea name="message" required maxlength="2000" placeholder="차량 상태, 방문 일정 등"></textarea></label><label class="check"><input name="contact_share" type="checkbox" required><span>계정의 실명·전화번호와 문의 내용을 이 매물의 운영 사업자에게 전달하는 데 동의합니다.</span></label><button class="primary full" type="submit">문의 보내기</button></form></section>`;
}
function loginPage() {
  const signup = state.authMode === 'signup';
  const disabled = isLegalReviewComplete ? '' : ' disabled aria-disabled="true"';
  const accountNotice = isLegalReviewComplete ? '' : '<p class="legal-warning">사업자등록은 개인 계정 로그인에 필요하지 않습니다. 현재 계정 기능은 약관·개인정보 문서의 미완성 항목 때문에 잠겨 있습니다. 문서를 정리하고 Supabase에서 Email 제공자를 켜면 사용할 수 있습니다.</p>';
  const signupFields = signup
    ? legalModal() + ageFields() + '<div class="checks">' + consentFields() + '</div><label class="check"><input type="checkbox" name="profile_confirm" required><span>가입에 필요한 개인정보 처리 안내를 확인했습니다. <b>(필수)</b></span></label>'
    : '';
  return '<section class="auth-card auth-social"><div class="eyebrow">FOXFILE ACCOUNT</div><h1>이메일로 ' + (signup ? '회원가입' : '로그인') + '</h1><p>이메일 주소와 비밀번호로 이용할 수 있습니다. 개인 계정은 사업자등록번호 없이 가입할 수 있습니다.</p>' + accountNotice + '<div class="auth-tabs" role="tablist"><button type="button" role="tab" aria-selected="' + (!signup) + '" data-auth-mode="login">로그인</button><button type="button" role="tab" aria-selected="' + signup + '" data-auth-mode="signup">회원가입</button></div><form id="auth-form" data-mode="' + (signup ? 'signup' : 'login') + '"><label class="field">이메일<input name="email" type="email" required maxlength="254" autocomplete="email" value="' + esc(state.authEmail) + '"></label><label class="field">비밀번호<input name="password" type="password" required minlength="8" autocomplete="' + (signup ? 'new-password' : 'current-password') + '"></label>' + (signup ? '<label class="field">비밀번호 확인<input name="confirm_password" type="password" required minlength="8" autocomplete="new-password"></label>' + signupFields : '') + '<button class="primary full" type="submit"' + disabled + '>' + (signup ? '이메일로 회원가입' : '이메일로 로그인') + '</button></form></section>';
}
function consentPage() {
  return '<section class="auth-card"><div class="eyebrow">REQUIRED CONSENT</div><h1>이용을 시작하기 전에</h1><p>필수 문서의 버전과 동의 시각을 계정에 기록합니다. 미성년 이용은 보호자 관리 계정으로 진행합니다.</p>' + legalModal() + '<form id="consent-form">' + ageFields() + '<div class="checks">' + consentFields() + '</div><button class="primary full" type="submit">동의하고 계속</button></form><button class="text-button" data-action="logout">동의하지 않고 로그아웃</button></section>';
}
function accountPage() {
  const role = state.profile?.role || 'customer';
  const links = role === 'admin'
    ? '<button class="primary" data-view="admin">관리자 대시보드</button><button class="secondary" data-view="seller">매물 등록</button>'
    : '<p class="small-note">1차 운영은 foxfile 운영 사업자 매물만 소개합니다. 외부 판매자 입점은 2단계에서 준비합니다.</p>';
  return '<section class="page-title"><div class="eyebrow">YOUR ACCOUNT</div><h1>내 계정</h1><p>' + esc(state.session.user.email || '이메일 계정') + '</p><p class="muted">계정 유형: ' + esc(state.profile?.account_type === 'business' ? '사업자' : '개인') + ' · 권한: ' + esc(role === 'admin' ? '관리자' : '구매자') + '</p><div class="button-row"><button class="secondary" data-view="profile">개인정보 수정</button>' + links + '<button class="secondary" data-action="logout">로그아웃</button></div><section class="notice-card"><b>개인정보 보호</b><p>실명, 전화번호, 집주소는 계정 관리 목적으로 보관합니다. 집주소는 매물 페이지나 문의에 공개하지 않습니다.</p></section></section>';
}
function profilePage() {
  const p = state.profile || {};
  const accountType = p.account_type || 'individual';
  const business = accountType === 'business';
  const guardian = p.guardian_managed === true;
  return '<section class="auth-card profile-card"><div class="eyebrow">ACCOUNT PROFILE</div><h1>계정 정보를 설정하세요</h1><p>필수 정보가 저장되기 전에는 관심 매물 저장, 문의, 매물 등록을 사용할 수 없습니다.</p>' +
    (guardian ? '<div class="notice-card"><b>보호자 관리 계정</b><p>미성년 이용은 법정대리인 본인의 실명·연락처·주소를 입력하고 계정을 관리해야 합니다.</p></div>' : '') +
    '<form id="profile-form"><label class="field">계정 구분<select name="account_type" id="account-type" required><option value="individual"' + (accountType === 'individual' ? ' selected' : '') + '>개인 · 사업자등록번호 불필요</option><option value="business"' + (business ? ' selected' : '') + '>사업자 · 사업자 정보 필요</option></select></label><label class="field">' + (guardian ? '보호자 실명' : '실명') + '<input name="legal_name" required maxlength="100" autocomplete="name" value="' + esc(p.legal_name || '') + '"></label><label class="field">' + (guardian ? '보호자 전화번호' : '전화번호') + '<input name="phone" type="tel" required maxlength="30" pattern="[+0-9() -]{8,30}" autocomplete="tel" value="' + esc(p.phone || '') + '"></label><label class="field">' + (guardian ? '보호자 집주소' : '집주소') + '<textarea name="home_address" required maxlength="500" autocomplete="street-address">' + esc(p.home_address || '') + '</textarea></label><div id="business-profile-fields"' + (business ? '' : ' hidden') + '><label class="field">사업자 상호<input name="business_name" id="business-name" maxlength="120" value="' + esc(p.business_name || '') + '"></label><label class="field">사업자등록번호<input name="business_registration_no" id="business-registration-no" inputmode="numeric" maxlength="20" placeholder="000-00-00000" value="' + esc(p.business_registration_no || '') + '"></label></div><p class="small-note">개인 계정에는 사업자등록번호가 필요하지 않습니다. 사업자 매물 등록에 실제 사업자 정보를 사용하는 경우에만 사업자 계정을 선택하세요. 집주소는 공개되지 않습니다.</p><label class="check"><input type="checkbox" name="profile_confirm" required><span>입력한 정보가 사실이며, 개인정보 처리방침에 안내된 목적으로 처리되는 것을 확인했습니다.</span></label><button class="primary full" type="submit">정보 저장하고 계속</button></form></section>';
}
function sellerPage() {
  const role = state.profile?.role;
  if (role !== 'admin') return `<section class="auth-card"><h1>운영자 전용</h1><p>1차 버전의 매물 등록은 프로젝트 운영자 계정에서만 가능합니다. 외부 판매자 입점은 2단계에서 추가합니다.</p></section>`;
  return `<section class="page-title"><div class="eyebrow">OPERATOR INVENTORY</div><h1>운영자 매물 등록</h1><p>관리자 계정은 개인 계정으로 사용할 수 있습니다. 매물에는 실제 판매자의 사업자 정보와 공개 연락처를 입력하고, 등록 후 관리자 검토를 거쳐 공개합니다.</p></section><form id="listing-form" class="form-card"><div class="form-grid"><label class="field">바이크 모델<input name="make_model" required maxlength="120"></label><label class="field">판매 가격 (원)<input name="price_krw" type="number" min="0" required></label><label class="field">연식<input name="year" inputmode="numeric" maxlength="4"></label><label class="field">주행거리 (km)<input name="mileage_km" type="number" min="0"></label><label class="field">배기량 (cc)<input name="engine_cc" type="number" min="0"></label><label class="field">판매 사업자 상호<input name="seller_business_name" id="seller-business-name" required maxlength="120"></label><label class="field">판매 사업자등록번호<input name="seller_business_no" id="seller-business-no" required inputmode="numeric" maxlength="12" pattern="[0-9]{3}-?[0-9]{2}-?[0-9]{5}" placeholder="000-00-00000"></label><label class="field">공개 판매 연락처<input name="seller_contact" type="tel" required maxlength="30"></label><input name="seller_type" type="hidden" value="business"><label class="field wide">차량 설명<textarea name="description" required maxlength="5000"></textarea></label><label class="field wide">정비 내역<textarea name="maintenance" maxlength="4000"></textarea></label><label class="field wide">튜닝<textarea name="tuning" maxlength="3000"></textarea></label><label class="field wide">사고·차량 상태<textarea name="accident_history" maxlength="4000"></textarea></label><label class="field wide">사진 (최대 6장, 장당 8MB)<input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label></div><p class="small-note">여기에 입력하는 정보는 관리자 개인 계정이 아니라 실제 판매 사업자의 정보입니다. 판매 권한과 게시 동의를 확인한 뒤 입력하세요.</p><label class="check public-confirm"><input type="checkbox" name="public_confirm" required><span>실제 판매자의 정보와 차량 설명이 사실이며, 판매자의 동의를 받아 승인 매물에 공개하는 것을 확인합니다.</span></label><button class="primary" type="submit">검토 요청으로 저장</button></form><section class="section"><h2>운영자 등록 매물</h2>${bikeGrid(state.bikes.filter(b => b.owner_id === state.session.user.id && b.seller_type === 'business'))}</section><section class="section"><h2>매물 문의</h2><div id="seller-inquiries" class="admin-list"></div></section>`;
}
function applicationPage() {
  return '<section class="auth-card"><div class="eyebrow">PHASE 2</div><h1>외부 판매자 입점은 준비 중입니다.</h1><p>1차 버전은 프로젝트 운영 사업자 매물만 소개합니다. 검증된 업자와 개인 판매자 입점은 운영 절차를 마련한 뒤 2단계에서 추가합니다.</p></section>';
}
function adminPage() {
  if (state.profile?.role !== 'admin') return '<section class="auth-card"><h1>관리자 권한이 필요합니다.</h1></section>';
  const pending = state.bikes.filter(b => b.seller_type === 'business' && ['draft', 'review'].includes(b.status)).length;
  const published = state.bikes.filter(b => b.seller_type === 'business' && b.status === 'published').length;
  const copyFields = COPY_FIELDS.map(field => '<label class="field cms-field">' + esc(field.label) + '<textarea name="' + esc(field.key) + '" maxlength="3000" required>' + esc(state.copy[field.key] || '') + '</textarea></label>').join('');
  const pageOptions = BANNER_PAGES.map(page => '<option value="' + esc(page.key) + '"' + ((state.editingBanner?.page_key || 'home') === page.key ? ' selected' : '') + '>' + esc(page.label) + '</option>').join('');
  const edit = state.editingBanner || {};
  return '<section class="admin-heading"><div><div class="eyebrow">FOXFILE ADMIN</div><h1>운영 대시보드</h1><p>매물, 문의, 회원 정보와 사이트 홍보 콘텐츠를 관리합니다.</p></div><button class="secondary" data-view="seller">매물 등록</button></section>' +
    '<section class="admin-stats"><article><span>등록 회원</span><strong id="admin-member-count">' + state.members.length + '</strong></article><article><span>검토 대기 매물</span><strong>' + pending + '</strong></article><article><span>판매 중 매물</span><strong>' + published + '</strong></article><article><span>문의</span><strong id="admin-inquiry-count">' + state.inquiries.length + '</strong></article></section>' +
    '<section class="admin-section"><div class="admin-section-head"><div><h2>매물 검토</h2><p>공개 전 매물 정보를 확인하세요.</p></div></div><div id="admin-listings" class="admin-list"></div></section>' +
    '<section class="admin-section"><div class="admin-section-head"><div><h2>고객 문의</h2><p>매물 문의에 포함된 연락 정보는 운영자에게만 표시됩니다.</p></div></div><div id="seller-inquiries" class="admin-list"></div></section>' +
    '<section class="admin-section"><div class="admin-section-head"><div><h2>회원 프로필</h2><p>실명·연락처·집주소는 관리자에게만 보이며 공개 매물에는 표시되지 않습니다.</p></div></div><div id="admin-members" class="member-list"></div></section>' +
    '<section class="admin-section"><div class="admin-section-head"><div><h2>사이트 문구</h2><p>홈·매물·이용 안내 페이지의 홍보 문구를 수정합니다. 약관과 개인정보 처리방침은 별도 버전 검토가 필요합니다.</p></div></div><form id="copy-form" class="cms-form">' + copyFields + '<button class="primary" type="submit">문구 저장</button></form></section>' +
    '<section class="admin-section"><div class="admin-section-head"><div><h2>페이지별 광고 배너</h2><p>업로드한 광고 이미지는 선택한 공개 페이지에 표시됩니다. 이미지에 개인정보나 번호판이 노출되지 않도록 확인하세요.</p></div></div>' +
    '<form id="banner-form" class="form-card banner-form"><input type="hidden" name="banner_id" value="' + esc(edit.id || '') + '"><input type="hidden" name="existing_image_path" value="' + esc(edit.image_path || '') + '">' +
    '<label class="field">표시 페이지<select name="page_key" required>' + pageOptions + '</select></label><label class="field">배너 제목<input name="title" required maxlength="120" value="' + esc(edit.title || '') + '"></label>' +
    '<label class="field wide">소개 문구<textarea name="body" maxlength="500" required>' + esc(edit.body || '') + '</textarea></label><label class="field">이미지 설명<input name="image_alt" required maxlength="180" value="' + esc(edit.image_alt || '') + '"></label>' +
    '<label class="field">이동 주소 (선택)<input name="link_url" type="text" placeholder="https:// 주소 또는 #/list" value="' + esc(edit.link_url || '') + '"></label>' +
    '<label class="field">배너 이미지 (JPG, PNG, WebP · 최대 8MB)<input name="banner_image" type="file" accept="image/jpeg,image/png,image/webp"' + (edit.image_path ? '' : ' required') + '></label>' +
    '<label class="field">정렬 순서<input name="sort_order" type="number" min="0" max="9999" value="' + esc(edit.sort_order ?? 0) + '"></label>' +
    '<label class="check"><input name="is_active" type="checkbox"' + (edit.is_active === false ? '' : ' checked') + '><span>배너를 공개합니다</span></label>' +
    '<div class="button-row"><button class="primary" type="submit">' + (edit.id ? '배너 수정' : '배너 추가') + '</button>' + (edit.id ? '<button class="secondary" type="button" data-action="cancel-banner-edit">수정 취소</button>' : '') + '</div></form>' +
    '<div id="admin-banners" class="banner-admin-list"></div></section>';
}
function guidePage() {
  return '<section class="page-title"><div class="eyebrow">' + copyHtml('guide_kicker') + '</div><h1>' + copyHtml('guide_title') + '</h1><p>' + copyHtml('guide_body') + '</p></section><section class="notice-card"><b>' + copyHtml('guide_phase2_title') + '</b><p>' + copyHtml('guide_phase2_body') + '</p></section><section class="notice-card"><b>' + copyHtml('guide_check_title') + '</b><p>' + copyHtml('guide_check_body') + '</p></section>';
}

function bannerMarkup(pageKey) {
  const items = state.banners.filter(b => b.page_key === pageKey && b.is_active && state.bannerUrls[b.image_path]);
  if (!items.length) return '';
  return '<section class="promo-banners" aria-label="foxfile 광고">' + items.map(b => {
    const href = safeBannerHref(b.link_url);
    const content = '<img src="' + esc(state.bannerUrls[b.image_path]) + '" alt="' + esc(b.image_alt) + '"><span class="promo-shade"></span><span class="promo-copy"><b>' + esc(b.title) + '</b><span>' + esc(b.body) + '</span></span>';
    return href
      ? '<a class="promo-banner" href="' + esc(href) + '"' + (href.startsWith('#/') ? ' data-banner-route="' + esc(href.slice(2)) + '"' : ' target="_blank" rel="noopener noreferrer"') + '>' + content + '</a>'
      : '<article class="promo-banner">' + content + '</article>';
  }).join('') + '</section>';
}

async function fetchListings() {
  if (!supabase) { state.bikes = []; return; }
  const statuses = state.profile?.role === 'admin' ? ['draft', 'review', 'published', 'sold', 'archived'] : ['published', 'sold'];
  const table = state.profile?.role === 'admin' ? 'motorcycles' : 'published_motorcycles';
  const { data, error } = await supabase.from(table).select('*').in('status', statuses).order('created_at', { ascending: false });
  if (error) { setNotice('매물을 불러오지 못했습니다. Supabase 스키마와 RLS 설정을 확인해 주세요.', 'error'); state.bikes = []; }
  else {
    state.bikes = data || []; state.photoUrls = {};
    const paths = [...new Set(state.bikes.flatMap(b => b.photos || []))];
    if (paths.length) {
      const { data: signed, error: photoError } = await supabase.storage.from('motorcycle-photos').createSignedUrls(paths, 3600);
      if (photoError) setNotice('사진을 불러오지 못했습니다. Storage 권한을 확인해 주세요.', 'error');
      else for (const item of signed || []) if (item.path && item.signedUrl) state.photoUrls[item.path] = item.signedUrl;
    }
  }
}
async function loadSiteCopy() {
  if (!supabase) return;
  const { data, error } = await supabase.from('site_copy').select('copy_key,copy_value');
  if (error) { setNotice('사이트 문구를 불러오지 못했습니다. 0004 마이그레이션을 확인해 주세요.', 'error'); return; }
  state.copy = { ...DEFAULT_COPY };
  for (const row of data || []) if (Object.hasOwn(DEFAULT_COPY, row.copy_key)) state.copy[row.copy_key] = row.copy_value;
}
async function loadBanners() {
  if (!supabase) return;
  let query = supabase.from('site_banners').select('id,page_key,title,body,image_path,image_alt,link_url,is_active,sort_order,created_at');
  if (state.profile?.role !== 'admin') query = query.eq('is_active', true);
  const { data, error } = await query.order('sort_order').order('created_at', { ascending: false });
  if (error) { setNotice('광고 배너를 불러오지 못했습니다. 0004 마이그레이션을 확인해 주세요.', 'error'); return; }
  state.banners = data || [];
  state.bannerUrls = {};
  for (const banner of state.banners) {
    const { data: publicData } = supabase.storage.from('foxfile-banners').getPublicUrl(banner.image_path);
    if (publicData?.publicUrl) state.bannerUrls[banner.image_path] = publicData.publicUrl;
  }
}
async function loadAdminMembers() {
  const box = document.querySelector('#admin-members');
  if (!box || state.profile?.role !== 'admin') return;
  const { data, error } = await supabase.from('profiles').select('id,email,account_type,legal_name,phone,home_address,business_name,business_registration_no,profile_complete,created_at').order('created_at', { ascending: false }).limit(500);
  if (error) { box.textContent = '회원 정보를 불러오지 못했습니다. 관리자 권한과 profiles RLS를 확인해 주세요.'; return; }
  state.members = data || [];
  const count = document.querySelector('#admin-member-count');
  if (count) count.textContent = String(state.members.length);
  box.innerHTML = state.members.length ? state.members.map(p => '<article class="member-card"><div class="member-card-head"><b>' + esc(p.legal_name || '프로필 미완성') + '</b><span>' + esc(p.account_type === 'business' ? '사업자' : p.account_type === 'individual' ? '개인' : '미완성') + '</span></div><p>' + esc(p.email || '이메일 미제공') + '</p><dl><dt>전화번호</dt><dd>' + esc(p.phone || '미입력') + '</dd><dt>집주소</dt><dd>' + esc(p.home_address || '미입력') + '</dd>' + (p.account_type === 'business' ? '<dt>사업자 정보</dt><dd>' + esc(p.business_name || '') + ' · ' + esc(p.business_registration_no || '') + '</dd>' : '') + '</dl><small>' + (p.profile_complete ? '정보 입력 완료' : '정보 입력 대기') + '</small></article>').join('') : '<div class="empty">등록된 회원이 없습니다.</div>';
}
function renderAdminBanners() {
  const box = document.querySelector('#admin-banners');
  if (!box || state.profile?.role !== 'admin') return;
  box.innerHTML = state.banners.length ? state.banners.map(b => '<article class="banner-admin-row"><img src="' + esc(state.bannerUrls[b.image_path] || '') + '" alt="' + esc(b.image_alt) + '"><div class="banner-admin-copy"><b>' + esc(BANNER_PAGES.find(p => p.key === b.page_key)?.label || b.page_key) + ' · ' + esc(b.title) + '</b><p>' + esc(b.body) + '</p><small>' + (b.is_active ? '공개 중' : '비공개') + ' · 순서 ' + esc(b.sort_order) + '</small></div><div class="button-row"><button class="secondary" type="button" data-edit-banner="' + esc(b.id) + '">수정</button><button class="secondary" type="button" data-toggle-banner="' + esc(b.id) + '" data-active="' + String(b.is_active) + '">' + (b.is_active ? '숨기기' : '공개') + '</button><button class="danger-button" type="button" data-delete-banner="' + esc(b.id) + '">삭제</button></div></article>').join('') : '<div class="empty">등록된 배너가 없습니다.</div>';
}
async function fetchFavorites() {
  state.favorites = new Set();
  if (!state.session || !state.accepted) return;
  const { data, error } = await supabase.from('favorites').select('motorcycle_id').eq('user_id', state.session.user.id);
  if (error) setNotice('관심 매물을 불러오지 못했습니다.', 'error'); else state.favorites = new Set((data || []).map(x => x.motorcycle_id));
}
async function checkConsent() {
  if (!state.session || !supabase) { state.accepted = false; return; }
  const { data, error } = await supabase.from('legal_acceptances').select('document_key,version').eq('user_id', state.session.user.id);
  if (error) { setNotice('동의 내역을 확인하지 못했습니다. 데이터베이스 마이그레이션을 확인해 주세요.', 'error'); state.accepted = false; return; }
  const rows = data || [];
  state.accepted = ['terms', 'privacy'].every(key => rows.some(r => r.document_key === key && r.version === LEGAL_VERSIONS[key]));
  if (!state.accepted) state.view = 'consent';
}
async function loadProfile() {
  if (!state.session || !supabase) { state.profile = null; return; }
  const { data, error } = await supabase.from('profiles').select('id,email,display_name,role,age_band,guardian_managed,account_type,legal_name,phone,home_address,business_name,business_registration_no,profile_complete,created_at').eq('id', state.session.user.id).maybeSingle();
  if (error) setNotice('계정 권한을 읽지 못했습니다. profiles 테이블과 RLS를 확인해 주세요.', 'error');
  state.profile = data;
  state.ageBand = data?.age_band || 'adult';
}
async function refresh() {
  await loadProfile();
  await checkConsent();
  if (state.session && state.accepted && state.profile?.profile_complete !== true && state.view !== 'login') state.view = 'profile';
  await Promise.all([loadSiteCopy(), loadBanners()]);
  if (state.accepted || !state.session) await fetchListings();
  await fetchFavorites();
  render();
}
function render() {
  const content = !isConfigured
    ? `<main><section class="auth-card setup"><div class="eyebrow">SETUP REQUIRED</div><h1>Supabase 연결 설정이 필요합니다.</h1><p>프로젝트 폴더의 <code>.env.example</code>을 <code>.env.local</code>로 복사해 프로젝트 URL과 anon/publishable key를 입력한 뒤, SQL 마이그레이션을 실행하세요.</p><p>연결 전에는 계정 생성·로그인과 매물 저장이 동작하지 않습니다.</p></section></main>`
    : !isLaunchPreviewEnabled ? `<section class="auth-card setup"><div class="eyebrow">PREVIEW SETUP</div><h1>사이트 미리보기를 사용할 수 없습니다.</h1><p>화면 미리보기를 열려면 <code>VITE_LEGAL_REVIEW_COMPLETE=true</code>로 설정하세요. 로그인과 개인정보 처리는 약관·개인정보 처리방침의 대괄호 항목까지 검토된 뒤에만 사용할 수 있습니다.</p></section>`
    : !state.session && ['account', 'seller', 'apply', 'admin', 'profile'].includes(state.view) ? loginPage()
    : state.session && !state.accepted && state.view !== 'login' ? consentPage()
    : state.view === 'login' ? loginPage()
    : state.view === 'list' ? listPage()
    : state.view === 'favorites' ? favoritesPage()
    : state.view === 'detail' && state.currentBike ? detailPage(state.currentBike)
    : state.view === 'contact' && state.currentBike ? contactPage(state.currentBike)
    : state.view === 'guide' ? guidePage()
    : state.view === 'account' ? accountPage()
    : state.view === 'profile' ? profilePage()
    : state.view === 'seller' ? sellerPage()
    : state.view === 'apply' ? applicationPage()
    : state.view === 'admin' ? adminPage()
    : home();
  const banners = ['home', 'list', 'guide', 'detail'].includes(state.view) ? bannerMarkup(state.view) : '';
  app.innerHTML = `<div class="site-shell">${header()}<main>${state.notice ? `<div class="toast ${state.noticeKind || ''}">${esc(state.notice)}</div>` : ''}${banners}${content}</main><footer><span>© foxfile</span><span>개인정보 문의는 약관에 기재된 운영자 연락처를 이용하세요.</span></footer></div>`;
  if (state.view === 'profile') updateProfileRequirements(document.querySelector('#profile-form'));
  if (state.view === 'admin' && state.profile?.role === 'admin') { loadPendingListings(); loadInquiries(); loadAdminMembers(); renderAdminBanners(); }
  if (state.view === 'seller' && state.profile?.role === 'admin') loadInquiries();
}

async function loadPendingListings() {
  const box = document.querySelector('#admin-listings');
  if (!box) return;
  const pending = state.bikes.filter(b => b.seller_type === 'business' && ['draft', 'review'].includes(b.status));
  box.innerHTML = pending.length ? pending.map(b => `<article class="admin-row"><div><b>${esc(b.make_model)}</b><p>${esc(b.seller_name)} · ${money(b.price_krw)} · ${esc(b.status)}</p><p>${esc(b.description || '')}</p></div><div class="button-row"><button class="primary" data-moderate="${esc(b.id)}" data-status="published">공개 승인</button><button class="secondary" data-moderate="${esc(b.id)}" data-status="archived">내리기</button></div></article>`).join('') : '<div class="empty">검토 대기 매물이 없습니다.</div>';
}
async function loadInquiries() {
  const box = document.querySelector('#seller-inquiries'); if (!box) return;
  let query = supabase.from('inquiries').select('id,motorcycle_id,contact_name,contact_phone,message,created_at').order('created_at', { ascending: false });
  const { data, error } = await query;
  if (error) { box.textContent = '문의함을 불러오지 못했습니다.'; return; }
  state.inquiries = data || [];
  const count = document.querySelector('#admin-inquiry-count');
  if (count) count.textContent = String(state.inquiries.length);
  box.innerHTML = state.inquiries.length ? state.inquiries.map(item => { const bike = state.bikes.find(b => b.id === item.motorcycle_id); return `<article class="admin-row"><div><b>${esc(bike?.make_model || '매물 문의')} · ${esc(item.contact_name)} · ${esc(item.contact_phone)}</b><p>${esc(item.message)}</p><small class="muted">${esc(new Date(item.created_at).toLocaleString('ko-KR'))}</small></div></article>`; }).join('') : '<div class="empty">접수된 문의가 없습니다.</div>';
}
async function acceptDocuments(form) {
  if (!isLegalReviewComplete) { setNotice('약관과 개인정보 처리방침을 완성하기 전에는 계정 동의를 기록할 수 없습니다.', 'error'); render(); return; }
  const fd = new FormData(form);
  const ageBand = String(fd.get('age_band') || '');
  const guardianConsent = fd.get('guardian_consent') === 'on';
  if (!['adult', '14-18', 'under14'].includes(ageBand) || !fd.get('terms') || !fd.get('privacy') || (ageBand !== 'adult' && !guardianConsent)) {
    setNotice('이용자 구분과 필요한 동의를 확인해 주세요.', 'error'); render(); return;
  }
  state.ageBand = ageBand;
  const { error } = await supabase.rpc('accept_current_legal_documents', { p_age_band: ageBand, p_guardian_consent: guardianConsent });
  if (error) { setNotice(`동의 기록을 저장하지 못했습니다: ${error.message}`, 'error'); render(); return; }
  sessionStorage.removeItem('foxfile-pending-consent');
  state.accepted = true; state.view = 'home'; state.notice = '동의 내역이 계정에 저장되었습니다.'; await refresh();
}
async function submitEmailAuth(form) {
  if (!isLegalReviewComplete) { setNotice('약관과 개인정보 처리방침을 완성한 뒤 계정을 사용할 수 있습니다.', 'error'); render(); return; }
  const fd = new FormData(form);
  const mode = form.dataset.mode;
  const email = normalizeAuthEmail(fd.get('email'));
  const password = String(fd.get('password') || '');
  const validationError = validateEmailCredentials({ email, password, confirmPassword: String(fd.get('confirm_password') || ''), mode });
  if (validationError) { setNotice(validationError, 'error'); render(); return; }
  state.authEmail = email;

  if (mode === 'signup') {
    const ageBand = String(fd.get('age_band') || '');
    const guardianConsent = fd.get('guardian_consent') === 'on';
    if (!['adult', '14-18', 'under14'].includes(ageBand) || !fd.get('terms') || !fd.get('privacy') || !fd.get('profile_confirm') || (ageBand !== 'adult' && !guardianConsent)) {
      setNotice('이용자 구분과 필수 약관·개인정보 동의를 확인해 주세요.', 'error'); render(); return;
    }
    state.ageBand = ageBand;
    sessionStorage.setItem('foxfile-pending-consent', JSON.stringify({ terms: true, privacy: true, ageBand, guardianConsent }));
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: location.origin },
    });
    if (error) {
      sessionStorage.removeItem('foxfile-pending-consent');
      const providerDisabled = /disabled|not enabled/i.test(error.message || '');
      setNotice(providerDisabled ? 'Supabase Authentication에서 Email provider를 활성화해야 합니다.' : '회원가입을 완료하지 못했습니다. 입력값과 이메일 설정을 확인해 주세요.', 'error');
      render(); return;
    }
    state.authMode = 'login';
    if (data.session) {
      state.session = data.session;
      state.view = 'home';
      setNotice('계정이 생성되었습니다.', 'success');
      await refresh();
    } else {
      setNotice('인증 이메일을 보냈습니다. 메일의 확인 링크를 열어 가입을 완료해 주세요.', 'success');
      render();
    }
    return;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const providerDisabled = /disabled|not enabled/i.test(error.message || '');
    setNotice(providerDisabled ? 'Supabase Authentication에서 Email provider를 활성화해야 합니다.' : '이메일 또는 비밀번호를 확인해 주세요.', 'error');
    render(); return;
  }
  state.session = data.session;
  state.view = 'home';
  setNotice('로그인했습니다.', 'success');
  await refresh();
}
async function uploadPhotos(files) {
  const paths = [];
  if (files.length > 6) throw new Error('사진은 최대 6장까지 등록할 수 있습니다.');
  try { for (const file of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('JPG, PNG, WebP 사진을 장당 8MB 이하로 선택해 주세요.');
    const safeName = `${crypto.randomUUID()}.${file.type.split('/')[1]}`;
    const path = `${state.session.user.id}/${safeName}`;
    const { error } = await supabase.storage.from('motorcycle-photos').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type });
    if (error) throw error;
    paths.push(path);
  } return paths; } catch (error) { if (paths.length) await supabase.storage.from('motorcycle-photos').remove(paths); throw error; }
}

function updateProfileRequirements(form) {
  const business = form.querySelector('#account-type')?.value === 'business';
  const fields = form.querySelector('#business-profile-fields');
  const name = form.querySelector('#business-name');
  const number = form.querySelector('#business-registration-no');
  if (fields) fields.hidden = !business;
  if (name) name.required = business;
  if (number) number.required = business;
}

app.addEventListener('click', async event => {
  const authModeButton = event.target.closest('[data-auth-mode]');
  if (authModeButton) {
    state.authEmail = document.querySelector('#auth-form [name="email"]')?.value || state.authEmail;
    state.authMode = authModeButton.dataset.authMode === 'signup' ? 'signup' : 'login';
    state.notice = '';
    render();
    return;
  }

  const bannerRoute = event.target.closest('[data-banner-route]');
  if (bannerRoute) {
    event.preventDefault();
    const nextView = bannerRoute.dataset.bannerRoute;
    if (!['home', 'list', 'guide'].includes(nextView)) return;
    state.view = nextView;
    state.notice = '';
    render();
    return;
  }

  const nav = event.target.closest('[data-view]');
  if (nav) {
    event.preventDefault();
    const nextView = nav.dataset.view;
    if (!state.session && ['account', 'seller', 'apply', 'admin', 'profile'].includes(nextView)) {
      state.view = 'login'; setNotice('계속하려면 이메일로 로그인하세요.'); render(); return;
    }
    if (state.session && state.accepted && state.profile?.profile_complete !== true &&
      ['account', 'seller', 'apply', 'admin', 'favorites'].includes(nextView)) {
      state.view = 'profile'; setNotice('필수 계정 정보를 먼저 저장해 주세요.'); render(); return;
    }
    state.view = nextView;
    state.notice = '';
    if (state.view === 'seller' || state.view === 'admin') await fetchListings();
    render();
    return;
  }

  const bikeButton = event.target.closest('[data-bike]');
  if (bikeButton) {
    state.currentBike = state.bikes.find(b => b.id === bikeButton.dataset.bike);
    state.view = 'detail'; render(); return;
  }

  const favorite = event.target.closest('[data-favorite]');
  if (favorite) {
    if (!state.session || !state.accepted) {
      state.view = 'login'; setNotice('관심 매물을 저장하려면 이메일 로그인이 필요합니다.'); render(); return;
    }
    if (state.profile?.profile_complete !== true) {
      state.view = 'profile'; setNotice('관심 매물을 저장하기 전에 계정 정보를 완성해 주세요.'); render(); return;
    }
    const id = favorite.dataset.favorite;
    const result = state.favorites.has(id)
      ? await supabase.from('favorites').delete().eq('user_id', state.session.user.id).eq('motorcycle_id', id)
      : await supabase.from('favorites').insert({ user_id: state.session.user.id, motorcycle_id: id });
    if (result.error) setNotice('관심 매물을 저장하지 못했습니다.', 'error');
    else if (state.favorites.has(id)) state.favorites.delete(id);
    else state.favorites.add(id);
    render(); return;
  }

  const contact = event.target.closest('[data-contact]');
  if (contact) {
    if (!state.session || !state.accepted) {
      state.view = 'login'; setNotice('문의하려면 이메일 로그인과 필수 동의가 필요합니다.'); render(); return;
    }
    if (state.profile?.profile_complete !== true) {
      state.view = 'profile'; setNotice('문의 전에 계정 정보를 완성해 주세요.'); render(); return;
    }
    state.currentBike = state.bikes.find(b => b.id === contact.dataset.contact);
    if (state.currentBike) { state.view = 'contact'; render(); }
    return;
  }

  const editBanner = event.target.closest('[data-edit-banner]');
  if (editBanner) {
    state.editingBanner = state.banners.find(b => b.id === editBanner.dataset.editBanner) || null;
    state.view = 'admin'; render(); return;
  }
  if (event.target.closest('[data-action="cancel-banner-edit"]')) {
    state.editingBanner = null; render(); return;
  }

  const toggleBanner = event.target.closest('[data-toggle-banner]');
  if (toggleBanner) {
    const item = state.banners.find(b => b.id === toggleBanner.dataset.toggleBanner);
    if (!item) return;
    const { error } = await supabase.from('site_banners').update({ is_active: !item.is_active, updated_by: state.session.user.id }).eq('id', item.id);
    setNotice(error ? '배너 상태를 바꾸지 못했습니다: ' + error.message : '배너 공개 상태를 저장했습니다.', error ? 'error' : 'success');
    await loadBanners(); render(); return;
  }

  const deleteBanner = event.target.closest('[data-delete-banner]');
  if (deleteBanner) {
    const item = state.banners.find(b => b.id === deleteBanner.dataset.deleteBanner);
    if (!item || !window.confirm('이 배너를 삭제할까요?')) return;
    const { error } = await supabase.from('site_banners').delete().eq('id', item.id);
    if (error) setNotice('배너를 삭제하지 못했습니다: ' + error.message, 'error');
    else {
      const { error: storageError } = await supabase.storage.from('foxfile-banners').remove([item.image_path]);
      setNotice(storageError ? '배너는 삭제했지만 이미지 파일 정리는 실패했습니다.' : '배너를 삭제했습니다.', storageError ? 'error' : 'success');
      if (state.editingBanner?.id === item.id) state.editingBanner = null;
    }
    await loadBanners(); render(); return;
  }

  const moderate = event.target.closest('[data-moderate]');
  if (moderate) {
    const nextStatus = moderate.dataset.status;
    if (!['published', 'archived'].includes(nextStatus)) return;
    const { error } = await supabase.from('motorcycles').update({ status: nextStatus }).eq('id', moderate.dataset.moderate);
    setNotice(error ? '매물 상태를 변경하지 못했습니다: ' + error.message : '매물 상태를 변경했습니다.', error ? 'error' : 'success');
    await fetchListings(); render(); return;
  }

  if (event.target.closest('[data-action="logout"]')) {
    await supabase.auth.signOut();
    sessionStorage.removeItem('foxfile-pending-consent');
    state.session = null; state.profile = null; state.accepted = false; state.view = 'home'; state.notice = ''; render();
  }
});

app.addEventListener('input', event => {
  if (event.target.id === 'search') {
    state.search = event.target.value;
    const pos = event.target.selectionStart;
    render();
    const replacement = document.querySelector('#search');
    replacement?.focus(); replacement?.setSelectionRange(pos, pos);
  }
});

app.addEventListener('change', event => {
  if (event.target.id === 'age-band') updateGuardianRequirement(event.target.form);
  if (event.target.id === 'account-type') updateProfileRequirements(event.target.form);
});

app.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;

  if (form.id === 'auth-form') { await submitEmailAuth(form); return; }
  if (form.id === 'consent-form') { await acceptDocuments(form); return; }

  if (form.id === 'profile-form') {
    if (!state.session || !state.accepted) { setNotice('로그인과 필수 동의가 필요합니다.', 'error'); render(); return; }
    const fd = new FormData(form);
    const accountType = String(fd.get('account_type') || '');
    const legalName = String(fd.get('legal_name') || '').trim();
    const phone = String(fd.get('phone') || '').trim();
    const homeAddress = String(fd.get('home_address') || '').trim();
    const businessName = String(fd.get('business_name') || '').trim();
    const registrationInput = String(fd.get('business_registration_no') || '').trim();
    const profileError = validateRequiredProfile({ accountType, legalName, phone, homeAddress, businessName, registrationNo: registrationInput });
    if (profileError || !fd.get('profile_confirm')) {
      setNotice(profileError || '개인정보 처리 안내를 확인해 주세요.', 'error'); render(); return;
    }
    const wasComplete = state.profile?.profile_complete === true;
    const { data, error } = await supabase.from('profiles').update({
      display_name: legalName,
      account_type: accountType,
      legal_name: legalName,
      phone,
      home_address: homeAddress,
      business_name: accountType === 'business' ? businessName : null,
      business_registration_no: accountType === 'business' ? normalizeBusinessRegistrationNo(registrationInput) : null,
      profile_complete: true,
    }).eq('id', state.session.user.id).select('id,profile_complete').single();
    if (error || !data) {
      setNotice('계정 정보를 저장하지 못했습니다. 필수 필드와 0004 마이그레이션을 확인해 주세요.' + (error?.message ? ' ' + error.message : ''), 'error');
      render(); return;
    }
    state.view = wasComplete ? 'account' : 'home';
    setNotice('계정 정보를 저장했습니다.', 'success');
    await refresh(); return;
  }

  if (form.id === 'contact-form') {
    const fd = new FormData(form);
    const bike = state.currentBike;
    if (!bike || !state.profile?.profile_complete) { setNotice('계정 정보를 먼저 완성해 주세요.', 'error'); state.view = 'profile'; render(); return; }
    const message = String(fd.get('message') || '').trim();
    if (!message || fd.get('contact_share') !== 'on') { setNotice('문의 내용과 개인정보 전달 동의를 확인해 주세요.', 'error'); return; }
    const { error } = await supabase.from('inquiries').insert({
      motorcycle_id: bike.id,
      buyer_id: state.session.user.id,
      contact_name: state.profile.legal_name,
      contact_phone: state.profile.phone,
      message,
      contact_share_accepted: true,
    });
    setNotice(error ? '문의 전달에 실패했습니다: ' + error.message : '문의가 운영 사업자에게 전달되었습니다.', error ? 'error' : 'success');
    state.view = 'detail'; render(); return;
  }

  if (form.id === 'copy-form') {
    if (state.profile?.role !== 'admin') { setNotice('관리자 권한이 필요합니다.', 'error'); render(); return; }
    const fd = new FormData(form);
    const rows = COPY_FIELDS.map(field => ({
      copy_key: field.key, page_key: field.page_key, label: field.label,
      copy_value: String(fd.get(field.key) || '').trim(), updated_by: state.session.user.id,
    }));
    const { error } = await supabase.from('site_copy').upsert(rows, { onConflict: 'copy_key' });
    if (error) setNotice('사이트 문구를 저장하지 못했습니다: ' + error.message, 'error');
    else { setNotice('사이트 문구를 저장했습니다.', 'success'); await loadSiteCopy(); }
    render(); return;
  }

  if (form.id === 'banner-form') {
    if (state.profile?.role !== 'admin') { setNotice('관리자 권한이 필요합니다.', 'error'); render(); return; }
    const fd = new FormData(form);
    const pageKey = String(fd.get('page_key') || '');
    const title = String(fd.get('title') || '').trim();
    const body = String(fd.get('body') || '').trim();
    const imageAlt = String(fd.get('image_alt') || '').trim();
    const linkInput = String(fd.get('link_url') || '').trim();
    const linkUrl = linkInput || null;
    const imageFile = fd.get('banner_image');
    const oldPath = String(fd.get('existing_image_path') || '');
    if (!BANNER_PAGES.some(page => page.key === pageKey) || !title || !imageAlt || (linkUrl && !safeBannerHref(linkUrl))) {
      setNotice('페이지, 제목, 이미지 설명과 링크 주소를 확인해 주세요.', 'error'); render(); return;
    }
    let imagePath = oldPath;
    let uploadedPath = '';
    try {
      if (imageFile instanceof File && imageFile.size > 0) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(imageFile.type) || imageFile.size > 8 * 1024 * 1024) {
          throw new Error('JPG, PNG, WebP 이미지를 8MB 이하로 선택해 주세요.');
        }
        const ext = imageFile.type.split('/')[1];
        uploadedPath = state.session.user.id + '/' + crypto.randomUUID() + '.' + ext;
        const { error: uploadError } = await supabase.storage.from('foxfile-banners').upload(uploadedPath, imageFile, { cacheControl: '3600', upsert: false, contentType: imageFile.type });
        if (uploadError) throw uploadError;
        imagePath = uploadedPath;
      }
      if (!imagePath) throw new Error('배너 이미지를 선택해 주세요.');
      const row = {
        page_key: pageKey, title, body, image_path: imagePath, image_alt: imageAlt,
        link_url: linkUrl, is_active: fd.get('is_active') === 'on',
        sort_order: Number(fd.get('sort_order') || 0), updated_by: state.session.user.id,
      };
      const bannerId = String(fd.get('banner_id') || '');
      const result = bannerId
        ? await supabase.from('site_banners').update(row).eq('id', bannerId)
        : await supabase.from('site_banners').insert(row);
      if (result.error) throw result.error;
      if (uploadedPath && oldPath && uploadedPath !== oldPath) {
        const { error: cleanupError } = await supabase.storage.from('foxfile-banners').remove([oldPath]);
        if (cleanupError) setNotice('배너는 저장했지만 이전 이미지 정리에 실패했습니다.', 'error');
      } else setNotice('배너를 저장했습니다.', 'success');
      state.editingBanner = null;
      await loadBanners(); render();
    } catch (error) {
      if (uploadedPath) await supabase.storage.from('foxfile-banners').remove([uploadedPath]);
      setNotice('배너를 저장하지 못했습니다: ' + (error.message || '입력 내용을 확인해 주세요.'), 'error');
      render();
    }
    return;
  }

  if (form.id === 'listing-form') {
    if (state.profile?.role !== 'admin' || state.profile?.profile_complete !== true) { setNotice('완성된 관리자 계정이 필요합니다.', 'error'); render(); return; }
    const fd = new FormData(form);
    if (!fd.get('public_confirm')) { setNotice('공개 판매자 정보와 차량 설명 확인에 동의해 주세요.', 'error'); return; }
    const sellerBusinessName = String(fd.get('seller_business_name') || '').trim();
    const sellerBusinessNo = normalizeBusinessRegistrationNo(fd.get('seller_business_no'));
    if (!sellerBusinessName || !sellerBusinessNo) { setNotice('실제 판매 사업자의 상호와 사업자등록번호를 입력해 주세요.', 'error'); render(); return; }
    if (!isValidPhone(fd.get('seller_contact'))) { setNotice('공개 판매 연락처 형식을 확인해 주세요.', 'error'); return; }
    try {
      const photos = await uploadPhotos(fd.getAll('photos').filter(file => file instanceof File && file.size));
      const row = {
        owner_id: state.session.user.id,
        make_model: String(fd.get('make_model') || '').trim(),
        price_krw: Number(fd.get('price_krw')),
        year: Number(fd.get('year')) || null,
        mileage_km: Number(fd.get('mileage_km')) || null,
        engine_cc: Number(fd.get('engine_cc')) || null,
        seller_name: sellerBusinessName,
        seller_contact: String(fd.get('seller_contact') || '').trim(),
        seller_type: 'business',
        seller_business_name: sellerBusinessName,
        seller_business_no: sellerBusinessNo,
        public_seller_info_accepted: true,
        description: String(fd.get('description') || '').trim(),
        maintenance: String(fd.get('maintenance') || '').trim(),
        tuning: String(fd.get('tuning') || '').trim(),
        accident_history: String(fd.get('accident_history') || '').trim(),
        photos,
        status: 'review',
      };
      const { error } = await supabase.from('motorcycles').insert(row);
      if (error && photos.length) await supabase.storage.from('motorcycle-photos').remove(photos);
      setNotice(error ? '매물을 저장하지 못했습니다: ' + error.message : '매물이 등록되어 검토 대기 중입니다.', error ? 'error' : 'success');
      if (!error) await fetchListings();
      render();
    } catch (error) {
      setNotice(error.message || '사진을 업로드하지 못했습니다.', 'error'); render();
    }
  }
});
async function start() {
  if (!isConfigured || !isLaunchPreviewEnabled) { render(); return; }
  if (!isLegalReviewComplete) {
    state.session = null;
    state.profile = null;
    state.accepted = false;
    await Promise.all([loadSiteCopy(), loadBanners(), fetchListings()]);
    render();
    return;
  }
  const { data: { session } } = await supabase.auth.getSession();
  state.session = session;
  if (session) {
    const pending = JSON.parse(sessionStorage.getItem('foxfile-pending-consent') || 'null');
    if (pending?.terms && pending?.privacy && pending?.ageBand) {
      state.ageBand = pending.ageBand;
      const { error } = await supabase.rpc('accept_current_legal_documents', { p_age_band: pending.ageBand, p_guardian_consent: pending.guardianConsent === true });
      sessionStorage.removeItem('foxfile-pending-consent');
      if (!error) state.accepted = true;
    }
  }
  await refresh();
  supabase.auth.onAuthStateChange((_event, sessionNow) => {
    state.session = sessionNow;
    if (!sessionNow) { state.profile = null; state.accepted = false; state.view = 'home'; render(); return; }
    if (_event === 'SIGNED_IN') state.view = 'home';
    queueMicrotask(async () => {
      const pending = JSON.parse(sessionStorage.getItem('foxfile-pending-consent') || 'null');
      if (pending?.terms && pending?.privacy && pending?.ageBand) {
        state.ageBand = pending.ageBand;
        const { error } = await supabase.rpc('accept_current_legal_documents', { p_age_band: pending.ageBand, p_guardian_consent: pending.guardianConsent === true });
        sessionStorage.removeItem('foxfile-pending-consent'); if (!error) state.accepted = true;
      }
      await refresh();
    });
  });
}

render();
start();

