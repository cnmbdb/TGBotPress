import { access, readFile, realpath } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

export const builtinPluginHostVersion = '1.1.0'
const requiredGroups = {
  './join-runtime':['createTelegramJoinRuntime','classifyTelegramJoinUpdate','isSameTelegramAdmission','joinPrivateToken','multiplyRate','respondToJoinButton','sendJoinPrivatePrompt','sendVerifiedJoinNotification'],
  './verification-api':['createVerificationApi','verificationAsset'],
  './verification-origin':['telegramVerificationOrigin','telegramVerificationPath','telegramVerificationUrl'],
}

function compareVersion(a,b) {
  const aa=a.split('.').map(Number), bb=b.split('.').map(Number)
  return aa[0]-bb[0] || aa[1]-bb[1] || aa[2]-bb[2]
}

export async function readBuiltinPluginContract(packageRoot, pluginId, version, {preflight=false}={}) {
  const manifest=JSON.parse(await readFile(join(packageRoot,'package.json'),'utf8'))
  if(manifest.name!==`@tgbotpress/plugin-${pluginId}` || manifest.version!==version) throw new Error('plugin_update_package_identity_mismatch')
  const load=async (specifier)=>{
    const entry=manifest.exports?.[specifier]
    const path=typeof entry==='string'?entry:entry?.import
    if(typeof path!=='string' || !/^\.\/src\/[A-Za-z0-9-]+\.js$/.test(path)) throw new Error('plugin_update_runtime_contract')
    const root=await realpath(packageRoot), target=await realpath(join(packageRoot,path))
    if(relative(root,target).startsWith('..'))throw new Error('plugin_update_runtime_contract')
    return import(pathToFileURL(target).href)
  }
  const entry=await load('.')
  if(entry.manifest?.id!==pluginId || entry.manifest.version!==version) throw new Error('plugin_update_export_identity_mismatch')
  const range=/^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/.exec(entry.manifest.hostRange??'')
  if(!range)throw new Error('plugin_update_host_range_invalid')
  if(compareVersion(builtinPluginHostVersion,range[1])<0 || compareVersion(builtinPluginHostVersion,range[2])>=0)throw new Error('plugin_update_host_incompatible')
  if (pluginId==='groups') {
    if (entry.manifest.runtimeApi!==1) throw new Error('plugin_update_runtime_contract')
    for(const asset of ['admin/groups.mjs','admin/users.mjs','admin/recharge-orders.mjs','admin/recharge-trades.mjs','admin/moderation.mjs','admin/theme.css','verification/playcaptcha.js','verification/playcaptcha.css']) {
      await access(join(packageRoot,'assets',asset)).catch(()=>{throw new Error('plugin_update_runtime_contract')})
    }
    for(const [specifier,names] of Object.entries(requiredGroups)) {
      if(!manifest.exports?.[specifier])throw new Error('plugin_update_runtime_contract')
      if(preflight){
        const mod=await load(specifier)
        if(names.some(name=>!Object.hasOwn(mod,name)))throw new Error('plugin_update_runtime_contract')
      }
    }
  }
  return {manifest:entry.manifest, packageManifest:manifest}
}
