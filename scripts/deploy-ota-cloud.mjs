#!/usr/bin/env node
/**
 * 一键打包并推送安卓 OTA 热更新到云端服务器（支持稳定通道与管理员灰度通道）。
 *
 * 用法：
 *   pnpm ota:canary 0.3.16 "更新说明"    # 仅管理员账号提前体验灰度版，不影响普通用户
 *   pnpm ota:promote                    # 将已验证的灰度版零重建全量转正发布给所有用户
 *   pnpm ota:cloud 0.3.16 "更新说明"     # 直接发布到全量稳定通道
 *
 * 从根目录 .env.deploy.local（已 gitignore）或环境变量读取：
 *   DEPLOY_HOST=root@<你的云端IP>
 *   DEPLOY_KEY=<本地SSH私钥路径>
 *   DEPLOY_OTA_DIR=/srv/gdut_help/docker/ota-bundles
 *   DEPLOY_PUBLIC_URL=https://youhelp.top
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const envDeployPath = join(rootDir, '.env.deploy.local');

if (existsSync(envDeployPath)) {
  const raw = readFileSync(envDeployPath, 'utf-8').replace(/^\uFEFF/, '');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}

const deployHost = process.env.DEPLOY_HOST?.trim();
const deployKey = process.env.DEPLOY_KEY?.trim();
const deployOtaDir = (process.env.DEPLOY_OTA_DIR || '/srv/gdut_help/docker/ota-bundles').trim();
const deployPublicUrl = process.env.DEPLOY_PUBLIC_URL?.trim();

if (!deployHost) {
  console.error('缺少 DEPLOY_HOST，请在项目根目录创建 .env.deploy.local 并填写 DEPLOY_HOST=root@<服务器IP>');
  process.exit(1);
}

const sshBase = ['-4', '-o', 'BatchMode=yes'];
if (deployKey) sshBase.push('-i', deployKey);

const passArgs = process.argv.slice(2);
const isPromote = passArgs.includes('--promote');

if (isPromote) {
  console.log(`[OTA-PROMOTE] 正在将 ${deployHost}:${deployOtaDir}/manifest-canary.json 原子转正为全量稳定版…`);
  const remoteScript = [
    'set -e',
    `CANARY="${deployOtaDir}/manifest-canary.json"`,
    `STABLE="${deployOtaDir}/manifest.json"`,
    'test -f "$CANARY" || { echo "未找到灰度清单 $CANARY，请先执行 pnpm ota:canary" >&2; exit 1; }',
    `BUNDLE=$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d["file"]); print(d["version"])' "$CANARY")`,
    'FILE=$(echo "$BUNDLE" | sed -n "1p")',
    'VER=$(echo "$BUNDLE" | sed -n "2p")',
    `test -f "${deployOtaDir}/$FILE" || { echo "灰度压缩包不存在: ${deployOtaDir}/$FILE" >&2; exit 1; }`,
    'cp "$CANARY" "${STABLE}.tmp" && mv -f "${STABLE}.tmp" "$STABLE"',
    'echo "[OTA-PROMOTE] 全量转正完成：v$VER ($FILE)"',
  ].join('\n');
  execFileSync('ssh', [...sshBase, deployHost, 'bash -s'], {
    input: `${remoteScript}\n`,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (deployPublicUrl) {
    console.log(`[OTA-PROMOTE] 检查地址：${deployPublicUrl.replace(/\/+$/, '')}/api/v1/app/update`);
  }
  process.exit(0);
}

const channelArg = passArgs.find((a) => a.startsWith('--channel='));
const channel = channelArg ? channelArg.slice('--channel='.length).trim().toLowerCase() : 'stable';
if (channel !== 'stable' && channel !== 'canary') {
  console.error('--channel 仅支持 stable 或 canary');
  process.exit(1);
}

execFileSync(process.execPath, [join(__dirname, 'publish-ota.mjs'), ...passArgs], {
  cwd: rootDir,
  stdio: 'inherit',
});

const otaDir = join(rootDir, 'apps', 'server', 'ota-bundles');
const manifestFile = channel === 'canary' ? 'manifest-canary.json' : 'manifest.json';
const manifestPath = join(otaDir, manifestFile);
const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
const zipPath = join(otaDir, manifest.file);

console.log(`\n[OTA-CLOUD] 正在上传 ${manifest.file} 与 ${manifestFile} 到 ${deployHost}:${deployOtaDir}/ …`);
// 先传 zip 再传 manifest，保证原子切换（不会出现客户端读到新 manifest 却下不到 zip）
execFileSync('scp', [...sshBase, zipPath, `${deployHost}:${deployOtaDir}/${manifest.file}`], { stdio: 'inherit' });
execFileSync('scp', [...sshBase, manifestPath, `${deployHost}:${deployOtaDir}/${manifestFile}`], { stdio: 'inherit' });

if (channel === 'canary') {
  console.log(`[OTA-CLOUD] 管理员灰度版 v${manifest.version} 已生效！仅管理员账号可见，验证满意后执行 pnpm ota:promote 即可全量推送。`);
} else {
  console.log(`[OTA-CLOUD] 上传完成！v${manifest.version} 已在云端稳定通道生效（无需重启容器）。`);
}
if (deployPublicUrl) {
  console.log(`[OTA-CLOUD] 检查地址：${deployPublicUrl.replace(/\/+$/, '')}/api/v1/app/update`);
}
