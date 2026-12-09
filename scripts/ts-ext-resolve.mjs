/** Let Node's type-stripping loader resolve extensionless TypeScript imports. */
export async function resolve(specifier, context, nextResolve) {
  const relative = specifier.startsWith("./") || specifier.startsWith("../");
  const hasExt = /\.[cm]?[jt]s$/.test(specifier);
  if (relative && !hasExt) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // Not a TypeScript file. Fall through.
    }
  }
  return nextResolve(specifier, context);
}
