-- holidays 자동 동기화 설정
--
-- 1) 유니크 제약 확인 : upsert 는 기존 UNIQUE(locdate) 를 그대로 사용한다
-- 2) pg_cron 스케줄   : sync-holidays Edge Function 을 매월 호출
--
-- 사전 준비: Vault 에 project_url / service_role_key 두 시크릿이 등록되어 있어야 한다.
-- (README 의 "공휴일 자동 동기화" 절 참고)

-- ---------------------------------------------------------------------------
-- 1) 유니크 제약
-- ---------------------------------------------------------------------------
-- holidays 에는 이미 UNIQUE(locdate) 제약이 있고, 다른 앱들이 이 테이블을
-- locdate 기준으로 조회하므로 그대로 유지한다. (추가 인덱스 없음)
-- 하루에 공휴일이 겹치는 날은(예: 2028-10-03 개천절 + 추석)
-- Edge Function 이 date_name 을 이어 붙여("개천절추석") 한 행으로 저장한다.

-- ---------------------------------------------------------------------------
-- 2) pg_cron 으로 Edge Function 호출
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Vault 시크릿이 없으면 동작하지 않는 크론이 조용히 등록되므로, 여기서 먼저 막는다.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'project_url') then
    raise exception 'Vault 시크릿 project_url 이 없습니다. README 의 설정 절차를 먼저 수행하세요.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'service_role_key') then
    raise exception 'Vault 시크릿 service_role_key 가 없습니다. README 의 설정 절차를 먼저 수행하세요.';
  end if;
end $$;

-- 기존 스케줄이 있으면 제거 후 재등록 (마이그레이션 재실행 안전성)
select cron.unschedule('sync-holidays')
where exists (select 1 from cron.job where jobname = 'sync-holidays');

-- 매월 1일 03:00 UTC (한국시간 12:00) 실행.
-- 공공데이터포털이 다음 연도 공휴일을 공표하는 시점이 매년 일정하지 않으므로
-- 매월 확인한다. 이미 저장된 값은 upsert 라 변화가 없고, 새로 공표된 연도만 채워진다.
select cron.schedule(
  'sync-holidays',
  '0 3 1 * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'project_url') || '/functions/v1/sync-holidays',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                     where name = 'service_role_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
