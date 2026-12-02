# 소복소복 SOBOK

눈이 쌓이듯, 마음도 소복소복. 편지로 꾸미는 크리스마스 픽셀 마을입니다.

- 수정된 기획: [`docs/PLAN.md`](docs/PLAN.md)
- 현재 단계: **1단계 마을 렌더링 프로토타입** (서버 없이 테스트 데이터로 동작)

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

### 환경 변수

1단계에는 필요한 환경 변수가 없습니다. 2단계(Supabase 연결)부터 `.env.local`이 필요하며, 그때 `.env.example`을 추가합니다.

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
  app/                    Next.js 페이지와 전역 스타일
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
tools/
  pixel/                  픽셀 렌더러 (도형 → 스프라이트), PNG 저장
  art/                    물건 레시피, 손으로 찍은 스프라이트, 빌드·미리보기 스크립트
```

렌더링(`game/render`), 규칙(`game/rules`), 데이터(`game/world`, `config`), UI(`components`)를 분리했습니다. 렌더러는 저장소 상태를 그리고 탭을 알릴 뿐 규칙을 직접 바꾸지 않습니다.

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
