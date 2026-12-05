import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('gitosNative', {
  platform: process.platform,
  git: (method: string, args: unknown[]) => ipcRenderer.invoke('git', method, args),
  onProgress: (cb: (p: unknown) => void) => {
    const h = (_e: unknown, p: unknown) => cb(p)
    ipcRenderer.on('git:progress', h)
    return () => ipcRenderer.removeListener('git:progress', h)
  },
  pickDirectory: () => ipcRenderer.invoke('pickDirectory'),
  openExternal: (url: string) => ipcRenderer.invoke('openExternal', url),
  setLang: (lang: string) => ipcRenderer.invoke('setLang', lang),
  secrets: {
    get: (key: string) => ipcRenderer.invoke('secrets:get', key),
    set: (key: string, value: string | null) => ipcRenderer.invoke('secrets:set', key, value),
  },
})
