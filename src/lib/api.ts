// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client index: the shared api object and the client's public types

/**
 * The backend client as the app imports it. Each backend domain lives in its own module under
 * `./api-client/`, with its types and methods built on the transport in
 * `./api-client/transport`. This module composes the domain method groups into the one `api`
 * object and re-exports every module's types, the transport helpers, the request timeout and
 * the SCPN contracts, so callers keep importing from `@/lib/api`.
 *
 * @module
 */
import { analyticsApi } from "./api-client/analytics";
import { authApi } from "./api-client/auth";
import { biometricsApi } from "./api-client/biometrics";
import { breathApi } from "./api-client/breath";
import { capabilitiesApi } from "./api-client/capabilities";
import { contextProfileApi } from "./api-client/context-profile";
import { cosmicApi } from "./api-client/cosmic";
import { deliveryApi } from "./api-client/delivery";
import { devicesApi } from "./api-client/devices";
import { evidenceGraphsApi } from "./api-client/evidence-graphs";
import { evsApi } from "./api-client/evs";
import { gamificationApi } from "./api-client/gamification";
import { genusApi } from "./api-client/genus";
import { healthDataApi } from "./api-client/health-data";
import { i18nApi } from "./api-client/i18n";
import { mailApi } from "./api-client/mail";
import { membershipApi } from "./api-client/membership";
import { onboardingApi } from "./api-client/onboarding";
import { personalizationApi } from "./api-client/personalization";
import { presetsApi } from "./api-client/presets";
import { privacyApi } from "./api-client/privacy";
import { protocolgenApi } from "./api-client/protocolgen";
import { protocolsApi } from "./api-client/protocols";
import { qualificationApi } from "./api-client/qualification";
import { scheduleApi } from "./api-client/schedule";
import { scpnApi } from "./api-client/scpn";
import { sessionHistoryApi } from "./api-client/session-history";
import { sessionsApi } from "./api-client/sessions";
import { spaceWeatherApi } from "./api-client/space-weather";
import { streamApi } from "./api-client/stream";
import { therapyApi } from "./api-client/therapy";
import { visualApi } from "./api-client/visual";

export {
  authenticatedFetch, authenticatedJson, csrfToken, planRefused, readCookie, RefusedRequestError, StaleSessionError,
  streamSrc,
} from "./api-client/transport";
export { isMfaRequired } from "./api-client/auth";
export { API_REQUEST_TIMEOUT_MS } from "./api-request-deadline";
export {
  isScpnAudio,
  isScpnSec,
  type ScpnAudio,
  type ScpnCompiledObjective,
  type ScpnCompiledResponse,
  type ScpnCompileParams,
  type ScpnInfo,
  type ScpnLayer,
  type ScpnSec,
  type ScpnState,
  type ScpnTopologySummary,
} from "./scpn-contracts";
export type * from "./api-client/analytics";
export type * from "./api-client/auth";
export type * from "./api-client/biometrics";
export type * from "./api-client/breath";
export type * from "./api-client/capabilities";
export type * from "./api-client/context-profile";
export type * from "./api-client/cosmic";
export type * from "./api-client/delivery";
export type * from "./api-client/devices";
export type * from "./api-client/evidence-graphs";
export type * from "./api-client/evs";
export type * from "./api-client/gamification";
export type * from "./api-client/genus";
export type * from "./api-client/health-data";
export type * from "./api-client/i18n";
export type * from "./api-client/mail";
export type * from "./api-client/membership";
export type * from "./api-client/onboarding";
export type * from "./api-client/personalization";
export type * from "./api-client/presets";
export type * from "./api-client/privacy";
export type * from "./api-client/protocolgen";
export type * from "./api-client/protocols";
export type * from "./api-client/qualification";
export type * from "./api-client/schedule";
export type * from "./api-client/scpn";
export type * from "./api-client/session-history";
export type * from "./api-client/sessions";
export type * from "./api-client/space-weather";
export type * from "./api-client/stream";
export type * from "./api-client/therapy";
export type * from "./api-client/visual";

/** Every backend client method, composed from the domain modules; no two modules share a name. */
export const api = {
  ...analyticsApi,
  ...authApi,
  ...biometricsApi,
  ...breathApi,
  ...capabilitiesApi,
  ...contextProfileApi,
  ...cosmicApi,
  ...deliveryApi,
  ...devicesApi,
  ...evidenceGraphsApi,
  ...evsApi,
  ...gamificationApi,
  ...genusApi,
  ...healthDataApi,
  ...i18nApi,
  ...mailApi,
  ...membershipApi,
  ...onboardingApi,
  ...personalizationApi,
  ...presetsApi,
  ...privacyApi,
  ...protocolgenApi,
  ...protocolsApi,
  ...qualificationApi,
  ...scheduleApi,
  ...scpnApi,
  ...sessionHistoryApi,
  ...sessionsApi,
  ...spaceWeatherApi,
  ...streamApi,
  ...therapyApi,
  ...visualApi,
};
