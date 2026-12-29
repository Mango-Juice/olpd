# 공개 배포와 검색 설정

대표 주소는 https://olpd.vercel.app/ 이다. 도메인을 옮길 때는 `index.html`의 canonical, OG, Twitter 이미지, JSON-LD와 `public/robots.txt`, `public/sitemap.xml`, 공유 이미지의 주소, `scripts/check-public-site.ts`의 기대 주소를 함께 바꾼다.

## 배포

- `.github/workflows/ci.yml`은 PR과 `main`에서 `npm ci`, `npm test`, `npm run build`를 실행한다. 배포 토큰과 API 키는 쓰지 않는다. CI를 병합 조건으로 강제하려면 GitHub의 `main` 보호 규칙에 `check`를 필수로 지정한다.
- Vercel 프로젝트 `olpd`가 저장소와 연동되어 `main`은 운영, 다른 브랜치는 Preview로 배포한다. CI와 배포는 서로 기다리지 않는다.
- `.vercelignore`는 문서, 검사, 로컬 자료를 업로드에서 뺀다. `public/`과 `VITE_` 환경변수는 공개되므로 비밀값을 두지 않는다.

- 운영을 이전 배포로 되돌린 뒤에는 `olpd.vercel.app` 별칭이 그 배포를 가리키는지 확인하고, 아니면 직접 연결한다.

| 환경변수 | 쓰임 |
| --- | --- |
| `TYPESAFE_API_KEY` | 프롤로그와 1장의 Jev 키 |
| `DEEPSEEK_API_KEY` | 2장부터의 DeepSeek 키 |
| `CAMPAIGN_DEEPSEEK_THINKING` | 선택. 비우면 `disabled`, 비교할 때만 `low` |
| `AI_ENABLED` | 선택. `false`면 제공자 호출을 멈춤 |
| `AI_STRUCTURED_LOGS` | 선택. `false`면 요청 로그를 끔 |

## 검색과 공유

- 색인하는 주소는 `/`와 `/guide/`뿐이다. 장 선택은 같은 페이지의 로컬 상태이므로 사이트맵에 넣지 않는다. `/api/` 응답은 noindex다.
- `index.html`의 네이버와 Google 확인 태그는 공개용 값이므로 그대로 둔다. 소유 확인과 사이트맵 제출은 각 콘솔에서 따로 한다.
- 공유 이미지 `public/og/one-line-per-death.png`(1200×630)는 `npm run generate:og`로 다시 만들고 눈으로 확인한다.
- `color-scheme: only light`는 브라우저의 자동 다크모드 변환을 막는 설정이다.

## 릴리스 검사

```sh
npm run build
npm run check:seo
SITE_URL=https://olpd.vercel.app npm run check:seo   # 배포 후
```

배포 뒤에는 새 브라우저에서 게임 진입과 API 응답도 확인한다.
