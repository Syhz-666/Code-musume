// Keep exported projects, embedded previews and frame caches outside the source tree.
import {cpSync, mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';

const version = 14;
const here = fileURLToPath(new URL('.', import.meta.url));
const lab = resolve(here, '../../../../artifacts/design/preprocessed/skeletal-lab');
const isolated = process.argv.includes('--verify');
const dir = join(lab, 'base-v' + version + (isolated ? '-verify' : ''));
for (const name of ['checks', 'videos', 'review']) mkdirSync(join(dir, name), {recursive:true});
cpSync(join(here, 'build'), join(lab, 'build'), {recursive:true});
cpSync(join(here, 'base'), dir, {recursive:true});
if (!isolated) cpSync(join(here, 'audit-v14-loop'), join(lab, 'audit-v14-loop'), {recursive:true});
for (const step of ['rig.mjs', 'package.mjs', 'verify.mjs']) {
  execFileSync(process.execPath, [step], {cwd:dir, stdio:'inherit'});
}
console.log(join(dir, 'preview.html'));
