const { generateSource, parseFile, parseSource, t, traverse, writeFileAtomic } = require('./ast-shared');

const MAX_PASSES = 8;
const MAX_STRING_LENGTH = 65536;

function isPureLiteral(node) {
  if (!node) return false;
  return (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node) ||
    t.isIdentifier(node, { name: 'undefined' })
  );
}

function literalValue(node) {
  if (t.isStringLiteral(node) || t.isNumericLiteral(node) || t.isBooleanLiteral(node)) {
    return node.value;
  }
  if (t.isNullLiteral(node)) return null;
  if (t.isIdentifier(node, { name: 'undefined' })) return undefined;
  return undefined;
}

function valueToNode(value) {
  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LENGTH) return null;
    return t.stringLiteral(value);
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value) || !Number.isFinite(value)) return null;
    if (Object.is(value, -0)) return t.unaryExpression('-', t.numericLiteral(0));
    if (value < 0) return t.unaryExpression('-', t.numericLiteral(-value));
    return t.numericLiteral(value);
  }
  if (typeof value === 'boolean') return t.booleanLiteral(value);
  if (value === null) return t.nullLiteral();
  if (value === undefined) return t.identifier('undefined');
  return null;
}

function evalUnary(operator, arg) {
  switch (operator) {
    case '+': return +arg;
    case '-': return -arg;
    case '!': return !arg;
    case '~': return ~arg;
    case 'typeof': return typeof arg;
    case 'void': return undefined;
    default: return Symbol.for('unhandled');
  }
}

function evalBinary(operator, left, right) {
  switch (operator) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return right === 0 ? Symbol.for('unhandled') : left / right;
    case '%': return right === 0 ? Symbol.for('unhandled') : left % right;
    case '**': {
      if (typeof left === 'number' && typeof right === 'number' && Math.abs(right) > 64) {
        return Symbol.for('unhandled');
      }
      return left ** right;
    }
    case '|': return left | right;
    case '&': return left & right;
    case '^': return left ^ right;
    case '<<': return left << right;
    case '>>': return left >> right;
    case '>>>': return left >>> right;
    case '==': return left == right;
    case '!=': return left != right;
    case '===': return left === right;
    case '!==': return left !== right;
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
    default: return Symbol.for('unhandled');
  }
}

function isEmptyArrayLiteral(node) {
  return t.isArrayExpression(node) && node.elements.length === 0;
}

function isStringFromCharCodeCall(node) {
  if (!t.isCallExpression(node)) return false;
  const callee = node.callee;
  if (!t.isMemberExpression(callee)) return false;
  if (!t.isIdentifier(callee.object, { name: 'String' })) return false;
  if (callee.computed) {
    return t.isStringLiteral(callee.property, { value: 'fromCharCode' });
  }
  return t.isIdentifier(callee.property, { name: 'fromCharCode' });
}

function foldConstants(ast) {
  const changes = {
    unaryFolded: 0,
    binaryFolded: 0,
    logicalFolded: 0,
    conditionalFolded: 0,
    charCodeFolded: 0,
    templateFolded: 0,
    passes: 0,
  };

  const UNHANDLED = Symbol.for('unhandled');

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let passChanges = 0;
    changes.passes += 1;

    traverse(ast, {
      UnaryExpression: {
        exit(path) {
          const { operator, argument } = path.node;
          // Handle common obfuscator idioms: ![] -> false, +[] -> 0
          if (isEmptyArrayLiteral(argument)) {
            if (operator === '!') {
              path.replaceWith(t.booleanLiteral(false));
              changes.unaryFolded += 1;
              passChanges += 1;
              return;
            }
            if (operator === '+') {
              path.replaceWith(t.numericLiteral(0));
              changes.unaryFolded += 1;
              passChanges += 1;
              return;
            }
          }
          // Avoid folding `void <expr>` if `<expr>` may have side effects
          if (operator === 'void' && !isPureLiteral(argument)) return;
          // Avoid infinite loop on negative numeric literal: `-5` is UnaryExpression('-', NumericLiteral(5))
          if (operator === '-' && t.isNumericLiteral(argument)) return;
          if (!isPureLiteral(argument)) return;
          // Do not fold `typeof undefined` if undefined is shadowed
          if (t.isIdentifier(argument, { name: 'undefined' }) && path.scope.getBinding('undefined')) return;

          const result = evalUnary(operator, literalValue(argument));
          if (result === UNHANDLED) return;
          const replacement = valueToNode(result);
          if (!replacement) return;
          path.replaceWith(replacement);
          changes.unaryFolded += 1;
          passChanges += 1;
        },
      },
      BinaryExpression: {
        exit(path) {
          const { operator, left, right } = path.node;
          // Handle negative numeric literals like `-3` as operands
          const leftVal = extractScalar(left, path.scope);
          if (!leftVal.ok) return;
          const rightVal = extractScalar(right, path.scope);
          if (!rightVal.ok) return;

          const result = evalBinary(operator, leftVal.value, rightVal.value);
          if (result === UNHANDLED) return;
          const replacement = valueToNode(result);
          if (!replacement) return;
          path.replaceWith(replacement);
          changes.binaryFolded += 1;
          passChanges += 1;
        },
      },
      LogicalExpression: {
        exit(path) {
          const { operator, left, right } = path.node;
          const leftVal = extractScalar(left, path.scope);
          if (!leftVal.ok) return;
          if (operator === '&&') {
            path.replaceWith(leftVal.value ? right : left);
            changes.logicalFolded += 1;
            passChanges += 1;
          } else if (operator === '||') {
            path.replaceWith(leftVal.value ? left : right);
            changes.logicalFolded += 1;
            passChanges += 1;
          } else if (operator === '??') {
            path.replaceWith(leftVal.value !== null && leftVal.value !== undefined ? left : right);
            changes.logicalFolded += 1;
            passChanges += 1;
          }
        },
      },
      ConditionalExpression: {
        exit(path) {
          const testVal = extractScalar(path.node.test, path.scope);
          if (!testVal.ok) return;
          path.replaceWith(testVal.value ? path.node.consequent : path.node.alternate);
          changes.conditionalFolded += 1;
          passChanges += 1;
        },
      },
      TemplateLiteral: {
        exit(path) {
          if (path.parentPath.isTaggedTemplateExpression()) return;
          const { quasis, expressions } = path.node;
          const values = [];
          for (const expr of expressions) {
            const extracted = extractScalar(expr, path.scope);
            if (!extracted.ok) return;
            values.push(String(extracted.value));
          }
          let combined = '';
          for (let i = 0; i < quasis.length; i += 1) {
            combined += quasis[i].value.cooked ?? quasis[i].value.raw;
            if (i < values.length) combined += values[i];
          }
          if (combined.length > MAX_STRING_LENGTH) return;
          path.replaceWith(t.stringLiteral(combined));
          changes.templateFolded += 1;
          passChanges += 1;
        },
      },
      CallExpression: {
        exit(path) {
          if (!isStringFromCharCodeCall(path.node)) return;
          if (path.scope.getBinding('String')) return;
          const args = path.node.arguments;
          if (args.length === 0 || args.length > MAX_STRING_LENGTH) return;
          const codes = [];
          for (const arg of args) {
            const extracted = extractScalar(arg, path.scope);
            if (!extracted.ok || typeof extracted.value !== 'number' || !Number.isInteger(extracted.value)) return;
            if (extracted.value < 0 || extracted.value > 0xffff) return;
            codes.push(extracted.value);
          }
          const text = String.fromCharCode(...codes);
          path.replaceWith(t.stringLiteral(text));
          changes.charCodeFolded += 1;
          passChanges += 1;
        },
      },
    });

    if (passChanges === 0) break;
  }

  return changes;
}

function extractScalar(node, scope) {
  if (isPureLiteral(node)) {
    if (t.isIdentifier(node, { name: 'undefined' }) && scope && scope.getBinding('undefined')) {
      return { ok: false };
    }
    return { ok: true, value: literalValue(node) };
  }
  if (t.isUnaryExpression(node) && node.operator === '-' && t.isNumericLiteral(node.argument)) {
    return { ok: true, value: -node.argument.value };
  }
  return { ok: false };
}

function rewrite(source) {
  const ast = parseSource(source);
  const changes = foldConstants(ast);
  const code = generateSource(ast);
  return { code, changes };
}

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath || !outputPath) {
    console.error('Usage: node fold-constants.js <input.js> <output.js>');
    process.exit(1);
  }
  const { ast } = parseFile(inputPath);
  const changes = foldConstants(ast);
  const output = generateSource(ast);
  parseSource(output);
  writeFileAtomic(outputPath, output);
  process.stdout.write(JSON.stringify({ changes }) + '\n');
}

if (require.main === module) main();

module.exports = { foldConstants, rewrite };
