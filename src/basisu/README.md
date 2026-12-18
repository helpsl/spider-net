# Basis Universal encoder (WebAssembly)

`basis_encoder.js` and `basis_encoder.wasm` are Basis Universal's own
WebAssembly build of its encoder and transcoder, copied unchanged from
[BinomialLLC/basis_universal](https://github.com/BinomialLLC/basis_universal)
`webgl/encoder/build/` at commit `c9891ef68870d5e9e46b4ba73a9d7be960e2a019`.
They're under the Apache License 2.0 (`LICENSE`), with Binomial LLC's
attribution notice in `NOTICE`.

SHA-256:

- `basis_encoder.js`: `9244d4b6b277ab4f2b4a411e6b19e9e6fdf15a1df0b0da171c4b4b542019d888`
- `basis_encoder.wasm`: `360b23bb28f9fe08e7078dfaaed7a3eaef3966e659942bab7137d99fa5291cc5`

The space game's near trees compress their leaf pictures with it, on a
worker (`src/space/trees/PictureCompressWorker.ts`).
