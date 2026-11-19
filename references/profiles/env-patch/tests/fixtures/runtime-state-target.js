// DIAGNOSTIC ONLY: known semantic gaps; never use placeholder crypto/URL/proxy output as production proof. See references/runtime-policy.md.
(() => {
  // The hidden sequence models closure/module state that is not present in the
  // explicit input. A browser-shaped caller expects one world across calls.
  let hiddenSequence = 0;

  globalThis.runtimeStateTarget = {
    mint(input) {
      if (!input || typeof input.tag !== 'string') {
        throw new TypeError('tag is required');
      }
      hiddenSequence += 1;
      return `${input.tag}:${hiddenSequence}`;
    },
  };
})();
