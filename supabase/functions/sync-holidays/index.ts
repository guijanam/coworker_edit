// 공공데이터포털 특일 정보(getRestDeInfo)를 holidays 테이블에 동기화하는 Edge Function.
//
// 매년 자동 갱신을 위해 pg_cron 에서 주기적으로 호출한다.
// 공공데이터포털은 다음 연도 공휴일을 보통 전년도 6~7월경 공표하므로,
// 아직 데이터가 없는 연도는 조용히 건너뛰고 다음 실행에서 다시 시도한다.

import { createClient } from "jsr:@supabase/supabase-js@2";

const API_BASE =
  "http://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo";

interface RestDeItem {
  dateKind: string;
  dateName: string;
  isHoliday: string;
  locdate: number; // 20280101 형태의 정수
  seq: number;
}

interface HolidayRow {
  locdate: string; // YYYY-MM-DD
  date_name: string;
  is_holiday: string;
}

/** 20280101(number|string) → "2028-01-01" */
function toIsoDate(locdate: number | string): string | null {
  const raw = String(locdate).trim();
  if (!/^\d{8}$/.test(raw)) return null;
  const iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  // 20281332 같은 값이 그대로 저장되지 않도록 실제 달력상 유효한 날짜인지 확인한다.
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

/**
 * 특정 연도의 공휴일을 조회한다.
 *
 * 이 API 는 응답 형태가 상황에 따라 달라진다:
 *  - 공휴일이 여러 건이면  items.item 이 배열
 *  - 공휴일이 한 건이면    items.item 이 단일 객체
 *  - 아직 데이터가 없으면  items 가 빈 문자열("")
 * 세 경우를 모두 배열로 정규화한다.
 */
async function fetchYear(
  year: number,
  serviceKey: string,
): Promise<HolidayRow[]> {
  const url =
    `${API_BASE}?solYear=${year}` +
    `&ServiceKey=${encodeURIComponent(serviceKey)}` +
    `&_type=json&numOfRows=100`;

  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    throw new Error(`${year}년 조회 실패: HTTP ${res.status}`);
  }

  // 키가 잘못되면 JSON 대신 XML 에러 문서를 200 으로 반환하는 경우가 있다.
  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${year}년 응답이 JSON 이 아닙니다: ${text.slice(0, 200)}`);
  }

  // deno-lint-ignore no-explicit-any
  const response = (json as any)?.response;
  const resultCode = response?.header?.resultCode;
  if (resultCode !== "00") {
    throw new Error(
      `${year}년 API 오류: ${resultCode} ${response?.header?.resultMsg ?? ""}`,
    );
  }

  const items = response?.body?.items;
  if (!items || typeof items === "string") return []; // 아직 공표되지 않은 연도

  const rawList: RestDeItem[] = Array.isArray(items.item)
    ? items.item
    : items.item
    ? [items.item]
    : [];

  // holidays.locdate 에는 UNIQUE 제약이 있어 하루에 한 행만 존재할 수 있다.
  // 다른 앱들이 이 테이블을 locdate 기준으로 조회하고 있으므로 제약과 컬럼 구조는 그대로 두고,
  // 같은 날짜에 공휴일이 겹치면(예: 2028-10-03 개천절 + 추석)
  // date_name 을 이어 붙여 한 행으로 병합한다. → "개천절추석"
  const byDate = new Map<string, { names: string[]; is_holiday: string }>();

  for (const item of rawList) {
    const iso = toIsoDate(item.locdate);
    const name = item.dateName?.trim();
    if (!iso || !name) continue;

    const isHoliday = item.isHoliday?.trim() || "Y";
    const entry = byDate.get(iso);
    if (!entry) {
      byDate.set(iso, { names: [name], is_holiday: isHoliday });
      continue;
    }
    // 같은 이름이 중복으로 내려오는 경우는 이어 붙이지 않는다.
    if (!entry.names.includes(name)) entry.names.push(name);
    // 겹친 날 중 하나라도 공휴일이면 공휴일로 취급한다.
    if (isHoliday === "Y") entry.is_holiday = "Y";
  }

  return [...byDate.entries()]
    .map(([locdate, { names, is_holiday }]) => ({
      locdate,
      date_name: names.join(""),
      is_holiday,
    }))
    .sort((a, b) => a.locdate.localeCompare(b.locdate));
}

Deno.serve(async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceKey = Deno.env.get("DATA_GO_KR_SERVICE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { ok: false, error: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 누락" },
      { status: 500 },
    );
  }
  if (!serviceKey) {
    return Response.json(
      { ok: false, error: "DATA_GO_KR_SERVICE_KEY 시크릿이 설정되지 않았습니다" },
      { status: 500 },
    );
  }

  // 대상 연도: 올해부터 (올해 + YEARS_AHEAD) 까지.
  // 기본 2 년치를 훑으므로, 다음 연도 데이터가 공표되는 시점을 놓치지 않는다.
  // 과거 공휴일도 대체공휴일 지정 등으로 바뀔 수 있어 올해분부터 다시 확인한다.
  const url = new URL(req.url);
  const yearsAhead = Number(
    url.searchParams.get("yearsAhead") ?? Deno.env.get("YEARS_AHEAD") ?? "2",
  );
  const thisYear = new Date().getUTCFullYear();
  const startYear = Number(url.searchParams.get("startYear") ?? thisYear);

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const results: Record<string, unknown>[] = [];
  let totalUpserted = 0;
  let failed = 0;

  for (let year = startYear; year <= startYear + yearsAhead; year++) {
    try {
      const rows = await fetchYear(year, serviceKey);

      if (rows.length === 0) {
        // 아직 공표 전인 연도. 기존 데이터를 지우지 않고 그대로 둔다.
        results.push({ year, status: "no_data", upserted: 0 });
        continue;
      }

      // 기존 UNIQUE(locdate) 제약을 그대로 사용한다.
      // 대체공휴일 지정 등으로 이름이 바뀌면 갱신되도록 ignoreDuplicates: false.
      const { error } = await supabase
        .from("holidays")
        .upsert(rows, { onConflict: "locdate", ignoreDuplicates: false });

      if (error) throw new Error(error.message);

      totalUpserted += rows.length;
      results.push({ year, status: "ok", upserted: rows.length });
    } catch (e) {
      // 한 해가 실패해도 나머지 연도는 계속 처리한다.
      failed++;
      results.push({
        year,
        status: "error",
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  const ok = failed === 0;
  console.log(JSON.stringify({ ok, totalUpserted, results }));

  return Response.json(
    { ok, totalUpserted, results },
    { status: ok ? 200 : 500 },
  );
});
