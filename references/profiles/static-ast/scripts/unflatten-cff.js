const { generateSource, parseFile, parseSource, t, traverse, writeFileAtomic } = require('./ast-shared');

function extractOrderSequence(initNode) {
  // Pattern 1: '2|0|1|3'.split('|')
  if (
    t.isCallExpression(initNode) &&
    t.isMemberExpression(initNode.callee) &&
    t.isStringLiteral(initNode.callee.object) &&
    ((!initNode.callee.computed && t.isIdentifier(initNode.callee.property, { name: 'split' })) ||
      (initNode.callee.computed && t.isStringLiteral(initNode.callee.property, { value: 'split' }))) &&
    initNode.arguments.length === 1 &&
    t.isStringLiteral(initNode.arguments[0])
  ) {
    const raw = initNode.callee.object.value;
    const sep = initNode.arguments[0].value;
    if (sep.length === 0) return null;
    return raw.split(sep);
  }
  // Pattern 2: ['2', '0', '1', '3'] or [2, 0, 1, 3]
  if (
    t.isArrayExpression(initNode) &&
    initNode.elements.length > 0 &&
    initNode.elements.every((el) => t.isStringLiteral(el) || t.isNumericLiteral(el))
  ) {
    return initNode.elements.map((el) => String(el.value));
  }
  return null;
}

function isAlwaysTrueTest(node) {
  if (t.isBooleanLiteral(node, { value: true })) return true;
  if (t.isNumericLiteral(node) && node.value !== 0) return true;
  // !![]
  if (
    t.isUnaryExpression(node, { operator: '!' }) &&
    t.isUnaryExpression(node.argument, { operator: '!' }) &&
    t.isArrayExpression(node.argument.argument) &&
    node.argument.argument.elements.length === 0
  ) {
    return true;
  }
  return false;
}

function parseSwitchDiscriminant(discriminant) {
  // Match order[idx++]
  if (!t.isMemberExpression(discriminant) || !discriminant.computed) return null;
  if (!t.isIdentifier(discriminant.object)) return null;
  const prop = discriminant.property;
  if (t.isUpdateExpression(prop, { operator: '++', prefix: false }) && t.isIdentifier(prop.argument)) {
    return { orderName: discriminant.object.name, indexName: prop.argument.name };
  }
  return null;
}

function containsBareLoopControl(statements) {
  // Ensure no nested break/continue targets the outer CFF while-loop unexpectedly.
  let unsafe = false;
  const wrapper = t.program(statements.map((stmt) => t.cloneNode(stmt, true)));
  traverse(wrapper, {
    Loop(path) {
      path.skip();
    },
    SwitchStatement(path) {
      path.skip();
    },
    Function(path) {
      path.skip();
    },
    BreakStatement(path) {
      unsafe = true;
      path.stop();
    },
    ContinueStatement(path) {
      unsafe = true;
      path.stop();
    },
  });
  return unsafe;
}

function stripTrailingContinue(consequent) {
  if (consequent.length === 0) return [];
  const result = consequent.slice();
  const last = result[result.length - 1];
  if (t.isContinueStatement(last) && !last.label) {
    result.pop();
  } else if (t.isBreakStatement(last) && !last.label) {
    result.pop();
  }
  return result;
}

function findPriorDeclarator(siblings, beforeIndex, name) {
  for (let i = beforeIndex - 1; i >= 0; i -= 1) {
    const stmt = siblings[i];
    if (!t.isVariableDeclaration(stmt)) continue;
    for (let d = 0; d < stmt.declarations.length; d += 1) {
      const decl = stmt.declarations[d];
      if (t.isIdentifier(decl.id, { name })) {
        return { stmtIndex: i, declIndex: d, decl, stmt };
      }
    }
  }
  return null;
}

function unflattenCff(ast) {
  const changes = {
    loopsRestored: 0,
    casesInlined: 0,
    declarationsRemoved: 0,
  };

  traverse(ast, {
    WhileStatement(path) {
      if (!isAlwaysTrueTest(path.node.test)) return;
      if (!t.isBlockStatement(path.node.body)) return;
      const bodyStmts = path.node.body.body;
      if (bodyStmts.length < 1 || bodyStmts.length > 2) return;
      if (!t.isSwitchStatement(bodyStmts[0])) return;
      if (bodyStmts.length === 2 && !(t.isBreakStatement(bodyStmts[1]) && !bodyStmts[1].label)) return;

      const switchNode = bodyStmts[0];
      const disc = parseSwitchDiscriminant(switchNode.discriminant);
      if (!disc) return;

      const parentList = path.parentPath;
      if (!parentList || (!parentList.isBlockStatement() && !parentList.isProgram())) return;
      const siblings = parentList.node.body;
      const whileIdx = siblings.indexOf(path.node);
      if (whileIdx < 1) return;

      const orderInfo = findPriorDeclarator(siblings, whileIdx, disc.orderName);
      const indexInfo = findPriorDeclarator(siblings, whileIdx, disc.indexName);
      if (!orderInfo || !indexInfo) return;

      const sequence = extractOrderSequence(orderInfo.decl.init);
      if (!sequence || sequence.length === 0) return;
      if (!t.isNumericLiteral(indexInfo.decl.init, { value: 0 })) return;

      const orderBinding = path.scope.getBinding(disc.orderName);
      const indexBinding = path.scope.getBinding(disc.indexName);
      if (!orderBinding || !orderBinding.constant || orderBinding.referencePaths.length !== 1) return;
      const allowedUpdate = switchNode.discriminant.property;
      if (
        !indexBinding ||
        indexBinding.constantViolations.length !== 1 ||
        indexBinding.constantViolations[0].node !== allowedUpdate ||
        indexBinding.referencePaths.some((ref) => ref.node !== allowedUpdate.argument)
      ) {
        return;
      }

      const caseMap = new Map();
      let hasDefault = false;
      for (const switchCase of switchNode.cases) {
        if (!switchCase.test) {
          hasDefault = true;
          continue;
        }
        if (!t.isStringLiteral(switchCase.test) && !t.isNumericLiteral(switchCase.test)) return;
        const key = String(switchCase.test.value);
        if (caseMap.has(key)) return;
        const cleaned = stripTrailingContinue(switchCase.consequent);
        if (containsBareLoopControl(cleaned)) return;
        caseMap.set(key, cleaned);
      }
      if (hasDefault) return;

      const orderedStatements = [];
      for (const stepKey of sequence) {
        if (!caseMap.has(stepKey)) return;
        const stmts = caseMap.get(stepKey);
        for (const stmt of stmts) {
          orderedStatements.push(t.cloneNode(stmt, true));
        }
      }

      path.replaceWithMultiple(orderedStatements);
      changes.loopsRestored += 1;
      changes.casesInlined += sequence.length;

      // Clean up now-unused order and index declarators
      const cleanupPaths = [orderBinding.path, indexBinding.path];
      for (const declPath of cleanupPaths) {
        if (declPath && !declPath.removed) {
          declPath.remove();
          changes.declarationsRemoved += 1;
        }
      }
    },
  });

  return changes;
}

function rewrite(source) {
  const ast = parseSource(source);
  const changes = unflattenCff(ast);
  const code = generateSource(ast);
  return { code, changes };
}

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath || !outputPath) {
    console.error('Usage: node unflatten-cff.js <input.js> <output.js>');
    process.exit(1);
  }
  const { ast } = parseFile(inputPath);
  const changes = unflattenCff(ast);
  const output = generateSource(ast);
  parseSource(output);
  writeFileAtomic(outputPath, output);
  process.stdout.write(JSON.stringify({ changes }) + '\n');
}

if (require.main === module) main();

module.exports = { unflattenCff, rewrite };
