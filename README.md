# 동대문승무 월간 근무표 + 관리자 대시보드

원본 [dongseoung-month-cowoker](https://github.com/guijanam/dongseoung-month-cowoker)의 월간 근무표 조회 화면 위에 Supabase `coworker_list` 테이블을 CRUD 할 수 있는 관리자 대시보드를 추가한 버전입니다.

## 시작하기

### 1. 환경변수 설정

`.env.local`을 생성하고 다음 값을 채웁니다.

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...

# 소속별 관리자 비밀번호 — JSON 한 줄, key는 coworker_list.office_name과 일치해야 함
ADMIN_PASSWORDS={"동대문승무소":"dongdaemun1234","대공원승무소":"daegongwon1234"}
```

`ADMIN_PASSWORDS`는 절대 클라이언트로 노출되지 않으며, 서버 라우트(`/api/admin/login`)에서만 사용됩니다.
비밀번호를 추가/변경하려면 `.env.local`을 수정하고 서버를 재시작(또는 Vercel 등에서는 env 갱신 후 재배포)하면 됩니다.

### 2. 의존성 설치 / 실행

```bash
npm install
npm run dev
```

- 일반 사용자: `http://localhost:3000`
- 관리자 로그인: `http://localhost:3000/admin/login`
- 관리자 대시보드: `http://localhost:3000/admin`

## 관리자 대시보드 기능

- 로그인 시 **소속을 드롭다운에서 선택** (목록은 `coworker_list.office_name` distinct 자동 추출)
- 소속별로 **별도의 비밀번호** (`ADMIN_PASSWORDS`)
- `coworker_list` 테이블 전체 조회 (사번 오름차순)
- 이름·사번·소속·전화번호로 검색
- 직무(`staff_position`)별 필터 탭
- 행 추가 / 수정 / 삭제 (모달 폼)
- HttpOnly 쿠키 기반 세션 (8시간, 소속+비번 SHA-256으로 위조 방지), Next.js proxy(미들웨어)에서 `/admin/*` 보호
- 다크 모드 토글, 원본 디자인(shadcn/ui + Tailwind v4) 유지

### 다루는 컬럼

`staff_id` (PK), `staff_name`, `staff_position`, `office_name`, `phone_number`,
`reference_date`, `reference_shift`, `pattern_id`, `user_id`

> Supabase RLS가 활성화되어 있다면 anon 키로 INSERT/UPDATE/DELETE가 차단될 수 있습니다.
> 개발 시에는 정책을 일시적으로 허용하거나, 운영에서는 service role key를 서버 라우트에서 사용하도록 확장하세요.

## 공휴일 자동 동기화

공공데이터포털 [특일 정보 API](https://www.data.go.kr/data/15012690/openapi.do)의 공휴일을
Supabase `holidays` 테이블에 **매월 자동으로** 채워 넣습니다.

포털은 다음 연도 공휴일을 보통 전년도 하반기에 공표하므로, 매월 1일에 확인해서
새 연도가 공표되면 그때 자동으로 적재하는 방식입니다. 이미 있는 값은 upsert 라 변화가 없습니다.

| 구성 요소 | 위치 |
| --- | --- |
| Edge Function | `supabase/functions/sync-holidays/index.ts` |
| pg_cron 스케줄 | `supabase/migrations/20260724000000_holidays_unique_and_cron.sql` |
| 1회성 설정 SQL | `supabase/setup-holidays.sql` |

> **스키마는 건드리지 않습니다.** 다른 앱들이 `holidays` 를 `locdate` 기준으로 조회하므로
> 기존 `UNIQUE(locdate)` 제약과 컬럼 구조를 그대로 유지합니다.

### 설정 절차

> ✅ **이미 적용 완료된 상태입니다.** 아래는 다른 환경에 다시 구성하거나
> 재배포할 때를 위한 절차입니다.

```bash
# 1) CLI 로그인 & 프로젝트 연결
supabase login
supabase link --project-ref srsyxsddjbojnwvjoera

# 2) 공공데이터포털 API 키를 Edge Function 시크릿으로 등록
supabase secrets set DATA_GO_KR_SERVICE_KEY="$(grep DATA_GO_KR_SERVICE_KEY .env.local | cut -d= -f2-)"

# 3) Edge Function 배포
supabase functions deploy sync-holidays

# 4) Vault 시크릿(project_url, service_role_key) 등록
#    supabase/setup-holidays.sql 참고

# 5) pg_cron 스케줄 적용
supabase db push
```

> 4번을 건너뛰면 5번 마이그레이션이 `Vault 시크릿 ... 이 없습니다` 오류로 중단됩니다.
> 동작하지 않는 크론이 조용히 등록되는 것을 막기 위한 의도된 동작입니다.

함수 코드만 고쳤을 때는 `supabase functions deploy sync-holidays` 만 다시 실행하면 됩니다.

### 즉시 실행 / 확인

```bash
# 지금 바로 한 번 실행 (2028년 데이터가 이 시점에 들어옵니다)
curl -X POST "https://srsyxsddjbojnwvjoera.supabase.co/functions/v1/sync-holidays" \
  -H "Authorization: Bearer <service_role_key>"

# 특정 연도만 다시 적재하고 싶을 때
curl -X POST "https://srsyxsddjbojnwvjoera.supabase.co/functions/v1/sync-holidays?startYear=2026&yearsAhead=0" \
  -H "Authorization: Bearer <service_role_key>"
```

응답 예시 — 아직 공표되지 않은 연도는 `no_data` 로 표시되며 기존 데이터를 지우지 않습니다.

```json
{
  "ok": true,
  "totalUpserted": 64,
  "results": [
    { "year": 2026, "status": "ok", "upserted": 22 },
    { "year": 2027, "status": "ok", "upserted": 24 },
    { "year": 2028, "status": "ok", "upserted": 18 }
  ]
}
```

2029년이 공표되면 `{ "year": 2029, "status": "ok", ... }` 로 바뀌며 자동 적재됩니다.

크론 상태 확인:

```sql
select jobname, schedule, active from cron.job where jobname = 'sync-holidays';
select status, return_message, start_time
from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'sync-holidays')
order by start_time desc limit 5;
```

### 구현상 주의점

- **같은 날짜에 공휴일이 둘일 수 있음** — 2028-10-03 은 개천절이자 추석입니다.
  `locdate` 에 UNIQUE 제약이 있고 다른 앱들이 이를 기준으로 조회하므로,
  겹치는 날은 `date_name` 을 이어 붙여 **한 행**으로 저장합니다. → `개천절추석`
  (2026~2028 중 해당되는 날은 2028-10-03 하나뿐입니다.)
- **아직 공표되지 않은 연도는 `items` 가 빈 문자열(`""`)** 로 오므로 배열로 가정하면 안 됩니다.
- 공휴일이 한 건뿐인 연도는 `items.item` 이 배열이 아닌 **단일 객체**로 옵니다.
- 대체공휴일이 뒤늦게 지정될 수 있어 **올해 데이터부터 매번 다시 확인**합니다.
  이미 저장된 날짜는 `onConflict: locdate` upsert 로 갱신되며 행이 늘어나지 않습니다.

## 스크립트

```bash
npm run dev    # 개발 서버
npm run build  # 프로덕션 빌드
npm run start  # 프로덕션 서버
npm run lint
```

## 구조

```
app/
  page.tsx                 # 원본 월간 근무표 화면
  admin/
    login/page.tsx         # 관리자 로그인
    page.tsx               # 관리자 대시보드 (서버에서 인증 체크)
  api/admin/
    login/route.ts         # 소속+비밀번호 검증 + 세션 쿠키 발급
    logout/route.ts        # 세션 쿠키 제거
    offices/route.ts       # 로그인 화면용 소속 목록 (anon 권한, distinct office_name)
components/
  admin/
    admin-dashboard.tsx    # 목록 + 검색 + CRUD 트리거
    coworker-form.tsx      # 추가/수정 모달 폼
  ui/                      # shadcn 스타일 공용 UI
lib/
  admin-auth.ts            # 비밀번호 검증 / 세션 헬퍼
  coworker-types.ts        # 테이블 타입과 컬럼 메타
  supabase.ts              # Supabase 클라이언트
proxy.ts                   # Next.js 16 proxy: /admin/* 보호
supabase/
  functions/
    sync-holidays/index.ts # 공공데이터포털 공휴일 → holidays 테이블 동기화
  migrations/              # (locdate, date_name) 유니크 인덱스 + pg_cron 스케줄
  setup-holidays.sql       # Vault 시크릿 등록용 1회성 SQL
```
