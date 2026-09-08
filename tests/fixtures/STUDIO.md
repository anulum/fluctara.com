# Studio contract fixtures

`studio-binaural-float32.wav` uses the same native binaural defaults at 192000 Hz,
32-bit IEEE float stereo, 0.1 seconds. It contains 19200 frames and 153644 bytes.
SHA-256: `149c1c439635dfde2f98c9708d24076908a69996c3b4c65cc4ed6604d2a1fecb`.
This fixture preserves the Max preset's actual encoding, which differs from
16-bit integer PCM.

Generated from authenticated local GET /api/v1/audio/generators and POST /api/v1/audio/binaural with the installed native engine. Binaural:400Hz carrier,10Hz beat,0.8amplitude,0phase,0.1seconds,44100Hz,16-bit stereo. SHA256:0146f0de8db59681f8036b72f150ea57908a89dbb3af79c2cbb82d23020482b7. Synthetic digital signal; no human measurements. The schema fixture is an example wire response; real-browser integration must also fetch the live local endpoint so this snapshot cannot substitute for drift detection.
