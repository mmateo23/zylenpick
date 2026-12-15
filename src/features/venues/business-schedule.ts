import { openingHourDayOrder, type OpeningHoursDayKey, type OpeningHoursDayValue } from "./opening-hours";

export type BusinessScheduleChange = { kind: "schedule"; day: OpeningHoursDayKey; value: OpeningHoursDayValue };

const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const keys = ["firstOpen", "firstClose", "secondOpen", "secondClose"] as const;

export function isBusinessScheduleChange(input: unknown): input is BusinessScheduleChange {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const change = input as Partial<BusinessScheduleChange>;
  if (Object.keys(change).length !== 3 || change.kind !== "schedule" ||
      !openingHourDayOrder.some((day) => day === change.day)) return false;
  const value = change.value;
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 5 ||
      typeof value.isOpen !== "boolean" || !keys.every(key => typeof value[key] === "string" &&
        (value[key] === "" || time.test(value[key])))) return false;
  if (!value.isOpen) return true;
  return Boolean(value.firstOpen && value.firstClose && value.firstOpen !== value.firstClose &&
    ((!value.secondOpen && !value.secondClose) ||
      (value.firstOpen < value.firstClose && value.secondOpen && value.secondClose &&
        value.secondOpen >= value.firstClose && value.secondOpen !== value.secondClose)));
}
