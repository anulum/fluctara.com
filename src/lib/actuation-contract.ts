// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actuation Intent and Intervention IR Contracts

/**
 * Validating TypeScript consumer for the Rust-owned actuation contracts.
 *
 * Parsing proves bounded wire shape and fail-closed runtime invariants. It does
 * not prove device support, delivery, human safety, clinical evidence,
 * regulatory clearance, deployment, publication, sale, or release.
 */

export const ACTUATION_INTENT_SCHEMA_V1 = "fluctara.actuation-intent.v1" as const;
/** Stable schema identifier for deterministic intervention IR payloads. */
export const INTERVENTION_IR_SCHEMA_V1 = "fluctara.intervention-ir.v1" as const;
/** Largest integer accepted on the JSON wire without precision loss. */
export const MAX_WIRE_INTEGER = Number.MAX_SAFE_INTEGER;

/** Actuation modalities recognized by the v1 consumer. */
export const SUPPORTED_MODALITIES_V1 = new Set([
  "audio_air",
  "audio_bone",
  "visual_display",
  "optical_emitter",
  "tactile_local",
  "vibration_hand_arm",
  "vibration_whole_body",
  "vestibular_motion",
  "thermal_contact",
  "electrical_surface",
  "ultrasound_active",
  "rf_active",
  "active_sensing",
]);

const MAX_CHANNELS = 256;
const MAX_CONSTRAINTS = 256;
const MAX_POLICY_REFS = 32;
const MAX_POLICY_ITEMS = 64;
const MAX_ENVELOPE_POINTS = 4_096;
const MAX_SEGMENTS = 4_096;
const MAX_LIMITS = 64;
const MAX_ROUTE_CHANNELS = 64;
const MAX_COUPLING_GROUPS = 256;
const MAX_EXTENSIONS = 64;
const MAX_EXTENSION_DEPTH = 8;
const MAX_EXTENSION_NODES = 4_096;

/** Required handling when an intent contains an unsupported modality. */
export type UnsupportedModalityBehavior = "reject" | "non_actuating_artifact";
/** Whether a compiled channel actuates hardware or remains an inert artifact. */
export type DeliveryMode = "live_output" | "non_actuating_artifact";
/** Device qualification state attached to a compiled output channel. */
export type QualificationState =
  | "passive_read_only"
  | "qualified_output"
  | "constrained_output"
  | "unqualified_output";
/** Provenance class for a safety limit encoded in intervention IR. */
export type LimitCertainty =
  | "normative_limit"
  | "external_reference_not_product_limit"
  | "qualified_device_profile"
  | "empirical_local_bound"
  | "unknown";
/** Interpolation rule between adjacent intensity-envelope points. */
export type EnvelopeInterpolation = "step" | "linear";

/** Timestamp with explicit clock domain, origin, sequence, and uncertainty. */
export interface ScientificTimePoint {
  schema: "fluctara.scientific-time.v1";
  role:
    | "source_device"
    | "host_receive"
    | "experiment_corrected"
    | "utc_wall"
    | "synthetic_simulation";
  origin:
    | "device_measured"
    | "host_observed"
    | "corrected_estimate"
    | "wall_clock_observed"
    | "synthetic";
  domain_id: string;
  epoch_id: string;
  ticks: number;
  sequence: number | null;
  uncertainty_ns: number;
}

/** Immutable reference to the safety policy and rules governing an intent. */
export interface SafetyPolicyReference {
  reference_id: string;
  policy_id: string;
  policy_version: string;
  policy_digest: string;
  rule_ids: string[];
}

/** Anatomical or physical placement requested for one actuation channel. */
export interface ActuationSite {
  site_id: string;
  laterality: string | null;
  placement: string | null;
  reference_frame: string | null;
}

/** Numeric value paired with its canonical UCUM unit. */
export interface PhysicalQuantity {
  value: number;
  unit_ucum: string;
}

/** Minimum, nominal, and maximum intensity for an intent channel. */
export interface IntensityRange {
  minimum: PhysicalQuantity;
  nominal: PhysicalQuantity;
  maximum: PhysicalQuantity;
}

/** Relative scale applied at one nanosecond offset in an envelope. */
export interface EnvelopePoint {
  offset_ns: number;
  scale: number;
}

/** Ordered intensity modulation envelope and interpolation policy. */
export interface IntensityEnvelope {
  interpolation: EnvelopeInterpolation;
  points: EnvelopePoint[];
}

/** Policy-bound numeric constraint declared by an actuation intent. */
export interface IntentConstraint {
  constraint_id: string;
  quantity_id: string;
  unit_ucum: string;
  minimum: number | null;
  maximum: number | null;
  policy_ref_id: string;
}

/** Requested modality, site, intensity, envelope, and constraints for one channel. */
export interface IntentChannel {
  channel_id: string;
  modality_id: string;
  emitted_energy_modality_id: string | null;
  site: ActuationSite;
  intensity: IntensityRange;
  envelope: IntensityEnvelope;
  constraint_refs: string[];
}

/** Validated device-independent request for bounded actuation. */
export interface ActuationIntent {
  contract_type: "actuation_intent";
  schema: typeof ACTUATION_INTENT_SCHEMA_V1;
  intent_id: string;
  programme_id: string;
  requested_start: ScientificTimePoint;
  duration_ns: number;
  unsupported_modality_behavior: UnsupportedModalityBehavior;
  policy_refs: SafetyPolicyReference[];
  channels: IntentChannel[];
  constraints: IntentConstraint[];
  [extension: string]: unknown;
}

/** Compiler identity and digests carried by deterministic intervention IR. */
export interface CompilerIdentity {
  compiler_id: string;
  compiler_version: string;
  configuration_digest: string;
  source_intent_digest: string;
}

/** Absolute start and bounded duration of a compiled intervention. */
export interface InterventionTiming {
  start: ScientificTimePoint;
  duration_ns: number;
}

/** Qualified device, setup, actuator, channels, and calibration route. */
export interface RouteTarget {
  device_profile_id: string;
  setup_profile_id: string;
  actuator_id: string;
  physical_channel_ids: string[];
  calibration_ref: string;
}

/** Compiled safety limit with certainty and source-policy provenance. */
export interface SafetyLimit {
  limit_id: string;
  quantity_id: string;
  unit_ucum: string;
  minimum: number | null;
  maximum: number | null;
  certainty: LimitCertainty;
  policy_ref_id: string;
  source_refs: string[];
}

/** Time-bounded physical target emitted within an intervention channel. */
export interface CommandSegment {
  segment_id: string;
  offset_ns: number;
  duration_ns: number;
  quantity_id: string;
  target: PhysicalQuantity;
}

/** Fully compiled channel including route, limits, segments, and stop group. */
export interface InterventionChannel {
  channel_id: string;
  modality_id: string;
  emitted_energy_modality_id: string | null;
  site: ActuationSite;
  delivery_mode: DeliveryMode;
  qualification_state: QualificationState;
  route: RouteTarget | null;
  command_ttl_ns: number | null;
  stop_group_id: string;
  safety_policy_ref_ids: string[];
  limits: SafetyLimit[];
  segments: CommandSegment[];
}

/** Channels whose combined behavior or stop semantics are coupled. */
export interface CouplingGroup {
  group_id: string;
  channel_ids: string[];
  combination_profile_id: string | null;
  stop_together: boolean;
}

/** Deterministic, policy-bound intermediate representation for delivery. */
export interface InterventionIR {
  contract_type: "intervention_ir";
  schema: typeof INTERVENTION_IR_SCHEMA_V1;
  ir_id: string;
  source_intent_id: string;
  timing: InterventionTiming;
  compiler: CompilerIdentity;
  policy_refs: SafetyPolicyReference[];
  channels: InterventionChannel[];
  coupling_groups: CouplingGroup[];
  [extension: string]: unknown;
}

/** Supported validated actuation-intent and intervention-IR payload union. */
export type ActuationContract = ActuationIntent | InterventionIR;

interface ValidationContext {
  extensionNodes: number;
}

const INTENT_KEYS = new Set([
  "contract_type",
  "schema",
  "intent_id",
  "programme_id",
  "requested_start",
  "duration_ns",
  "unsupported_modality_behavior",
  "policy_refs",
  "channels",
  "constraints",
]);

const IR_KEYS = new Set([
  "contract_type",
  "schema",
  "ir_id",
  "source_intent_id",
  "timing",
  "compiler",
  "policy_refs",
  "channels",
  "coupling_groups",
]);

/** Parse JSON or an unknown object into a validated v1 actuation contract. */
export function parseActuationContract(input: unknown): ActuationContract {
  const value = typeof input === "string" ? (JSON.parse(input) as unknown) : input;
  const root = asRecord(value, "actuation contract");
  const contractType = asString(root.contract_type, "contract_type");
  if (contractType === "actuation_intent") return validateIntent(root);
  if (contractType === "intervention_ir") return validateInterventionIR(root);
  throw new TypeError("contract_type must select actuation_intent or intervention_ir");
}

/** Runtime type guard for validated actuation intents. */
export function isActuationIntent(value: unknown): value is ActuationIntent {
  try {
    return parseActuationContract(value).contract_type === "actuation_intent";
  } catch {
    return false;
  }
}

/** Runtime type guard for validated deterministic intervention IR. */
export function isInterventionIR(value: unknown): value is InterventionIR {
  try {
    return parseActuationContract(value).contract_type === "intervention_ir";
  } catch {
    return false;
  }
}

/** Return sorted unique modalities unavailable for v1 live output. */
export function unsupportedModalities(intent: ActuationIntent): string[] {
  return [...new Set(intent.channels.map((channel) => channel.modality_id))]
    .filter((modality) => !SUPPORTED_MODALITIES_V1.has(modality))
    .sort();
}

/** Serialize a validated contract with recursively sorted object keys. */
export function canonicalActuationJson(contract: ActuationContract): string {
  return JSON.stringify(sortJson(contract));
}

function validateIntent(root: Record<string, unknown>): ActuationIntent {
  assertLiteral(root.schema, ACTUATION_INTENT_SCHEMA_V1, "schema");
  asIdentifier(root.intent_id, "intent_id");
  asIdentifier(root.programme_id, "programme_id");
  validateTimePoint(root.requested_start);
  const duration = asPositiveWireInteger(root.duration_ns, "duration_ns");
  assertEnum(
    root.unsupported_modality_behavior,
    ["reject", "non_actuating_artifact"],
    "unsupported_modality_behavior",
  );
  const policies = asBoundedArray(root.policy_refs, "policy_refs", 1, MAX_POLICY_REFS).map(
    validatePolicyReference,
  );
  const channels = asBoundedArray(root.channels, "channels", 1, MAX_CHANNELS).map((channel) =>
    validateIntentChannel(channel, duration),
  );
  const constraints = asBoundedArray(
    root.constraints,
    "constraints",
    0,
    MAX_CONSTRAINTS,
  ).map(validateIntentConstraint);

  const policyIds = uniqueSet(
    policies.map((policy) => policy.reference_id),
    "policy reference_id",
  );
  const constraintIds = uniqueSet(
    constraints.map((constraint) => constraint.constraint_id),
    "constraint_id",
  );
  uniqueSet(
    channels.map((channel) => channel.channel_id),
    "intent channel_id",
  );
  for (const constraint of constraints) {
    requireReference(policyIds, constraint.policy_ref_id, "constraint policy_ref_id");
  }
  for (const channel of channels) {
    for (const reference of channel.constraint_refs) {
      requireReference(constraintIds, reference, "channel constraint_ref");
    }
  }
  validateExtensions(root, INTENT_KEYS);
  return root as unknown as ActuationIntent;
}

function validateInterventionIR(root: Record<string, unknown>): InterventionIR {
  assertLiteral(root.schema, INTERVENTION_IR_SCHEMA_V1, "schema");
  asIdentifier(root.ir_id, "ir_id");
  asIdentifier(root.source_intent_id, "source_intent_id");
  const timing = validateTiming(root.timing);
  validateCompiler(root.compiler);
  const policies = asBoundedArray(root.policy_refs, "policy_refs", 1, MAX_POLICY_REFS).map(
    validatePolicyReference,
  );
  const channels = asBoundedArray(root.channels, "channels", 1, MAX_CHANNELS).map((channel) =>
    validateInterventionChannel(channel, timing.duration_ns),
  );
  const groups = asBoundedArray(
    root.coupling_groups,
    "coupling_groups",
    1,
    MAX_COUPLING_GROUPS,
  ).map(validateCouplingGroup);

  const policyIds = uniqueSet(
    policies.map((policy) => policy.reference_id),
    "policy reference_id",
  );
  const channelIds = uniqueSet(
    channels.map((channel) => channel.channel_id),
    "intervention channel_id",
  );
  uniqueSet(
    groups.map((group) => group.group_id),
    "coupling group_id",
  );
  const endpoints = new Set<string>();
  const channelById = new Map(channels.map((channel) => [channel.channel_id, channel]));
  for (const channel of channels) {
    for (const reference of channel.safety_policy_ref_ids) {
      requireReference(policyIds, reference, "channel safety_policy_ref_id");
    }
    for (const limit of channel.limits) {
      requireReference(policyIds, limit.policy_ref_id, "limit policy_ref_id");
    }
    if (channel.route) {
      for (const physicalChannel of channel.route.physical_channel_ids) {
        const endpoint = [
          channel.route.device_profile_id,
          channel.route.actuator_id,
          physicalChannel,
        ].join("\0");
        if (endpoints.has(endpoint)) throw new TypeError("physical route endpoints must be unique");
        endpoints.add(endpoint);
      }
    }
  }

  const assigned = new Set<string>();
  for (const group of groups) {
    const modalities = new Set<string>();
    for (const channelId of group.channel_ids) {
      requireReference(channelIds, channelId, "coupling channel_id");
      if (assigned.has(channelId)) throw new TypeError("channel belongs to multiple coupling groups");
      assigned.add(channelId);
      const channel = channelById.get(channelId);
      if (!channel || channel.stop_group_id !== group.group_id) {
        throw new TypeError("channel stop group does not match coupling group");
      }
      modalities.add(channel.modality_id);
    }
    if (modalities.size > 1 && (!group.combination_profile_id || !group.stop_together)) {
      throw new TypeError("mixed coupling requires a profile and stop-together behavior");
    }
  }
  if (assigned.size !== channels.length) {
    throw new TypeError("every intervention channel must belong to one coupling group");
  }
  validateExtensions(root, IR_KEYS);
  return root as unknown as InterventionIR;
}

function validateTimePoint(value: unknown): ScientificTimePoint {
  const record = closedRecord(
    value,
    ["schema", "role", "origin", "domain_id", "epoch_id", "ticks", "sequence", "uncertainty_ns"],
    "scientific time point",
  );
  assertLiteral(record.schema, "fluctara.scientific-time.v1", "time schema");
  const role = assertEnum(
    record.role,
    ["source_device", "host_receive", "experiment_corrected", "utc_wall", "synthetic_simulation"],
    "time role",
  );
  const origin = assertEnum(
    record.origin,
    ["device_measured", "host_observed", "corrected_estimate", "wall_clock_observed", "synthetic"],
    "time origin",
  );
  asIdentifier(record.domain_id, "domain_id");
  asIdentifier(record.epoch_id, "epoch_id");
  asWireInteger(record.ticks, "ticks");
  if (record.sequence !== null) asWireInteger(record.sequence, "sequence");
  asWireInteger(record.uncertainty_ns, "uncertainty_ns");
  const allowed = new Set([
    "source_device:device_measured",
    "host_receive:host_observed",
    "experiment_corrected:corrected_estimate",
    "utc_wall:wall_clock_observed",
    "utc_wall:corrected_estimate",
    "synthetic_simulation:synthetic",
  ]);
  if (!allowed.has(`${role}:${origin}`)) throw new TypeError("time role and origin are incompatible");
  return record as unknown as ScientificTimePoint;
}

function validatePolicyReference(value: unknown): SafetyPolicyReference {
  const record = closedRecord(
    value,
    ["reference_id", "policy_id", "policy_version", "policy_digest", "rule_ids"],
    "safety policy reference",
  );
  asIdentifier(record.reference_id, "reference_id");
  asIdentifier(record.policy_id, "policy_id");
  asIdentifier(record.policy_version, "policy_version");
  asBoundedString(record.policy_digest, "policy_digest", 256);
  const rules = asIdentifierArray(record.rule_ids, "rule_ids", 1, MAX_POLICY_ITEMS);
  uniqueSet(rules, "policy rule_ids");
  return record as unknown as SafetyPolicyReference;
}

function validateSite(value: unknown): ActuationSite {
  const record = closedRecord(
    value,
    ["site_id", "laterality", "placement", "reference_frame"],
    "actuation site",
  );
  asIdentifier(record.site_id, "site_id");
  asOptionalIdentifier(record.laterality, "laterality");
  asOptionalIdentifier(record.placement, "placement");
  asOptionalIdentifier(record.reference_frame, "reference_frame");
  return record as unknown as ActuationSite;
}

function validateQuantity(value: unknown): PhysicalQuantity {
  const record = closedRecord(value, ["value", "unit_ucum"], "physical quantity");
  asFiniteNumber(record.value, "physical quantity value");
  asIdentifier(record.unit_ucum, "unit_ucum");
  return record as unknown as PhysicalQuantity;
}

function validateIntensity(value: unknown): IntensityRange {
  const record = closedRecord(value, ["minimum", "nominal", "maximum"], "intensity range");
  const minimum = validateQuantity(record.minimum);
  const nominal = validateQuantity(record.nominal);
  const maximum = validateQuantity(record.maximum);
  if (
    minimum.unit_ucum !== nominal.unit_ucum ||
    nominal.unit_ucum !== maximum.unit_ucum ||
    minimum.value > nominal.value ||
    nominal.value > maximum.value
  ) {
    throw new TypeError("intensity bounds are unordered or dimensionally incompatible");
  }
  return record as unknown as IntensityRange;
}

function validateEnvelope(value: unknown, duration: number): IntensityEnvelope {
  const record = closedRecord(value, ["interpolation", "points"], "intensity envelope");
  assertEnum(record.interpolation, ["step", "linear"], "envelope interpolation");
  const points = asBoundedArray(record.points, "envelope points", 2, MAX_ENVELOPE_POINTS).map(
    (point) => {
      const item = closedRecord(point, ["offset_ns", "scale"], "envelope point");
      asWireInteger(item.offset_ns, "envelope offset_ns");
      const scale = asFiniteNumber(item.scale, "envelope scale");
      if (scale < 0 || scale > 1) throw new TypeError("envelope scale must be from zero to one");
      return item as unknown as EnvelopePoint;
    },
  );
  if (points[0].offset_ns !== 0) throw new TypeError("envelope must start at offset zero");
  for (let index = 1; index < points.length; index += 1) {
    if (points[index - 1].offset_ns >= points[index].offset_ns) {
      throw new TypeError("envelope offsets must increase strictly");
    }
  }
  if (points.at(-1)!.offset_ns > duration) throw new TypeError("envelope exceeds duration");
  return record as unknown as IntensityEnvelope;
}

function validateIntentConstraint(value: unknown): IntentConstraint {
  const record = closedRecord(
    value,
    ["constraint_id", "quantity_id", "unit_ucum", "minimum", "maximum", "policy_ref_id"],
    "intent constraint",
  );
  asIdentifier(record.constraint_id, "constraint_id");
  asIdentifier(record.quantity_id, "quantity_id");
  asIdentifier(record.unit_ucum, "unit_ucum");
  const minimum = asOptionalFiniteNumber(record.minimum, "constraint minimum");
  const maximum = asOptionalFiniteNumber(record.maximum, "constraint maximum");
  validateOptionalBounds(minimum, maximum);
  asIdentifier(record.policy_ref_id, "policy_ref_id");
  return record as unknown as IntentConstraint;
}

function validateIntentChannel(value: unknown, duration: number): IntentChannel {
  const record = closedRecord(
    value,
    [
      "channel_id",
      "modality_id",
      "emitted_energy_modality_id",
      "site",
      "intensity",
      "envelope",
      "constraint_refs",
    ],
    "intent channel",
  );
  asIdentifier(record.channel_id, "channel_id");
  const modality = asIdentifier(record.modality_id, "modality_id");
  const emitted = asOptionalIdentifier(record.emitted_energy_modality_id, "emitted_energy_modality_id");
  validateEnergyModality(modality, emitted);
  const site = validateSite(record.site);
  rejectElectricalSite(modality, site);
  validateIntensity(record.intensity);
  validateEnvelope(record.envelope, duration);
  const references = asIdentifierArray(record.constraint_refs, "constraint_refs", 0, MAX_CONSTRAINTS);
  uniqueSet(references, "channel constraint_refs");
  return record as unknown as IntentChannel;
}

function validateCompiler(value: unknown): CompilerIdentity {
  const record = closedRecord(
    value,
    ["compiler_id", "compiler_version", "configuration_digest", "source_intent_digest"],
    "compiler identity",
  );
  asIdentifier(record.compiler_id, "compiler_id");
  asIdentifier(record.compiler_version, "compiler_version");
  asBoundedString(record.configuration_digest, "configuration_digest", 256);
  asBoundedString(record.source_intent_digest, "source_intent_digest", 256);
  return record as unknown as CompilerIdentity;
}

function validateTiming(value: unknown): InterventionTiming {
  const record = closedRecord(value, ["start", "duration_ns"], "intervention timing");
  validateTimePoint(record.start);
  asPositiveWireInteger(record.duration_ns, "duration_ns");
  return record as unknown as InterventionTiming;
}

function validateRoute(value: unknown): RouteTarget {
  const record = closedRecord(
    value,
    ["device_profile_id", "setup_profile_id", "actuator_id", "physical_channel_ids", "calibration_ref"],
    "route target",
  );
  asIdentifier(record.device_profile_id, "device_profile_id");
  asIdentifier(record.setup_profile_id, "setup_profile_id");
  asIdentifier(record.actuator_id, "actuator_id");
  const channels = asIdentifierArray(
    record.physical_channel_ids,
    "physical_channel_ids",
    1,
    MAX_ROUTE_CHANNELS,
  );
  uniqueSet(channels, "physical_channel_ids");
  asIdentifier(record.calibration_ref, "calibration_ref");
  return record as unknown as RouteTarget;
}

function validateLimit(value: unknown): SafetyLimit {
  const record = closedRecord(
    value,
    ["limit_id", "quantity_id", "unit_ucum", "minimum", "maximum", "certainty", "policy_ref_id", "source_refs"],
    "safety limit",
  );
  asIdentifier(record.limit_id, "limit_id");
  asIdentifier(record.quantity_id, "quantity_id");
  asIdentifier(record.unit_ucum, "unit_ucum");
  const minimum = asOptionalFiniteNumber(record.minimum, "limit minimum");
  const maximum = asOptionalFiniteNumber(record.maximum, "limit maximum");
  validateOptionalBounds(minimum, maximum);
  assertEnum(
    record.certainty,
    [
      "normative_limit",
      "external_reference_not_product_limit",
      "qualified_device_profile",
      "empirical_local_bound",
      "unknown",
    ],
    "limit certainty",
  );
  asIdentifier(record.policy_ref_id, "policy_ref_id");
  const sources = asIdentifierArray(record.source_refs, "source_refs", 0, MAX_POLICY_ITEMS);
  uniqueSet(sources, "limit source_refs");
  return record as unknown as SafetyLimit;
}

function validateSegment(value: unknown): CommandSegment {
  const record = closedRecord(
    value,
    ["segment_id", "offset_ns", "duration_ns", "quantity_id", "target"],
    "command segment",
  );
  asIdentifier(record.segment_id, "segment_id");
  asWireInteger(record.offset_ns, "segment offset_ns");
  asPositiveWireInteger(record.duration_ns, "segment duration_ns");
  asIdentifier(record.quantity_id, "quantity_id");
  validateQuantity(record.target);
  return record as unknown as CommandSegment;
}

function validateInterventionChannel(value: unknown, duration: number): InterventionChannel {
  const record = closedRecord(
    value,
    [
      "channel_id",
      "modality_id",
      "emitted_energy_modality_id",
      "site",
      "delivery_mode",
      "qualification_state",
      "route",
      "command_ttl_ns",
      "stop_group_id",
      "safety_policy_ref_ids",
      "limits",
      "segments",
    ],
    "intervention channel",
  );
  asIdentifier(record.channel_id, "channel_id");
  const modality = asIdentifier(record.modality_id, "modality_id");
  const emitted = asOptionalIdentifier(record.emitted_energy_modality_id, "emitted_energy_modality_id");
  validateEnergyModality(modality, emitted);
  const site = validateSite(record.site);
  rejectElectricalSite(modality, site);
  const delivery = assertEnum(record.delivery_mode, ["live_output", "non_actuating_artifact"], "delivery_mode");
  const qualification = assertEnum(
    record.qualification_state,
    ["passive_read_only", "qualified_output", "constrained_output", "unqualified_output"],
    "qualification_state",
  );
  const route = record.route === null ? null : validateRoute(record.route);
  const ttl = record.command_ttl_ns === null ? null : asPositiveWireInteger(record.command_ttl_ns, "command_ttl_ns");
  asIdentifier(record.stop_group_id, "stop_group_id");
  const policyRefs = asIdentifierArray(
    record.safety_policy_ref_ids,
    "safety_policy_ref_ids",
    1,
    MAX_POLICY_REFS,
  );
  uniqueSet(policyRefs, "channel safety_policy_ref_ids");
  const limits = asBoundedArray(record.limits, "limits", 0, MAX_LIMITS).map(validateLimit);
  uniqueSet(
    limits.map((limit) => limit.limit_id),
    "limit_id",
  );
  const segments = asBoundedArray(record.segments, "segments", 1, MAX_SEGMENTS).map(validateSegment);
  uniqueSet(
    segments.map((segment) => segment.segment_id),
    "segment_id",
  );

  const supported = SUPPORTED_MODALITIES_V1.has(modality);
  if (delivery === "live_output") {
    const qualified = qualification === "qualified_output" || qualification === "constrained_output";
    const limitsValid = limits.length > 0 && limits.every((limit) => limit.certainty !== "unknown");
    if (!supported || !qualified || !route || !ttl || !limitsValid) {
      throw new TypeError("live output requires a supported qualified route, limits, and TTL");
    }
  } else if (route || ttl || qualification !== "unqualified_output") {
    throw new TypeError("non-actuating artifact must be unqualified and route-free");
  }

  for (let index = 1; index < segments.length; index += 1) {
    const previous = segments[index - 1];
    if (previous.offset_ns + previous.duration_ns > segments[index].offset_ns) {
      throw new TypeError("command segments overlap or are unordered");
    }
  }
  if (segments.some((segment) => segment.offset_ns + segment.duration_ns > duration)) {
    throw new TypeError("command segment exceeds intervention duration");
  }
  if (
    delivery === "live_output" &&
    segments.some(
      (segment) =>
        !limits.some(
          (limit) =>
            limit.quantity_id === segment.quantity_id &&
            limit.unit_ucum === segment.target.unit_ucum &&
            (limit.minimum === null || segment.target.value >= limit.minimum) &&
            (limit.maximum === null || segment.target.value <= limit.maximum),
        ),
    )
  ) {
    throw new TypeError("live command target lacks a same-unit safety limit");
  }
  return record as unknown as InterventionChannel;
}

function validateCouplingGroup(value: unknown): CouplingGroup {
  const record = closedRecord(
    value,
    ["group_id", "channel_ids", "combination_profile_id", "stop_together"],
    "coupling group",
  );
  asIdentifier(record.group_id, "group_id");
  const channels = asIdentifierArray(record.channel_ids, "channel_ids", 1, MAX_CHANNELS);
  uniqueSet(channels, "coupling channel_ids");
  asOptionalIdentifier(record.combination_profile_id, "combination_profile_id");
  if (typeof record.stop_together !== "boolean") throw new TypeError("stop_together must be boolean");
  return record as unknown as CouplingGroup;
}

function validateEnergyModality(modality: string, emitted: string | null): void {
  if (modality === "active_sensing") {
    if (!emitted || emitted === "active_sensing" || !SUPPORTED_MODALITIES_V1.has(emitted)) {
      throw new TypeError("active sensing must name one supported emitted-energy modality");
    }
  } else if (emitted !== null) {
    throw new TypeError("emitted-energy modality is valid only for active sensing");
  }
}

function rejectElectricalSite(modality: string, site: ActuationSite): void {
  if (modality !== "electrical_surface") return;
  const values = [site.site_id, site.placement ?? ""].map((value) => value.toLowerCase());
  if (values.some((value) => value.includes("transthoracic") || value.includes("transcerebral"))) {
    throw new TypeError("electrical surface cannot use transthoracic or transcerebral placement");
  }
}

function validateOptionalBounds(minimum: number | null, maximum: number | null): void {
  if (minimum === null && maximum === null) throw new TypeError("at least one bound is required");
  if (minimum !== null && maximum !== null && minimum > maximum) {
    throw new TypeError("minimum cannot exceed maximum");
  }
}

function validateExtensions(root: Record<string, unknown>, knownKeys: Set<string>): void {
  const extensions = Object.entries(root).filter(([key]) => !knownKeys.has(key));
  if (extensions.length > MAX_EXTENSIONS) throw new TypeError("too many extension fields");
  const context: ValidationContext = { extensionNodes: 0 };
  for (const [key, value] of extensions) {
    assertIdentifier(key, "extension key");
    validateJsonValue(value, 1, context);
  }
}

function validateJsonValue(value: unknown, depth: number, context: ValidationContext): void {
  if (depth > MAX_EXTENSION_DEPTH) throw new TypeError("extension data exceeds complexity bounds");
  context.extensionNodes += 1;
  if (context.extensionNodes > MAX_EXTENSION_NODES) {
    throw new TypeError("extension data exceeds complexity bounds");
  }
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("extension number must be finite");
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) validateJsonValue(item, depth + 1, context);
    return;
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      assertIdentifier(key, "extension nested key");
      validateJsonValue(item, depth + 1, context);
    }
    return;
  }
  throw new TypeError("extensions must contain JSON-compatible values");
}

function closedRecord(value: unknown, keys: string[], name: string): Record<string, unknown> {
  const record = asRecord(value, name);
  const allowed = new Set(keys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) throw new TypeError(`${name} contains unknown field ${key}`);
  }
  for (const key of keys) {
    if (!(key in record)) throw new TypeError(`${name} is missing ${key}`);
  }
  return record;
}

function asRecord(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function asBoundedArray(
  value: unknown,
  name: string,
  minimum: number,
  maximum: number,
): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
    throw new TypeError(`${name} length is outside ${minimum}..${maximum}`);
  }
  return value;
}

function asIdentifierArray(
  value: unknown,
  name: string,
  minimum: number,
  maximum: number,
): string[] {
  return asBoundedArray(value, name, minimum, maximum).map((item) => asIdentifier(item, name));
}

function asIdentifier(value: unknown, name: string): string {
  const text = asBoundedString(value, name, 128);
  assertIdentifier(text, name);
  return text;
}

function asOptionalIdentifier(value: unknown, name: string): string | null {
  return value === null ? null : asIdentifier(value, name);
}

function assertIdentifier(value: string, name: string): void {
  if (value.length === 0 || [...value].length > 128) {
    throw new TypeError(`${name} must be a non-empty string of at most 128 characters`);
  }
  if ([...value].some((character) => {
    const code = character.codePointAt(0)!;
    return code < 32 || (code >= 127 && code <= 159);
  })) {
    throw new TypeError(`${name} contains control characters`);
  }
}

function asBoundedString(value: unknown, name: string, maximum: number): string {
  if (typeof value !== "string" || value.length === 0 || [...value].length > maximum) {
    throw new TypeError(`${name} must be a non-empty string of at most ${maximum} characters`);
  }
  return value;
}

function asString(value: unknown, name: string): string {
  if (typeof value !== "string") throw new TypeError(`${name} must be a string`);
  return value;
}

function asFiniteNumber(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be finite`);
  }
  return value;
}

function asOptionalFiniteNumber(value: unknown, name: string): number | null {
  return value === null ? null : asFiniteNumber(value, name);
}

function asWireInteger(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return value;
}

function asPositiveWireInteger(value: unknown, name: string): number {
  const parsed = asWireInteger(value, name);
  if (parsed === 0) throw new TypeError(`${name} must be positive`);
  return parsed;
}

function assertLiteral<T extends string>(value: unknown, expected: T, name: string): T {
  if (value !== expected) throw new TypeError(`${name} must equal ${expected}`);
  return expected;
}

function assertEnum<const T extends readonly string[]>(
  value: unknown,
  choices: T,
  name: string,
): T[number] {
  if (typeof value !== "string" || !choices.includes(value)) {
    throw new TypeError(`${name} is unsupported`);
  }
  return value as T[number];
}

function uniqueSet(values: string[], name: string): Set<string> {
  const result = new Set(values);
  if (result.size !== values.length) throw new TypeError(`duplicate identifier in ${name}`);
  return result;
}

function requireReference(values: Set<string>, reference: string, name: string): void {
  if (!values.has(reference)) throw new TypeError(`unresolved reference in ${name}`);
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, sortJson(item)]),
    );
  }
  return value;
}
