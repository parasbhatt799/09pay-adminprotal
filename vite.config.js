import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

// Custom Vite Server Plugin to receive POST /api/superadmin/status webhooks from Super Admin
function superadminWebhookPlugin() {
  return {
    name: 'superadmin-webhook-plugin',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = req.url ? req.url.split('?')[0] : '';
        if (cleanUrl === '/api/superadmin/status' || cleanUrl === '/system_status.json') {
          // Set full CORS headers so Super Admin on https://visapay.in can POST without CORS errors
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-superadmin-signature, authorization');

          if (req.method === 'OPTIONS') {
            res.statusCode = 200;
            res.end();
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', chunk => { body += chunk.toString(); });
            req.on('end', () => {
              try {
                const parsed = JSON.parse(body || '{}');
                const isActive = parsed.is_active !== false && parsed.status !== 'suspended';
                
                const statusObj = {
                  is_active: isActive,
                  status: isActive ? 'active' : 'suspended',
                  message: parsed.message || (isActive ? 'System operational' : 'This application panel is suspended by Admin.'),
                  updated_at: new Date().toISOString()
                };

                const filePath = path.resolve(process.cwd(), 'public', 'system_status.json');
                fs.writeFileSync(filePath, JSON.stringify(statusObj, null, 2));

                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ 
                  success: true, 
                  message: `Local status set to: ${statusObj.status}` 
                }));
              } catch (err) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: err.message }));
              }
            });
            return;
          }

          if (req.method === 'GET') {
            try {
              const filePath = path.resolve(process.cwd(), 'public', 'system_status.json');
              if (fs.existsSync(filePath)) {
                const data = fs.readFileSync(filePath, 'utf-8');
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(data);
                return;
              }
            } catch (e) {}
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ is_active: true, status: 'active' }));
            return;
          }
        }
        next();
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), superadminWebhookPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    open: true,
    proxy: {
      '/superadmin-api': {
        target: 'https://visapay.in',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/superadmin-api/, '')
      },
      '/api/v1/b2b': {
        target: 'https://www.usepay.in',
        changeOrigin: true,
        secure: false,
        headers: {
          'X-Forwarded-For': '49.36.91.168',
          'X-Real-IP': '49.36.91.168',
          'Client-IP': '49.36.91.168'
        }
      }
    }
  }
})

