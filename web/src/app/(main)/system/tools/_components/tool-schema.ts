// Traffic tools are host tools gated by the global traffic capture switch: bindable,
// but only usable when capture is on. Keep in sync with traffic.SeedToolMetas.
export const TRAFFIC_TOOL_KEYS = new Set(["traffic_search", "traffic_get"]);

// ParamRow flattens schema.properties into an ordered row list for editing.
// name/type/required are read-only (welded to the Go handler); description/default
// are editable. Non-scalar params (array/object) can't carry an editable default.
// parentKey is set for rows that live inside an array param's items.properties.
export type ParamRow = {
  name: string;
  type: string;
  required: boolean;
  description: string;
  defaultStr: string; // "" = no default declared
  scalar: boolean;
  parentKey?: string;
};

type SchemaObject = Record<string, unknown>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function toRows(schema: SchemaObject): ParamRow[] {
  const props = isRecord(schema.properties) ? schema.properties : {};
  const required = new Set<string>(Array.isArray(schema.required) ? (schema.required as string[]) : []);
  const rows: ParamRow[] = [];

  for (const [name, raw] of Object.entries(props)) {
    const p = isRecord(raw) ? raw : {};
    const type = String(p.type ?? "");
    const hasDefault = "default" in p && p.default != null;
    rows.push({
      name,
      type,
      required: required.has(name),
      description: String(p.description ?? ""),
      defaultStr: hasDefault ? String(p.default) : "",
      scalar: ["string", "integer", "number", "boolean"].includes(type),
    });

    if (type === "array" && isRecord(p.items) && isRecord(p.items.properties)) {
      const itemProps = p.items.properties;
      const itemRequired = new Set<string>(Array.isArray(p.items.required) ? (p.items.required as string[]) : []);
      for (const [subName, subRaw] of Object.entries(itemProps)) {
        const subP = isRecord(subRaw) ? subRaw : {};
        const subType = String(subP.type ?? "");
        const subHasDefault = "default" in subP && subP.default != null;
        rows.push({
          name: subName,
          type: subType,
          required: itemRequired.has(subName),
          description: String(subP.description ?? ""),
          defaultStr: subHasDefault ? String(subP.default) : "",
          scalar: ["string", "integer", "number", "boolean"].includes(subType),
          parentKey: name,
        });
      }
    }
  }

  return rows;
}

// coerceDefault turns the edited default string back into a typed JSON value, or
// undefined to drop the "default" key entirely.
export function coerceDefault(type: string, raw: string): unknown {
  const s = raw.trim();
  if (s === "") return undefined;
  if (type === "integer" || type === "number") {
    const n = Number(s);
    return Number.isNaN(n) ? undefined : n;
  }
  if (type === "boolean") return s === "true";
  return raw;
}

// applyRows writes edited rows back into a deep-copied schema (structure untouched).
export function applyRows(schema: SchemaObject, rows: ParamRow[]): SchemaObject {
  const next = structuredClone(schema);
  const props = isRecord(next.properties) ? next.properties : {};

  for (const r of rows) {
    if (r.parentKey) {
      const parent = props[r.parentKey];
      if (!isRecord(parent) || !isRecord(parent.items) || !isRecord(parent.items.properties)) continue;
      const subP = parent.items.properties[r.name];
      if (!isRecord(subP)) continue;
      subP.description = r.description;
      if (r.scalar) {
        const dv = coerceDefault(r.type, r.defaultStr);
        if (dv === undefined) delete subP.default;
        else subP.default = dv;
      }
    } else {
      const p = props[r.name];
      if (!isRecord(p)) continue;
      p.description = r.description;
      if (r.scalar) {
        const dv = coerceDefault(r.type, r.defaultStr);
        if (dv === undefined) delete p.default;
        else p.default = dv;
      }
    }
  }

  return next;
}
