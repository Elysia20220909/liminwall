import {
  DETECTION_PRESET_OPTIONS,
  detectionPresetPayload,
  fromDetectionPresetSelectValue,
  serializeDetectionPreset,
  toDetectionPresetSelectValue,
} from "./defensive-preset.ts";
import assert from "node:assert/strict";
import test from "node:test";

test("DETECTION_PRESET_OPTIONS exposes only AOF-neutral defensive preset values and never empty strings", () => {
  assert.deepEqual(DETECTION_PRESET_OPTIONS, ["none", "aof_splunk_v1", "aof_web_v1", "aof_audit_v1"]);
  for (const value of DETECTION_PRESET_OPTIONS) {
    assert.notEqual(value, "");
  }
});

test("toDetectionPresetSelectValue and fromDetectionPresetSelectValue round-trip and fail closed on legacy artex_* names", () => {
  assert.equal(toDetectionPresetSelectValue(""), "none");
  assert.equal(toDetectionPresetSelectValue(undefined), "none");
  assert.equal(toDetectionPresetSelectValue(null), "none");
  assert.equal(toDetectionPresetSelectValue("unknown_preset"), "none");

  for (const valid of ["aof_splunk_v1", "aof_web_v1", "aof_audit_v1"]) {
    assert.equal(toDetectionPresetSelectValue(valid), valid);
    assert.equal(fromDetectionPresetSelectValue(valid), valid);
    assert.equal(serializeDetectionPreset(valid), valid);
  }

  for (const disallowed of ["none", "", "untrusted", "artex_splunk_v1", "artex_web_v1", "artex_audit_v1"]) {
    assert.equal(fromDetectionPresetSelectValue(disallowed), "");
    if (disallowed !== "none") {
      assert.equal(toDetectionPresetSelectValue(disallowed), "none");
    }
    assert.equal(serializeDetectionPreset(disallowed), undefined);
  }
});

test("detectionPresetPayload and serializeDetectionPreset omit unset or unknown presets to preserve legacy payload parity", () => {
  for (const omitted of ["", "none", undefined, "invalid", "artex_splunk_v1"]) {
    assert.equal(serializeDetectionPreset(omitted), undefined);
    const legacyPayload = {
      title: "sample",
      ...detectionPresetPayload(omitted),
    };
    assert.equal("detection_preset" in legacyPayload, false);
  }
  for (const active of ["aof_splunk_v1", "aof_web_v1", "aof_audit_v1"]) {
    assert.deepEqual(detectionPresetPayload(active), { detection_preset: active });
  }
});
