export const builtinPluginHostVersion: string
export function readBuiltinPluginContract(root:string,plugin:string,version:string,options?:{preflight?:boolean}):Promise<{manifest:{migrations?:readonly string[]};packageManifest:{peerDependencies?:Record<string,string>}}>
