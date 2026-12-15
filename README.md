# foxfile

foxfile은 Supabase 인증·DB·Storage를 사용하는 모바일 우선 바이크 매물 서비스입니다. 현재 1차 운영은 foxfile 운영 사업자가 판매하는 사업자 매물만 등록합니다. 샘플 매물·샘플 사진은 저장하지 않습니다.

## 로컬 실행

1. Node.js 20.19 이상을 설치합니다.
2. 이 폴더에서 npm install을 실행합니다.
3. .env.example을 .env.local로 복사하고 Supabase Project URL과 publishable key를 입력합니다. service_role 또는 secret key는 브라우저 환경파일이나 GitHub에 넣지 않습니다.
4. Supabase SQL Editor에서 0001, 0002, 0003, 202612150004_foxfile_auth_content.sql을 순서대로 실행합니다. 0001~0003을 이미 실행했다면 새 0004만 실행합니다.
5. npm run dev로 로컬에서 확인하고, npm run build로 배포용 빌드를 생성합니다.

.env.local은 Git에서 제외됩니다. .env.example은 비밀값이 없는 환경 변수 이름 안내 템플릿이므로 프로젝트 설정에 필요합니다.

## 소셜 로그인 설정

화면은 Google, Apple, Kakao OAuth만 호출합니다. Supabase Dashboard의 Authentication → Providers에서 세 제공자를 켜고 각 제공자의 Client ID/Secret을 입력해야 합니다. 이메일 직접 가입·로그인은 화면에 없습니다. Supabase Authentication에서 Email provider도 꺼야 이메일 OTP/비밀번호 인증이 API에서 활성화된 상태로 남지 않습니다.

각 제공자 개발자 콘솔의 OAuth callback에는 Supabase Dashboard가 표시하는 https://<project-ref>.supabase.co/auth/v1/callback 주소를 등록합니다. 앱으로 돌아오는 URL은 Supabase Authentication → URL Configuration의 Redirect URLs에 추가합니다. 로컬 Vite 주소는 터미널에 표시된 실제 주소를 사용합니다(기본값 http://127.0.0.1:5173). 배포 도메인을 정한 뒤에는 해당 도메인도 추가하고 Site URL을 운영 도메인으로 바꿉니다.

공식 설정 안내:

- [Supabase Google 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Supabase Apple 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple)
- [Supabase Kakao 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao)
- [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

Google/Kakao/Apple의 개발자 앱 생성과 Client ID·Secret 발급은 운영자 계정이 필요하므로 Dashboard에서 직접 진행해야 합니다. Secret, Apple .p8 키, Kakao client secret을 채팅이나 GitHub에 올리지 마세요. Apple 웹 OAuth 비밀키는 정기 교체가 필요합니다.

## 가입과 개인정보

OAuth 인증 후 계정 설정 화면에서 개인/사업자 구분, 실명, 전화번호, 집주소를 모두 입력해야 문의·관심 매물·매물 등록 기능을 쓸 수 있습니다. 사업자 계정은 상호와 10자리 사업자등록번호도 필요합니다. 프로필은 본인과 조건을 충족한 관리자만 읽을 수 있고, 집주소는 공개 매물·문의 내용에 넣지 않습니다. 문의 제출 시 동의한 경우 실명과 전화번호만 운영 사업자에게 전달됩니다.

DB 마이그레이션 0004는 필수 프로필과 편집 가능한 사이트 문구·페이지별 이미지 배너를 추가하고 약관/개인정보 동의 버전을 v4로 올립니다. `VITE_LEGAL_REVIEW_COMPLETE=true`로 설정하면 공개 사이트 미리보기를 열 수 있습니다. 약관·개인정보 문서에 대괄호 항목이 남아 있으면 OAuth 로그인, 회원가입, 계정 조회·저장 등 개인정보 기능은 계속 잠겨 있습니다. 해당 항목과 실제 운영 절차를 검토한 뒤에만 계정 기능을 사용하세요.

현재 미성년자 보호 흐름은 실제 법정대리인 관계 확인이나 외부 본인확인 서비스 연동을 포함하지 않습니다. 그 확인 절차와 개인정보 처리 근거를 운영 전에 정해야 합니다. 집주소와 실명·전화번호를 필수 수집하기 전에 목적·보유기간 및 접근권한을 실제 운영에 맞춰 검토해야 합니다.

## 관리자

관리자 계정은 OAuth로 먼저 가입하고 필수 프로필을 완성해야 합니다. Supabase Dashboard → Authentication → Users에서 계정이 생성되었는지 확인한 다음, SQL Editor에서 해당 계정의 이메일 또는 UID를 조건에 넣어 `profiles.role`을 `admin`으로 설정합니다. 계정 생성 전에 실행하면 수정되는 행이 없습니다.

    update public.profiles
    set role = 'admin'
    where lower(email) = lower('OAuth에 가입한 이메일')
    returning id, email, role;

사이트를 새로고침하면 관리자 대시보드에서 매물 검토·문의 확인·회원 프로필 확인·홈/매물/안내 페이지의 홍보 문구 수정·배너 등록/수정/공개/삭제를 할 수 있습니다. 법률 문서는 임의 문구 편집에서 제외됩니다. 약관과 개인정보 처리방침은 실제 정보와 법률 검토 후 버전을 올리고 재동의를 받아야 합니다.

사업자 매물 등록은 공개용 판매자 연락처와 차량 사진/이력 정보를 입력합니다. 공개 연락처에는 개인 프로필 전화를 자동으로 채우지 않습니다. 판매 사업자 상호와 등록번호는 로그인 프로필의 값과 DB에서 대조합니다. 사용자 주소는 매물 또는 문의에 공개하지 않습니다.

## 기능 범위

구현 범위는 매물 열람·상세·관심 저장, 관리자 매물 공개 검토, 문의 전달, 필수 프로필, OAuth 로그인 화면, 관리자 콘텐츠 편집과 배너 관리입니다. `npm test`는 핵심 입력·링크 검증을 실행합니다. 카드 결제, 주문·환불·배송, 계약, 매출·수익 계산, 외부 판매자 입점은 아직 구현하지 않았습니다. 실제 판매·결제 구조를 추가하기 전에 거래 흐름과 소비자 안내를 다시 설계해야 합니다.
