<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — In-app anatomical sensory body map documentation
-->

# In-App Sensory Body Map

The `/devices` screen renders an interactive anatomical sensory body map (`SensoryBodyMap`) backed by a pure contract and state-derivation layer (`src/lib/sensory-body-map-data.ts` and `src/lib/sensory-body-map.ts`).

## Connecting a source

On the Devices screen, select a catalogue entry and a discovered device.
Permission to use an unrecognised device applies only to that selection.
Switching devices clears the checkbox. For a synthetic source, enter a positive
heart rate in BPM or a positive frequency in Hz.

Switching accounts clears the displayed connections, readings, selections and
montage. The page closes its browser sensor connections. A pairing that finishes
after the switch is disconnected before it can open another account's socket.
Server devices remain associated with their owner.

## Design Principles

- **Honest integration status:** Every anatomical interface carries its confirmed catalogue truth rendered as explicit text rather than colour alone:
  - `adapter_implemented_unqualified` — `Adapter implemented · not yet hardware-qualified`
  - `browser_surface_unqualified` — `Browser surface (static claim · not hardware-qualified)` (shown exclusively for browser-local audio, visual, microphone, WebSerial, and WebHID surfaces once the server catalogue has loaded)
  - `simulated_unqualified` — `Simulated · not hardware-qualified`
  - `operator_access_required` — `Needs operator access`
  - `not_integrated` — `Not integrated`
  - `catalog_unconfirmed` — `Catalogue not loaded — status unknown` (while loading), `Catalogue unavailable — status unknown` (when the catalogue request fails), or `Status unknown — no catalogue entry` (when the catalogue returns empty or omits an integration value for a server-catalogued site). No interface claims an implemented adapter before the server catalogue confirms it.
- **Live runtime reflection:** Connected server devices (physical or synthetic), live browser sensor-bus streams (`BrowserSensorBusPanel`, including Polar H10 PMD, Polar Verity Sense PMD optical PPG/PPI, Muse BLE, OpenBCI, and WebSerial NDJSON), quality-gated or consent-refused streams, and active audio playback update marker states (`Live`, `Simulated stream`, `Refused / quality gated`, `Idle`) without inventing telemetry. When biometric consent refusal tears down browser sensor-bus sessions, the corresponding markers immediately leave `Live` and surface `Refused / quality gated`.
- **Closed-loop path overlay:** Users can step through the five documented measure → decide → act loops (`Server Macro`, `SWS PLAS`, `θ–γ PAC`, `0.1 Hz RSA`, `Breath Pacer`) using the controls above the figure. Selecting a loop shows all its sites from the front. A filter or posterior view that hides an endpoint hides the route. A refused endpoint stops its animation. The phase sequence illustrates routing and timing independently of device telemetry. It does not start stimulation or connect to a sensor.
- **Inspect nearby sites.** In the 2D map, marker sizes follow the space around each anatomical point.
  The points stay in place when you filter sites. A green pulse indicates a live signal and an amber pulse indicates a simulated signal.
  For a larger target, open **Accessible interface inventory** and choose a site by name.
- **Breath Pacer input.** Choose **Respiration Belt** or **Acoustic Breath Phase** under **Illustrative measurement input**.
  You can also select the chest or mouth marker with Enter or Space, or use **Inspect sensory site** in 3D.
  The diagram keeps both paths visible. Only the chosen input feeds the **Measure** step.
  The choice lasts while the map is open, including when you switch loops or views.
  A refusal on either input stops the entire demonstration. The choice never opens a microphone or changes a device connection.
  In **0.1 Hz RSA**, the two branches are outputs and remain active together during **Act**.
- **Reading the figure** – Circles identify inputs and diamonds identify outputs. Use **Upper body** to enlarge the head and chest, **Anatomy** to toggle organs, and **Measure**, **Decide** or **Act** to hold a phase. **Play** resumes automatic stepping. The RSA diagram branches to tactile and audio cues. Breath Pacer accepts a belt or acoustic input.
- **Accessibility & strict CSP:** Every marker is keyboard reachable (`Tab`, `Enter`, `Space`), backed by an `aria-live="polite"` inspector panel and a collapsible plain-text reference table. Motion respects both `prefers-reduced-motion: reduce` and an explicit `Pause motion` toggle, removing pulse animations completely when reduced motion is active. No inline `style=` attributes or external network requests are used.
- **Non-medical boundary:** Fluctara is not a medical device and no biosignal adapter is hardware-qualified yet.

When a sensor pauses for more than two seconds during a running session, or sends several unusable readings in a row, the server refuses it until the session is started again. The panel says so beside the sensor. The message goes away with the first answer that takes the sensor again or lets it wait.

If the server refuses biometric processing or another tab announces withdrawal of biometric consent, the browser stops forwarding measurements, discards queued sends, clears projections and disconnects paired sensors. A system device picker may stay open. If pairing finishes later, the panel releases the device without starting a new stream. After granting consent again, pair the device again to resume.

## Local BrainFlow connections

When connecting a discovered device through BrainFlow, use **ExG montage** to assign a modality to a shared data row. Enter the preset and physical row number from the board descriptor, then choose EEG, EMG, ECG or EOG. Each preset and row pair can appear once. Leave the montage empty to use the board defaults.

Assignments apply to the current connection. Connecting requires the device and optional biometric processing grants for the signed-in account. The server validates the assignments against its installed BrainFlow descriptor before opening the board.

## Front and back views

In the 2D map, choose **Anterior** to see the front or **Posterior** to
see the back. Each view has its own surface drawing. The markers follow
the positions defined for that view. The shading carries no sensor data.

## Interactive volume

Choose **3D volume** on Devices to load the local WebGL 2 viewer. Drag or use
the arrow keys to rotate, press Home to reset and adjust Section to cut back
the front of the model. Switch between the surface, heart and lungs, nerves
or all layers. Select a marker or use **Inspect sensory site** to open the same
device details as the 2D map. Markers are projected through the model so they
remain available across slices. Head framing is disabled for pathways that
extend below the neck. Choose **No loop overlay** to inspect the chest in detail.

The 192 × 384 × 72 field is a procedural illustration. Breathing and
neural highlights are illustrative. The pulse defaults to 60 bpm. Fresh R–R
intervals from an active Polar H10, generic BLE heart-rate source or synthetic
heart-rate stream can set the pulse tempo. Timing is extrapolated from the frame
timestamp, without beat synchronisation. The label distinguishes simulation
from device input. After five seconds without a fresh frame, the illustration
resumes its default tempo. The existing device state and filters control the visible sites
and pathway gates. Reduced motion stops automatic animation. If WebGL 2 is
unavailable or the context is lost, the 2D atlas retains the selection.

## Thorax atlas

Choose **3D volume**, then **Thorax atlas**. The atlas loads on demand from
the same origin. Choose a preset or expand **Anatomical layers** for individual
structures, opacity and zoom. The last visible layer stays enabled. **Reset
view** restores orientation, section and zoom. Toggle **Thorax atlas** again
to return to the illustrative body.

Only approximate chest sites are projected onto this adult male reference.
The labelled endpoints above it represent devices outside this view.
Selecting a site outside the current diagram restores the full body.
Route admission and device selection come from the device manager. The atlas
does not infer a biological pathway from a device connection.

BodyParts3D, © The Database Center for Life Science licensed under
[CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
The [PART-OF 4.0 source](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html)
was selected, regrouped, simplified, reoriented, quantized and coloured for
FLUCTARA. The nine layers include the bronchial tree. They omit lung surfaces
and the spinal cord. This is an educational reference, not patient anatomy.

The FLUCTARA website repository owns the reproducible asset builder.
Download the two source files named in `scripts/build_sensory_thorax.py`
from the linked archive into a local directory. Run
`uv run --script scripts/build_sensory_thorax.py SOURCE_DIR docs/site/js/sensory-thorax-data.js`
there. Keep the generated modules in the website repository.

## Whole-body reference

Choose **3D volume** and then **Body atlas**. The default whole-body view
loads four packs on demand (about 3.27 MB in total for a first download).
The thorax, head and body contribute 19 layers. The nerves pack adds 20,
bringing the total to 39 layers in one coordinate system.

Choose a region, use **Inspect sensory site** to centre a device, or open
**Anatomical layers** to select individual structures. Switching regions
restores the section depth and zoom.
A custom or incompatible layer selection returns to all structures on refocus.
An interrupted download leaves the previous view available.

The 20 interface landmarks approximate positions on the reference skin. Top
labels identify loop endpoints outside the camera view. The lines show how
FLUCTARA routes signals. They do not trace nerves or blood flow. Neural detail
covers selected brain regions, optic pathways, cranial branches, ciliary
ganglia and short ciliary nerves. The peripheral and autonomic systems are
incomplete. The thorax, head and body packs carry the BodyParts3D credit
and CC BY 4.0 licence above. The [peripheral nerves](#peripheral-nerves)
section lists the sources and CC BY-SA 4.0 licence for the nerves pack.

To rebuild the head and body alongside the thorax, add
`isa_BP3D_4.0_obj_99.zip` and `isa_element_parts.txt` from the same archive
to the directory with the PART-OF files.
Run the command above with `--whole-body`. The builder verifies all four source
digests. Keep the source archives outside the client bundle.

### Peripheral nerves

On **Devices**, choose **3D volume** and **Body atlas**. The four peripheral
presets show the source beside **Body outline**. Use this button to hide or
show the reference surface behind the nerves. The layer count stays the same.
The outline disappears during **Inspect depth** and returns to your previous
setting when you close the probe. To include skin in the probe readings,
enable it in **Anatomical layers**. Each layer has a colour
swatch and a source description for screen readers.

Choose **BodyParts3D → Body structures → Peripheral nerves · left**.
Eight layers show 40 selected [BodyParts3D 4.3](https://lifesciencedb.jp/bp3d/?lng=en)
objects, including the brachial plexus, median, ulnar and radial nerves and
selected digital branches. Open **Anatomical layers** to add bones or skin.
Use **Inspect depth** to isolate a structure under the crosshair. These meshes
share the BodyParts3D coordinate frame. **Right arm · Z-Anatomy** and **Leg nerves · Z-Anatomy** use selected
named objects from [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy).
The source uses symmetric pairs. The build tessellates the curves and fits
them to this reference. It omits the deep fibular branch because the two
reference surfaces do not align there. Both groups are optional. Choose
**All peripheral nerves** to see all 20 layers together. The six right arm
layers and six leg layers cannot show individual asymmetry. The
`nerves` pack is an adaptation under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Credits go to Kousaku Okubo, Gauthier Kervyn, Marcin Zielinski, Lluis Vinent
and The Database Center for Life Science. See `scripts/build_sensory_nerves.py`
for the input digest and transformations. Older packs remain for earlier clients.

The HRA specimens have independent geometry. The build script
`scripts/build_sensory_peripheral.py` in FLUCTARA lists the source object
IDs and checks the export before simplification.

### Comparing the two reference bodies

Open the **Human Holonomic Atlas** overview to compare the references at
the same scale. Point to an organ or use Tab to focus its name. A matching
outline lights up on each body that includes the structure. Press Enter to
open its card. The icon beside each name comes from the outline on the
reference that the card opens. The links under the bodies lead to the source
records. Shading comes from the skin sections at 10 mm intervals. Tissue
measurements appear separately on the cards.

The saved overview uses the same sections, outlines and key. It works
offline. External source records need a connection. If the browser cannot
decode the shading, the vector drawing and card links remain available.

## Surface landmarks and sections

Whole-body references project each illustrative site onto the closest triangle
of that specimen’s skin. The thorax subset has no skin and keeps its chest
landmarks. These are approximate sites, independent of device calibration.

For individual placement, select a sensory site on a whole-body model, enable
skin and restore full cut depth. Open **Inspect depth**, then move the
crosshair by touch or arrow keys. **Place on skin** applies the preview to
the nearest visible skin intersection. The displayed offset is straight-line
distance from the original marker in reference millimetres. A 50 mm limit
guards against accidental jumps. **Reset site** restores that marker.

For built-in references, the viewer keeps your adjustments separately for
each model until you leave 3D. For a personal scan, save before closing or
replacing it. Either action clears unsaved positions on that scan.

**Save calibration** downloads a JSON file with the reference identifier
and only the sites you adjusted. Keep this file private. The mesh stays on
your device.

| Whole-body reference | Layers | Sensor sites | Calibration identifier |
| --- | ---: | ---: | --- |
| BodyParts3D | 39 | 20 | `bp3d-v1` |
| HRA female | 16 | 20 | `female-v1` |
| HRA male | 15 | 20 | `male-v1` |

Choose the matching reference before using **Load calibration**. For a
personal scan, reopen the byte-identical OBJ. The viewer checks every site
before replacing the adjustments for that reference. If a check fails,
the viewer keeps all previous placements.

A profile can restore fewer than 20 sites. For example, a full profile
saved before surface EMG contains 19 sites. Loading it restores those sites
and leaves `surface-emg` at its default position. Use **Place on skin** to
adjust it and **Save calibration** to keep the new position.

Calibration changes the visual markers and feedback paths only. It does
not register an individual scan, measure nerve positions or change device
settings.

**Turn 180°** shows the opposite side without resetting the selected site,
section or zoom. Once rotation stops, a dashed ring indicates that another
part of the visible skin lies between the camera and the sensor. The selected
site also has a text indication. Hiding the skin disables this indication.

**Section** moves along the model’s front-to-back axis even after rotation.
The readout gives the Z coordinate in centimetres relative to the atlas origin.
A cut removes surface markers and their hit targets together. Active route
endpoints outside the section move into the top strip. Selection and device
access stay unchanged. Press **End** on the slider to restore the full view.
The illustrative volume uses its own unitless levels.

## Choosing a reference and inspecting depth

In **3D volume**, use **Reference anatomy** to load a whole-body model directly.
**Body atlas** defaults to the male BodyParts3D model. **Thorax atlas** always
uses its smaller BodyParts3D subset. The Human Reference Atlas (HRA)
models include lungs, a spinal cord, eyes, kidneys, bladder and pelvic bones.
The female reference includes uterus, cervix, ovaries and uterine tubes. The
male reference includes prostate, seminal vesicle and ducts. The list of
available structures describes the selected source specimen.

Reference choice stays within the current viewer. It conveys no user gender,
sex, diagnosis or device eligibility. Each reference has its own approximate
surface landmarks for all 20 sensor sites. Device admission, refusal and loop
state remain with the host. Future anatomy-specific interfaces need an
explicit placement per supported reference and independent device checks.

**Inspect depth** lists enabled layers intersecting the viewing ray in
order of their nearest intersection after the section cut. The list includes
surfaces behind opaque structures. Tap to place the crosshair, drag it to
scan, or use the arrow keys on the canvas (Shift for larger steps). Drag
away from the crosshair to rotate the specimen.

Choose a hit in **Isolate probed layer** to draw only that structure at full
opacity. The list still covers all enabled layers so you can step between
overlapping structures. The viewer keeps isolation across a reference change
only when the same layer is still under the probe. Moving off the layer,
choosing **All enabled layers** or leaving inspection with Escape restores
the ordinary view. These actions preserve the anatomical layer checkboxes
and device selection. The probe reports intersections, not tissue thickness
or distances in an individual.

The viewer indexes consecutive blocks of 24 triangles on the first probe of
each enabled mesh. It rejects blocks outside the viewing ray using projected
bounding boxes. Rotation and section changes reuse the object-space index.
Candidate triangles still undergo the individual intersection and cut tests.

The app requests public data without credentials from
`/api/v1/catalogue/anatomy/{pack}` only on first use. Each response contains
a JSON line with attribution and layers followed by gzip geometry. The app
checks the SHA-256 of the entire response before decoding. Verified packs
can reopen offline on the same origin while Cache Storage retains them.
The service worker precaches no anatomy. An uncached reference requires
a connection and an API serving the matching version. The viewer
reuses decoded geometry until unmount and retains at most two uploaded HRA
models for comparison. Closing the atlas, switching to BodyParts3D or leaving
the 3D viewer releases those GPU buffers. A failed switch keeps the current
model, its label and the device selection.

### Comparing the two HRA references

Use **Compare male** or **Compare female** to alternate between the HRA
references. The dropdown has the same effect. Rotation, section, zoom, region,
opacity and probe position carry over. Selected device sites follow each
model's own landmarks. The depth probe recomputes intersections at the same
screen coordinates. These are different specimens, so the same pixel can
intersect different structures.

Named presets use the target reference's layers. For example, the pelvic
preset shows the reproductive structures available in each reference. A
custom selection transfers only shared layers. If none match, the viewer
shows all layers and explains why. Device routing and output gates remain
independent of the reference.

### Sources and reproducibility

Kristen Browne and Heidi Schlehlein, HuBMAP, 2026. 3D Reference Organ Sets
for [Female v1.10](https://doi.org/10.48539/HBM637.DWBM.744) and
[Male v1.10](https://doi.org/10.48539/HBM833.WZWN.425). Both use the
National Library of Medicine Visible Human data and are distributed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). FLUCTARA selects,
simplifies, reorients, quantizes and colours the geometry.

In the website repository, run `uv run --script scripts/build_sensory_hra.py --help`
for the two pinned source URLs. Save them as `female.glb` and `male.glb` in
SOURCE_DIR. Run `uv run --script scripts/build_sensory_hra.py SOURCE_DIR docs/site/js`.
After a rebuild, save each API response verbatim in
`tests/fixtures/sensory/{pack}.bin` for browser tests and update the corresponding
base64 SHA-256 digest in `src/components/devices/sensory-assets.js`. Keep
the first line of every response with its credits and licence. The viewer
uses `thorax`, `head`, `body`, `nerves`, `female` and `male`. The two older
fixtures `peripheral` and `limbs` remain for compatibility. All eight
fixtures stay outside the app export.

## Local surface scans

In 3D, set **Orientation for next scan** to the up and front axes used by
the OBJ exporter, then choose **Open body scan**. The default is Y up,
positive Z forward and positive X toward anatomical left. Changing this
setting applies to the next import. Reopen the same file with the same
orientation to restore a calibration.

Use a full-body triangulated surface with arms down. The importer infers
metres, centimetres or millimetres from a supported height of 90–250 cm.
Check the displayed height and facing direction before placing sensors.
A missing vertical band triggers an incomplete surface warning. Passing
this check cannot rule out holes or an inverted model. Unused points and
zero-area faces do not affect the dimensions. Positive one-based and
negative relative OBJ indices are supported. Limits are
24 MiB, 250,000 vertices and 500,000 triangles. Materials and textures are
ignored. The browser keeps the original scale, centres the bounding box and
estimates starting landmarks from its dimensions. Check the sites manually
using **Inspect depth**. Replacing or closing the scan clears unsaved scan
adjustments. The scan stays local. A standalone skin scan contains no internal anatomy.

## Registering organ surfaces

Use the FLUCTARA repository’s offline tool with segmented meshes of the same
person. All inputs must use millimetres, triangular positive indices and
anatomical left, superior and anterior as X, Y and Z. With a shared physical
frame, a regional export can be created locally using

```sh
uv run --script scripts/register_sensory_scan.py skin.obj region.obj --aligned --regional --organ Heart=heart.obj --organ Liver=liver.obj
```

For different rigid frames, replace `--aligned` with `--pairs points.json`
and `--tolerance-mm` followed by the maximum permitted landmark error.
The JSON fields `fit` and `check` each contain arrays of coordinate pairs
`[[organX, organY, organZ], [skinX, skinY, skinZ]]`. Use at least four
noncoplanar fit landmarks and one separate check landmark. Use one common
source frame for all organs. Review registration independently. The tool
cannot infer organs, correct for breathing or pose changes, or certify
clinical accuracy. Avoid identifying file names and keep exports private.

Open the exported OBJ using Y up and +Z front. **Anatomical layers** controls
visibility and surface opacity. **Inspect depth** lists the intersections.
Regional scans omit device overlays and placement. Omit `--regional` only
for a complete surface with arms down.
