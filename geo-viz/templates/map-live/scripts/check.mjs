#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveMapStyle, validateBrief } from "./pace.mjs";
import { assessQuality, printQualityReport } from "./quality.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const briefPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, "brief.json");
const fallbackBrief = path.join(root, "brief.example.json");

const file = fs.existsSync(briefPath) ? briefPath : fallbackBrief;
if (!fs.existsSync(file)) {
  console.error("check failed: 找不到 brief", briefPath);
  process.exit(1);
}

const brief = JSON.parse(fs.readFileSync(file, "utf8"));
const kmArg = process.argv[3] != null ? Number(process.argv[3]) : null;
const { errors, warnings, shots, resolved, km } = validateBrief(
  brief,
  kmArg != null && !Number.isNaN(kmArg) ? kmArg : undefined
);

const durationSec = resolved?.durationSec ?? (brief.durationSec != null ? Number(brief.durationSec) : null);
const mapStyle = resolveMapStyle(brief);
const quality = assessQuality(brief, {
  shots,
  durationSec,
  mapStyle,
  secPerKm: resolved?.secPerKm,
});

const allErrors = [...errors, ...quality.errors];
const allWarnings = [...warnings, ...quality.warnings];

for (const w of allWarnings) console.warn("check warn:", w);
if (allErrors.length) {
  for (const e of allErrors) console.error("check failed:", e);
  process.exit(1);
}

if (resolved && km != null) {
  console.log(
    "check ok",
    `${km.toFixed(2)}km → ${resolved.durationSec}s (${resolved.pace}${resolved.explicit ? ", explicit" : ""})`
  );
} else {
  console.log("check ok (structural)", path.relative(process.cwd(), file));
}

printQualityReport(quality.report, { warnings: quality.warnings });
