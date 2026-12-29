import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Keep the existing API configuration; educational demo and review authentication APIs use this proxy.
// Native Codespace backend is on loopback, avoiding browser localhost/CORS issues.
const target = process.env.MODULE_API_PROXY_TARGET || 'http://127.0.0.1:4000'
const moduleProxy = {
  '/api': { target, changeOrigin: true },
  '/static/profile_pics': { target, changeOrigin: true }
}

const codespaceHost = process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
  ? process.env.CODESPACE_NAME + '-5173.' + process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
  : null;
const allowedHosts = codespaceHost ? [codespaceHost] : [];

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true, proxy: moduleProxy, allowedHosts },
  preview: { proxy: moduleProxy, allowedHosts }
})
