// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ocular Device Profiles and Open Gaze v2.0 Wire Parser

/** Explicit guarantee that zero eye or scene video frames are persisted. */
export type OcularVideoPersistence = "NONE_EPHEMERAL_NUMERICAL_ONLY";

/** Honest integration and bench qualification status mirrored from the backend. */
export type OcularQualificationStatus =
  | "ADAPTER_IMPLEMENTED_UNQUALIFIED"
  | "NOT_INTEGRATED";

/** Reference descriptor for one eye-tracking or pupillometry hardware family. */
export interface OcularDeviceProfile {
  /** Stable lowercase profile identifier. */
  readonly profileId: string;
  /** Human-readable sensor family name. */
  readonly displayName: string;
  /** Nominal optical tracking rate in hertz. */
  readonly nominalRateHz: number;
  /** Required local acquisition transport. */
  readonly transport: string;
  /** Guarantee that only numerical gaze/pupil samples are retained. */
  readonly videoPersistence: OcularVideoPersistence;
  /** Honest backend integration and qualification status. */
  readonly qualificationStatus: OcularQualificationStatus;
  /** Primary-specification provenance or explicit reason when not integrated. */
  readonly notes: string;
}

/**
 * Open eye-tracking and infrared pupillometry hardware reference profiles.
 *
 * Mirrors `OCULAR_DEVICE_PROFILES` in `fluctara.devices.ocular.pupil_lsl`.
 * Physiological pupillometry conditioning and EOG saccade/blink analysis execute
 * exclusively on the backend so no second source of truth exists in the browser.
 */
export const OCULAR_DEVICE_PROFILES: readonly OcularDeviceProfile[] = [
  {
    profileId: "pupil_labs_core",
    displayName: "Pupil Labs Core (App-PupilLabs LSL 3D Pupil & Gaze)",
    nominalRateHz: 200.0,
    transport: "lsl_local",
    videoPersistence: "NONE_EPHEMERAL_NUMERICAL_ONLY",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
    notes:
      "Ingested via declared <desc><channels> mapping for the 22-channel " +
      "App-PupilLabs Gaze relay (diameter0_3d/diameter1_3d in mm, confidence, " +
      "gaze_point_3d_x/y/z); bench qualification pending.",
  },
  {
    profileId: "gazepoint_gp3_hd",
    displayName: "Gazepoint GP3 HD (Open Gaze TCP API v2.0)",
    nominalRateHz: 150.0,
    transport: "local_tcp",
    videoPersistence: "NONE_EPHEMERAL_NUMERICAL_ONLY",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
    notes:
      "Ingested via Open Gaze API v2.0 local TCP reader enabling TIME, POG_FIX, " +
      "PUPIL_LEFT/RIGHT, and EYE_LEFT/RIGHT (LPUPILD/RPUPILD in SI metres gated " +
      "by LPUPILV/RPUPILV); bench qualification pending.",
  },
  {
    profileId: "lsl_labelled_pupillometry",
    displayName: "Labelled LSL Infrared Pupillometry Stream",
    nominalRateHz: 200.0,
    transport: "lsl_local",
    videoPersistence: "NONE_EPHEMERAL_NUMERICAL_ONLY",
    qualificationStatus: "ADAPTER_IMPLEMENTED_UNQUALIFIED",
    notes:
      "Generic local LSL reader requiring declared <desc><channels> labels " +
      "(confidence plus SI/UCUM length-unit pupil channels in mm, m, cm, or um); " +
      "unlabelled or pixel-only streams are refused fail closed.",
  },
  {
    profileId: "tobii_pro_fusion",
    displayName: "Tobii Pro Fusion / Spectrum",
    nominalRateHz: 250.0,
    transport: "vendor_sdk",
    videoPersistence: "NONE_EPHEMERAL_NUMERICAL_ONLY",
    qualificationStatus: "NOT_INTEGRATED",
    notes:
      "No vendor Tobii Pro SDK or LSL relay reader is implemented in this package.",
  },
  {
    profileId: "sr_research_eyelink",
    displayName: "SR Research EyeLink 1000 Plus",
    nominalRateHz: 500.0,
    transport: "vendor_sdk",
    videoPersistence: "NONE_EPHEMERAL_NUMERICAL_ONLY",
    qualificationStatus: "NOT_INTEGRATED",
    notes:
      "No EyeLink SDK or relay reader is implemented; EyeLink outputs uncalibrated " +
      "camera pupil area or diameter counts rather than SI millimetres without " +
      "physical artificial-pupil calibration.",
  },
];

/** Default local TCP port for Gazepoint Control Open Gaze API v2.0. */
export const DEFAULT_GAZEPOINT_PORT = 4242;

/** Maximum permitted length in characters of a single Open Gaze record line. */
export const MAX_GAZEPOINT_LINE_BYTES = 4096;

/** Exact Open Gaze API v2.0 §3 configuration commands sent on local TCP connect. */
export const GAZEPOINT_ENABLE_COMMANDS =
  '<SET ID="ENABLE_SEND_TIME" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_POG_FIX" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_PUPIL_LEFT" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_PUPIL_RIGHT" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_EYE_LEFT" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_EYE_RIGHT" STATE="1" />\r\n' +
  '<SET ID="ENABLE_SEND_DATA" STATE="1" />\r\n';

/** Optional display geometry or fallback FOV angles for Open Gaze parsing. */
export interface GazepointParseOptions {
  /** Approximate horizontal FOV span in degrees (`(0, 180]`) when screen geometry is omitted. */
  readonly approxFovHorizontalDeg?: number;
  /** Approximate vertical FOV span in degrees (`(0, 180]`) when screen geometry is omitted. */
  readonly approxFovVerticalDeg?: number;
  /** Optional physical display width in metres for exact `atan2` visual angle. */
  readonly screenWidthM?: number;
  /** Optional physical display height in metres for exact `atan2` visual angle. */
  readonly screenHeightM?: number;
  /** Optional viewer-to-screen distance in metres for exact `atan2` visual angle. */
  readonly viewingDistanceM?: number;
}

/** Validated gaze angle and SI pupil diameter decoded from an Open Gaze record. */
export interface PupilGazeSample {
  /** Sample timestamp in seconds (non-negative). */
  readonly timestampS: number;
  /** Horizontal visual gaze angle in degrees clamped to `[-90, 90]`. */
  readonly gazeAzimuthDeg: number;
  /** Vertical visual gaze angle in degrees clamped to `[-90, 90]`. */
  readonly gazeElevationDeg: number;
  /** Mean valid 3D pupil diameter in millimetres (`0` when occluded/invalid). */
  readonly pupilDiameterMm: number;
  /** Validity confidence (`1` when fixation and at least one eye pupil are valid, else `0`). */
  readonly confidence: number;
}

const REC_TAG_RE = /^<REC\s+([^<>]*?)\s*\/>$/;
const ATTR_RE = /([A-Z0-9_]+)="([^"]*)"/g;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEX_GROUP_RE = /^[0-9a-f]{1,4}$/;
const RAD_TO_DEG = 180.0 / Math.PI;

function clampAngle(deg: number): number {
  return Math.max(-90.0, Math.min(90.0, deg));
}

function extractRecAttrs(line: string): Map<string, string> {
  if (line.length > MAX_GAZEPOINT_LINE_BYTES) {
    throw new Error("Gazepoint record line exceeds maximum permitted length.");
  }
  const match = REC_TAG_RE.exec(line.trim());
  if (!match) {
    throw new Error("Expected a single-tag Gazepoint <REC ... /> telemetry record.");
  }
  const attrs = new Map<string, string>();
  const body = match[1];
  ATTR_RE.lastIndex = 0;
  let attrMatch = ATTR_RE.exec(body);
  while (attrMatch !== null) {
    attrs.set(attrMatch[1], attrMatch[2]);
    attrMatch = ATTR_RE.exec(body);
  }
  return attrs;
}

function parseFloatAttr(attrs: ReadonlyMap<string, string>, key: string): number {
  const raw = attrs.get(key);
  if (raw === undefined) {
    throw new Error(`Gazepoint <REC> record missing required attribute '${key}'.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error(`Gazepoint attribute '${key}' must be numeric.`);
  }
  const lower = trimmed.toLowerCase();
  if (lower === "nan" || lower === "inf" || lower === "+inf" || lower === "-inf" || lower === "infinity" || lower === "+infinity" || lower === "-infinity") {
    throw new Error(`Gazepoint attribute '${key}' must be finite.`);
  }
  const value = Number(trimmed);
  if (Number.isNaN(value)) {
    throw new Error(`Gazepoint attribute '${key}' must be numeric.`);
  }
  if (!Number.isFinite(value)) {
    throw new Error(`Gazepoint attribute '${key}' must be finite.`);
  }
  return value;
}

/** A pupil diameter in millimetres from one in metres; a value too large to convert is refused. */
function pupilMm(diameterM: number, key: string): number {
  const diameterMm = diameterM * 1000.0;
  if (!Number.isFinite(diameterMm)) {
    throw new Error(`Gazepoint attribute '${key}' must be finite.`);
  }
  return diameterMm;
}

/**
 * Decode left and/or right 3D eye pupil diameters in millimetres from an Open Gaze v2.0 record.
 *
 * Mirrors `parse_gazepoint_eye_3d_pupil_mm` in `fluctara.devices.ocular.gazepoint_tcp`.
 *
 * @param line - Single ASCII `<REC ... />` line with left and/or right 3D eye fields.
 * @returns `[leftPupilMm, rightPupilMm]` with `null` where absent, invalid, or non-positive.
 * @throws Error When `line` exceeds the length limit, is not a `<REC ... />` tag, lacks
 *   both left and right 3D eye pairs, or holds non-numeric or non-finite values.
 */
export function parseGazepointEye3dPupilMm(line: string): readonly [number | null, number | null] {
  const attrs = extractRecAttrs(line);
  const hasLeft = attrs.has("LPUPILD") || attrs.has("LPUPILV");
  const hasRight = attrs.has("RPUPILD") || attrs.has("RPUPILV");
  if (!hasLeft && !hasRight) {
    throw new Error(
      "Gazepoint 3D eye record must include LPUPILD/LPUPILV and/or RPUPILD/RPUPILV.",
    );
  }

  let leftMm: number | null = null;
  if (hasLeft) {
    const lpupildM = parseFloatAttr(attrs, "LPUPILD");
    const lpupilv = parseFloatAttr(attrs, "LPUPILV");
    if (lpupilv >= 0.5 && lpupildM > 0.0) {
      leftMm = pupilMm(lpupildM, "LPUPILD");
    }
  }

  let rightMm: number | null = null;
  if (hasRight) {
    const rpupildM = parseFloatAttr(attrs, "RPUPILD");
    const rpupilv = parseFloatAttr(attrs, "RPUPILV");
    if (rpupilv >= 0.5 && rpupildM > 0.0) {
      rightMm = pupilMm(rpupildM, "RPUPILD");
    }
  }

  return [leftMm, rightMm];
}

/**
 * Parse one Gazepoint Open Gaze API v2.0 `<REC ... />` line into a {@link PupilGazeSample}.
 *
 * Mirrors `parse_gazepoint_rec_line` in `fluctara.devices.ocular.gazepoint_tcp`.
 *
 * @param line - Single ASCII telemetry record from Open Gaze API v2.0.
 * @param options - Optional display geometry (`atan2`) or fallback FOV angles.
 * @returns Validated gaze angle in degrees and SI pupil diameter in millimetres.
 * @throws Error When `line` is malformed, lacks required fields, carries negative `TIME` or
 *   non-finite values, or when display geometry / FOV options are invalid.
 */
export function parseGazepointRecLine(
  line: string,
  options: GazepointParseOptions = {},
): PupilGazeSample {
  const approxFovH = options.approxFovHorizontalDeg ?? 50.0;
  const approxFovV = options.approxFovVerticalDeg ?? 30.0;
  if (
    !(
      Number.isFinite(approxFovH) &&
      approxFovH > 0.0 &&
      approxFovH <= 180.0 &&
      Number.isFinite(approxFovV) &&
      approxFovV > 0.0 &&
      approxFovV <= 180.0
    )
  ) {
    throw new Error("Field-of-view angles must be finite and within (0.0, 180.0] degrees.");
  }

  let geom: readonly [number, number, number] | null = null;
  const { screenWidthM, screenHeightM, viewingDistanceM } = options;
  if (
    screenWidthM !== undefined ||
    screenHeightM !== undefined ||
    viewingDistanceM !== undefined
  ) {
    if (
      screenWidthM === undefined ||
      screenHeightM === undefined ||
      viewingDistanceM === undefined
    ) {
      throw new Error(
        "screenWidthM, screenHeightM, and viewingDistanceM must be provided together.",
      );
    }
    if (
      !(
        Number.isFinite(screenWidthM) &&
        screenWidthM > 0.0 &&
        Number.isFinite(screenHeightM) &&
        screenHeightM > 0.0 &&
        Number.isFinite(viewingDistanceM) &&
        viewingDistanceM > 0.0
      )
    ) {
      throw new Error(
        "Physical screen dimensions and viewingDistanceM must be positive and finite.",
      );
    }
    geom = [screenWidthM, screenHeightM, viewingDistanceM];
  }

  const attrs = extractRecAttrs(line);
  const timestampS = parseFloatAttr(attrs, "TIME");
  if (timestampS < 0.0) {
    throw new Error("Gazepoint TIME attribute must be non-negative.");
  }

  const fpogx = parseFloatAttr(attrs, "FPOGX");
  const fpogy = parseFloatAttr(attrs, "FPOGY");
  const fpogv = parseFloatAttr(attrs, "FPOGV");
  const lpupildM = parseFloatAttr(attrs, "LPUPILD");
  const lpupilv = parseFloatAttr(attrs, "LPUPILV");
  const rpupildM = parseFloatAttr(attrs, "RPUPILD");
  const rpupilv = parseFloatAttr(attrs, "RPUPILV");
  const lpv = attrs.has("LPV") ? parseFloatAttr(attrs, "LPV") : null;
  const rpv = attrs.has("RPV") ? parseFloatAttr(attrs, "RPV") : null;

  const validPupilsMm: number[] = [];
  if (lpupilv >= 0.5 && (lpv === null || lpv >= 0.5) && lpupildM > 0.0) {
    validPupilsMm.push(pupilMm(lpupildM, "LPUPILD"));
  }
  if (rpupilv >= 0.5 && (rpv === null || rpv >= 0.5) && rpupildM > 0.0) {
    validPupilsMm.push(pupilMm(rpupildM, "RPUPILD"));
  }

  const pupilDiameterMm =
    // Each share is divided first, so the sum of two finite diameters cannot overflow.
    validPupilsMm.reduce((mean, v) => mean + v / validPupilsMm.length, 0.0);
  const confidence = fpogv >= 0.5 && validPupilsMm.length > 0 ? 1.0 : 0.0;

  let gazeAzimuthDeg: number;
  let gazeElevationDeg: number;
  if (geom !== null) {
    const [sw, sh, vd] = geom;
    gazeAzimuthDeg = clampAngle(Math.atan2((fpogx - 0.5) * sw, vd) * RAD_TO_DEG);
    gazeElevationDeg = clampAngle(Math.atan2((fpogy - 0.5) * sh, vd) * RAD_TO_DEG);
  } else {
    gazeAzimuthDeg = clampAngle((fpogx - 0.5) * approxFovH);
    gazeElevationDeg = clampAngle((fpogy - 0.5) * approxFovV);
  }

  return {
    timestampS,
    gazeAzimuthDeg,
    gazeElevationDeg,
    pupilDiameterMm,
    confidence,
  };
}

function parseIpv4Octets(host: string): readonly [number, number, number, number] | null {
  const m = IPV4_RE.exec(host);
  if (!m) {
    return null;
  }
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] as const;
  for (const octet of octets) {
    if (octet > 255) {
      return null;
    }
  }
  return octets;
}

function parseIpv6Groups(host: string): readonly number[] | null {
  if (!host.includes(":")) {
    return null;
  }
  const halves = host.split("::");
  if (halves.length > 2) {
    return null;
  }
  const left = halves[0] === "" ? [] : halves[0].split(":");
  const right = halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  if (halves.length === 1 && left.length !== 8) {
    return null;
  }
  const missing = 8 - (left.length + right.length);
  if (halves.length === 2 && missing < 1) {
    return null;
  }
  const parsed: number[] = [];
  for (const part of left) {
    if (!HEX_GROUP_RE.test(part)) {
      return null;
    }
    parsed.push(Number.parseInt(part, 16));
  }
  for (let i = 0; i < missing; i += 1) {
    parsed.push(0);
  }
  for (const part of right) {
    if (!HEX_GROUP_RE.test(part)) {
      return null;
    }
    parsed.push(Number.parseInt(part, 16));
  }
  return parsed;
}

function isAllowedLoopbackOrPrivateIp(host: string): boolean | null {
  const v4 = parseIpv4Octets(host);
  if (v4 !== null) {
    const [a, b] = v4;
    if (a === 127) {
      return true;
    }
    if (a === 10) {
      return true;
    }
    if (a === 172 && b >= 16 && b <= 31) {
      return true;
    }
    if (a === 192 && b === 168) {
      return true;
    }
    return false;
  }

  const v6 = parseIpv6Groups(host);
  if (v6 !== null) {
    const isLoopback =
      v6[0] === 0 &&
      v6[1] === 0 &&
      v6[2] === 0 &&
      v6[3] === 0 &&
      v6[4] === 0 &&
      v6[5] === 0 &&
      v6[6] === 0 &&
      v6[7] === 1;
    if (isLoopback) {
      return true;
    }
    // RFC 4193 Unique Local Address (fc00::/7); excludes link-local fe80::/10,
    // multicast ff00::/8, unspecified ::, and global unicast.
    return (v6[0] & 0xfe00) === 0xfc00;
  }

  return null;
}

/**
 * Validate that a Gazepoint TCP host targets loopback or RFC 1918 / RFC 4193 private LAN only.
 *
 * Mirrors `validate_local_gazepoint_host` in `fluctara.devices.ocular.gazepoint_tcp`.
 *
 * @param host - Hostname or IP literal.
 * @returns Normalised lowercase host string.
 * @throws Error When `host` is empty, not `localhost` or an IP literal, or targets a
 *   public, link-local, unspecified, or multicast address.
 */
export function validateLocalGazepointHost(host: string): string {
  const cleaned = host.trim().toLowerCase();
  if (cleaned.length === 0) {
    throw new Error("Gazepoint TCP host must be non-empty.");
  }
  if (cleaned === "localhost") {
    return cleaned;
  }
  const verdict = isAllowedLoopbackOrPrivateIp(cleaned);
  if (verdict === null) {
    throw new Error(
      "Gazepoint TCP host must be 'localhost' or a loopback/private LAN IP address.",
    );
  }
  if (!verdict) {
    throw new Error("Gazepoint TCP host must not target a public or link-local address.");
  }
  return cleaned;
}
