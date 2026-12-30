import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('duoduanyanHelper', {
  invoke: (channel: string, payload?: unknown) => ipcRenderer.invoke(channel, payload),
  onProgress: (listener: (payload: unknown) => void) => {
    const wrapped = (_event: unknown, payload: unknown) => listener(payload);
    ipcRenderer.on('helper:progress', wrapped);
    return () => ipcRenderer.removeListener('helper:progress', wrapped);
  },
});
