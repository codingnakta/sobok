# 소복소복 SOBOK

눈이 쌓이듯, 마음도 소복소복. 편지로 꾸미는 크리스마스 픽셀 마을입니다.

- 수정된 기획: [`docs/PLAN.md`](docs/PLAN.md)
- 서비스 주소: https://sobok-five.vercel.app
- 진행 상황: [`docs/PLAN.md`](docs/PLAN.md)

| 낮 | 노을 | 밤 |
|---|---|---|
| ![day](docs/style-test/day.png) | ![dusk](docs/style-test/dusk.png) | ![night](docs/style-test/night.png) |

## 실행 방법

필요한 것: Node.js 22.18 이상

```bash
npm install
npm run dev        # http://localhost:3000
```

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버. 화면 왼쪽 위 `DEV` 버튼으로 테스트 패널을 엽니다 |
| `npm run build` / `npm start` | 배포용 빌드와 실행. 테스트 패널은 포함되지 않습니다 |
| `npm run typecheck` | 타입 검사 |
| `npm run art` | 픽셀 스프라이트와 `manifest.json` 다시 생성 |
| `npm run art:preview` | 스프라이트 생성 + `docs/style-test` 미리보기 이미지 생성 |
| `npm run art:icon` | 앱 아이콘 생성 (`public/icons`, `src/app/icon.png`, `src/app/apple-icon.png`) |

### 환경 변수

`.env.example`을 `.env.local`로 복사하고 값을 채웁니다. 두 값 모두 브라우저에 공개되는 값이며, **비밀 키(secret key)는 필요 없습니다**. 모든 규칙은 데이터베이스 함수가 지킵니다.

| 이름 | 값 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 주소 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` 키 |

값이 없으면 앱은 오프라인 체험 모드(`/demo`와 같은 로컬 마을)로 동작합니다.

## 서버 (Supabase)

### 보안 구조

- 모든 테이블은 API에 노출되지 않는 `private` 스키마에 있고, RLS가 켜져 있습니다(정책 없음 = 직접 접근 불가).
- 바깥에서는 `public` 스키마의 함수 9개만 부를 수 있습니다(`supabase/migrations/…_schema.sql`).
  - 로그인 없이: `get_village`, `send_letter`, `server_time`
  - 로그인 후: `my_village`, `create_village`, `place_object`, `remove_object`, `mailbox`, `update_village`
- 편지 내용과 보낸 사람은 **서버 시각 기준 12/25 00:00 KST 전에는 어떤 함수도 돌려주지 않습니다**(주인 포함).
- 편지 저장, 개수 증가, 눈송이 보상은 한 트랜잭션입니다. 금칙어 검사, 도배 제한(IP는 솔트 해시로만 저장), 꾸미기 가격과 길 막힘 검사도 데이터베이스에서 합니다.

### 처음 설정하기

1. Supabase SQL Editor에 `supabase/setup.sql` 전체를 붙여넣고 실행합니다.
2. 아이템, 가격, 금칙어 등 `src/config`를 바꾼 뒤에는 `npm run db:config`로 `…_config.sql`과 `setup.sql`을 다시 만들고, 바뀐 config SQL을 실행합니다.
3. 카카오 로그인 설정은 아래 "카카오 로그인" 항목을 따릅니다.

### 테스트

```bash
npm test                                                     # 필터 등 단위 테스트
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/postgres npm test   # + 데이터베이스 규칙 테스트
```

데이터베이스 테스트는 로컬 PostgreSQL에 Supabase 흉내(`tests/db/supabase-stub.sql`)를 얹어 실행합니다. 비공개 시각, 도배 제한, 보상, 결제, 길 막힘, 잔액과 기록 일치를 검사합니다.

### 운영 메모

- 신고된 편지는 `private.messages`에서 `status = 'reported'`로 표시되고 마을 주인의 편지함에서 사라집니다. Supabase 대시보드 SQL Editor에서 확인합니다.
- 운영자 이름과 문의 이메일은 `src/config/site.json`에서 바꾸면 개인정보 처리방침에 반영됩니다.

### 카카오 로그인

1. [Kakao Developers](https://developers.kakao.com)에서 앱을 만들고 **REST API 키**를 확인합니다.
2. REST API 키 설정에서 **카카오 로그인 리다이렉트 URI**에 `https://<프로젝트>.supabase.co/auth/v1/callback`을 추가하고, **Client Secret**을 만들어 활성화합니다.
3. 카카오 로그인을 **ON**으로 하고 동의항목에서 **닉네임, 프로필 사진**을 설정합니다(이메일은 비즈 앱만 가능해서 받지 않습니다).
4. Supabase 대시보드 → Authentication → Providers → **Kakao**를 켜고, REST API 키와 Client Secret을 입력한 뒤 **Allow users without an email**을 켭니다.
5. Authentication → URL Configuration의 Redirect URLs에 `http://localhost:3000/**`와 배포 주소(`https://…/**`)를 추가합니다.

## 1단계에서 되는 것

- 공중에 뜬 아이소메트릭 픽셀 섬, 앞뒤 두 겹으로 내리는 눈
- **실제 서울 시간**에 맞춘 하늘 변화(새벽, 일출, 아침, 낮, 일몰, 밤). 해 고도를 계산하고, 새로고침 없이 바뀝니다.
- 밤에는 창문, 가로등, 소원 트리 장식과 별에 불이 켜집니다(별도 빛 레이어). 굴뚝 연기, 별 반짝임, 가로등 깜빡임도 있습니다.
- **캐릭터 걷기**: 바닥을 누르면 길을 찾아 걸어갑니다. 물건을 누르면 옆으로 가서 반응합니다.
- **꾸미기**: 눈송이로 아이템을 사서 원하는 칸에 놓습니다. 물건을 치우면 눈송이를 돌려받습니다. 길이 막히는 배치는 막습니다.
- **소원 트리**: 받은 편지 수만큼 장식이 걸립니다.
- 확대와 축소(버튼, 두 손가락, 마우스 휠), 화면 끌어서 둘러보기
- 설정: 눈 끄기, 움직임 줄이기. 시스템의 '동작 줄이기' 설정도 따릅니다.
- 화면이 보이지 않으면 애니메이션을 멈춥니다. 저사양 기기에서는 눈송이 수를 줄입니다.
- 마을 상태는 브라우저(localStorage)에 저장되어 새로고침해도 유지됩니다(2단계에서 서버로 이동).

### 테스트 패널 (개발 환경 전용)

시간 고정(새벽, 일출, 아침, 낮, 일몰, 밤, 슬라이더), 크리스마스 직전·당일, 받은 편지 수 조절, 눈송이 추가, 마을 초기화, 눈 켜고 끄기, 타일 격자 보기를 할 수 있습니다. `process.env.NODE_ENV === 'development'`일 때만 불러오므로 배포 빌드에는 들어가지 않습니다.

## 프로젝트 구조

```
src/
  app/                    Next.js 페이지: / (첫 화면), /create, /v/[slug], /demo, /auth/callback
  proxy.ts                로그인 세션 쿠키 갱신 (Next.js 16의 미들웨어)
  lib/                    Supabase 클라이언트, 데이터베이스 함수 호출(api.ts), 한국어 조사
  components/             화면 UI (React): 상단 정보, 꾸미기, 설정, 테스트 패널
  config/                 설정 데이터 (코드 수정 없이 바꾸는 값)
    items.json              상점 아이템: 이름, 가격, 스프라이트
    economy.json            시작 눈송이, 편지당 보상, 환불 비율
    starter-village.json    새 마을의 초기 배치
    environment.json        시간대별 하늘·조명 색, 위치(서울), 크리스마스 시각
  game/
    env/                  해 고도 계산, 시계(테스트용 시간 고정), 시간대별 환경 보간
    world/                마을 데이터, 타일 격자, 길찾기, 상태 저장소
    rules/                배치·가격 규칙 (서버에서도 재사용할 순수 함수)
    render/               PixiJS 렌더러: 배경, 눈, 캐릭터, 깊이 정렬, 입력, 카메라
    assets/               스프라이트 manifest 로더
public/
  assets/sprites/         생성된 스프라이트 PNG + manifest.json
  fonts/                  Galmuri11 픽셀 폰트 (SIL OFL 1.1, 라이선스 파일 포함)
supabase/
  migrations/             스키마·함수(…_schema.sql), 설정 데이터(…_config.sql, 생성됨)
  setup.sql               새 프로젝트에 한 번에 붙여넣는 파일 (생성됨)
tests/                    필터 단위 테스트, 데이터베이스 규칙 테스트
tools/
  db/generate.ts          src/config → SQL 설정 데이터 생성
  web-preview/            서버 없이 여는 테스트 페이지 빌드
  pixel/                  픽셀 렌더러 (도형 → 스프라이트), PNG 저장
  art/                    물건 레시피, 손으로 찍은 스프라이트, 빌드·미리보기 스크립트
```

렌더링(`game/render`), 규칙(`game/rules`), 데이터(`game/world`, `config`), UI(`components`)를 분리했습니다. 렌더러는 저장소 상태를 그리고 탭을 알릴 뿐 규칙을 직접 바꾸지 않습니다.

## 홈 화면에 추가 (PWA)

- `src/app/manifest.ts`가 앱 이름, 색, 아이콘(192, 512, 마스커블 512)을 알려 줍니다. 크롬 설치 가능성 검사에서 오류가 없습니다.
- 첫 방문 때 기기에 맞는 안내가 한 번 뜹니다(`InstallHint`).
  - 안드로이드 크롬: "앱 설치" 버튼으로 바로 설치
  - 아이폰 사파리: 공유 → 홈 화면에 추가 안내
  - 카카오톡 안 브라우저: 기본 브라우저로 열기 버튼
  - 인스타그램 등: 다른 브라우저로 열기 안내
- 아이콘 원본은 64×64 픽셀 그림이고, 정수 배율로만 키워서 선명합니다(`docs/icon.png`).

## 에셋 교체 방법

1. 물건마다 파일이 최대 세 장입니다. `<key>.png`(본체, 낮 기준), `<key>.light.png`(밤 불빛, 가산 합성), `<key>.shadow.png`(흰색 바닥 그림자 마스크)
2. `manifest.json`의 `anchor`는 그림 안에서 물건 바닥 기준점(타일 위쪽 꼭짓점)의 픽셀 위치입니다. 차지하는 칸은 `footprint`(타일 수)입니다.
3. 새 그림을 같은 파일 이름과 같은 `anchor`로 덮어쓰면 **코드 수정 없이** 바뀝니다. 크기가 달라지면 `manifest.json`의 `anchor`와 `size`만 고칩니다.
4. 새 아이템은 `tools/art/objects.ts`에 레시피를 추가하고 `npm run art`를 실행한 뒤 `src/config/items.json`에 한 줄을 추가하면 됩니다. 손으로 그린 PNG라면 레시피 대신 manifest에 직접 항목을 추가합니다.
5. 캐릭터 시트 `character.png`는 16×24 프레임으로, 행은 ↙ ↘ ↖ ↗, 열은 `idle_0, idle_1, walk_0..3`입니다.

### 픽셀 그림 규칙

- 바닥 타일은 32×16 마름모이고, 1타일은 월드 16단위입니다. 빛은 왼쪽 위에서 오며 윗면 > 왼쪽 면 > 오른쪽 면 순으로 밝습니다.
- 재료마다 5단계 명암 팔레트(`tools/pixel/palette.ts`)를 쓰고, 0번 색은 외곽선입니다.
- 화면 확대 배율은 기기 실제 픽셀 기준 정수로 맞춰 픽셀이 흐려지지 않습니다.

## 라이선스 메모

- 폰트: [Galmuri](https://github.com/quiple/galmuri) (SIL Open Font License 1.1), `public/fonts/Galmuri-OFL.md`
- 그림: 이 저장소의 코드로 생성
