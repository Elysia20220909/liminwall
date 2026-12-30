import {
  DETECTION_PRESET_OPTIONS,
  fromDetectionPresetSelectValue,
  serializeDetectionPreset,
  toDetectionPresetSelectValue,
} from "./defensive-preset.ts";
import assert from "node:assert/strict";
import test from "node:test";

test("DETECTION_PRESET_OPTIONS never exposes an empty Radix Select value", () => {
  assert.deepEqual(DETECTION_PRESET_OPTIONS, ["none", "artex_splunk_v1", "artex_web_v1", "artex_audit_v1"]);
  for (const value of DETECTION_PRESET_OPTIONS) {
    assert.notEqual(value, "");
  }
});

test("toDetectionPresetSelectValue and fromDetectionPresetSelectValue round-trip and fail closed", () => {
  assert.equal(toDetectionPresetSelectValue(""), "none");
  assert.equal(toDetectionPresetSelectValue(undefined), "none");
  assert.equal(toDetectionPresetSelectValue(null), "none");
  assert.equal(toDetectionPresetSelectValue("unknown_preset"), "none");

  for (const valid of ["artex_splunk_v1", "artex_web_v1", "artex_audit_v1"]) {
    assert.equal(toDetectionPresetSelectValue(valid), valid);
    assert.equal(fromDetectionPresetSelectValue(valid), valid);
    assert.equal(serializeDetectionPreset(valid), valid);
  }

  assert.equal(fromDetectionPresetSelectValue("none"), "");
  assert.equal(fromDetectionPresetSelectValue(""), "");
  assert.equal(fromDetectionPresetSelectValue("untrusted"), "");
});

test("serializeDetectionPreset omits unset or unknown presets to preserve legacy payload parity", () => {
  assert.equal(serializeDetectionPreset(""), undefined);
  assert.equal(serializeDetectionPreset("none"), undefined);
  assert.equal(serializeDetectionPreset(undefined), undefined);
  assert.equal(serializeDetectionPreset("invalid"), undefined);

  const legacyPayload = {
    title: "sample",
    ...(serializeDetectionPreset("") ? { detection_preset: serializeDetectionPreset("") } : {}),
  };
  assert.equal("detection_preset" in legacyPayload, false);
});
