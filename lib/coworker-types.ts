export interface CoworkerRow {
  staff_id: number;
  staff_name: string;
  pattern_id: string | null;
  dia_turns_slot: DiaTurnsSlot | null;
  reference_date: string | null;
  reference_shift: string | null;
  user_id: string | null;
  staff_position: string | null;
  office_name: string | null;
  phone_number: string | null;
  employee_number: string | null;
  pin_hash: string | null;
  device_id: string | null;
  leave: boolean | null;
}

export type CoworkerInput = Omit<CoworkerRow, "staff_id"> & {
  staff_id?: number;
};

export interface CoworkerColumnMeta {
  key: keyof CoworkerRow;
  label: string;
  type: "text" | "number" | "date" | "select" | "boolean";
  required?: boolean;
  /** 관리자 화면(목록/수정 폼)에서 숨길지 여부 */
  hidden?: boolean;
  /** type === "select" 인 경우 선택지 */
  options?: string[];
  /**
   * 민감 컬럼(pin_hash, device_id 등): 값을 직접 입력하지 않고
   * "초기화(비우기)"만 가능. 목록에는 값 대신 설정 여부만 표시한다.
   */
  resettable?: boolean;
}

export const STAFF_POSITION_OPTIONS = ["기관사", "차장"] as const;

// 근무순서는 office.dia_turns1 / dia_turns2 중 dia_turns_slot 이 가리키는 쪽을 쓴다.
// 모든 소속 공통 규칙: 기관사 → 교번1, 차장 → 교번2.
export type DiaTurnsSlot = 1 | 2;

const DIA_TURNS_SLOT_BY_POSITION: Record<string, DiaTurnsSlot> = {
  기관사: 1,
  차장: 2,
};

export function slotForPosition(position: string | null): DiaTurnsSlot | null {
  return position ? (DIA_TURNS_SLOT_BY_POSITION[position.trim()] ?? null) : null;
}

export const COWORKER_COLUMNS: CoworkerColumnMeta[] = [
  { key: "staff_id", label: "사번", type: "number", required: true, hidden: true },
  { key: "staff_name", label: "이름", type: "text", required: true },
  {
    key: "staff_position",
    label: "직무",
    type: "select",
    options: [...STAFF_POSITION_OPTIONS],
  },
  { key: "office_name", label: "소속", type: "text", hidden: true },
  { key: "employee_number", label: "사원번호", type: "text" },
  { key: "phone_number", label: "전화번호", type: "text" },
  { key: "reference_date", label: "기준일", type: "date" },
  { key: "reference_shift", label: "기준 근무", type: "text" },
  { key: "leave", label: "휴직", type: "boolean" },
  { key: "pin_hash", label: "PIN", type: "text", resettable: true },
  { key: "device_id", label: "기기", type: "text" },
  { key: "pattern_id", label: "패턴 ID", type: "text", hidden: true },
  { key: "dia_turns_slot", label: "교번", type: "number", hidden: true },
  { key: "user_id", label: "사용자 ID", type: "text", hidden: true },
];

export const VISIBLE_COWORKER_COLUMNS = COWORKER_COLUMNS.filter(
  (c) => !c.hidden
);
