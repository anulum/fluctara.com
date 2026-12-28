// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session screen: composes the persistent catalogue, cockpit and delivery owners.
// Frequencies come from the backend protocol catalogue (no per-category guess);
// audio is the engine's full multi-phase render scaled to the chosen length.
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ConsumerOutputProfile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ListeningAllowance } from "@/components/ListeningAllowance";
import {
  activePhaseIndex,
  compiledAuthorities,
  sessionMinutes,
  summariseRequestEvidence,
} from "@/lib/session-projection";
import { useSessionCatalogue } from "@/lib/session-catalogue";
import { useLivePreflight } from "@/lib/use-live-preflight";
import { useSessionCockpit } from "@/lib/session-cockpit";
import { sessionDeliveryState, useSessionDelivery } from "@/lib/session-delivery";
import { useSessionEvidence } from "@/lib/session-evidence";
import {
  adoptSharedAudioAccount,
  readSharedAudioGraph,
  sessionListeningClient,
  useSharedAudioSlot,
} from "@/lib/shared-audio-player";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import { AppHeader } from "@/components/AppHeader";
import { DualLensToggle } from "@/components/DualLensToggle";
import { EvidencePill } from "@/components/EvidencePill";
import { usePresentationLens } from "@/lib/presentation-lens";
import {
  countEvidenceCitations,
  formatLookupCount,
  resolveReviewedEvidence,
  useReviewedClaimDisclosures,
} from "@/lib/reviewed-evidence";

import { sessionReadinessLabel } from "@/lib/cockpit-readiness";
import { FunctionalCarrierPanel } from "@/components/FunctionalCarrierPanel";
import { AmbientControls } from "@/components/ambient/AmbientControls";
import type { AmbientStatus } from "@/lib/ambient/controller";
import { CompiledRoutePanel } from "@/components/session/CompiledRoutePanel";
import { useClosedLoopStore } from "@/lib/closedloop-session-store";
import { safetySupervisorEngaged, useRampedSafetyDose } from "@/lib/safety-actuator";
import { NowPlaying } from "@/components/session/NowPlaying";
import { PhasePlan } from "@/components/session/PhasePlan";
import { PreflightPanel } from "@/components/session/PreflightPanel";
import { ProtocolPicker } from "@/components/session/ProtocolPicker";
import { SessionControls } from "@/components/session/SessionControls";
import { QUALITY_PRESETS, type Quality } from "@/lib/generators";
import { readConsumerOutputProfile } from "@/lib/outputCapability";

export default function SessionPage() {
  const { user, hydrated } = useAuth();
  const closedLoop = useClosedLoopStore();
  const safetyDose = useRampedSafetyDose({
    engaged: safetySupervisorEngaged(closedLoop),
    optical: closedLoop.safety?.optical,
    firstDecisionMs: closedLoop.safetyFirstDecisionMs,
  });
  const accountId = user?.id ?? null;
  const listening = useMemo(() => sessionListeningClient(user?.id), [user?.id]);
  const router = useRouter();
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [outputProfile, setOutputProfile] = useState<ConsumerOutputProfile | null>(null);
  const [ambientStatus] = useState<AmbientStatus | null>(null);
  const lens = usePresentationLens();
  const protocolSlot = useSharedAudioSlot("session-protocol");
  const compiledSlot = useSharedAudioSlot("session-compiled");

  useEffect(() => {
    if (accountId !== null) adoptSharedAudioAccount(accountId);
  }, [accountId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = readConsumerOutputProfile();
      setOutputProfile(stored);
      if (!stored?.playback_allowed || !stored.render_sample_rate_hz || !stored.render_bit_depth) {
        setQuality(QUALITY_PRESETS[0]);
        return;
      }
      const adapted = QUALITY_PRESETS.find(
        (candidate) =>
          candidate.sample_rate === stored.render_sample_rate_hz &&
          candidate.bit_depth === stored.render_bit_depth,
      );
      setQuality(adapted ?? QUALITY_PRESETS[0]);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const {
    protocols,
    loadingProtocols,
    error,
    selected,
    lengthMin,
    setLengthMin,
    generating,
    src,
    elapsed,
    retryProtocols,
    selectAndPlay,
    cancelGeneration,
  } = useSessionCatalogue({
    accountId,
    listening,
    signedIn: Boolean(user),
    quality,
    playbackAllowed: outputProfile?.playback_allowed,
  });

  const storedDelivery = sessionDeliveryState();
  const preferredCandidateId =
    accountId !== null && storedDelivery.accountId === accountId
      ? (storedDelivery.compileRequest?.candidate_id ?? null)
      : null;

  const {
    candidates,
    capabilities,
    visualCalibrations,
    qualifications,
    sovereignty,
    readiness,
    selectedCandidateId,
    selectCandidate,
    loading: cockpitLoading,
    error: cockpitError,
    setError: setCockpitError,
    refresh: refreshCockpit,
  } = useSessionCockpit(Boolean(user), preferredCandidateId, accountId);

  const selectedCandidate =
    candidates.find((candidate) => candidate.candidate_id === selectedCandidateId) ?? null;
  const selectedCapability =
    capabilities.find((item) => item.descriptor_id === selectedCandidate?.device_id) ?? null;
  const selectedQualification = selectedCandidate
    ? (qualifications[selectedCandidate.qualification_id] ?? null)
    : null;
  const { preflight, compileIfCurrent } = useLivePreflight({
    candidate: selectedCandidate,
    capability: selectedCapability,
    qualification: selectedQualification,
    sovereignty,
    readiness,
  });

  const {
    compiling,
    compiled,
    compiledSrc,
    receipt,
    compileRequest,
    requestEvidence,
    deliveryStatus,
    receiptError,
    historyId,
    historyError,
    awardNotice,
    compileNotice,
    compile: compileSession,
    resetCompiled,
    recordVisualDelivered,
    recordVisualStopped,
  } = useSessionDelivery({
    accountId,
    listening,
    candidate: selectedCandidate,
    sovereignty,
    canCompile: preflight.canCompile,
    preflightLoading: cockpitLoading,
    requestEvidence: summariseRequestEvidence(readiness, selectedQualification),
    quality,
    playbackAllowed: outputProfile?.playback_allowed,
    protocols,
    onNotice: setCockpitError,
  });
  const { graphs: evidenceGraphs, state: evidenceState } = useSessionEvidence(receipt);
  const { items: claimDisclosures, state: claimsState } = useReviewedClaimDisclosures(
    Boolean(user),
    accountId,
    {
      sourceIds: [selected?.id ?? "", selectedCandidate?.candidate_id ?? ""],
      evidenceGraphIds: evidenceGraphs.map((env) => env.graph.graph_id),
    },
  );

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const resolvedMinutes = selected ? sessionMinutes(selected, lengthMin) : 0;
  const activeIdx =
    selected && src ? activePhaseIndex(selected, resolvedMinutes, elapsed) : -1;
  const activePhase =
    selected && activeIdx >= 0 ? selected.phases[activeIdx] : null;
  const sessionDisclosure = resolveReviewedEvidence({
    disclosures: claimDisclosures,
    claimsState,
    evidenceGraphs,
    evidenceState,
    sourceIds: [selected?.id ?? "", selectedCandidate?.candidate_id ?? ""],
  });
  const citationCount = countEvidenceCitations(evidenceGraphs);

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ListeningAllowance key={user.id} client={listening} />
        <section aria-labelledby="cockpit-title">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 id="cockpit-title" className="text-xl font-semibold">
                  Compiled session cockpit
                </h1>
                <EvidencePill disclosure={sessionDisclosure} />
              </div>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                Check the live setup, compile only approved routes, and keep local stop
                available even if the network fails.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <DualLensToggle />
              <button
              type="button"
              onClick={refreshCockpit}
              disabled={cockpitLoading}
              className="min-h-11 rounded-full border border-border px-5 text-sm hover:border-accent disabled:opacity-50"
            >
              Refresh preflight
            </button>
            </div>
          </div>
          {lens === "instrumentation" && (
            <dl
              data-testid="session-instrumentation-panel"
              className="mt-4 grid gap-3 rounded-xl border border-border bg-surface p-3 text-xs sm:grid-cols-3 lg:grid-cols-6"
            >
              <div>
                <dt className="uppercase tracking-wide text-muted">Carrier / Beat</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {activePhase
                    ? `${activePhase.frequencies.carrier_hz} Hz / ${activePhase.frequencies.beat_hz} Hz`
                    : "Idle"}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-muted">Render format</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {quality.sample_rate} Hz · {quality.bit_depth}-bit
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-muted">Route readiness</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {sessionReadinessLabel(preflight, cockpitLoading)}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-muted">Loudness (LAeq)</dt>
                <dd className="mt-0.5 font-mono text-foreground">Unmeasured</dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-muted">Evidence graphs</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {formatLookupCount(evidenceGraphs.length, evidenceState, "graph", "graphs")}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-muted">Citations</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {formatLookupCount(citationCount, evidenceState, "citation", "citations")}
                </dd>
              </div>
            </dl>
          )}
          <p className="mt-3 text-sm">
            <Link
              href="/history"
              className="inline-flex min-h-11 items-center text-accent hover:underline"
            >
              Review session history, comparisons, notes and recovery
            </Link>
          </p>

          <PreflightPanel
            loading={cockpitLoading}
            preflight={preflight}
            error={cockpitError ?? compileNotice}
            candidates={candidates}
            selectedCandidateId={selectedCandidateId}
            capability={selectedCapability}
            qualification={selectedQualification}
            readiness={readiness}
            compiling={compiling}
            onSelectCandidate={(candidateId) => {
              selectCandidate(candidateId);
              resetCompiled();
            }}
            onCompile={() => compileIfCurrent(compileSession)}
          />

          {compiled && (
            <>
            <div
              data-testid="session-safety-dose"
              data-safety-state={safetyDose.state}
              data-safety-scale={safetyDose.opticalScale}
            >
              {safetyDose.status ? (
                <p className="mb-3 text-sm text-foreground" role="status">
                  {safetyDose.status}
                </p>
              ) : null}
            </div>
            <CompiledRoutePanel
              compiled={compiled}
              compiledSrc={compiledSrc}
              receipt={receipt}
              receiptError={receiptError}
              historyId={historyId}
              historyError={historyError}
              awardNotice={awardNotice}
              deliveryStatus={deliveryStatus}
              compileRequest={compileRequest}
              requestEvidence={requestEvidence}
              {...compiledAuthorities(compiled, selectedCandidate, selectedCapability, selectedQualification)}
              readiness={readiness}
              visualCalibrations={visualCalibrations}
              evidenceGraphs={evidenceGraphs}
              evidenceState={evidenceState}
              accountId={user.id}
              safetyOpticalScale={safetyDose.opticalScale}
              onVisualDelivered={recordVisualDelivered}
              onVisualStopped={recordVisualStopped}
            />
            </>
          )}
        </section>

        <section className="mt-14 border-t border-border pt-8" aria-labelledby="fallback-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="fallback-title" className="text-xl font-semibold">No-device mode</h2>
            <p className="mt-1 text-sm text-muted">
              Independent audio remains available without a compiled device route. It is
              not labelled as compiled or confirmed delivery.
            </p>
          </div>
          <SessionControls
            lengthMin={lengthMin}
            onLengthChange={setLengthMin}
            quality={quality}
            onQualityChange={setQuality}
            outputProfile={outputProfile}
          />
        </div>

        <ProtocolPicker
          protocols={protocols}
          loading={loadingProtocols}
          error={error}
          selectedId={selected?.id ?? null}
          onRetry={retryProtocols}
          onSelect={selectAndPlay}
        />

        {selected && (
          <PhasePlan
            protocol={selected}
            resolvedMinutes={resolvedMinutes}
            activeIndex={activeIdx}
          />
        )}

        {selected && (
          <NowPlaying
            protocol={selected}
            resolvedMinutes={resolvedMinutes}
            activePhase={activePhase}
            elapsed={elapsed}
            generating={generating}
            src={src}
            accountId={user.id}
            onCancel={cancelGeneration}
          />
        )}

        <AmbientControls
          key={`session-ambient:${user.id}`}
          accountId={user.id}
          running={false}
          status={ambientStatus}
          admission={null}
          onChange={() => undefined}
        />

        <TactileStemPanel
          sessionPlaying={protocolSlot.playing || compiledSlot.playing}
          rhythm={{ kind: "steady", rhythmHz: activePhase?.frequencies.beat_hz ?? null }}
          audioGraph={
            protocolSlot.playing
              ? readSharedAudioGraph("session-protocol")
              : compiledSlot.playing
                ? readSharedAudioGraph("session-compiled")
                : null
          }
        />

        <FunctionalCarrierPanel key={`session-functional:${user.id}`} accountId={user.id} />
        </section>
      </main>
    </div>
  );
}
