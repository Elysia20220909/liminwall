export type DetectionPreset = "" | "artex_splunk_v1" | "artex_web_v1" | "artex_audit_v1";

export type DetectionPresetSelectValue = "none" | "artex_splunk_v1" | "artex_web_v1" | "artex_audit_v1";

export const DETECTION_PRESET_OPTIONS = [
  "none",
  "artex_splunk_v1",
  "artex_web_v1",
  "artex_audit_v1",
] as const satisfies readonly DetectionPresetSelectValue[];

export function toDetectionPresetSelectValue(preset?: string | null): DetectionPresetSelectValue {
  switch (preset) {
    case "artex_splunk_v1":
    case "artex_web_v1":
    case "artex_audit_v1":
      return preset;
    default:
      return "none";
  }
}

export function fromDetectionPresetSelectValue(value: string): DetectionPreset {
  switch (value) {
    case "artex_splunk_v1":
    case "artex_web_v1":
    case "artex_audit_v1":
      return value;
    default:
      return "";
  }
}

export function serializeDetectionPreset(preset?: string | null): Exclude<DetectionPreset, ""> | undefined {
  switch (preset) {
    case "artex_splunk_v1":
    case "artex_web_v1":
    case "artex_audit_v1":
      return preset;
    default:
      return undefined;
  }
}
