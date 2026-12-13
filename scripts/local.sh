#!/bin/sh
# App com base de dados e login locais (emuladores do Firebase), nunca a base real.
# Ctrl+C guarda os dados em .firebase-local; voltam na próxima vez.
PROJECT=$(node -p "require('./firebase-applet-config.json').projectId")
set -m # emuladores num grupo à parte: o Ctrl+C só lhes chega pelo stop(), uma vez
npx -y firebase-tools@15 emulators:start --only auth,firestore --project "$PROJECT" --import .firebase-local --export-on-exit &
EMU=$!
set +m
stop() { trap '' INT; kill -INT $EMU 2>/dev/null; wait $EMU; }
trap stop EXIT
trap 'exit 130' INT TERM
until curl -s 127.0.0.1:8080 >/dev/null && curl -s 127.0.0.1:9099 >/dev/null; do
  kill -0 $EMU 2>/dev/null || exit 1
  sleep 1
done
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 VITE_FIREBASE_EMULATOR=true tsx start.ts
