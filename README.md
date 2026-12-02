# 소복소복 SOBOK

눈이 쌓이듯, 마음도 소복소복. 편지로 꾸미는 크리스마스 픽셀 마을입니다.

- 수정된 기획: [`docs/PLAN.md`](docs/PLAN.md)
- 현재 단계: **픽셀 아트 스타일 테스트** (앱은 아직 없음)

## 스타일 테스트 결과

| 낮 | 노을 | 밤 |
|---|---|---|
| ![day](docs/style-test/day.png) | ![dusk](docs/style-test/dusk.png) | ![night](docs/style-test/night.png) |

## 그림 생성 도구

필요한 것: Node.js 22.18 이상. 외부 패키지는 쓰지 않습니다.

```bash
npm run art          # public/assets/sprites 에 스프라이트와 manifest.json 생성
npm run art:preview  # 위 작업 + docs/style-test 에 낮/노을/밤 미리보기 생성
```

### 구조

```
tools/pixel/png.ts       PNG 저장
tools/pixel/image.ts     이미지 합성, 노이즈, 디더링 도우미
tools/pixel/palette.ts   팔레트(재료별 5단계 명암). 색은 모두 여기서만 정의
tools/pixel/iso.ts       아이소메트릭 렌더러: 도형 → 픽셀 스프라이트 (빛, 외곽선, 그림자, 불빛 레이어)
tools/art/objects.ts     물건 레시피(오두막, 소나무, 가로등, 눈사람, 선물, 소원 트리, 섬)
tools/art/pixelmaps.ts   손으로 찍은 스프라이트(캐릭터, 장식 구슬, 별)
tools/art/build.ts       스프라이트 + manifest.json 생성
tools/art/preview.ts     샘플 마을 합성(스타일 확인용)
```

### 스프라이트 규칙과 교체 방법

물건마다 파일이 최대 세 장입니다.

- `<key>.png`: 본체 그림(낮 기준)
- `<key>.light.png`: 밤 불빛. 가산 합성으로 그립니다.
- `<key>.shadow.png`: 바닥 그림자 마스크

`manifest.json`의 `anchor`는 그림 안에서 물건 바닥 기준점(타일 위쪽 꼭짓점)의 픽셀 위치입니다. 그림을 손으로 다시 그릴 때도 파일 이름과 `anchor`만 맞추면 코드를 고치지 않고 교체할 수 있습니다.
