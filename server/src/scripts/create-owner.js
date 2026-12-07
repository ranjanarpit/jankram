/**
 * Create the owner account, or reset its password if one already exists.
 *
 *   npm run owner:create                       (asks for the details)
 *   npm run owner:create -- --email owner@jankram.gov.in --name "Site Owner"
 *
 * The password is typed at the prompt (hidden) or read from OWNER_PASSWORD. It is never stored in code.
 * Run it with MONGODB_URI pointing at the database you want the owner in (your local .env, or Atlas).
 */
import readline from 'node:readline';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import User from '../models/User.js';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

const ask = (question, { hidden = false } = {}) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s);
        else rl.output.write(s.replace(/[^\r\n]/g, ''));
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });

async function main() {
  const email = (arg('email') || process.env.OWNER_EMAIL || (await ask('Owner email (name@jankram.gov.in): '))).toLowerCase();
  if (!/^[a-z0-9._%+-]+@jankram\.gov\.in$/.test(email)) throw new Error('Email must be in the format name@jankram.gov.in');
  const name = arg('name') || process.env.OWNER_NAME || 'Site Owner';

  let password = process.env.OWNER_PASSWORD;
  if (!password) {
    password = await ask('Owner password (min 12 characters, hidden): ', { hidden: true });
    const again = await ask('Repeat the password: ', { hidden: true });
    if (password !== again) throw new Error('The two passwords do not match.');
  }
  if (password.length < 12) throw new Error('Use at least 12 characters for the owner password.');

  await mongoose.connect(env.mongoUri);
  const taken = await User.findOne({ email });
  if (taken && taken.role !== 'owner') throw new Error('That email already belongs to an admin or staff account. Choose another one.');

  const passwordHash = await User.hashPassword(password);
  const existing = taken || (await User.findOne({ role: 'owner' }));
  if (existing) {
    existing.set({ name, email, passwordHash, active: true, tokenVersion: (existing.tokenVersion || 0) + 1, credentialsChangedAt: new Date() });
    await existing.save();
    console.log(`Owner account updated: ${existing.email}`);
  } else {
    await User.create({ name, email, passwordHash, role: 'owner', active: true });
    console.log(`Owner account created: ${email}`);
  }
  console.log('Sign in at /login with these details. The owner is not listed anywhere in the admin panel.');
}

main()
  .catch((err) => {
    console.error(`Could not create the owner: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());