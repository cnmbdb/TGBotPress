import { db } from './db.server'
import { analyzeMessage } from './moderation-scan.server'
import { estimateTelegramAccountAgeSeconds } from './telegram-account-age.server'
import { createTelegramJoinRuntime } from '@tgbotpress/plugin-groups/join-runtime'
export { classifyTelegramJoinUpdate, isSameTelegramAdmission, joinPrivateToken, multiplyRate, respondToJoinButton, sendJoinPrivatePrompt, sendVerifiedJoinNotification } from '@tgbotpress/plugin-groups/join-runtime'

export const { syncTelegramJoinUpdates } = createTelegramJoinRuntime({db,analyzeMessage,estimateTelegramAccountAgeSeconds})
