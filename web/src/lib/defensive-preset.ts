export type DetectionPreset = "" | "aof_splunk_v1" | "aof_web_v1" | "aof_audit_v1";

export type DetectionPresetSelectValue = "none" | "aof_splunk_v1" | "aof_web_v1" | "aof_audit_v1";

export const DETECTION_PRESET_OPTIONS = [
  "none",
  "aof_splunk_v1",
  "aof_web_v1",
  "aof_audit_v1",
] as const satisfies readonly DetectionPresetSelectValue[];

export function toDetectionPresetSelectValue(preset?: string | null): DetectionPresetSelectValue {
  switch (preset) {
    case "aof_splunk_v1":
    case "aof_web_v1":
    case "aof_audit_v1":
      return preset;
    default:
      return "none";
  }
}

export function fromDetectionPresetSelectValue(value: string): DetectionPreset {
  switch (value) {
    case "aof_splunk_v1":
    case "aof_web_v1":
    case "aof_audit_v1":
      return value;
    default:
      return "";
  }
}

export function serializeDetectionPreset(preset?: string | null): Exclude<DetectionPreset, ""> | undefined {
  switch (preset) {
    case "aof_splunk_v1":
    case "aof_web_v1":
    case "aof_audit_v1":
      return preset;
    default:
      return undefined;
  }
}

export function detectionPresetPayload(preset?: string | null): {
  detection_preset?: Exclude<DetectionPreset, "">;
} {
  const active = serializeDetectionPreset(preset);
  return active ? { detection_preset: active } : {};
}
