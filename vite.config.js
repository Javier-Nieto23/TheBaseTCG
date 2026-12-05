import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5174,
    allowedHosts: ['localhost', '127.0.0.1', '172.20.24.161', 'thebasetcg-demo.loca.lt', '.loca.lt'],
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: ['localhost', '127.0.0.1', '172.20.24.161', 'thebasetcg-demo.loca.lt', '.loca.lt'],
  },
})
