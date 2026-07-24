-- 공휴일 자동 동기화 1회성 설정 SQL
--
-- Supabase 대시보드 → SQL Editor 에 붙여넣고, 아래 두 값을 채운 뒤 실행하세요.
-- 실행 후 마이그레이션(20260724000000_holidays_unique_and_cron.sql)을 적용하면 됩니다.
--
-- ※ 이 프로젝트에는 이미 등록되어 있습니다. 재구성 시에만 필요합니다.

-- ▼▼▼ 여기 두 줄만 채우세요 ▼▼▼
--   project_url      : https://srsyxsddjbojnwvjoera.supabase.co
--   service_role_key : 대시보드 → Project Settings → API → service_role (secret)
-- ▲▲▲

select vault.create_secret(
  'https://srsyxsddjbojnwvjoera.supabase.co',
  'project_url',
  'Edge Function 호출용 프로젝트 URL'
);

select vault.create_secret(
  '여기에_service_role_key_붙여넣기',
  'service_role_key',
  'pg_cron 에서 Edge Function 을 호출할 때 쓰는 service_role 키'
);

-- 확인 (값 자체는 출력하지 않고 등록 여부만 확인)
select name, created_at from vault.secrets
where name in ('project_url', 'service_role_key');
