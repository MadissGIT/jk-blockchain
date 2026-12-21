export default {
  devIndicators: false,
  experimental: { cpus: 2 },
  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      "pino-pretty": false,
      lokijs: false,
      encoding: false,
    };
    return config;
  },
};
