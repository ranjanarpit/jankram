// Usage: npm --prefix server run test:sms -- 9876543210
// Sends one test SMS with the provider configured in server/.env and prints the result.
import { env } from '../config/env.js';
import { sendSms } from '../services/notifier.js';

const mobile = (process.argv[2] || '').replace(/\D/g, '').slice(-10);
if (!/^[6-9]\d{9}$/.test(mobile)) {
  console.error('Give a 10-digit Indian mobile number, e.g. npm --prefix server run test:sms -- 9876543210');
  process.exit(1);
}
console.log(`Provider: ${env.sms.provider}`);
try {
  const status = await sendSms(mobile, 'JanKram: test message. If you can read this, SMS delivery is working.');
  console.log(status === 'sent' ? 'Accepted by the gateway - check the phone.' : 'Provider is "console": nothing was sent. Set SMS_PROVIDER in server/.env.');
} catch (err) {
  console.error('FAILED:', err.message);
  process.exit(1);
}