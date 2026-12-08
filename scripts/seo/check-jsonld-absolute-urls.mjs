import fs from 'fs';
import { resolveDistDir, getHtmlFiles } from '../lib/dist-path.mjs';
import { isMainModule, parseScriptArgs } from '../lib/cli-utils.ts';
import { extractJsonLdBlocks, traverseJsonLd } from '../lib/jsonld-utils.mjs';

export function validateJsonLdContent(content) {
  let totalScriptsChecked = 0;
  let totalFailures = 0;
  let hasErrors = false;

  function validateValue(value) {
    if (typeof value !== 'string') return;
    let isValid = false;
    if (!value.startsWith('/')) {
      try {
        const parsedUrl = new URL(value);
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
          isValid = true;
        }
      } catch (_e) {
        // Invalid URL string
      }
    }
    if (!isValid) {
      hasErrors = true;
      totalFailures++;
    }
  }

  for (const block of extractJsonLdBlocks(content)) {
    totalScriptsChecked++;
    if (!block.ok) {
      hasErrors = true;
      totalFailures++;
      continue;
    }

    traverseJsonLd(block.data, ['@id', 'url', 'contentUrl'], validateValue);
  }

  return {
    ok: !hasErrors,
    failures: totalFailures,
    scriptsChecked: totalScriptsChecked,
  };
}

export function checkJsonLdAbsoluteUrls(distDir) {
  const dir = distDir || resolveDistDir();
  if (!fs.existsSync(dir)) {
    return {
      ok: false,
      error: `Build output directory "${dir}" does not exist.`,
      failures: 0,
      scriptsChecked: 0,
      htmlFilesCount: 0,
    };
  }

  const htmlFiles = getHtmlFiles(dir);
  let totalScriptsChecked = 0;
  let totalFailures = 0;
  let hasErrors = false;

  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const res = validateJsonLdContent(content);
    totalScriptsChecked += res.scriptsChecked;
    if (!res.ok) {
      hasErrors = true;
      totalFailures += res.failures;
    }
  }

  return {
    ok: !hasErrors,
    failures: totalFailures,
    scriptsChecked: totalScriptsChecked,
    htmlFilesCount: htmlFiles.length,
  };
}

export function main() {
  console.log('==================================================');
  console.log('        JSON-LD ABSOLUTE URL INTEGRITY CHECKER    ');
  console.log('==================================================\n');

  const res = checkJsonLdAbsoluteUrls();
  if (!res.ok) {
    if (res.error) {
      console.error(`❌ Error: ${res.error}`);
    } else {
      console.error(`\n❌ JSON-LD validation FAILED with ${res.failures} schema URL errors.`);
    }
    process.exit(1);
  } else {
    console.log(`ℹ️ Scanned ${res.htmlFilesCount} HTML files from dist/`);
    console.log(`ℹ️ Total JSON-LD script blocks parsed: ${res.scriptsChecked}`);
    console.log('\n🎉 JSON-LD absolute URL integrity check PASSED successfully!');
    process.exit(0);
  }
}

if (isMainModule(import.meta)) {
  parseScriptArgs();
  main();
}
