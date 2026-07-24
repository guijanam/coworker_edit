-- (locdate, date_name) 복합 유니크 인덱스 제거
--
-- 당초 하루 2건(예: 2028-10-03 개천절 + 추석)을 각각 저장하려 추가했으나,
-- 다른 앱들이 holidays 를 locdate 기준으로 조회하고 있어
-- 기존 UNIQUE(locdate) 제약과 컬럼 구조를 유지하기로 했다.
-- 겹치는 날은 Edge Function 에서 date_name 을 이어 붙여("개천절추석") 한 행으로 저장한다.
--
-- 이 인덱스를 남겨두면 하루 2행이 허용되는 것처럼 보여 오해를 부르므로 제거한다.
drop index if exists public.holidays_locdate_date_name_key;
