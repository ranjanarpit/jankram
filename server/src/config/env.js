import 'dotenv/config';

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'change-me-in-production';

if (nodeEnv === 'production' && jwtSecret === 'change-me-in-production') {
  throw new Error('JWT_SECRET must be set to a strong random value in production.');
}

export const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  port: num(process.env.PORT, 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dqms',
  jwtSecret,
  jwtExpires: process.env.JWT_EXPIRES || '12h',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, ''),
  trustProxy: num(process.env.TRUST_PROXY, 0),
  tz: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  tzOffset: process.env.APP_TZ_OFFSET || '+05:30',
  approachThreshold: num(process.env.APPROACH_THRESHOLD, 3),
  bookingWindowDays: num(process.env.BOOKING_WINDOW_DAYS, 6),
  sms: {
    provider: (process.env.SMS_PROVIDER || 'console').toLowerCase(),
    twilioSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFrom: process.env.TWILIO_FROM || '',
    // Fast2SMS (quick route - free-form text, no DLT template needed)
    fast2smsKey: process.env.FAST2SMS_API_KEY || '',
    fast2smsRoute: process.env.FAST2SMS_ROUTE || 'q',
    // MSG91 (Flow API - needs a DLT-approved template with ONE variable that receives the message text)
    msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
    msg91FlowId: process.env.MSG91_FLOW_ID || '',
    msg91Sender: process.env.MSG91_SENDER_ID || '',
    msg91Var: process.env.MSG91_VAR_NAME || 'message',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'JanKram <no-reply@example.gov.in>',
  },
  seedOnStart: bool(process.env.SEED_ON_START),
  seedDemoHistory: bool(process.env.SEED_DEMO_HISTORY),
};