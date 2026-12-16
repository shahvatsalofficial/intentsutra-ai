# Distroless, non-root. Build on the same OS you will run.
# This image is not published. There is no digest to pin until a registry push exists.
# Suggested run, after you build it yourself:
#   docker build -t intentsutra:local .
#   docker run --read-only --network none --cap-drop ALL intentsutra:local doctor
FROM gcr.io/distroless/nodejs22-debian12:nonroot
WORKDIR /app
COPY package.json ./
COPY packages ./packages
COPY policies ./policies
USER nonroot
CMD ["packages/cli/index.mjs", "doctor"]
