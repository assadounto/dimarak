import base from "../../packages/config/static-next.mjs";

// Inline route styles in the precompressed HTML so the first paint needs no CSS round trip.
export default { ...base, experimental: { ...base.experimental, inlineCss: true } };
