import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

function copyJsonData(srcDir: string, dstDir: string) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) copyJsonData(src, dst);
    else if (entry.name.endsWith('.json')) fs.copyFileSync(src, dst);
  }
}

export default defineConfig(() => {
  const root = process.cwd();
  return {
    plugins: [
      {
        name: 'copy-static-data',
        closeBundle(error?: Error) {
          if (error) return;
          copyJsonData(
            path.resolve(root, 'src', 'data'),
            path.resolve(root, 'dist', 'src', 'data')
          );
        },
      },
    ],
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: false,
      watch: null,
    },
  };
});
