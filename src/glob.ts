/**
 * 零依赖 glob 匹配与 diff 过滤，供 excludeFiles 设置使用。
 * 与 vscode-git-commit-generator 的 src/glob.ts 保持一致的行为。
 */

export function matchesGlob(filePath: string, pattern: string): boolean {
  const regex = globToRegExp(pattern);
  return regex.test(filePath);
}

function globToRegExp(pattern: string): RegExp {
  let regex = '';
  let i = 0;

  while (i < pattern.length) {
    const char = pattern[i];

    if (char === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          regex += '(?:.*/)?';
          i += 3;
          continue;
        }
        regex += '.*';
        i += 2;
        continue;
      }
      regex += '[^/]*';
      i += 1;
      continue;
    }

    if (char === '?') {
      regex += '[^/]';
      i += 1;
      continue;
    }

    if (char === '[') {
      const closeIndex = pattern.indexOf(']', i + 1);
      if (closeIndex === -1) {
        regex += '\\[';
        i += 1;
        continue;
      }
      let classContent = pattern.slice(i + 1, closeIndex);
      if (classContent.startsWith('!')) {
        classContent = '^' + classContent.slice(1);
      } else if (classContent.startsWith('^')) {
        classContent = '\\' + classContent;
      }
      regex += `[${classContent}]`;
      i = closeIndex + 1;
      continue;
    }

    regex += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    i += 1;
  }

  return new RegExp('^' + regex + '$');
}

export function isExcluded(filePath: string, patterns: string[]): boolean {
  if (patterns.length === 0) {
    return false;
  }
  return patterns.some((pattern) => matchesGlob(filePath, pattern));
}

/** 剔除 diff 文本中路径匹配排除模式的 `diff --git` 段落。 */
export function filterDiffSections(diff: string, patterns: string[]): string {
  if (!diff || patterns.length === 0) {
    return diff;
  }

  const lines = diff.split('\n');
  const kept: string[] = [];
  let dropping = false;

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      const path = match ? match[2] : '';
      dropping = path.length > 0 && isExcluded(path, patterns);
    }
    if (!dropping) {
      kept.push(line);
    }
  }

  return kept.join('\n');
}

/** 每行一个模式，忽略空行和注释行。 */
export function parseExcludePatterns(raw: string): string[] {
  if (!raw) {
    return [];
  }

  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}
