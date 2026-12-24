import base from "../../packages/config/static-next.mjs";

export default {
  ...base,
  // Serve styles with the first response on the public, statically exported site.
  experimental: { inlineCss: true },
};
