const fs = require('fs');
const path = require('path');
const { generateSource, parseFile, parseSource, sha256, t, traverse, writeFileAtomic } = require('./ast-shared');

const SIGNAL_PATTERNS = [
  { tag: 'crypto', regex: /\b(?:CryptoJS|SubtleCrypto|MD5|SHA256|SHA1|HMAC|AES|RSA|encrypt|decrypt|createHash|digest)\b/i },
  { tag: 'xhr-fetch', regex: /\b(?:XMLHttpRequest|setRequestHeader|fetch)\b/ },
  { tag: 'sign-header', regex: /\b(?:x-sign|x-signature|x-bogus|x-s|msToken|_signature|sign|signature)\b/i },
  { tag: 'wasm', regex: /\bWebAssembly\b/ },
  { tag: 'hex-obfuscated', regex: /\b_0x[a-f0-9]{4,}\b/i },
];

function isFunctionFactory(node) {
  return t.isFunctionExpression(node) || t.isArrowFunctionExpression(node);
}

function extractKeyName(prop) {
  if (t.isIdentifier(prop.key) && !prop.computed) return prop.key.name;
  if (t.isStringLiteral(prop.key) || t.isNumericLiteral(prop.key)) return String(prop.key.value);
  return null;
}

function analyzeModuleFactory(id, chunkIds, fnNode) {
  const params = fnNode.params.map((p) => (t.isIdentifier(p) ? p.name : null));
  const moduleParam = params[0];
  const exportsParam = params[1];
  const requireParam = params[2];

  const dependencies = new Set();
  const exportsFound = new Set();

  const wrapper = t.file(t.program([t.expressionStatement(t.cloneNode(fnNode, true))]));
  traverse(wrapper, {
    CallExpression(p) {
      const { callee, arguments: args } = p.node;
      // __webpack_require__(id)
      if (requireParam && t.isIdentifier(callee, { name: requireParam }) && args.length >= 1) {
        const first = args[0];
        if (t.isStringLiteral(first) || t.isNumericLiteral(first)) {
          dependencies.add(String(first.value));
        }
      }
      // __webpack_require__.d(exports, 'name', fn) or __webpack_require__.d(exports, { name: fn })
      if (
        requireParam &&
        t.isMemberExpression(callee) &&
        t.isIdentifier(callee.object, { name: requireParam }) &&
        t.isIdentifier(callee.property, { name: 'd' })
      ) {
        if (args.length >= 2 && t.isStringLiteral(args[1])) {
          exportsFound.add(args[1].value);
        } else if (args.length >= 2 && t.isObjectExpression(args[1])) {
          for (const prop of args[1].properties) {
            if (t.isObjectProperty(prop) || t.isObjectMethod(prop)) {
              const key = extractKeyName(prop);
              if (key) exportsFound.add(key);
            }
          }
        }
      }
    },
    AssignmentExpression(p) {
      const left = p.node.left;
      if (!t.isMemberExpression(left)) return;
      // exports.foo = ...
      if (exportsParam && t.isIdentifier(left.object, { name: exportsParam })) {
        const name = left.computed
          ? (t.isStringLiteral(left.property) ? left.property.value : null)
          : (t.isIdentifier(left.property) ? left.property.name : null);
        if (name) exportsFound.add(name);
      }
      // module.exports = ... or module.exports.foo = ...
      if (moduleParam && t.isIdentifier(left.object, { name: moduleParam })) {
        const propName = left.computed
          ? (t.isStringLiteral(left.property) ? left.property.value : null)
          : (t.isIdentifier(left.property) ? left.property.name : null);
        if (propName === 'exports') {
          if (t.isObjectExpression(p.node.right)) {
            for (const prop of p.node.right.properties) {
              if (t.isObjectProperty(prop) || t.isObjectMethod(prop)) {
                const key = extractKeyName(prop);
                if (key) exportsFound.add(key);
              }
            }
          } else {
            exportsFound.add('default');
          }
        }
      }
    },
  });

  const code = generateSource(wrapper);
  const signals = SIGNAL_PATTERNS.filter((item) => item.regex.test(code)).map((item) => item.tag);

  return {
    id: String(id),
    chunkIds: chunkIds.map(String),
    params: params.filter(Boolean),
    dependencies: Array.from(dependencies),
    exports: Array.from(exportsFound),
    signals,
    code,
    sha256: sha256(code),
  };
}

function extractModulesFromTable(tableNode, chunkIds, outMap) {
  if (t.isObjectExpression(tableNode)) {
    for (const prop of tableNode.properties) {
      if (t.isObjectProperty(prop) && isFunctionFactory(prop.value)) {
        const id = extractKeyName(prop);
        if (id !== null) {
          outMap.set(id, analyzeModuleFactory(id, chunkIds, prop.value));
        }
      } else if (t.isObjectMethod(prop)) {
        const id = extractKeyName(prop);
        if (id !== null) {
          const fnExpr = t.functionExpression(null, prop.params, prop.body, prop.generator, prop.async);
          outMap.set(id, analyzeModuleFactory(id, chunkIds, fnExpr));
        }
      }
    }
    return true;
  }
  if (t.isArrayExpression(tableNode)) {
    let found = false;
    tableNode.elements.forEach((el, index) => {
      if (el && isFunctionFactory(el)) {
        outMap.set(String(index), analyzeModuleFactory(String(index), chunkIds, el));
        found = true;
      }
    });
    return found;
  }
  return false;
}

function isWebpackPushCall(node) {
  if (!t.isCallExpression(node)) return false;
  const { callee, arguments: args } = node;
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property, { name: 'push' })) return false;
  if (args.length !== 1 || !t.isArrayExpression(args[0])) return false;
  const payload = args[0].elements;
  if (payload.length < 2) return false;
  if (!t.isArrayExpression(payload[0])) return false;
  return t.isObjectExpression(payload[1]) || t.isArrayExpression(payload[1]);
}

function isWebpackIifeBootstrap(node) {
  if (!t.isCallExpression(node)) return false;
  if (!t.isFunctionExpression(node.callee) && !t.isArrowFunctionExpression(node.callee)) return false;
  if (node.arguments.length !== 1) return false;
  const arg = node.arguments[0];
  if (t.isObjectExpression(arg)) {
    const factories = arg.properties.filter(
      (p) => (t.isObjectProperty(p) && isFunctionFactory(p.value)) || t.isObjectMethod(p),
    );
    return factories.length >= 1;
  }
  if (t.isArrayExpression(arg)) {
    const factories = arg.elements.filter((el) => el && isFunctionFactory(el));
    return factories.length >= 1;
  }
  return false;
}

function unpackWebpack(source) {
  const ast = parseSource(source);
  const modules = new Map();
  const chunks = [];

  traverse(ast, {
    CallExpression(p) {
      if (isWebpackPushCall(p.node)) {
        const payload = p.node.arguments[0].elements;
        const chunkIds = payload[0].elements
          .filter((el) => t.isStringLiteral(el) || t.isNumericLiteral(el))
          .map((el) => String(el.value));
        const beforeSize = modules.size;
        extractModulesFromTable(payload[1], chunkIds, modules);
        if (modules.size > beforeSize) {
          chunks.push({ type: 'chunk-push', chunkIds, moduleCount: modules.size - beforeSize });
        }
        p.skip();
        return;
      }
      if (isWebpackIifeBootstrap(p.node)) {
        const beforeSize = modules.size;
        extractModulesFromTable(p.node.arguments[0], ['entry'], modules);
        if (modules.size > beforeSize) {
          chunks.push({ type: 'iife-bootstrap', chunkIds: ['entry'], moduleCount: modules.size - beforeSize });
        }
        p.skip();
      }
    },
  });

  const moduleList = Array.from(modules.values());
  return {
    moduleCount: moduleList.length,
    chunkCount: chunks.length,
    chunks,
    modules: moduleList,
  };
}

function findModulesByExport(result, exportName) {
  return result.modules.filter((mod) => mod.exports.includes(exportName));
}

function findModulesBySignal(result, signal) {
  return result.modules.filter((mod) => mod.signals.includes(signal));
}

function sanitizeFileName(id) {
  return String(id).replace(/[^A-Za-z0-9._-]/g, '_');
}

function writeUnpackedOutput(result, outputDir) {
  const modulesDir = path.join(outputDir, 'modules');
  fs.mkdirSync(modulesDir, { recursive: true });
  const manifest = {
    moduleCount: result.moduleCount,
    chunkCount: result.chunkCount,
    chunks: result.chunks,
    modules: result.modules.map(({ code, ...meta }) => ({
      ...meta,
      file: `modules/${sanitizeFileName(meta.id)}.js`,
    })),
  };
  for (const mod of result.modules) {
    writeFileAtomic(path.join(modulesDir, `${sanitizeFileName(mod.id)}.js`), mod.code);
  }
  writeFileAtomic(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

function main() {
  const [, , inputPath, outputDir] = process.argv;
  if (!inputPath) {
    console.error('Usage: node unpack-webpack.js <bundle.js> [output-dir]');
    process.exit(1);
  }
  const { source } = parseFile(inputPath);
  const result = unpackWebpack(source);
  if (outputDir) {
    const manifest = writeUnpackedOutput(result, outputDir);
    process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
  } else {
    const summary = {
      moduleCount: result.moduleCount,
      chunkCount: result.chunkCount,
      chunks: result.chunks,
      modules: result.modules.map(({ code, ...meta }) => meta),
    };
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  }
}

if (require.main === module) main();

module.exports = { findModulesByExport, findModulesBySignal, unpackWebpack, writeUnpackedOutput };
