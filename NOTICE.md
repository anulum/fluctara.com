<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — Third-Party Notices
-->

# Third-Party Notices

## Software

`package.json` names the direct dependencies, `pnpm-lock.yaml` the exact versions and
`config/runtime-sbom.cdx.json` the packages of the shipped application. No third-party source
code is vendored in this repository.

## Adapted data

The repository contains the following material by others, each under its own licence.
`REUSE.toml` records the licence of every file, `LICENSES/` holds the licence texts, and
Fluctara's changes are its own work.

| Material | Source and holder | Licence | Files |
|---|---|---|---|
| Female and male reference organs, simplified and reoriented | [HuBMAP 3D Reference Organ Set for Female](https://doi.org/10.48539/HBM637.DWBM.744) and [for Male](https://doi.org/10.48539/HBM833.WZWN.425), v1.10, © 2026 Kristen Browne and Heidi Schlehlein, HuBMAP | CC-BY-4.0 | `public/human-holonomic-atlas/body.html`, `public/human-holonomic-atlas/body-sections.js`, `public/human-holonomic-atlas/index.html`, `tests/fixtures/sensory/female.bin`, `tests/fixtures/sensory/male.bin` |
| Organs, vessels and limbs, selected and simplified | [BodyParts3D](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html), © The Database Center for Life Science | CC-BY-4.0 | `tests/fixtures/sensory/body.bin`, `tests/fixtures/sensory/head.bin`, `tests/fixtures/sensory/limbs.bin`, `tests/fixtures/sensory/peripheral.bin`, `tests/fixtures/sensory/thorax.bin` |
| Peripheral nerve curves, selected and fitted to the skin | [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy), Kousaku Okubo, Gauthier Kervyn, Marcin Zielinski and Lluis Vinent, derived from BodyParts3D | CC-BY-SA-4.0 | `tests/fixtures/sensory/nerves.bin` |
| Forearm sections, cropped, quantised and coloured | [Alvar v17.0.0](https://doi.org/10.5281/zenodo.14901199), © 2025 Otto Kangasmaa, based on Alvar © 2018 Ilkka Laakso and Tuukka Lehtinen | CC-BY-SA-4.0 | `public/human-holonomic-atlas/index.html` |
| Tissue conductivity values | [O. Kangasmaa, I. Laakso and G. Schmid, Bioelectromagnetics (2025)](https://doi.org/10.1002/bem.22541) and [C. Aydinalp, S. Joof and T. Yilmaz, Diagnostics 11, 338 (2021)](https://doi.org/10.3390/diagnostics11020338) | CC-BY-4.0 | `public/human-holonomic-atlas/index.html` |
| Values for changing body conditions | [Morin et al. (2020)](https://doi.org/10.1038/s41598-020-73684-y) and [S. Ley et al. (2019)](https://doi.org/10.3390/s19071707) | CC-BY-4.0 | `public/human-holonomic-atlas/conditions.html`, `public/human-holonomic-atlas/conditions.html.txt` |
| Registration of the reference bodies | BodyParts3D and HuBMAP, as above | CC-BY-4.0 | `tests/fixtures/sensory/calibration-v1.json` |
