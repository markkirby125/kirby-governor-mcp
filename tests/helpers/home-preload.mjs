// Test-only: makes os.userInfo().homedir follow GOV_TEST_HOME so the CLI reads a scratch settings file.
import { createRequire, syncBuiltinESMExports } from "node:module";
const os = createRequire(import.meta.url)("node:os");
const real = os.userInfo;
os.userInfo = (...a) => ({ ...real.apply(os, a), homedir: process.env.GOV_TEST_HOME || real.apply(os, a).homedir });
syncBuiltinESMExports();
