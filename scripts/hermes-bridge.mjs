import { spawn } from 'node:child_process';

export function runHermes(prompt, { timeoutMs = 180000, provider = process.env.SHADER_ATELIER_LLM_PROVIDER || '', model = process.env.SHADER_ATELIER_LLM_MODEL || '' } = {}) {
  const args = ['-z', prompt];
  if (provider) args.push('--provider', provider);
  if (model) args.push('-m', model);
  const command = process.env.HERMES_BIN || 'hermes';
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: process.cwd(),
      env: { ...process.env, HERMES_NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Hermes timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(stderr.trim() || stdout.trim() || `Hermes exited ${code}`));
    });
  });
}

export function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) throw new Error('No JSON object found in Hermes output.');
  return JSON.parse(candidate.slice(first, last + 1));
}

export function extractImage(text) {
  const media = text.match(/MEDIA:([^\s)]+)/);
  if (media) return media[1];
  const markdown = text.match(/!\[[^\]]*\]\(([^)]+)\)/);
  if (markdown) return markdown[1];
  const url = text.match(/https?:\/\/[^\s)"']+/);
  if (url) return url[0];
  const path = text.match(/\/(?:Users|tmp|var|private)\/[^\n\r"']+\.(?:png|jpg|jpeg|webp)/i);
  if (path) return path[0].trim();
  return '';
}
