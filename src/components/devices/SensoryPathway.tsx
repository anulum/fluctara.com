// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Anatomical relief and guided device pathway diagram
import { useId } from "react";
import type { BodyView, FeedbackLoopSpec } from "@/lib/sensory-body-map-data";
import type { DerivedSensorySite } from "@/lib/sensory-body-map";
import styles from "./SensoryBodyMap.module.css";

/** Show a schematic of the organs beneath the sensor anchors, independent of telemetry. */
export function SensoryRelief({
  outline,
  view,
  internal,
}: {
  outline: string;
  view: BodyView;
  internal: boolean;
}) {
  const clip = useId();
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        <clipPath id={clip}>
          <path d={outline} />
        </clipPath>
      </defs>
      <path d={outline} fill="#0e2e42" stroke="#70afbf" strokeWidth="1.2" />
      <g clipPath={`url(#${clip})`}>
        <image
          href="/sensory-relief.svg"
          x="-14"
          y="-6"
          width="308"
          height="528"
          preserveAspectRatio="none"
          opacity=".86"
        />
        {internal && (
          <g>
            <path
              fill="#988ee1"
              stroke="#ded2ff"
              opacity=".8"
              d="M140 35C111 30 113 65 125 66Q134 66 140 56Q148 70 158 62C172 43 154 30 140 35Z"
            />
            <path
              fill="none"
              stroke="#fdcf8b"
              strokeWidth="1.5"
              d="M134 56Q147 110 130 146L121 177M146 56Q133 110 151 146L160 177"
            />
            <path
              fill="none"
              stroke="#fb8796"
              strokeWidth="1.2"
              opacity=".87"
              d="M151 166Q138 140 140 115V249L117 303L110 474M140 249L163 303L170 474M140 134L88 150L51 295M140 134L192 150L229 295"
            />
            <path
              fill="none"
              stroke="#ecd8ff"
              strokeWidth=".9"
              d="M140 35V55M136 42Q124 39 126 49T121 53M132 47Q138 49 130 56T133 63M144 43Q155 39 154 48T160 54M147 47Q142 53 150 57T146 63"
            />
            {view === "anterior" ? (
              <>
                <g className={styles.breath}>
                  <path
                    fill="#2dafbb"
                    fillOpacity=".54"
                    stroke="#8af8ed"
                    d="M135 134C118 118 104 154 105 187Q121 175 135 179ZM145 134C162 118 176 154 175 187Q161 175 145 179Z"
                  />
                  <path
                    fill="none"
                    stroke="#95fff1"
                    d="M140 106V143L121 167M140 143L159 167M104 193Q140 174 176 193"
                  />
                </g>
                <path
                  className={styles.heart}
                  fill="#ec526f"
                  stroke="#ffab9d"
                  d="M147 158C135 148 129 162 141 173L151 181Q164 159 153 154L150 148H146Z"
                />
              </>
            ) : (
              <path d="M140 84V281" stroke="#b7e2ef" strokeWidth="6" strokeDasharray="4 1" />
            )}
          </g>
        )}
      </g>
    </g>
  );
}

interface RouteProps {
  loop: FeedbackLoopSpec;
  sites: readonly DerivedSensorySite[];
  view: BodyView;
  phase: number;
  playing: boolean;
  gated: boolean;
}

/** Connect the actual marker centres to the controller without inventing hidden endpoints. */
export function SensoryPathway({ loop, sites, view, phase, playing, gated }: RouteProps) {
  const nodeY = loop.id === "rsa-01hz" ? 228 : 122;
  return (
    <g aria-hidden="true" pointerEvents="none" className={styles.route}>
      {[loop.sourceSiteId, loop.targetSiteId, loop.companionSiteId].map((siteId) => {
        const site = sites.find((s) => s.spec.id === siteId);
        const point = site?.spec.coords[view];
        if (!site || !point) return null;
        const input = site.spec.direction === "measures";
        const active = phase === (input ? 0 : 2) && !gated;
        const colour = input ? "#69edff" : "#ffbd72";
        const path = input
          ? `M${point.x} ${point.y} C56 ${point.y} 32 ${point.y} 32 ${nodeY - 11}`
          : `M32 ${nodeY + 11} C32 ${nodeY + 60} 64 ${point.y} ${point.x} ${point.y}`;
        return (
          <g key={siteId} data-direction={site.spec.direction}>
            <path d={path} stroke="#05141e" strokeWidth="5" />
            <path
              d={path}
              stroke={gated ? "#ff8892" : colour}
              strokeWidth={active ? 2.5 : 1.5}
              strokeDasharray={active ? undefined : "4 3"}
              data-testid={siteId === loop.sourceSiteId ? "active-loop-path" : undefined}
              className={playing && input ? "animate-pulse" : "fill-none"}
            />
            {active && playing && (
              <circle r="3.5" stroke="#061622" fill={colour}>
                <animateMotion path={path} dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
          </g>
        );
      })}
      <rect
        x="5"
        y={nodeY - 11}
        width="54"
        height="22"
        rx="5"
        stroke={gated ? "#ff8892" : "#c3ee8c"}
        strokeWidth={phase === 1 ? 2 : 1}
        fill="#102127"
      />
      <text
        x="32"
        y={nodeY + 3.5}
        textAnchor="middle"
        fontSize="10"
        fill={gated ? "#ff8892" : "#c3ee8c"}
      >
        {gated ? "Gated" : loop.controller}
      </text>
    </g>
  );
}
