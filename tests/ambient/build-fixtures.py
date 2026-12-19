# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Native ambient wire and vagal rhythm fixture generator
"""Run with the FLUCTARA backend project venv to regenerate browser fixtures."""

import base64
import hashlib
import json
import struct
import sys
from pathlib import Path

import numpy as np
from fluctara.audio.ambient_chunks import render_ambient_chunk
from fluctara.audio.rhythm_delivery import deliver
from fluctara.contracts.ambient_playback import AmbientChunkRequest
from fluctara.protocols.protocol_generator_audio import vagal_rhythm
from fluctara.studio.export_streams import NoiseColour, NoiseConfiguration, NoiseStream

#: What the vagal golden samples are: the server renderer's raw delivery, before fades and normalisation.
VAGAL_SOURCE = (
    "FLUCTARA backend fluctara.audio.rhythm_delivery.deliver("
    "fluctara.protocols.protocol_generator_audio.vagal_rhythm), gate applied, before fades and normalisation"
)


def write_stream_packets(path: Path) -> None:
    """Write six real two-second intervals as length-prefixed native packets."""
    with path.open("wb") as output:
        for index in range(6):
            packet = render_ambient_chunk(
                AmbientChunkRequest(
                    schema_version="fluctara.ambient-chunk-request.v1",
                    source_id="procedural-gentle-rain",
                    source_version="1.0.0",
                    sample_rate_hz=44100,
                    start_frame=index * 88200,
                    frame_count=88200,
                    request_id=f"stream-{index}",
                    playback_epoch=2,
                    selection_revision=3,
                )
            )
            output.write(struct.pack("<I", len(packet)))
            output.write(packet)


def main() -> None:
    """Write short real native packets, including exact source-window endings."""
    records = []
    for rate in (44100, 48000):
        for kind in ("rain", "forest", "stream", "ocean", "wind", "fire", "night"):
            request = AmbientChunkRequest(
                schema_version="fluctara.ambient-chunk-request.v1",
                source_id=f"procedural-gentle-{kind}",
                source_version="1.0.0",
                sample_rate_hz=rate,
                start_frame=1800 * rate - 2048,
                frame_count=2048,
                request_id=f"fixture-{kind}-{rate}",
                playback_epoch=2,
                selection_revision=3,
            )
            packet = render_ambient_chunk(request)
            length = struct.unpack_from("<I", packet)[0]
            header = json.loads(packet[4 : 4 + length])
            source_keys = (
                "source_id",
                "source_version",
                "kind",
                "seed",
                "generator_version",
                "approved_use_window_seconds",
                "source_manifest_sha256",
            )
            records.append(
                {
                    "request": request.model_dump(),
                    "source": {key: header[key] for key in source_keys},
                    "packet": base64.b64encode(packet).decode("ascii"),
                }
            )
    Path(sys.argv[1]).write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")


def write_vagal_golden(path: Path) -> None:
    """Write 16 raw samples per vagal mode, delivery, carrier, rate and start frame.

    Each case starts at two seconds, at thirty seconds and at frame 9,999,872 of each rate, so
    the browser worklet is compared with the server early, mid-session and far into a session.
    """
    cases = []
    modes = ("ssp_inspired", "low_frequency", "anti_stress", "anti_inflammatory")
    combinations = [(mode, 432) for mode in modes] + [
        ("anti_stress", 100),
        ("anti_stress", 600),
    ]
    for rate in (44100, 48000):
        for start in (2 * rate, 30 * rate, 9_999_872):
            for mode, carrier in combinations:
                for delivery in ("amplitude_modulation", "binaural"):
                    t = (start + np.arange(16, dtype=np.float64)) / rate
                    phase, gate = vagal_rhythm(mode, t)
                    samples = deliver(
                        t,
                        carrier_hz=float(carrier),
                        rhythm_phase=phase,
                        delivery=delivery,
                    )
                    if gate is not None:
                        samples = samples * gate
                    cases.append(
                        {
                            "sampleRate": rate,
                            "startFrame": start,
                            "mode": mode,
                            "delivery": delivery,
                            "carrierHz": carrier,
                            "left": samples[0].tolist(),
                            "right": samples[-1].tolist(),
                        }
                    )
    golden = {
        "source": VAGAL_SOURCE,
        "generator": "tests/ambient/build-fixtures.py --vagal-golden",
        "cases": cases,
    }
    path.write_text(json.dumps(golden, separators=(",", ":")), encoding="utf-8")


def write_noise_digests(path: Path) -> None:
    """Write the SHA-256 of the first 128 float32 frames of each noise colour (seed 42, amplitude 0.25).

    The backend's Python stream renders them at both 48 kHz (matching the browser worklet test
    harness) and 44.1 kHz (the Kellet reference rate); its own parity tests hold the compiled
    stream to the same samples, and the browser noise worklet must produce identical bytes.
    """
    colors: tuple[NoiseColour, ...] = ("white", "pink", "brown", "blue", "violet")
    digests_48k = {}
    digests_44k1 = {}
    for color in colors:
        stream_48k = NoiseStream(
            NoiseConfiguration(seed=42, color=color, amplitude=0.25, sample_rate=48000),
            backend="python",
        )
        digests_48k[color] = hashlib.sha256(
            stream_48k.generate(128).astype("<f4").tobytes()
        ).hexdigest()
        stream_44k1 = NoiseStream(
            NoiseConfiguration(seed=42, color=color, amplitude=0.25, sample_rate=44100),
            backend="python",
        )
        digests_44k1[color] = hashlib.sha256(
            stream_44k1.generate(128).astype("<f4").tobytes()
        ).hexdigest()
    record = {
        "source": "FLUCTARA backend fluctara.studio.export_streams.NoiseStream (Python), seed 42, amplitude 0.25",
        "generator": "tests/ambient/build-fixtures.py --noise-digests",
        "frames": 128,
        "sample_rate_hz": 48000,
        "digests": digests_48k,
        "digests_44100": digests_44k1,
    }
    path.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[2] == "--stream":
        write_stream_packets(Path(sys.argv[1]))
    elif len(sys.argv) == 3 and sys.argv[2] == "--vagal-golden":
        write_vagal_golden(Path(sys.argv[1]))
    elif len(sys.argv) == 3 and sys.argv[2] == "--noise-digests":
        write_noise_digests(Path(sys.argv[1]))
    else:
        main()
