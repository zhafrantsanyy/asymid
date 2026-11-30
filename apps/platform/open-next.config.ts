// OpenNext adapter config for Cloudflare Workers (https://opennext.js.org/cloudflare).
// Every page is rendered per request (it reads the login cookie), so no incremental cache (R2) is needed.
import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default defineCloudflareConfig({});
