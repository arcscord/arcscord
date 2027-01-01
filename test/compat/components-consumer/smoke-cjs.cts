// eslint-disable-next-line ts/no-require-imports -- this is how TypeScript imports CommonJS.
import components = require("@arcscord/components");

const payload: components.MessageV2Payload = components.v2Message("Hello");
void payload;
