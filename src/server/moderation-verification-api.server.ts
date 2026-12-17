import { createVerificationApi, verificationAsset } from '@tgbotpress/plugin-groups/verification-api'
import { telegramVerificationChallenge } from "./telegram-verification-challenge.server"

import { db } from './db.server'
import { config } from 'dotenv'
import { fileURLToPath } from 'node:url'
import { cookie, cookies, digest, equalTokens, isToken } from './security'
import { sendVerifiedJoinNotification } from './telegram-join-updates.server'
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true })
export const telegramVerificationApi = createVerificationApi({ db, cookie, cookies, digest, equalTokens, isToken, sendVerifiedJoinNotification })

export const publicTelegramVerificationApi = createVerificationApi(
  { db, cookie, cookies, digest, equalTokens, isToken, sendVerifiedJoinNotification },
  telegramVerificationChallenge(),
)

export { verificationAsset }
