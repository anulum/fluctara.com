<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — FAIR4RS principles mapping of the web application
-->

# FAIR4RS principles mapping

This maps each FAIR Principles for Research Software (FAIR4RS, version 1.0, Research Data
Alliance, 2022) to what the web application's repository does today. A gap or a partial row is
not counted as met. The backend keeps
[its own mapping](https://github.com/anulum/fluctara/blob/main/docs/trust/fair4rs.md), and the
[security baseline record](https://github.com/anulum/fluctara/blob/main/docs/trust/osps-baseline.md)
there covers both repositories.

| Principle | Status | Evidence or gap |
| --- | --- | --- |
| F1. Globally unique and persistent identifier | Met | Zenodo archives every release since 0.3.2 under the DOI [10.5281/zenodo.24985464](https://doi.org/10.5281/zenodo.24985464), which always leads to the newest version. |
| F1.1. Components have distinct identifiers | Met | The application and the consumed WebAssembly engines have their own names; `config/wasm-provenance.json` records the source revision and digest of each engine file. |
| F1.2. Versions have distinct identifiers | Met | Semantic versions in `package.json`, `CITATION.cff` and `codemeta.json`, which a test compares, release tags `v*`, and a DOI of its own for each archived version. |
| F2. Rich metadata | Met | `codemeta.json` (CodeMeta 2.0), `CITATION.cff` (CFF 1.2.0) and `.zenodo.json`. |
| F3. Metadata include the software's identifier | Met | `CITATION.cff` and `codemeta.json` name the DOI, and a test compares them. |
| F4. Metadata are FAIR, searchable and indexable | Met | The files are machine-readable and public, and the Zenodo record of each version can be searched. |
| A1. Retrievable by identifier over a standard protocol | Met | The source is available over HTTPS and Git. |
| A1.1. Open, free, universally implementable protocol | Met | HTTPS and the Git protocol. |
| A1.2. Authentication and authorisation where needed | Met | The public repository needs none. |
| A2. Metadata accessible when the software is not | Met | The Zenodo record keeps the metadata of every archived version, independent of this repository. |
| I1. Reads, writes and exchanges data by community standards | Met | WAV, PNG and MIDI files, iCalendar schedules, Lab Streaming Layer pupil samples, and the backend's OpenAPI contract, whose use `config/api-consumption.json` records. |
| I2. Qualified references to other objects | Met | `NOTICE.md` names the source of all adapted data; `REUSE.toml` records the copyright and licence of every file. |
| R1. Plurality of accurate and relevant attributes | Met | `README.md`, the workspace guides in `docs/` and `ARCHITECTURE.md`. |
| R1.1. Clear and accessible licence | Met | `AGPL-3.0-or-later` with a commercial licence option; `reuse lint` checks every file in CI. |
| R1.2. Detailed provenance | Met | Commit history, `CHANGELOG.md` and the engine provenance record, which CI compares with the files. |
| R2. Qualified references to other software | Met | `pnpm-lock.yaml`, the hash-locked Python tool sets and the CycloneDX SBOM of the shipped packages. |
| R3. Meets domain-relevant community standards | Met | Conventional Commits, REUSE, SPDX, CodeMeta, CFF and CycloneDX, each checked by a CI job or a test. |

The mapping is reviewed when a release is cut and whenever a row's evidence changes.
