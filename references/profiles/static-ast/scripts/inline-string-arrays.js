// Independently implemented opt-in pass. Only straight-line, local constant arrays.
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const t = require('@babel/types');
function rewrite(source) {
 const ast = parser.parse(source, {sourceType:'unambiguous'});
 let dynamicScope = false;
 traverse(ast, {WithStatement(){dynamicScope=true;}, CallExpression(p){if(t.isIdentifier(p.node.callee,{name:'eval'}))dynamicScope=true;}});
 if(dynamicScope)return source;
 traverse(ast, {VariableDeclarator(p){
  if(!t.isIdentifier(p.node.id)||!t.isArrayExpression(p.node.init)||!p.node.init.elements.every(e=>t.isStringLiteral(e)))return;
  const binding=p.scope.getBinding(p.node.id.name);
  if(!binding || binding.path!==p || !binding.constant || binding.constantViolations.length)return;
  const declaration=p.parentPath;
  // Script-level var is also a global-object property, even inside a block.
  // Writes/aliases through globalThis (or indirect eval) are not binding refs.
  // A constant binding therefore does not prove this array remains unchanged.
  if(declaration.node.kind==='var' && binding.scope.path.isProgram())return;
  const block=declaration.parentPath;
  // No exported declarations, loop declarations, closures or conditional initialization.
  if(!block.isBlockStatement() || !declaration.isVariableDeclaration() || declaration.node.declarations.length!==1)return;
  const refs=binding.referencePaths;
  const replacements=[];
  for(const ref of refs){
   const member=ref.parentPath;
   if(!member.isMemberExpression() || member.node.object!==ref.node || !member.node.computed || !t.isNumericLiteral(member.node.property))return;
   const n=member.node.property.value;
   if(!Number.isInteger(n)||n<0||n>=p.node.init.elements.length)return;
   // Only a direct return or expression statement in the same block, after declaration.
   const statement=member.getStatementParent();
   if(!statement || statement.parentPath!==block || statement.key<=declaration.key)return;
   if(!(member.parentPath.isReturnStatement() && member.parentPath.node.argument===member.node) && !(member.parentPath.isExpressionStatement()))return;
   replacements.push([member,p.node.init.elements[n]]);
  }
  for(const [member,value] of replacements)member.replaceWith(t.cloneNode(value));
  // Preserve declaration and all other expressions, including side effects.
 }});
 return generate(ast).code;
}
module.exports={rewrite};
if(require.main===module){
 const fs=require('node:fs');
 if(process.argv.length!==4)throw new Error('Usage: node inline-string-arrays.js input.js output.js');
 fs.writeFileSync(process.argv[3],rewrite(fs.readFileSync(process.argv[2],'utf8')));
}
