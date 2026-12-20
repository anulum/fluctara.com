// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Live output identity and route evidence

import { bindContextOutputSink, isConcreteAudioSinkId, listAudioOutputSinks } from "../loopback-sinks";
import type {
  AudioRouteAssessment, ClosedLoopWorkletSessionOptions, RouteProfileUpdateInput,
  WorkletAudioContextLike,
} from "./contracts";
import { applyLatencyOverride, assessAudioRouteLatency, isPositiveFinite } from "./route";

function concrete(value: unknown): string | null {
  return isConcreteAudioSinkId(value) ? value.trim() : null;
}

function delay(value: number | null | undefined): number | null {
  return value !== null && isPositiveFinite(value) ? value : null;
}

/**
 * Track evidence for one browser output. A device-bound passport can survive a round trip
 * back to its verified sink. Numeric delays, transport hints and overrides cannot.
 *
 * @param context Live output context whose sink readback confirms a binding.
 * @param options Initial route and optional calibration passport.
 * @param changedDuringLoad Whether the unpinned output changed during module loading.
 * @returns Initial assessment and subscription for the running graph.
 */
export async function prepareOutputRoute(
  context: WorkletAudioContextLike, options: ClosedLoopWorkletSessionOptions, changedDuringLoad: boolean,
) {
  const initial = concrete(options.sinkId);
  const bound = initial ? await bindContextOutputSink(context, initial) : null;
  let observedSink = concrete(context.sinkId);
  const bindingFailed = initial !== null && (!bound?.bound || bound.sinkId !== observedSink);
  let active = bindingFailed ? null : observedSink;
  let needsEvidence = bindingFailed || (initial === null && changedDuringLoad);
  let label = needsEvidence ? null : options.sinkLabel ?? null;
  let transport = needsEvidence ? null : options.transportKind ?? null;
  let override = needsEvidence ? null : options.outputLatencyOverrideMs ?? null;
  let numeric = needsEvidence ? null : delay(options.calibratedLoopbackMs);
  let passport = options.loopbackCalibration ?? null;
  let pending: string | null = null;
  let revision = 0;
  let observation = 0;
  let profileRevision = 0;
  let disposed = false;
  let notify: ((assessment: AudioRouteAssessment) => void) | undefined;

  function assess(): AudioRouteAssessment {
    const probed = assessAudioRouteLatency({
      baseLatencyS: context.baseLatency,
      outputLatencyS: context.outputLatency,
      sampleRateHz: context.sampleRate,
      maxChannelCount: context.destination.maxChannelCount,
      sinkId: active,
      sinkLabel: label,
      transportKind: transport,
      sensorLatencyMs: 4,
      calibratedLoopbackMs: numeric,
      loopbackCalibration: passport,
    }, needsEvidence);
    return applyLatencyOverride(probed, override, numeric);
  }

  let current = assess();

  function publish(): AudioRouteAssessment {
    current = assess();
    notify?.(current);
    return current;
  }

  function invalidate(next: string | null) {
    revision++;
    observation++;
    pending = null;
    active = next;
    label = null;
    transport = null;
    override = null;
    numeric = null;
    needsEvidence = true;
  }

  function readDevices(checkPresence: boolean) {
    const ticket = ++observation;
    const id = active;
    const profile = profileRevision;
    const lost = () => {
      if (disposed || ticket !== observation || !checkPresence) return;
      invalidate(null);
      publish();
    };
    void listAudioOutputSinks().then((sinks) => {
      if (disposed || ticket !== observation) return;
      if (concrete(context.sinkId) !== id) return sinkChanged();
      const sink = sinks.find((entry) => entry.deviceId === (id ?? "default"));
      if (!sink) return lost();
      if (profile !== profileRevision || sink.label === label) return;
      // A newly observed label can veto a route. It is not a wired attestation.
      invalidate(id);
      label = sink.label;
      publish();
    }, lost);
  }

  function sinkChanged() {
    if (disposed) return;
    const next = concrete(context.sinkId);
    observedSink = next;
    if (pending && pending === next) return;
    if (next && next === active) {
      publish();
      return;
    }
    invalidate(next);
    publish();
    readDevices(false);
  }

  function devicesChanged() {
    if (disposed) return;
    if (concrete(context.sinkId) !== observedSink) return sinkChanged();
    if (!active) {
      // A revoked concrete sink is not the default output. Wait for a new binding or event.
      if (!pending && concrete(context.sinkId)) return;
      invalidate(null);
      publish();
      readDevices(false);
    } else {
      readDevices(true);
    }
  }

  function applyProfile(update: RouteProfileUpdateInput, acceptNumeric: boolean) {
    // A newer profile supersedes an old label lookup, never an unplug check.
    if (update.sinkLabel !== undefined || update.transportKind !== undefined) profileRevision++;
    if (update.sinkLabel !== undefined && update.sinkLabel !== label) {
      label = update.sinkLabel;
      transport = null;
      numeric = null;
    }
    if (update.transportKind !== undefined && update.transportKind !== transport) {
      transport = update.transportKind;
      numeric = null;
    }
    if (update.transportKind !== undefined) needsEvidence = !update.transportKind;
    // Clearing the selection does not itself switch a concrete browser output to default.
    if (active === null && concrete(context.sinkId) !== null) needsEvidence = true;
    if (update.outputLatencyOverrideMs !== undefined) override = update.outputLatencyOverrideMs;
    if (acceptNumeric && update.calibratedLoopbackMs !== undefined) numeric = delay(update.calibratedLoopbackMs);
    if (update.loopbackCalibration !== undefined) passport = update.loopbackCalibration;
  }

  async function bind(requested: string, profile: RouteProfileUpdateInput) {
    const ticket = revision;
    const result = await bindContextOutputSink(context, requested);
    if (disposed) return;
    const actual = concrete(context.sinkId);
    if (ticket !== revision) {
      // A superseded browser call can still switch the physical sink without an event.
      if (!pending && actual !== active) sinkChanged();
      return;
    }
    pending = null;
    if (!result.bound || actual !== requested) return;
    observedSink = actual;
    active = requested;
    applyProfile(profile, false);
    publish();
  }

  function update(profile: RouteProfileUpdateInput): AudioRouteAssessment {
    if (disposed) return current;
    const actual = concrete(context.sinkId);
    if (active && active !== actual) {
      sinkChanged();
      if (profile.sinkId === undefined) return current;
    }
    if (profile.sinkId !== undefined) {
      const requested = concrete(profile.sinkId);
      if (requested !== active || pending) {
        invalidate(null);
        if (requested) {
          pending = requested;
          void bind(requested, { ...profile });
        } else {
          applyProfile(profile, false);
        }
        return publish();
      }
    }
    if (!pending && active === actual) applyProfile(profile, true);
    else if (!pending && profile.sinkId === null) applyProfile(profile, false);
    return publish();
  }

  const devices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  return {
    /** Read the latest assessment without starting another device lookup. */
    assessment: () => current,
    /** Reconcile a silent sink switch after the browser resumes the audio context. */
    checkReadback() {
      if (concrete(context.sinkId) !== observedSink) sinkChanged();
    },
    /** Apply a profile to the current sink or revoke its evidence while a new binding is pending. */
    update,
    /** Subscribe to route assessments before resuming playback so startup changes are observed. */
    listen(callback: (assessment: AudioRouteAssessment) => void) {
      notify = callback;
      context.addEventListener?.("sinkchange", sinkChanged);
      devices?.addEventListener?.("devicechange", devicesChanged);
    },
    /** Detach both browser listeners and discard outstanding device lookups and binding results. */
    dispose() {
      disposed = true;
      context.removeEventListener?.("sinkchange", sinkChanged);
      devices?.removeEventListener?.("devicechange", devicesChanged);
    },
  };
}
