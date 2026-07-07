#!/bin/sh
# Copies the plain (non-asyncify, non-JSEP) ORT WASM runtime into public/
# so the worker can load it instead of the leaky asyncify build (WebKit bug 304810).
set -e
cd "$(dirname "$0")/.."
mkdir -p public/ort
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm public/ort/
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs public/ort/
echo "copied $(ls public/ort)"
