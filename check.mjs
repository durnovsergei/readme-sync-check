import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
}

function pathCheck(file) {
  if (typeof file !== 'string' || !file || file.startsWith('/') || /[\\:\x00-\x1f]/.test(file) ||
      file.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Expected a repository-relative document path');
  }
}

// A marker owns the lines up to the next marker (or the end of the file).
function sections(body, file) {
  const result = new Map();
  let current;
  let fence;
  for (const [index, line] of body.replaceAll('\r\n', '\n').split('\n').entries()) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence && delimiter) fence = delimiter[1];
    else if (fence && delimiter?.[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = undefined;
    else if (!fence) {
      const match = /^\s*<!--\s*sync:([a-z0-9_-]+)\s*-->\s*$/.exec(line);
      if (match) {
        if (result.has(match[1])) throw new Error(`Duplicate marker ${match[1]} in ${file}`);
        current = { line: index + 1, lines: [] };
        result.set(match[1], current);
        continue;
      }
    }
    current?.lines.push(line);
  }
  return result;
}

function readSections(tree, ref, file) {
  return sections(tree.has(file) ? git('show', ref + ':' + file) : '', file);
}

function check() {
  const { values } = parseArgs({ options: {
    base: { type: 'string' }, head: { type: 'string', default: 'HEAD' },
    config: { type: 'string', default: 'readme-sync.json' }, strict: { type: 'boolean' }
  } });
  if (!values.base) throw new Error('Usage: node check.mjs --base <commit> [--head HEAD] [--strict]');
  const resolve = ref => git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
  const base = resolve(values.base), head = resolve(values.head);
  const files = ref => new Set(git('ls-tree', '-rz', '--name-only', ref).split('\0'));
  const before = files(base), after = files(head);
  const { documents } = JSON.parse(readFileSync(values.config, 'utf8'));
  if (!Array.isArray(documents) || !documents.length) throw new Error('Expected a nonempty documents array');
  let findings = 0;
  for (const { source, translations } of documents) {
    pathCheck(source);
    if (!Array.isArray(translations) || !translations.length) throw new Error('Expected translation paths for ' + source);
    if (!before.has(source) && !after.has(source)) throw new Error('Unknown source ' + source);
    const old = readSections(before, base, source), now = readSections(after, head, source);
    if (!old.size && !now.size) throw new Error('No sync markers found in ' + source);
    for (const translation of translations) {
      pathCheck(translation);
      if (translation === source) throw new Error('Translation must differ from source');
      const prev = readSections(before, base, translation), next = readSections(after, head, translation);
      const content = section => section?.lines.join('\n').trimEnd();
      for (const id of new Set([...old.keys(), ...now.keys()])) {
        if (content(old.get(id)) === content(now.get(id))) continue;
        const target = next.get(id);
        const reason = !now.has(id) ? (target && 'source section removed') :
          !target ? 'translation section missing' : content(prev.get(id)) === content(target) && 'translation unchanged';
        if (!reason) continue;
        findings++;
        const line = target?.line ?? 1;
        const sourceAt = now.get(id)?.line ?? old.get(id).line;
        const message = `${source}:${sourceAt} [${id}] — ${reason}`;
        console.log(`${translation}:${line} — ${message}`);
        if (process.env.GITHUB_ACTIONS === 'true') {
          const escape = s => s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
          const location = after.has(translation) ? translation : source;
          console.log(`::warning file=${escape(location).replaceAll(',', '%2C').replaceAll(':', '%3A')},line=${after.has(translation) ? line : sourceAt}::${escape(message + ' in ' + translation)}`);
        }
      }
    }
  }
  console.log(`${findings} section(s) need review`);
  if (findings && values.strict) process.exitCode = 1;
}
try { check(); } catch (error) { console.error(error.message); process.exitCode = 2; }

