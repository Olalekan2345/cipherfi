import next from "eslint-config-next/core-web-vitals";
const config = [...next, { ignores: [".next/**", "src/generated/**", "playwright-report/**", "test-results/**"] }];
export default config;
