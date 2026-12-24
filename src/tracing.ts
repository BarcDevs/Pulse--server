import 'dotenv/config'

import { startTracingIfConfigured } from './lib/tracing/startTracingIfConfigured'

// Loaded with node --require, before app.ts and everything it imports
startTracingIfConfigured({
    serviceName: 'pulse-server',
    isPublicEntry: true
})
