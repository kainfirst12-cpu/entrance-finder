# 정시 합격 판정·전문대 찾기 자료 만들기

정시 가이드의 «🎯 4년제 합격 판정», «🏫 전문대 찾기» 탭이 쓰는 자료입니다.

- **4년제:** 대학어디가 대학별 입시결과 — 2026학년도 정시(수능위주) 모집단위별 경쟁률·충원·백분위 50%/70%컷
- **전문대:** 전문대학포털 전년도 입시결과 — 2026학년도 정시 학과별 경쟁률·합격자 평균·최저(수능/학생부)

두 자료 모두 협의회 저작물이라 공개 저장소에 올리지 않습니다(.gitignore). 운영 서버는 비공개 DB(`ef_settings`, key `private:jeongsi-ipgyeol`)에서 읽습니다.
전문대학포털 자료는 수익 목적 이용에 협의회 허락이 필요하므로 패스파인더 관리자 화면에서만 씁니다.

## 순서 (원장님 PC, 이 폴더에서)

```bash
npm install cheerio
node scrape-adiga-jeongsi.mjs probe     # 처음 한 번: 정시 표가 나오는 전형 코드와 머리글 확인
node scrape-adiga-jeongsi.mjs           # 218개 대학 × 전형 코드 05·03·06, 모든 쪽 → out/adiga-jeongsi-raw/ (약 1시간 반, 끊기면 다시 실행하면 이어받기)
node scrape-procollege.mjs probe        # 처음 한 번: 검색 양식 칸 이름·쪽 넘김 확인
node scrape-procollege.mjs              # → out/procollege-2026.json (정시·추가모집 행만)
node scrape-procollege-method.mjs 2026  # 전문대 전형방법(정시) — 작년
node scrape-procollege-method.mjs 2027  # 전문대 전형방법(정시) — 올해 → 학과별 «⚠ 2027 변경»(반영비율·모집인원·학과 이름·모집 없음)
node build-jeongsi-ipgyeol.mjs          # → backend/data/jeongsi-ipgyeol/data.json, 머리글 종류·행 수 출력
cd ../../backend && node scripts/jeongsi-ipgyeol-upload.mjs   # 운영 DB에 올림(10분 안에 화면 반영)
```

## 확인할 것
- 작년 결과에 대학이 통째로 없는 곳(2026: 동양미래대·오산대 등 7곳)은 `build`가 2027 전형방법에서 학과를 가져와 «작년 결과 없음»(only27) 줄로 넣습니다. 전형방법 원본에 대학 이름이 빈 줄은 링크의 대학 코드로 채웁니다(`lib.mjs` `UNIV_BY_CODE`). 수집 끝에 «⚠ 이름 없는 대학 코드»가 나오면 포털의 다른 학년도에서 같은 코드의 이름을 찾아 넣습니다.
- 결과가 있는 대학의 올해 새 학과(newDept)와 결과만 빠진 학과도 같은 방식으로 들어갑니다. 이름이 비슷한 사라진 학과는 `similar`로 붙지만 판정에는 쓰지 않습니다.
- 4년제 컷 중 대학이 1로 채워 올린 값과 백분위 칸에 등급을 적은 대학(송원대)은 «자료 없음»(noCut)으로 비웁니다. 일부 영역만 실린 컷은 `areas`·`pick`·`tam1`로 표시하고, 화면은 학생의 같은 영역 점수와 비교합니다. 잘 본 영역을 골라 쓰는 대학은 `area-rules.mjs`(어디가 공식 반영방법을 옮긴 표)에 있고, 해마다 다시 확인해야 합니다.
- 다개년 추이 수집이 덜 끝났으면 `HIST_YEARS= node build-jeongsi-ipgyeol.mjs`로 만듭니다.
- 어디가는 한 쪽에 10행만 줍니다(쪽 크기 지정은 무시됨). 수집기가 마지막 쪽까지 넘기므로, `build` 출력에서 서울대·연세대처럼 큰 대학의 행 수가 수십 행 이상인지 봅니다(2026: 서울대 82, 고려대 159).
- 급하면 `ADIGA_CODES=05 node scrape-adiga-jeongsi.mjs`로 수능위주만 먼저 받아 올리고, 나중에 `ADIGA_CODES=03,06`으로 실기·기타 안의 정시 행을 덧붙입니다.
- 70%컷은 «백분위 70%»의 «평균백분위» 칸입니다. `build` 출력의 «고른 칸» 줄이 `pct70=수능 백분위 70% 평균백분위`인지 봅니다.
- `probe` 결과에서 4년제 «백분위 70%컷»에 해당하는 머리글이 잡히는지 봅니다. `build` 출력의 «백분위 70%컷 있는 행» 수가 0이면 머리글 이름이 예상과 다른 것이니 출력 내용을 Claude에게 보여 주세요.
- 전문대학포털은 쪽마다 양식을 다시 보내는 방식입니다. `probe`에서 `pageName`이 비어 있으면 출력 내용을 Claude에게 보여 주세요.
- 새 학년도가 나오면 `scrape-adiga-jeongsi.mjs`의 `SYR`, `PC_YEAR=2027 node scrape-procollege.mjs`처럼 연도만 바꿔 다시 돌립니다.

## 2027 수능 반영방법
- `scrape-adiga-method.mjs` → `out/adiga-method-2027/<대학코드>.json` (어디가 2027 전형평가기준 글, `FORCE=1` 이면 다시 받음). 저장소에 올리지 않는다.
- `area-rules.mjs` = 작년 70%컷과 비교할 때 쓰는 **2026** 선택 규칙. 작년 컷이 2026 방식의 평균이므로 2027로 바꾸지 않는다.
- `method27.mjs` = 2027에 달라진 점(chg)·2027 방식 안내(now)·같음 확인(same)·글 없음(none). 자료 만들 때 행의 `ref27` 로 붙고, 화면의 «2027» 칸·«왜?»·합격 가능성 폭에 쓰인다.
- 변경표 열 순서가 대학마다 다르다(동국WISE·성균관은 2026이 왼쪽). 머리글을 꼭 확인할 것.
